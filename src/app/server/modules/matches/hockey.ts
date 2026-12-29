import { Prisma } from "@prisma/client";
import { prisma } from "@/app/server/db/client";
import { nhlRepository } from "@/app/server/db/repositories/nhlRepository";
import { hockeyMatch } from "@/app/server/services/matchView";
import type { MatchSource } from "./types";

/** The NHL is the only tournament in its tables, so the code is not needed. */
export const hockey: MatchSource = {
    async find(_code, which, userId, now, limit) {
        const where = "ids" in which ? { id: { in: which.ids } } : { startsAt: { gte: which.since, lte: which.until } };
        return (await nhlRepository.findWithPick(where, userId, limit)).map((g) => hockeyMatch(g, now));
    },
    save: (userId, matchId, { home, away }, now) => nhlRepository.savePrediction(userId, matchId, home, away, now),
    async currentSeason() {
        const season = await nhlRepository.currentSeason();
        return season === null ? null : { season: String(season) };
    },
    seasonEnd: async () => undefined,
    async seasonMatches(season) {
        const games = await prisma.nhlGame.findMany({ where: { season: Number(season) }, select: { status: true, gameDate: true } });
        return games.map((g) => ({ status: g.status, day: g.gameDate.toISOString().slice(0, 10) }));
    },
    sql(_code, part) {
        return {
            matches: Prisma.sql`nhl_games n`,
            where: "all" in part ? Prisma.sql`true`
                : "season" in part ? Prisma.sql`n.season = ${Number(part.season)}`
                : Prisma.sql`n.game_date BETWEEN ${part.from}::date AND ${part.to}::date`,
            predictions: Prisma.sql`nhl_predictions pr`,
            on: Prisma.sql`pr.game_id = n.id`,
            startsAt: Prisma.sql`n.starts_at`,
        };
    },
};
