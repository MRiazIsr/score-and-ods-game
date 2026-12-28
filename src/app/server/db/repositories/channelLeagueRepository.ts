import { createHash } from "crypto";
import { ChannelGameMode, ChannelLeague, Prisma } from "@prisma/client";
import { isUniqueViolation } from "@/app/lib/errors";
import type { PostTimes } from "@/app/server/modules/telegram/schedule";
import type { ChatName } from "@/app/server/modules/telegram/botApi";
import { tournamentCodes, type TournamentCode } from "@/app/server/modules/leagues/tournaments";
import { findByWire } from "@/app/server/modules/matches";
import { prisma } from "../client";
import { insertLeague, lockPlayer, newCode } from "./privateLeagueRepository";

export interface ChannelSettings extends PostTimes { name: string; mode: ChannelGameMode }

/** With the tournaments of its league. */
export type Channel = ChannelLeague & { tournaments: TournamentCode[] };

const include = { league: { select: { tournaments: { select: { code: true } } } } } satisfies Prisma.ChannelLeagueInclude;
const toChannel = ({ league, ...channel }: Prisma.ChannelLeagueGetPayload<{ include: typeof include }>): Channel =>
    ({ ...channel, tournaments: tournamentCodes(league.tournaments.map((t) => t.code)) });

export const MAX_CHANNEL_LEAGUES = 3;
const CONNECT_CODE_MS = 3_600_000;

const hash = (code: string) => createHash("sha256").update(code).digest("hex");

/** Field by field: the argument comes from a form and must not set other columns. */
const settingsData = ({ name, mode, timeZone, gamesTime, resultsTime }: ChannelSettings) =>
    ({ name, mode, timeZone, gamesTime, resultsTime });

export const channelLeagueRepository = {
    /** The private league and its channel side, or the reason why there is neither. */
    async create(ownerId: string, s: ChannelSettings, tournaments: TournamentCode[]): Promise<{ id: string } | "tooMany" | "tooManyLeagues"> {
        return prisma.$transaction(async (tx) => {
            await lockPlayer(tx, ownerId);
            if ((await tx.channelLeague.count({ where: { ownerId } })) >= MAX_CHANNEL_LEAGUES) return "tooMany";
            const league = await insertLeague(tx, ownerId, s.name, tournaments, false);
            if (!league) return "tooManyLeagues";
            return tx.channelLeague.create({ data: { id: league.id, ownerId, code: newCode(), ...settingsData(s) }, select: { id: true } });
        });
    },

    async listForOwner(ownerId: string): Promise<ChannelLeague[]> {
        return prisma.channelLeague.findMany({ where: { ownerId }, orderBy: { createdAt: "asc" } });
    },

    async findForOwner(id: string, ownerId: string): Promise<Channel | null> {
        const found = await prisma.channelLeague.findFirst({ where: { id, ownerId }, include });
        return found && toChannel(found);
    },

    /** For the mini app. Like `connected`: the league of a banned or deleted owner is gone. */
    async findByCode(code: string): Promise<Channel | null> {
        const found = await prisma.channelLeague.findFirst({ where: { code, owner: { isBanned: false, isDeleted: false } }, include });
        return found && toChannel(found);
    },

    /** Those to post for, or only the one with this id. A banned or deleted owner must not keep publishing through the bot. */
    async connected(id?: string): Promise<Channel[]> {
        const found = await prisma.channelLeague.findMany({
            where: { id, chatId: { not: null }, owner: { isBanned: false, isDeleted: false } },
            include,
            orderBy: { createdAt: "asc" },
        });
        return found.map(toChannel);
    },

    async saveSettings(id: string, ownerId: string, s: ChannelSettings, now: Date): Promise<boolean> {
        const old = await this.findForOwner(id, ownerId);
        if (!old) return false;
        const zone = old.timeZone !== s.timeZone;
        const games = zone || old.gamesTime !== s.gamesTime || old.mode !== s.mode;
        const results = zone || old.resultsTime !== s.resultsTime;
        const [, { count }] = await prisma.$transaction([
            prisma.privateLeague.updateMany({ where: { id, ownerId }, data: { name: s.name } }),
            prisma.channelLeague.updateMany({
                where: { id, ownerId },
                data: {
                    ...settingsData(s),
                    ...(games && old.activeFrom && { activeFrom: now }),
                    ...(results && old.resultsFrom && { resultsFrom: now }),
                },
            }),
        ]);
        return count === 1;
    },

    /** Replaces the ticks. Those that stay keep their time. Posted matches are not touched. `ids`: see wireId. */
    async selectGames(id: string, ownerId: string, ids: number[], now: Date): Promise<boolean> {
        const league = await this.findForOwner(id, ownerId);
        if (!league) return false;
        const ticked = (await findByWire(league.tournaments, ids, null, now)).map((m) => ({ leagueId: id, tournament: m.tournament, gameId: m.id }));
        const isTicked = new Set(ticked.map((t) => `${t.tournament} ${t.gameId}`));
        return prisma.$transaction(async (tx) => {
            await lockPlayer(tx, ownerId);
            if (!(await tx.channelLeague.count({ where: { id, ownerId } }))) return false; // deleted meanwhile
            const old = await tx.channelLeagueGame.findMany({ where: { leagueId: id, day: null }, select: { leagueId: true, tournament: true, gameId: true } });
            await tx.channelLeagueGame.deleteMany({ where: { day: null, OR: old.filter((t) => !isTicked.has(`${t.tournament} ${t.gameId}`)) } });
            // The rows left are the posted matches and the ticks that stay, and they are skipped.
            await tx.channelLeagueGame.createMany({ data: ticked.map((t) => ({ ...t, selectedAt: now })), skipDuplicates: true });
            return true;
        });
    },

    /** The plain code, valid for 1 hour. Older codes of the league stop working. */
    async newConnectCode(id: string, ownerId: string, now: Date): Promise<string | null> {
        return prisma.$transaction(async (tx) => {
            await lockPlayer(tx, ownerId);
            if (!(await tx.channelLeague.count({ where: { id, ownerId } }))) return null;
            const code = newCode();
            await tx.channelConnectCode.deleteMany({ where: { leagueId: id } });
            await tx.channelConnectCode.create({
                data: { codeHash: hash(code), leagueId: id, expiresAt: new Date(now.getTime() + CONNECT_CODE_MS) },
            });
            return code;
        });
    },

    /** Ties the code to the first Telegram account that brings it, and gives the name of its league. */
    async claimConnectCode(code: string, telegramId: string, now: Date): Promise<{ name: string } | null> {
        const codeHash = hash(code);
        const { count } = await prisma.channelConnectCode.updateMany({
            where: {
                codeHash,
                expiresAt: { gt: now },
                OR: [{ telegramId: null }, { telegramId }],
                league: { owner: { isBanned: false, isDeleted: false } },
            },
            data: { telegramId, claimedAt: now },
        });
        if (!count) return null;
        const row = await prisma.channelConnectCode.findUnique({ where: { codeHash }, select: { league: { select: { name: true } } } });
        return row?.league ?? null;
    },

    async bindChannel(telegramId: string, chat: ChatName & { id: number }, now: Date):
        Promise<{ ok: true; name: string } | { ok: false; reason: "noCode" | "taken" }> {
        try {
            return await prisma.$transaction(async (tx) => {
                const code = await tx.channelConnectCode.findFirst({
                    where: { telegramId, expiresAt: { gt: now } },
                    // The league that the bot named last.
                    orderBy: { claimedAt: "desc" },
                });
                // Deleted first, so that two requests cannot both use it. A failure below brings it back.
                if (!code || !(await tx.channelConnectCode.deleteMany({ where: { codeHash: code.codeHash } })).count) {
                    return { ok: false as const, reason: "noCode" as const };
                }
                const { name } = await tx.channelLeague.update({
                    where: { id: code.leagueId },
                    data: { chatId: chat.id, chatTitle: chat.title, chatUsername: chat.username, activeFrom: now, resultsFrom: now },
                });
                // Or a second choice would bind an older league that this account had opened.
                await tx.channelConnectCode.deleteMany({ where: { telegramId } });
                return { ok: true as const, name };
            });
        } catch (e) {
            if (isUniqueViolation(e, "chat_id")) return { ok: false, reason: "taken" };
            throw e;
        }
    },

    /** `chatId`: another channel may have been connected meanwhile. */
    async renameChannel(id: string, chatId: number, { title, username }: ChatName): Promise<void> {
        await prisma.channelLeague.updateMany({ where: { id, chatId }, data: { chatTitle: title, chatUsername: username } });
    },

    /** The title and the username stay, so that the page can say which channel it was. */
    async disconnect(chatId: number): Promise<void> {
        await prisma.channelLeague.updateMany({ where: { chatId }, data: { chatId: null } });
    },
};
