import { randomInt } from "crypto";
import { type ChannelGameMode, Prisma } from "@prisma/client";
import { findByWire, matchesOf } from "@/app/server/modules/matches";
import { TOURNAMENTS, tournamentCodes, type TournamentCode } from "@/app/server/modules/leagues/tournaments";
import { type RulePoints, rulesOf } from "@/app/server/modules/scoring";
import { prisma } from "../client";
import { prizePictures, prizeRepository } from "./prizeRepository";
import { widgetName } from "./userRepository";

export const MAX_MEMBERS = 100;
export const MAX_LEAGUES_PER_PLAYER = 30;
/** So many different league owners who banned a player block the account on the site. */
export const STRIKES = 10;

/** Without characters that look alike. 31^10 codes, so guessing one is hopeless. */
const CODE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
export const newCode = () => Array.from({ length: 10 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");

const visible = { user: { isDeleted: false, isBanned: false } };
const player = { select: { id: true, username: true, tag: true } } as const;
const withCounts = {
    tournaments: { select: { code: true } },
    channel: { select: { isOn: true, chatId: true, chatTitle: true, chatUsername: true, timeZone: true } },
    owner: player,
    _count: { select: { members: { where: visible } } },
} satisfies Prisma.PrivateLeagueInclude;

/** `channel`: only while Telegram is on. `wasInTelegram`: it is on or was, so there can be players from there. */
const seen = <T extends { scoring: Prisma.JsonValue; channel: { isOn: boolean } | null }>({ scoring, ...league }: T) =>
    ({ ...league, channel: league.channel?.isOn ? league.channel : null, wasInTelegram: league.channel !== null, rules: rulesOf(scoring) });

export type LeagueInvite = ReturnType<typeof seen<Prisma.PrivateLeagueGetPayload<{ include: typeof withCounts }>>>;
export type JoinResult = { ok: true; leagueId: string } | { ok: false; reason: "notFound" | "banned" | "full" | "tooMany" };

/** One lock per player, so that parallel requests cannot pass the limit together. */
export const lockPlayer = (tx: Prisma.TransactionClient, userId: string) =>
    tx.$queryRaw`SELECT 1 FROM "users" WHERE "id" = ${userId}::uuid FOR UPDATE`;

/** Joining twice is fine. */
async function joinWhere(league: Prisma.Sql, userId: string): Promise<JoinResult> {
    return prisma.$transaction(async (tx) => {
        await lockPlayer(tx, userId);
        // Locks the league: the member limit holds, and neither the link nor the flag can change meanwhile.
        const [found] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "private_leagues" WHERE ${league} FOR UPDATE`;
        if (!found) return { ok: false, reason: "notFound" };

        const leagueId = found.id;
        if (await tx.leagueBan.count({ where: { leagueId, userId } })) return { ok: false, reason: "banned" };
        if (await tx.privateLeagueMember.count({ where: { leagueId, userId } })) return { ok: true, leagueId };
        // A channel can have thousands of players, and its table is made for them.
        if ((await tx.privateLeagueMember.count({ where: { leagueId } })) >= MAX_MEMBERS && !(await tx.channelLeague.count({ where: { id: leagueId, isOn: true } }))) {
            return { ok: false, reason: "full" };
        }
        if ((await tx.privateLeagueMember.count({ where: { userId } })) >= MAX_LEAGUES_PER_PLAYER) {
            return { ok: false, reason: "tooMany" };
        }
        await tx.privateLeagueMember.create({ data: { leagueId, userId } });
        return { ok: true, leagueId };
    });
}

const PICTURE_COLUMN = { avatar: "avatarKey", banner: "bannerKey", background: "backgroundKey", promo: "promoKey" } as const;

export interface SavedLook { background: string; accent: string; button: string | null }

/** The league if it is the player's, locked, so that two changes at once cannot mix. */
export async function lockOwn(tx: Prisma.TransactionClient, id: string, ownerId: string) {
    const [own] = await tx.$queryRaw<Record<(typeof PICTURE_COLUMN)[keyof typeof PICTURE_COLUMN], string | null>[]>`
        SELECT "avatar_key" AS "avatarKey", "banner_key" AS "bannerKey", "background_key" AS "backgroundKey", "promo_key" AS "promoKey"
        FROM "private_leagues" WHERE "id" = ${id}::uuid AND "owner_id" = ${ownerId}::uuid FOR UPDATE`;
    return own;
}

export const gameModeOf = ({ chosenFrom }: { chosenFrom: Date | null }): ChannelGameMode => (chosenFrom ? "SELECTED" : "ALL");

/** Lock the league first. False: the mode is the same, and the owner goes on choosing from the old moment. */
export async function writeGameMode(tx: Prisma.TransactionClient, id: string, mode: ChannelGameMode, now: Date): Promise<boolean> {
    const all = mode === "ALL";
    const { count } = await tx.privateLeague.updateMany({ where: { id, chosenFrom: all ? { not: null } : null }, data: { chosenFrom: all ? null : now } });
    await tx.channelLeague.updateMany({ where: { id }, data: { mode } }); // for a rollback only
    return count === 1;
}

export const privateLeagueRepository = {
    /** The owner is the first member. Null when the player is in too many. */
    async create(ownerId: string, name: string, codes: TournamentCode[], isPublic = false): Promise<{ id: string } | null> {
        return prisma.$transaction(async (tx) => {
            await lockPlayer(tx, ownerId);
            if ((await tx.privateLeagueMember.count({ where: { userId: ownerId } })) >= MAX_LEAGUES_PER_PLAYER) return null;
            return tx.privateLeague.create({
                data: {
                    ownerId,
                    name,
                    isPublic,
                    // Not read any more, but the previous release cannot open a league without it.
                    competitionId: codes.map((c) => TOURNAMENTS[c].competitionId).find((x) => x !== null) ?? TOURNAMENTS.PL.competitionId,
                    inviteCode: newCode(),
                    members: { create: { userId: ownerId } },
                    tournaments: { create: codes.map((code) => ({ code })) },
                },
                select: { id: true },
            });
        });
    },

    async findByInviteCode(inviteCode: string): Promise<LeagueInvite | null> {
        const league = await prisma.privateLeague.findUnique({ where: { inviteCode }, include: withCounts });
        return league && seen(league);
    },

    /** Only for members: to everybody else the league does not exist. Of a channel league it has the newest members only. */
    async findForMember(id: string, userId: string) {
        const league = await prisma.privateLeague.findFirst({
            where: { id, members: { some: { userId } } },
            include: {
                ...withCounts,
                members: { where: visible, include: { user: player }, orderBy: { joinedAt: "desc" }, take: MAX_MEMBERS },
            },
        });
        league?.members.reverse();
        return league && seen(league);
    },

    async findAllForMember(userId: string): Promise<LeagueInvite[]> {
        const leagues = await prisma.privateLeague.findMany({
            where: { members: { some: { userId } } },
            include: withCounts,
            orderBy: { createdAt: "asc" },
        });
        return leagues.map(seen);
    },

    /** Public leagues the player is not in and may join. */
    async findPublic(userId: string): Promise<LeagueInvite[]> {
        const leagues = await prisma.privateLeague.findMany({
            where: { isPublic: true, members: { none: { userId } }, bans: { none: { userId } }, owner: visible.user },
            include: withCounts,
            orderBy: [{ members: { _count: "desc" } }, { createdAt: "asc" }],
            take: 50, // shortcut: only the largest ones, add search or pages when there are more public leagues
        });
        return leagues.map(seen);
    },

    async isMember(id: string, userId: string): Promise<boolean> {
        return (await prisma.privateLeagueMember.count({ where: { leagueId: id, userId } })) === 1;
    },

    async join(inviteCode: string, userId: string): Promise<JoinResult> {
        return joinWhere(Prisma.sql`"invite_code" = ${inviteCode}`, userId);
    },

    async joinPublic(id: string, userId: string): Promise<JoinResult> {
        return joinWhere(Prisma.sql`"id" = ${id}::uuid AND "is_public"`, userId);
    },

    /** The owner stays. */
    async leave(id: string, userId: string): Promise<boolean> {
        const { count } = await prisma.privateLeagueMember.deleteMany({
            where: { leagueId: id, userId, league: { ownerId: { not: userId } } },
        });
        return count === 1;
    },

    /** Names of the pictures to remove, or null when the league is not the player's. */
    async delete(id: string, ownerId: string): Promise<string[] | null> {
        return prisma.$transaction(async (tx) => {
            const own = await lockOwn(tx, id, ownerId);
            if (!own) return null;
            const ofPrizes = prizePictures(await prizeRepository.periods(id, tx));
            await tx.privateLeague.delete({ where: { id } });
            return [...Object.values(own).filter((key) => key !== null), ...ofPrizes];
        });
    },

    async isOwner(id: string, userId: string): Promise<boolean> {
        return (await prisma.privateLeague.count({ where: { id, ownerId: userId } })) === 1;
    },

    /** Returns the name of the picture it had, or null when the league is not the player's. */
    async setPicture(id: string, ownerId: string, kind: keyof typeof PICTURE_COLUMN, key: string | null): Promise<{ replaced: string | null } | null> {
        return prisma.$transaction(async (tx) => {
            const own = await lockOwn(tx, id, ownerId);
            if (!own) return null;
            const column = PICTURE_COLUMN[kind];
            await tx.privateLeague.update({ where: { id }, data: { [column]: key } });
            return { replaced: own[column] };
        });
    },

    /**
     * The colors and pictures of the look, saved together. Null colors: the usual look, without a background picture.
     * A picture that is not named stays. Returns the pictures it had, or null when the league is not the player's.
     */
    async setLook(id: string, ownerId: string, look: SavedLook | null, pictures: { background?: string | null; banner?: string } = {}):
        Promise<{ replaced: string[] } | null> {
        return prisma.$transaction(async (tx) => {
            const own = await lockOwn(tx, id, ownerId);
            if (!own) return null;
            const backgroundKey = look ? pictures.background : null;
            const bannerKey = pictures.banner;
            await tx.privateLeague.update({
                where: { id },
                data: {
                    lookBackground: look?.background ?? null,
                    lookAccent: look?.accent ?? null,
                    lookButton: look?.button ?? null,
                    backgroundKey,
                    bannerKey,
                },
            });
            const replaced = [backgroundKey !== undefined && own.backgroundKey, bannerKey !== undefined && own.bannerKey];
            return { replaced: replaced.filter((key): key is string => !!key) };
        });
    },

    /** What the mini app and the settings show: names of the pictures, the look or null, and the advertising banner, which can be half set. */
    async face(id: string) {
        const league = await prisma.privateLeague.findUnique({
            where: { id },
            select: { avatarKey: true, bannerKey: true, backgroundKey: true, lookBackground: true, lookAccent: true, lookButton: true, promoKey: true, promoUrl: true },
        });
        if (!league) return null;
        const { avatarKey: avatar, bannerKey: banner, backgroundKey: picture, lookBackground: background, lookAccent: accent, lookButton: button } = league;
        return {
            avatar, banner,
            look: background && accent ? { background, accent, button, picture } : null,
            promo: { picture: league.promoKey, url: league.promoUrl },
        };
    },

    async setPromoLink(id: string, ownerId: string, url: string | null): Promise<boolean> {
        return (await prisma.privateLeague.updateMany({ where: { id, ownerId }, data: { promoUrl: url } })).count === 1;
    },

    async setPublic(id: string, ownerId: string, isPublic: boolean): Promise<boolean> {
        return (await prisma.privateLeague.updateMany({ where: { id, ownerId }, data: { isPublic } })).count === 1;
    },

    /** Null: ours again. */
    async setRules(id: string, ownerId: string, points: RulePoints | null): Promise<boolean> {
        const scoring = points ? { ...points, module: "own" } : Prisma.DbNull;
        return (await prisma.privateLeague.updateMany({ where: { id, ownerId }, data: { scoring } })).count === 1;
    },

    async rename(id: string, ownerId: string, name: string): Promise<boolean> {
        const [{ count }] = await prisma.$transaction([
            prisma.privateLeague.updateMany({ where: { id, ownerId }, data: { name } }),
            prisma.channelLeague.updateMany({ where: { id, ownerId }, data: { name } }),
        ]);
        return count === 1;
    },

    /**
     * Points come from the predictions, so nothing is lost when a tournament goes away.
     * In a channel the posts start again, as after a change of the mode: a time that has passed must not send the new matches by surprise.
     */
    async setTournaments(id: string, ownerId: string, codes: TournamentCode[], now: Date = new Date()): Promise<boolean> {
        if (codes.length === 0) return false;
        return prisma.$transaction(async (tx) => {
            if (!(await lockOwn(tx, id, ownerId))) return false;
            const old = await tx.privateLeagueTournament.findMany({ where: { leagueId: id } });
            if (old.length === codes.length && old.every((t) => codes.some((code) => code === t.code))) return true;
            await tx.privateLeagueTournament.deleteMany({ where: { leagueId: id } });
            await tx.privateLeagueTournament.createMany({ data: codes.map((code) => ({ leagueId: id, code })) });
            await tx.channelLeague.updateMany({ where: { id, activeFrom: { not: null } }, data: { activeFrom: now } });
            return true;
        });
    },

    /** Whether all matches count or those the owner ticks. In a channel the posts start again, see setTournaments. */
    async setGameMode(id: string, ownerId: string, mode: ChannelGameMode, now: Date): Promise<boolean> {
        return prisma.$transaction(async (tx) => {
            if (!(await lockOwn(tx, id, ownerId))) return false;
            if (await writeGameMode(tx, id, mode, now)) await tx.channelLeague.updateMany({ where: { id, activeFrom: { not: null } }, data: { activeFrom: now } });
            return true;
        });
    },

    /**
     * Replaces the ticks of the matches that can still be predicted. Those that stay keep their time.
     * Posted matches are not touched, and neither are those that have started: their points are in the table. `ids`: see wireId.
     */
    async selectGames(id: string, ownerId: string, ids: number[], now: Date): Promise<boolean> {
        const league = await prisma.privateLeague.findFirst({ where: { id, ownerId }, select: { tournaments: { select: { code: true } } } });
        if (!league) return false;
        const codes = tournamentCodes(league.tournaments.map((t) => t.code));
        const ticked = (await findByWire(codes, ids, null, now)).filter((m) => m.open);
        return prisma.$transaction(async (tx) => {
            await lockPlayer(tx, ownerId); // like claimMatches
            if (!(await tx.privateLeague.count({ where: { id, ownerId } }))) return false; // deleted meanwhile
            for (const code of codes) {
                const { matches, startsAt } = matchesOf(code).sql(code, { all: true });
                const kept = ticked.filter((m) => m.tournament === code).map((m) => m.id);
                await tx.$executeRaw`
                    DELETE FROM channel_league_games g USING ${matches}
                    WHERE n.id = g.game_id AND g.league_id = ${id}::uuid AND g.tournament = ${code} AND g.day IS NULL
                        AND n.status::text IN ('SCHEDULED', 'TIMED') AND ${startsAt} > ${now.toISOString()}::timestamptz AT TIME ZONE 'UTC'
                        AND g.game_id <> ALL(${kept}::int[])`;
            }
            // The rows left are the posted matches and the ticks that stay, and they are skipped.
            await tx.channelLeagueGame.createMany({ data: ticked.map((m) => ({ leagueId: id, tournament: m.tournament, gameId: m.id, selectedAt: now })), skipDuplicates: true });
            return true;
        });
    },

    /** Also replaces the invite link: the removed player knows the old one. */
    async removeMember(id: string, ownerId: string, userId: string): Promise<boolean> {
        if (userId === ownerId) return false;
        return prisma.$transaction(async (tx) => {
            const own = await tx.privateLeague.updateMany({ where: { id, ownerId }, data: { inviteCode: newCode() } });
            if (own.count !== 1) return false;
            await tx.privateLeagueMember.deleteMany({ where: { leagueId: id, userId } });
            return true;
        });
    },

    async setWidgetSites(id: string, ownerId: string, widgetSites: string[]): Promise<boolean> {
        return (await prisma.privateLeague.updateMany({ where: { id, ownerId }, data: { widgetSites } })).count === 1;
    },

    /** The websites that may show the widget. None when it is off, or the owner is banned or deleted. */
    async widgetSites(id: string): Promise<string[]> {
        return (await prisma.privateLeague.findFirst({ where: { id, owner: visible.user }, select: { widgetSites: true } }))?.widgetSites ?? [];
    },

    /** What the widget needs of its league, or null when it is off. */
    async forWidget(id: string) {
        const league = await prisma.privateLeague.findFirst({
            where: { id, widgetSites: { isEmpty: false }, owner: visible.user },
            select: { id: true, name: true, scoring: true, chosenFrom: true, tournaments: { select: { code: true } }, channel: true },
        });
        return league && {
            id: league.id,
            name: league.name,
            tournaments: tournamentCodes(league.tournaments.map((x) => x.code)),
            channel: league.channel?.isOn ? league.channel : null,
            rules: rulesOf(league.scoring),
            chosenFrom: league.chosenFrom,
        };
    },

    /** Throws a member, a Telegram player or one of the widget out for good and counts the strikes. False when that player is not in a league of this owner. */
    async ban(id: string, ownerId: string, userId: string): Promise<boolean> {
        if (userId === ownerId) return false;
        return prisma.$transaction(async (tx) => {
            // The player first, like joining does. Not FOR UPDATE: the new row refers to both players, so two owners who ban each other would wait for ever.
            await tx.$queryRaw`SELECT 1 FROM "users" WHERE "id" = ${userId}::uuid FOR NO KEY UPDATE`;
            if (!(await lockOwn(tx, id, ownerId))) return false;
            const player = await tx.user.findUniqueOrThrow({
                where: { id: userId },
                include: { channelPlayerships: { where: { leagueId: id } } },
            });
            const { username, tag, isAdmin, channelPlayerships } = player;
            // That row stays, the ban alone keeps the player out: so it can already be there.
            const ofWidget = player.widgetLeagueId === id && !(await tx.leagueBan.count({ where: { leagueId: id, userId } }));
            const place = { where: { leagueId: id, userId } };
            const out = (await tx.privateLeagueMember.deleteMany(place)).count + (await tx.channelLeaguePlayer.deleteMany(place)).count;
            if (!out && !ofWidget) return false;

            // The site has no name for a Telegram player but a made-up one.
            const name = ofWidget ? widgetName(player) : channelPlayerships[0]?.name ?? (tag || `@${username}`);
            await tx.leagueBan.create({ data: { leagueId: id, userId, bannedById: ownerId, name } });
            const strikes = await tx.leagueBan.groupBy({ by: ["bannedById"], where: { userId } });
            if (strikes.length >= STRIKES && !isAdmin) await tx.user.update({ where: { id: userId }, data: { isBanned: true } });
            return true;
        });
    },

    /** The strike goes with it. A site ban stays: only the administrator lifts it. */
    async unban(id: string, ownerId: string, userId: string): Promise<boolean> {
        return (await prisma.leagueBan.deleteMany({ where: { leagueId: id, userId, league: { ownerId } } })).count === 1;
    },

    async isBanned(id: string, userId: string): Promise<boolean> {
        return (await prisma.leagueBan.count({ where: { leagueId: id, userId } })) === 1;
    },

    /** For the owner, the newest first. */
    async bans(id: string, ownerId: string): Promise<{ userId: string; name: string }[]> {
        return prisma.leagueBan.findMany({
            where: { leagueId: id, league: { ownerId } },
            select: { userId: true, name: true },
            orderBy: { createdAt: "desc" },
        });
    },

    async replaceInvite(id: string, ownerId: string): Promise<boolean> {
        return (await prisma.privateLeague.updateMany({ where: { id, ownerId }, data: { inviteCode: newCode() } })).count === 1;
    },
};
