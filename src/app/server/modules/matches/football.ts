import { Prisma } from "@prisma/client";
import { prisma } from "@/app/server/db/client";
import { matchRepository } from "@/app/server/db/repositories/matchRepository";
import { predictionRepository } from "@/app/server/db/repositories/predictionRepository";
import { TOURNAMENTS } from "@/app/server/modules/leagues/tournaments";
import { footballMatch } from "@/app/server/services/matchView";
import type { MatchSource } from "./types";

const day = (date: Date) => date.toISOString().slice(0, 10);

export const football: MatchSource = {
    async find(code, which, userId, now, limit) {
        const where = "ids" in which ? { id: { in: which.ids } } : { utcDate: { gte: which.since, lte: which.until } };
        const found = await matchRepository.findWithPick({ competitionId: TOURNAMENTS[code].competitionId!, ...where }, userId, limit);
        return found.flatMap((m) => footballMatch(m, now) ?? []);
    },
    async save(userId, matchId, { home, away }) {
        await predictionRepository.upsert(userId, matchId, home, away);
        return "saved";
    },
    async currentSeason(code) {
        const found = await prisma.competition.findUnique({ where: { id: TOURNAMENTS[code].competitionId! }, select: { activeSeason: true } });
        const season = found?.activeSeason;
        return season ? { season: season.id, endDate: season.endDate && day(season.endDate) } : null;
    },
    async seasonEnd(season) {
        const found = await prisma.season.findUnique({ where: { id: season }, select: { endDate: true } });
        return found?.endDate ? day(found.endDate) : null;
    },
    async seasonMatches(season) {
        const matches = await prisma.match.findMany({ where: { seasonId: season }, select: { status: true, utcDate: true } });
        return matches.map((m) => ({ status: m.status, day: day(m.utcDate) }));
    },
    sql(code, part) {
        const when = "all" in part ? Prisma.sql`true`
            : "season" in part ? Prisma.sql`n.season_id = ${part.season}::uuid`
            : Prisma.sql`n.utc_date >= ${part.from}::date AND n.utc_date < ${part.to}::date + 1`;
        return {
            matches: Prisma.sql`matches n`,
            where: Prisma.sql`n.competition_id = ${TOURNAMENTS[code].competitionId} AND ${when}`,
            predictions: Prisma.sql`user_predictions pr`,
            on: Prisma.sql`pr.match_id = n.id`,
            startsAt: Prisma.sql`n.utc_date`,
        };
    },
};
