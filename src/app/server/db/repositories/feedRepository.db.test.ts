import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

// Needs a migrated, disposable database, like betRepository.db.test.ts.
const url = process.env.TEST_DATABASE_URL;
if (url && !new URL(url).pathname.endsWith("_test")) throw new Error("TEST_DATABASE_URL must point to a *_test database");

describe.skipIf(!url)("feedRepository", async () => {
    if (!url) return;
    process.env.DATABASE_URL = url;
    const db = new PrismaClient({ adapter: new PrismaPg(url) });
    const { feedRepository: feed } = await import("./feedRepository");

    const PL = 2021;
    const CL = 2001;
    const NOW = new Date("2026-12-26T12:00:00Z");
    let user: string;
    const wipe = async () => {
        await db.user.deleteMany();
        await db.nhlGame.deleteMany();
        await db.nhlTeam.deleteMany();
        await db.match.deleteMany();
        await db.competition.deleteMany();
        await db.team.deleteMany();
    };
    const addMatch = (id: number, competitionId: number, seasonId: string, homeTeamId: number, awayTeamId: number) =>
        db.match.create({ data: { id, competitionId, seasonId, homeTeamId, awayTeamId, utcDate: NOW, status: "TIMED" } });

    beforeEach(async () => {
        await wipe();
        user = (await db.user.create({ data: { username: "u1" } })).id;
        await db.team.createMany({
            data: [
                { id: 1, name: "AFC Chelsea", shortName: "Chelsea", crestUrl: "c.svg" },
                { id: 2, name: "Arsenal FC" },
                { id: 3, name: "Bayern" },
                { id: 4, name: "Relegated" },
            ],
        });
        for (const [id, code] of [[PL, "PL"], [CL, "CL"]] as const) {
            await db.competition.create({ data: { id, code, name: code, type: "LEAGUE" } });
            const season = await db.season.create({ data: { competitionId: id, year: 2026 } });
            await db.competition.update({ where: { id }, data: { activeSeasonId: season.id } });
            await addMatch(id, id, season.id, 2, id === PL ? 1 : 3);
        }
        const old = await db.season.create({ data: { competitionId: PL, year: 2025 } });
        await addMatch(9, PL, old.id, 4, 1);
        await db.nhlTeam.createMany({ data: [{ id: 1, name: "Boston Bruins", shortName: "Bruins", abbrev: "BOS", logoUrl: "b.svg" }, { id: 6, name: "Anaheim Ducks", shortName: "Ducks", abbrev: "ANA", logoUrl: "a.svg" }] });
        await db.nhlGame.create({
            data: { id: 1, season: 20262027, gameType: 2, week: 1, gameDate: NOW, startsAt: NOW, status: "TIMED", homeTeamId: 1, awayTeamId: 6, syncedAt: NOW },
        });
    });
    afterAll(async () => {
        await wipe();
        await db.$disconnect();
    });

    test("a new player sees every tournament and has no favourite teams", async () => {
        expect(await feed.getPrefs(user)).toEqual({ hidden: [], teams: { football: [], hockey: [] } });
    });

    test("a tournament is hidden once and shown again", async () => {
        await feed.showTournament(user, "NHL", false);
        await feed.showTournament(user, "NHL", false);
        expect((await feed.getPrefs(user)).hidden).toEqual(["NHL"]);
        await feed.showTournament(user, "NHL", true);
        expect((await feed.getPrefs(user)).hidden).toEqual([]);
    });

    test("teams of the two sports do not mix, although their ids are equal", async () => {
        expect(await feed.setFavorite(user, "hockey", 1, true)).toBe(true);
        expect(await feed.setFavorite(user, "hockey", 1, true)).toBe(true);
        expect((await feed.getPrefs(user)).teams).toEqual({ football: [], hockey: [1] });
        await feed.setFavorite(user, "football", 1, true);
        await feed.setFavorite(user, "hockey", 1, false);
        expect((await feed.getPrefs(user)).teams).toEqual({ football: [1], hockey: [] });
    });

    test("an unknown team is refused", async () => {
        expect(await feed.setFavorite(user, "hockey", 2, true)).toBe(false);
        expect(await feed.setFavorite(user, "football", 6, true)).toBe(false);
        expect((await feed.getPrefs(user)).teams).toEqual({ football: [], hockey: [] });
    });

    test("quick taps do not overwrite each other", async () => {
        await Promise.all([
            feed.showTournament(user, "PL", false),
            feed.showTournament(user, "NHL", false),
            ...[1, 2, 3].map((id) => feed.setFavorite(user, "football", id, true)),
        ]);
        const { hidden, teams } = await feed.getPrefs(user);
        expect([...hidden].sort()).toEqual(["NHL", "PL"]);
        expect([...teams.football].sort()).toEqual([1, 2, 3]);
    });

    test("teams of the current seasons by name, each once", async () => {
        expect(await feed.teams()).toEqual([
            { id: 2, sport: "football", tournament: "PL", name: "Arsenal FC", fullName: "Arsenal FC", crest: "" },
            { id: 1, sport: "football", tournament: "PL", name: "Chelsea", fullName: "AFC Chelsea", crest: "c.svg" },
            { id: 3, sport: "football", tournament: "CL", name: "Bayern", fullName: "Bayern", crest: "" },
            { id: 6, sport: "hockey", tournament: "NHL", name: "Anaheim Ducks", fullName: "Anaheim Ducks", crest: "a.svg" },
            { id: 1, sport: "hockey", tournament: "NHL", name: "Boston Bruins", fullName: "Boston Bruins", crest: "b.svg" },
        ]);
    });
});
