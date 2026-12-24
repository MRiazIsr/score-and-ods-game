import { createHash } from "crypto";
import { ChannelGameMode, ChannelLeague, Prisma } from "@prisma/client";
import { isUniqueViolation } from "@/app/lib/errors";
import type { PostTimes } from "@/app/server/services/channelSchedule";
import { prisma } from "../client";
import type { NhlGameWithPick } from "./nhlRepository";
import { newCode } from "./privateLeagueRepository";

export interface ChannelSettings extends PostTimes { name: string; mode: ChannelGameMode }

export const MAX_CHANNEL_LEAGUES = 3;
const CONNECT_CODE_MS = 3_600_000;

const hash = (code: string) => createHash("sha256").update(code).digest("hex");

/** Field by field: the argument comes from a form and must not set other columns. */
const settingsData = ({ name, mode, timeZone, gamesTime, resultsTime }: ChannelSettings) =>
    ({ name, mode, timeZone, gamesTime, resultsTime });

/** One lock per player, so that parallel requests cannot pass the limit together. */
export const lockPlayer = (tx: Prisma.TransactionClient, userId: string) =>
    tx.$queryRaw`SELECT 1 FROM "users" WHERE "id" = ${userId}::uuid FOR UPDATE`;

export const channelLeagueRepository = {
    /** Null when the player already has the most leagues. */
    async create(ownerId: string, s: ChannelSettings): Promise<{ id: string } | null> {
        return prisma.$transaction(async (tx) => {
            await lockPlayer(tx, ownerId);
            if ((await tx.channelLeague.count({ where: { ownerId } })) >= MAX_CHANNEL_LEAGUES) return null;
            return tx.channelLeague.create({ data: { ownerId, code: newCode(), ...settingsData(s) }, select: { id: true } });
        });
    },

    async listForOwner(ownerId: string): Promise<ChannelLeague[]> {
        return prisma.channelLeague.findMany({ where: { ownerId }, orderBy: { createdAt: "asc" } });
    },

    async findForOwner(id: string, ownerId: string): Promise<ChannelLeague | null> {
        return prisma.channelLeague.findFirst({ where: { id, ownerId } });
    },

    /** For the mini app. Like `connected`: the league of a banned or deleted owner is gone. */
    async findByCode(code: string): Promise<ChannelLeague | null> {
        return prisma.channelLeague.findFirst({ where: { code, owner: { isBanned: false, isDeleted: false } } });
    },

    /** Posted games of the league in order of start, with the picks of this player only. */
    async postedGames(leagueId: string, userId: string | null, where: Prisma.NhlGameWhereInput): Promise<NhlGameWithPick[]> {
        return prisma.nhlGame.findMany({
            where: { AND: [where, { channels: { some: { leagueId, day: { not: null } } } }] },
            include: { homeTeam: true, awayTeam: true, predictions: userId ? { where: { userId } } : { take: 0 } },
            orderBy: [{ startsAt: "asc" }, { id: "asc" }],
        });
    },

    /** Those to post for, or only the one with this id. A banned or deleted owner must not keep publishing through the bot. */
    async connected(id?: string): Promise<ChannelLeague[]> {
        return prisma.channelLeague.findMany({
            where: { id, chatId: { not: null }, owner: { isBanned: false, isDeleted: false } },
            orderBy: { createdAt: "asc" },
        });
    },

    async saveSettings(id: string, ownerId: string, s: ChannelSettings, now: Date): Promise<boolean> {
        const old = await this.findForOwner(id, ownerId);
        if (!old) return false;
        const zone = old.timeZone !== s.timeZone;
        const games = zone || old.gamesTime !== s.gamesTime || old.mode !== s.mode;
        const results = zone || old.resultsTime !== s.resultsTime;
        const { count } = await prisma.channelLeague.updateMany({
            where: { id, ownerId },
            data: {
                ...settingsData(s),
                ...(games && old.activeFrom && { activeFrom: now }),
                ...(results && old.resultsFrom && { resultsFrom: now }),
            },
        });
        return count === 1;
    },

    /** Replaces the ticks. Those that stay keep their time. Posted games are not touched. */
    async selectGames(id: string, ownerId: string, gameIds: number[], now: Date): Promise<boolean> {
        return prisma.$transaction(async (tx) => {
            await lockPlayer(tx, ownerId);
            if (!(await tx.channelLeague.count({ where: { id, ownerId } }))) return false;
            await tx.channelLeagueGame.deleteMany({ where: { leagueId: id, day: null, gameId: { notIn: gameIds } } });
            const known = await tx.nhlGame.findMany({ where: { id: { in: gameIds } }, select: { id: true } });
            // The rows left are the posted games and the ticks that stay, and they are skipped.
            await tx.channelLeagueGame.createMany({
                data: known.map((g) => ({ leagueId: id, gameId: g.id, selectedAt: now })),
                skipDuplicates: true,
            });
            return true;
        });
    },

    async delete(id: string, ownerId: string): Promise<boolean> {
        return (await prisma.channelLeague.deleteMany({ where: { id, ownerId } })).count === 1;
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

    /**
     * Ties the code to the first Telegram account that brings it, and gives the name of its league.
     * The account's other codes are set aside (its id with "-"), so that the league named is the one bound.
     */
    async claimConnectCode(code: string, telegramId: string, now: Date): Promise<{ name: string } | null> {
        const codeHash = hash(code);
        const aside = `-${telegramId}`;
        return prisma.$transaction(async (tx) => {
            const { count } = await tx.channelConnectCode.updateMany({
                where: {
                    codeHash,
                    expiresAt: { gt: now },
                    OR: [{ telegramId: null }, { telegramId: { in: [telegramId, aside] } }],
                    league: { owner: { isBanned: false, isDeleted: false } },
                },
                data: { telegramId },
            });
            if (!count) return null;
            await tx.channelConnectCode.updateMany({ where: { telegramId, codeHash: { not: codeHash } }, data: { telegramId: aside } });
            const { league } = await tx.channelConnectCode.findUniqueOrThrow({
                where: { codeHash }, select: { league: { select: { name: true } } },
            });
            return league;
        });
    },

    async bindChannel(telegramId: string, chat: { id: number; title: string; username: string | null }, now: Date):
        Promise<{ ok: true; name: string } | { ok: false; reason: "noCode" | "taken" }> {
        try {
            return await prisma.$transaction(async (tx) => {
                const code = await tx.channelConnectCode.findFirst({
                    where: { telegramId, expiresAt: { gt: now } },
                    orderBy: { expiresAt: "desc" },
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
                await tx.channelConnectCode.deleteMany({ where: { telegramId: { in: [telegramId, `-${telegramId}`] } } });
                return { ok: true as const, name };
            });
        } catch (e) {
            if (isUniqueViolation(e, "chat_id")) return { ok: false, reason: "taken" };
            throw e;
        }
    },

    /** The title and the username stay, so that the page can say which channel it was. */
    async disconnect(chatId: number): Promise<void> {
        await prisma.channelLeague.updateMany({ where: { chatId }, data: { chatId: null } });
    },
};
