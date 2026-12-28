import { describe, expect, test } from "bun:test";
import type { TournamentCode } from "@/app/server/modules/leagues/tournaments";
import { russianName } from "@/app/server/modules/matches/teamNames";
import { gamesPost, playerName, resultsPost, type PostGame, type ResultGame } from "./texts";

const MSK = "Europe/Moscow";
const team = (tla: string) => ({ tla, name: tla });
/** `at` is Moscow time. */
const game = (id: number, at: string, home: string, away: string, tournament: TournamentCode = "NHL"): PostGame => ({
    id, tournament, startsAt: new Date(`${at}:00+03:00`), home: team(home), away: team(away),
});
const finished = (g: PostGame, home: number, away: number, ...after: ResultGame["after"]): ResultGame => ({
    ...g, outcome: "finished", regulation: { home, away }, after,
});
const row = (place: number, name: string, points: number) => ({ userId: String(place), place, name, points, exact: 0 });

const bos = game(1, "2026-12-27T02:00", "BOS", "NYI");
const nyr = game(2, "2026-12-27T03:00", "NYR", "TBL");
const edm = game(3, "2026-12-27T05:00", "EDM", "CGY");
const results = [
    finished(bos, 3, 2),
    finished(nyr, 1, 1, { home: 2, away: 1, by: "OT" }),
    finished(edm, 3, 3, { home: 4, away: 3, by: "SO" }),
];
const table = [row(1, "@ivan", 42), row(2, "Мария К.", 39), row(3, "@petr", 37)];
const best = [row(1, "@ivan", 6), row(2, "Мария К.", 5), row(3, "@petr", 4)];
const post = (over: Partial<Parameters<typeof resultsPost>[0]> = {}) =>
    resultsPost({ games: results, timeZone: MSK, best, table, players: 214, ...over });

const SCORES = `🏒 <b>НХЛ · итоги 27 декабря</b>

Бостон – Айлендерс <b>3:2</b>
Рейнджерс – Тампа-Бэй <b>1:1</b> (2:1 ОТ)
Эдмонтон – Калгари <b>3:3</b> (4:3 Б)`;
const TABLE = `🏆 <b>Таблица</b>
1. @ivan 42
2. Мария К. 39
3. @petr 37`;

describe("channel posts", () => {
    test("games post", () => {
        expect(gamesPost([edm, bos, nyr], MSK)).toBe(`🏒 <b>НХЛ · игры 27 декабря</b>

02:00  Бостон – Айлендерс
03:00  Рейнджерс – Тампа-Бэй
05:00  Эдмонтон – Калгари

Время: Москва. Считаем счёт основного времени, без овертайма.`);
    });

    test("results post", () => {
        expect(post()).toBe(`${SCORES}

Лучшие: @ivan +6, Мария К. +5, @petr +4

${TABLE}

Играют: 214`);
    });

    test("an evening that goes past midnight is one night", () => {
        const evening = [nyr, game(4, "2026-12-26T23:00", "BOS", "NYI")];
        expect(gamesPost(evening, MSK)).toStartWith(`🏒 <b>НХЛ · ночь с 26 на 27 декабря</b>

23:00  Бостон – Айлендерс
03:00  Рейнджерс – Тампа-Бэй

Время:`);
        const newYear = [game(1, "2026-12-31T23:00", "BOS", "NYI"), game(2, "2027-01-01T03:00", "NYR", "TBL")];
        expect(gamesPost(newYear, MSK)).toContain("ночь с 31 декабря на 1 января</b>");
        expect(post({ games: [finished(game(4, "2026-12-26T23:00", "BOS", "NYI"), 1, 0), results[1]] })).toStartWith(`🏒 <b>НХЛ · итоги ночи с 26 на 27 декабря</b>

Бостон – Айлендерс <b>1:0</b>
Рейнджерс`);
    });

    test("other games on two dates are grouped", () => {
        // An afternoon game on the second day.
        const text = gamesPost([game(3, "2026-12-27T13:00", "NYR", "TBL"), game(4, "2026-12-26T23:00", "BOS", "NYI")], MSK);
        expect(text).toStartWith(`🏒 <b>НХЛ · игры 26–27 декабря</b>

26 декабря
23:00  Бостон – Айлендерс

27 декабря
13:00  Рейнджерс – Тампа-Бэй

Время:`);
        // The clock goes round: 02:00 and 03:00 of different days must not look like one night.
        const late = [game(1, "2026-12-31T02:00", "BOS", "NYI"), game(2, "2027-01-01T03:00", "NYR", "TBL")];
        expect(gamesPost(late, MSK)).toContain("игры 31 декабря – 1 января</b>");
        expect(post({ games: [finished(late[0], 1, 0), finished(late[1], 2, 1)] })).toContain("итоги 31 декабря – 1 января</b>");
    });

    test("moved, cancelled, still running", () => {
        const as = (g: PostGame, outcome: ResultGame["outcome"]): ResultGame => ({ ...g, outcome, regulation: null, after: [] });
        const text = post({ games: [as(bos, "moved"), as(nyr, "cancelled"), as(edm, "running")] });
        expect(text).toContain(`Бостон – Айлендерс · перенесён
Рейнджерс – Тампа-Бэй · отменён
Эдмонтон – Калгари · ещё не закончен`);
    });

    test("several tournaments: each has its own block, and its days", () => {
        const games = [
            game(-1, "2026-12-26T18:00", "Arsenal", "Chelsea", "PL"), game(-2, "2026-12-27T16:00", "Everton", "Fulham", "PL"), game(1, "2026-12-27T03:00", "BOS", "NYI"),
        ];
        expect(gamesPost(games, MSK)).toBe(`🎯 <b>Прогнозы · игры 26–27 декабря</b>

⚽ <b>АПЛ</b>
26 декабря
18:00  Arsenal – Chelsea

27 декабря
16:00  Everton – Fulham

🏒 <b>НХЛ</b>
27 декабря
03:00  Бостон – Айлендерс

Время: Москва. Считаем счёт основного времени.`);
        expect(post({ games: [finished(games[0], 1, 0), results[1]] })).toStartWith(`🎯 <b>Прогнозы · итоги ночи с 26 на 27 декабря</b>

⚽ <b>АПЛ</b>
Arsenal – Chelsea <b>1:0</b>

🏒 <b>НХЛ</b>
Рейнджерс – Тампа-Бэй <b>1:1</b> (2:1 ОТ)

Лучшие`);
    });

    test("extra time and penalties stand after the score that counts", () => {
        const cup = game(-3, "2026-12-27T20:00", "Arsenal", "Inter", "CL");
        expect(post({ games: [finished(cup, 1, 1, { home: 2, away: 2, by: "ET" }, { home: 4, away: 3, by: "PEN" })] }))
            .toStartWith("⚽ <b>Лига чемпионов · итоги 27 декабря</b>\n\nArsenal – Inter <b>1:1</b> (2:2 доп. время, 4:3 пен.)");
    });

    test("nobody predicted", () => {
        expect(post({ players: 0 })).toBe(SCORES);
    });

    test("nobody scored that night", () => {
        expect(post({ best: [] })).toBe(`${SCORES}\n\n${TABLE}\n\nИграют: 214`);
        expect(post({ best: [], table: [] })).toBe(`${SCORES}\n\nИграют: 214`);
    });

    test("a hostile name is escaped and cut", () => {
        expect(playerName({ first_name: "<b>x</b> & Co" })).toBe("<b>x</b> & Co");
        expect(playerName({ first_name: "\u202E\u0000", last_name: "" })).toBe("Игрок");
        expect(playerName({ first_name: "\u200B\u200D\uFEFF", last_name: "\u3164" })).toBe("Игрок");
        expect(playerName({ first_name: "я".repeat(300) })).toHaveLength(64);
        expect(playerName({ first_name: "a" + "😀".repeat(40) })).toBe("a" + "😀".repeat(31));
        expect(playerName({ first_name: " Мария \n\t \u0000 ", last_name: "К." })).toBe("Мария К.");
        expect(playerName({ username: "ivan", first_name: "Иван" })).toBe("@ivan");
        expect(post({ table: [row(1, "<b>x</b> & Co", 1)] })).toContain("1. &lt;b&gt;x&lt;/\u2060b&gt; &amp; Co 1");
    });

    test("a name does not become a link", () => {
        const text = post({ best: [], table: [row(1, "bad.com tg://x /start #ad @spam", 1), row(2, "@ivan_1", 0)] });
        expect(text).toContain("1. bad.\u2060com tg:\u2060//\u2060x /\u2060start #\u2060ad @\u2060spam 1\n2. @ivan_1 0");
        expect(post({ best: [], table: [row(1, "(#ad) ,/start -$TON", 1)] })).toContain("1. (#\u2060ad) ,/\u2060start -$\u2060TON 1");
        expect(playerName({ first_name: "@casino_channel" })).toBe("casino_channel");
        expect(playerName({ first_name: "\u200B\u2060@ @casino", last_name: "K" })).toBe("casino K");
        expect(playerName({ first_name: "@@", last_name: "@" })).toBe("Игрок");
    });

    test("16 games and 10 names of 64 characters stay under 4096 characters", () => {
        const games = Array.from({ length: 16 }, (_, i) =>
            finished(game(i, `2026-12-${i < 8 ? 26 : 27}T05:00`, "CBJ", "LAK"), 10, 10, { home: 11, away: 10, by: "SO" }));
        const rows = Array.from({ length: 10 }, (_, i) => row(i + 1, "a.".repeat(32), 9999));
        expect(post({ games, table: rows, best: rows.slice(0, 3), players: 5000 }).length).toBeLessThan(4096);
        expect(gamesPost(games, MSK).length).toBeLessThan(4096);
    });

    test("all 32 teams have a Russian name", () => {
        const abbrevs = ("ANA BOS BUF CGY CAR CHI COL CBJ DAL DET EDM FLA LAK MIN MTL NSH NJD NYI NYR OTT PHI PIT " +
            "SEA SJS STL TBL TOR UTA VAN VGK WSH WPG").split(" ");
        expect(abbrevs).toHaveLength(32);
        for (const abbrev of abbrevs) expect(russianName("hockey", { tla: abbrev, name: "?" })).toMatch(/^[А-ЯЁ]/);
        expect(russianName("hockey", { tla: "XXX", name: "Kraken" })).toBe("Kraken");
        expect(russianName("football", { tla: "BOS", name: "Boston" })).toBe("Boston"); // the codes of the sports overlap
    });
});
