import { Prisma } from "@prisma/client";
import type { FeedPrefs, FeedTeam } from "@/app/server/modules/feed/types";
import { TOURNAMENT_CODES, TOURNAMENTS, tournamentCodes, type Sport, type TournamentCode } from "@/app/server/modules/leagues/tournaments";
import { prisma } from "../client";
import { nhlRepository } from "./nhlRepository";

const TEAM_COLUMN: Record<Sport, Prisma.Sql> = {
    football: Prisma.sql`"favorite_team_ids"`,
    hockey: Prisma.sql`"favorite_nhl_team_ids"`,
};

/** One statement, so two quick taps do not overwrite each other. */
async function setInArray(userId: string, column: Prisma.Sql, value: Prisma.Sql, present: boolean): Promise<void> {
    const without = Prisma.sql`array_remove(${column}, ${value})`;
    await prisma.$executeRaw`
        UPDATE "users" SET ${column} = ${present ? Prisma.sql`array_append(${without}, ${value})` : without}
        WHERE "id" = ${userId}::uuid`;
}

export const feedRepository = {
    async getPrefs(userId: string): Promise<FeedPrefs> {
        const user = await prisma.user.findUnique({
            where: { id: userId },
            select: { hiddenTournaments: true, favoriteTeamIds: true, favoriteNhlTeamIds: true },
        });
        return {
            hidden: tournamentCodes(user?.hiddenTournaments ?? []),
            teams: { football: user?.favoriteTeamIds ?? [], hockey: user?.favoriteNhlTeamIds ?? [] },
        };
    },

    async showTournament(userId: string, code: TournamentCode, shown: boolean): Promise<void> {
        await setInArray(userId, Prisma.sql`"hidden_tournaments"`, Prisma.sql`${code}::text`, !shown);
    },

    /** False when there is no such team. */
    async setFavorite(userId: string, sport: Sport, teamId: number, favorite: boolean): Promise<boolean> {
        const where = { id: teamId };
        const known = sport === "hockey" ? await prisma.nhlTeam.count({ where }) : await prisma.team.count({ where });
        if (!known) return false;
        await setInArray(userId, TEAM_COLUMN[sport], Prisma.sql`${teamId}::int`, favorite);
        return true;
    },

    /** Teams of the current seasons by tournament and name. A football team is listed once, under the first of its tournaments. */
    async teams(): Promise<FeedTeam[]> {
        const listed = new Set<number>();
        const lists = await Promise.all(
            TOURNAMENT_CODES.map(async (code) => {
                const { competitionId } = TOURNAMENTS[code];
                if (competitionId === null) {
                    const inSeason = { some: { season: (await nhlRepository.currentSeason()) ?? 0 } };
                    const teams = await prisma.nhlTeam.findMany({ where: { OR: [{ homeGames: inSeason }, { awayGames: inSeason }] } });
                    return teams.map((t): FeedTeam => ({ id: t.id, sport: "hockey", tournament: code, name: t.name, fullName: t.name, crest: t.logoUrl }));
                }
                const inSeason = { some: { competitionId, season: { activeFor: { some: {} } } } };
                const teams = await prisma.team.findMany({ where: { OR: [{ homeMatches: inSeason }, { awayMatches: inSeason }] } });
                return teams.map((t): FeedTeam => ({ id: t.id, sport: "football", tournament: code, name: t.shortName || t.name, fullName: t.name, crest: t.crestUrl ?? "" }));
            }),
        );
        return lists.flatMap((list) => list.sort((a, b) => a.name.localeCompare(b.name, "en"))).filter((t) => {
            if (t.sport === "hockey") return true;
            if (listed.has(t.id)) return false;
            listed.add(t.id);
            return true;
        });
    },
};
