import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

// Needs a migrated, disposable database, like betRepository.db.test.ts.
const url = process.env.TEST_DATABASE_URL;
if (url && !new URL(url).pathname.endsWith("_test")) throw new Error("TEST_DATABASE_URL must point to a *_test database");

describe.skipIf(!url)("rounds of a tournament", async () => {
    if (!url) return;
    process.env.DATABASE_URL = url;
    mock.module("next-intl/server", () => ({
        getLocale: async () => "en",
        getTranslations: async () => (key: string, values?: { md?: number; week?: number }) => [key, values?.md ?? values?.week].filter((x) => x !== undefined).join(" "),
    }));
    const db = new PrismaClient({ adapter: new PrismaPg(url) });
    const { getRoundPage } = await import("./tournamentRounds");

    const CL = 2001;
    const DAY = 24 * 3_600_000;
    const at = (days: number) => new Date(Date.now() + days * DAY);
    let me: string, season: string;
    const wipe = async () => {
        await db.user.deleteMany();
        await db.nhlGame.deleteMany();
        await db.nhlTeam.deleteMany();
        await db.match.deleteMany();
        await db.competition.deleteMany();
        await db.team.deleteMany();
    };
    const addMatch = (id: number, days: number, matchday: number | null, stage: string, seasonId = season) =>
        db.match.create({ data: { id, competitionId: CL, seasonId, homeTeamId: 1, awayTeamId: 2, utcDate: at(days), status: days < 0 ? "FINISHED" : "TIMED", matchday, stage, ...(days < 0 && { homeScoreFt: 2, awayScoreFt: 1 }) } });
    const addGame = (id: number, days: number, week: number) =>
        db.nhlGame.create({ data: { id, season: 20262027, gameType: 2, week, gameDate: at(days), startsAt: at(days), status: "TIMED", homeTeamId: 1, awayTeamId: 2, syncedAt: at(0) } });
    const open = async (code: "CL" | "NHL", asked?: string) => {
        const page = await getRoundPage(code, me, asked);
        return page && { rounds: page.rounds.map((r) => r.key), current: page.current.key, selected: page.selected.key, matches: page.matches.map((m) => m.id) };
    };

    beforeEach(async () => {
        await wipe();
        me = (await db.user.create({ data: { username: "me" } })).id;
        await db.competition.create({ data: { id: CL, code: "CL", name: "CL", type: "CUP", currentMatchday: 2 } });
        season = (await db.season.create({ data: { competitionId: CL, year: 2026 } })).id;
        await db.competition.update({ where: { id: CL }, data: { activeSeasonId: season } });
        await db.team.createMany({ data: [1, 2].map((id) => ({ id, name: `T${id}` })) });
        await db.nhlTeam.createMany({ data: [1, 2].map((id) => ({ id, name: `N${id}`, shortName: `N${id}`, abbrev: "N", logoUrl: "n.svg" })) });
    });
    afterAll(async () => {
        await wipe();
        await db.$disconnect();
    });

    test("a tournament without a schedule has no page", async () => {
        expect(await open("CL")).toBeNull();
        expect(await open("NHL")).toBeNull();
    });

    test("football opens on the current matchday, and on the asked matchday or stage of this season", async () => {
        const old = (await db.season.create({ data: { competitionId: CL, year: 2025 } })).id;
        await addMatch(1, -9, 1, "LEAGUE_STAGE");
        await addMatch(2, 3, 2, "LEAGUE_STAGE");
        await addMatch(3, 30, null, "FINAL");
        await addMatch(4, -300, null, "FINAL", old);
        const rounds = ["md:1", "md:2", "st:FINAL"];
        expect(await open("CL")).toEqual({ rounds, current: "md:2", selected: "md:2", matches: [2] });
        expect(await open("CL", "st:FINAL")).toEqual({ rounds, current: "md:2", selected: "st:FINAL", matches: [3] });
        expect(await open("CL", "md:99")).toMatchObject({ selected: "md:2" });
    });

    test("the NHL opens on the week that is played, and on the asked week", async () => {
        await addGame(1, -14, 1);
        await addGame(2, 7, 4);
        const rounds = ["wk:1", "wk:4"];
        expect(await open("NHL")).toEqual({ rounds, current: "wk:4", selected: "wk:4", matches: [2] });
        expect(await open("NHL", "wk:1")).toEqual({ rounds, current: "wk:4", selected: "wk:1", matches: [1] });
    });

    test("a match has the own pick only, and the form of its teams", async () => {
        const other = (await db.user.create({ data: { username: "other" } })).id;
        await addMatch(1, -9, 1, "LEAGUE_STAGE");
        await addMatch(2, 3, 2, "LEAGUE_STAGE");
        await db.userPrediction.createMany({ data: [{ userId: other, matchId: 2, homeScore: 5, awayScore: 5 }, { userId: me, matchId: 1, homeScore: 2, awayScore: 1 }] });
        const [next] = (await getRoundPage("CL", me))!.matches;
        expect([next.pick, next.home.form?.map((f) => f.result), next.away.form?.map((f) => f.result)]).toEqual([null, ["W"], ["L"]]);
        const [played] = (await getRoundPage("CL", me, "md:1"))!.matches;
        expect([played.pick, played.points]).toEqual([{ home: 2, away: 1 }, 3]);
    });
});
