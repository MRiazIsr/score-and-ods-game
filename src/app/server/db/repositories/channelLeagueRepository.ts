import { createHash } from "crypto";
import { ChannelGameMode, ChannelLeague, Prisma } from "@prisma/client";
import { isUniqueViolation } from "@/app/lib/errors";
import type { PostTimes } from "@/app/server/modules/telegram/schedule";
import type { ChatName } from "@/app/server/modules/telegram/botApi";
import { tournamentCodes, type TournamentCode } from "@/app/server/modules/leagues/tournaments";
import { rulesOf, type ScoringRules } from "@/app/server/modules/scoring";
import { prisma } from "../client";
import { gameModeOf, lockOwn, lockPlayer, newCode, writeGameMode } from "./privateLeagueRepository";

export interface ChannelSettings extends PostTimes { mode: ChannelGameMode }

/** With the tournaments, the rules and the choice of games of its league. */
export type Channel = ChannelLeague & { tournaments: TournamentCode[]; rules: ScoringRules };

const include = { league: { select: { scoring: true, chosenFrom: true, tournaments: { select: { code: true } } } } } satisfies Prisma.ChannelLeagueInclude;
const toChannel = ({ league, ...channel }: Prisma.ChannelLeagueGetPayload<{ include: typeof include }>): Channel =>
    ({ ...channel, mode: gameModeOf(league), tournaments: tournamentCodes(league.tournaments.map((t) => t.code)), rules: rulesOf(league.scoring) });

export const MAX_CHANNEL_LEAGUES = 3;
const CONNECT_CODE_MS = 3_600_000;

const hash = (code: string) => createHash("sha256").update(code).digest("hex");

/** Field by field: the argument comes from a form and must not set other columns. */
const settingsData = ({ mode, timeZone, gamesTime, resultsTime }: ChannelSettings) => ({ mode, timeZone, gamesTime, resultsTime });

/** Every read is of leagues where Telegram is on, except `lastSettings`. */
export const channelLeagueRepository = {
    /** For a league of this owner. One that was on before gets back its link to the mini app, its players and its posts. */
    async switchOn(id: string, ownerId: string, s: ChannelSettings, now: Date = new Date()): Promise<boolean | "tooMany"> {
        return prisma.$transaction(async (tx) => {
            await lockPlayer(tx, ownerId);
            // Locked: a new name must not come between, it is written in both.
            const [league] = await tx.$queryRaw<{ name: string }[]>`
                SELECT "name" FROM "private_leagues" WHERE "id" = ${id}::uuid AND "owner_id" = ${ownerId}::uuid FOR UPDATE`;
            if (!league) return false;
            if ((await tx.channelLeague.count({ where: { ownerId, isOn: true, id: { not: id } } })) >= MAX_CHANNEL_LEAGUES) return "tooMany";
            let { count } = await tx.channelLeague.updateMany({ where: { id, isOn: false }, data: { isOn: true, ...settingsData(s) } });
            // One that is on already is skipped: a stale page must not change its settings.
            if (!count) ({ count } = await tx.channelLeague.createMany({ data: { id, ownerId, name: league.name, code: newCode(), ...settingsData(s) }, skipDuplicates: true }));
            if (count) await writeGameMode(tx, id, s.mode, now);
            return true;
        });
    },

    /** Stops the posts and lets go of the channel, which another league can take then. */
    async switchOff(id: string, ownerId: string): Promise<boolean> {
        return prisma.$transaction(async (tx) => {
            await lockPlayer(tx, ownerId);
            // The codes first: bindChannel deletes its code too, so one of the two waits for the other.
            await tx.channelConnectCode.deleteMany({ where: { leagueId: id, league: { ownerId } } });
            return (await tx.channelLeague.updateMany({ where: { id, ownerId, isOn: true }, data: { isOn: false, chatId: null } })).count === 1;
        });
    },

    /** Those it had when it was switched off. */
    async lastSettings(id: string, ownerId: string): Promise<PostTimes | null> {
        return prisma.channelLeague.findFirst({
            where: { id, ownerId, isOn: false },
            select: { timeZone: true, gamesTime: true, resultsTime: true },
        });
    },

    async findForOwner(id: string, ownerId: string): Promise<Channel | null> {
        const found = await prisma.channelLeague.findFirst({ where: { id, ownerId, isOn: true }, include });
        return found && toChannel(found);
    },

    /** For the mini app. Like `connected`: the league of a banned or deleted owner is gone. */
    async findByCode(code: string): Promise<Channel | null> {
        const found = await prisma.channelLeague.findFirst({ where: { code, isOn: true, owner: { isBanned: false, isDeleted: false } }, include });
        return found && toChannel(found);
    },

    /** Those to post for, or only the one with this id. A banned or deleted owner must not keep publishing through the bot. */
    async connected(id?: string): Promise<Channel[]> {
        const found = await prisma.channelLeague.findMany({
            where: { id, isOn: true, chatId: { not: null }, owner: { isBanned: false, isDeleted: false } },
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
        return prisma.$transaction(async (tx) => {
            if (!(await lockOwn(tx, id, ownerId))) return false;
            const { count } = await tx.channelLeague.updateMany({
                where: { id, ownerId, isOn: true },
                data: {
                    ...settingsData(s),
                    ...(games && old.activeFrom && { activeFrom: now }),
                    ...(results && old.resultsFrom && { resultsFrom: now }),
                },
            });
            if (count) await writeGameMode(tx, id, s.mode, now);
            return count === 1;
        });
    },

    /** The plain code, valid for 1 hour. Older codes of the league stop working. */
    async newConnectCode(id: string, ownerId: string, now: Date): Promise<string | null> {
        return prisma.$transaction(async (tx) => {
            await lockPlayer(tx, ownerId);
            if (!(await tx.channelLeague.count({ where: { id, ownerId, isOn: true } }))) return null;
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
