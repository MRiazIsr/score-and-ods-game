import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

// Needs a migrated, disposable database, like betRepository.db.test.ts.
const url = process.env.TEST_DATABASE_URL;
if (url && !new URL(url).pathname.endsWith("_test")) throw new Error("TEST_DATABASE_URL must point to a *_test database");

describe.skipIf(!url)("privateLeagueRepository", async () => {
    if (!url) return;
    process.env.DATABASE_URL = url;
    const db = new PrismaClient({ adapter: new PrismaPg(url) });
    const { privateLeagueRepository: leagues, MAX_LEAGUES_PER_PLAYER, MAX_MEMBERS, STRIKES } = await import("./privateLeagueRepository");
    const { CompetitionsService } = await import("@/app/server/services/auth/CompetitionsService");

    const PL = 2021;
    let owner: string, friend: string, stranger: string, league: string;
    const wipe = async () => {
        await db.user.deleteMany();
        await db.match.deleteMany();
        await db.competition.deleteMany();
        await db.team.deleteMany();
    };
    const addUser = async (username: string) => (await db.user.create({ data: { username, usernameChosenAt: new Date() } })).id;
    const code = async (id = league) => (await db.privateLeague.findUniqueOrThrow({ where: { id } })).inviteCode;
    const members = async (id = league) => (await leagues.findForMember(id, owner))?.members.map((m) => m.userId);

    beforeEach(async () => {
        await wipe();
        await db.competition.create({ data: { id: PL, code: "PL", name: "PL", type: "LEAGUE" } });
        [owner, friend, stranger] = [await addUser("owner"), await addUser("friend"), await addUser("stranger")];
        league = (await leagues.create(owner, "Friday", ["PL"]))!.id;
    });
    afterAll(async () => {
        await wipe();
        await db.$disconnect();
    });

    test("the owner is the first member, and a friend joins once with the link", async () => {
        expect(await members()).toEqual([owner]);
        const invite = await code();
        expect(await Promise.all([leagues.join(invite, friend), leagues.join(invite, friend)])).toEqual([
            { ok: true, leagueId: league },
            { ok: true, leagueId: league },
        ]);
        expect(await members()).toEqual([owner, friend]);
        expect((await leagues.findAllForMember(friend)).map((l) => l._count.members)).toEqual([2]);
        expect(await leagues.join("nosuchcode", stranger)).toEqual({ ok: false, reason: "notFound" });
    });

    test("strangers do not see the league", async () => {
        expect(await leagues.findForMember(league, stranger)).toBeNull();
        expect(await leagues.isMember(league, stranger)).toBe(false);
        expect(await leagues.findAllForMember(stranger)).toEqual([]);
    });

    test("a league is private until its owner opens it, and then anybody joins without the link", async () => {
        const listed = async (id: string) => (await leagues.findPublic(id)).map((l) => l.id);
        expect(await listed(stranger)).toEqual([]);
        expect(await leagues.joinPublic(league, stranger)).toEqual({ ok: false, reason: "notFound" });
        expect(await leagues.setPublic(league, stranger, true)).toBe(false);
        expect(await leagues.setPublic(league, owner, true)).toBe(true);
        expect([await listed(stranger), await listed(owner)]).toEqual([[league], []]);
        expect(await leagues.findForMember(league, stranger)).toBeNull(); // the table is still for members only
        expect(await leagues.joinPublic(league, stranger)).toEqual({ ok: true, leagueId: league });
        expect(await listed(stranger)).toEqual([]);

        expect(await leagues.setPublic(league, owner, false)).toBe(true);
        expect(await listed(friend)).toEqual([]);
        expect(await leagues.joinPublic(league, friend)).toEqual({ ok: false, reason: "notFound" });
        expect(await members()).toEqual([owner, stranger]);
    });

    test("a league can be public from the start, but is not listed with a banned owner", async () => {
        const open = (await leagues.create(owner, "Open", ["PL"], true))!.id;
        expect((await leagues.findPublic(friend)).map((l) => l.id)).toEqual([open]);
        await db.user.update({ where: { id: owner }, data: { isBanned: true } });
        expect(await leagues.findPublic(friend)).toEqual([]);
    });

    test("only the owner manages the league", async () => {
        await leagues.join(await code(), friend);
        expect(await leagues.delete(league, friend)).toBeNull();
        expect(await leagues.replaceInvite(league, friend)).toBe(false);
        expect(await leagues.removeMember(league, friend, owner)).toBe(false);
        expect(await leagues.removeMember(league, owner, owner)).toBe(false);
        expect(await leagues.leave(league, owner)).toBe(false);
        expect(await members()).toEqual([owner, friend]);
        expect(await leagues.leave(league, friend)).toBe(true);
        expect(await leagues.delete(league, owner)).toEqual([]);
        expect(await db.privateLeagueMember.count()).toBe(0);
    });

    test("a league has several tournaments, and only the owner changes them", async () => {
        const codes = async () => (await leagues.findForMember(league, owner))?.tournaments.map((x) => x.code).sort();
        await leagues.join(await code(), friend);
        expect(await codes()).toEqual(["PL"]);
        expect(await leagues.setTournaments(league, friend, ["NHL"])).toBe(false);
        expect(await leagues.setTournaments(league, owner, [])).toBe(false);
        expect(await codes()).toEqual(["PL"]);
        expect(await leagues.setTournaments(league, owner, ["PL", "NHL"])).toBe(true);
        expect(await codes()).toEqual(["NHL", "PL"]);
        expect(await leagues.setTournaments(league, owner, ["CL"])).toBe(true);
        expect(await codes()).toEqual(["CL"]);
        expect((await leagues.findAllForMember(friend))[0].tournaments.map((x) => x.code)).toEqual(["CL"]);
    });

    test("only the owner sets pictures, and the replaced ones come back to be removed", async () => {
        await leagues.join(await code(), friend);
        expect([await leagues.isOwner(league, owner), await leagues.isOwner(league, friend)]).toEqual([true, false]);
        expect(await leagues.setPicture(league, friend, "avatar", "x.webp")).toBeNull();
        expect(await leagues.setPicture(league, owner, "avatar", "a1.webp")).toEqual({ replaced: null });
        expect(await leagues.setPicture(league, owner, "banner", "b1.webp")).toEqual({ replaced: null });
        expect(await leagues.setPicture(league, owner, "avatar", "a2.webp")).toEqual({ replaced: "a1.webp" });
        const seen = (await leagues.findAllForMember(friend))[0];
        expect([seen.avatarKey, seen.bannerKey]).toEqual(["a2.webp", "b1.webp"]);
        expect(await leagues.setPicture(league, owner, "avatar", null)).toEqual({ replaced: "a2.webp" });
        expect(await leagues.delete(league, owner)).toEqual(["b1.webp"]);
    });

    test("only the owner renames the league", async () => {
        const name = async () => (await leagues.findForMember(league, owner))!.name;
        await leagues.join(await code(), friend);
        expect(await leagues.rename(league, friend, "Mine now")).toBe(false);
        expect(await name()).toBe("Friday");
        expect(await leagues.rename(league, owner, "Saturday")).toBe(true);
        expect(await name()).toBe("Saturday");
    });

    test("of two uploads at once one is replaced, none is forgotten", async () => {
        const results = await Promise.all(["1.webp", "2.webp", "3.webp"].map((key) => leagues.setPicture(league, owner, "avatar", key)));
        const left = (await leagues.findForMember(league, owner))!.avatarKey;
        expect([...results.map((r) => r!.replaced), left].sort()).toEqual(["1.webp", "2.webp", "3.webp", null]);
    });

    test("the previous release can still read a new league", async () => {
        const id = (await leagues.create(owner, "Hockey", ["NHL"]))!.id;
        expect((await db.privateLeague.findUniqueOrThrow({ where: { id } })).competitionId).toBe(PL); // it needs some competition
    });

    test("a removed player cannot come back with the old link", async () => {
        const old = await code();
        await leagues.join(old, friend);
        expect(await leagues.removeMember(league, owner, friend)).toBe(true);
        expect(await members()).toEqual([owner]);
        expect(await leagues.join(old, friend)).toEqual({ ok: false, reason: "notFound" });
    });

    describe("bans", () => {
        const OUT = { ok: false, reason: "banned" } as const;
        const isBanned = async (id = friend) => (await db.user.findUniqueOrThrow({ where: { id } })).isBanned;
        /** Another person bans the friend, in a league of their own. */
        const strike = async (name: string) => {
            const by = await addUser(name);
            const id = (await leagues.create(by, name, ["PL"], true))!.id;
            await leagues.joinPublic(id, friend);
            return { by, id };
        };
        const strikes = async (count: number) => {
            for (let i = 0; i < count; i++) {
                const { by, id } = await strike(`by${i}`);
                expect(await leagues.ban(id, by, friend)).toBe(true);
            }
        };

        beforeEach(async () => {
            await leagues.join(await code(), friend);
        });

        test("a banned player is out and cannot come back by any link or button", async () => {
            const old = await code();
            expect(await leagues.ban(league, owner, friend)).toBe(true);
            expect(await members()).toEqual([owner]);
            expect(await leagues.join(old, friend)).toEqual(OUT);
            await leagues.replaceInvite(league, owner);
            expect(await leagues.join(await code(), friend)).toEqual(OUT);
            await leagues.setPublic(league, owner, true);
            expect(await leagues.joinPublic(league, friend)).toEqual(OUT);
            expect(await leagues.findPublic(friend)).toEqual([]);
            expect((await leagues.findPublic(stranger)).map((l) => l.id)).toEqual([league]);
            expect(await members()).toEqual([owner]);
        });

        test("only the owner bans, only a member, and never the owner", async () => {
            expect(await leagues.ban(league, friend, owner)).toBe(false);
            expect(await leagues.ban(league, stranger, friend)).toBe(false);
            expect(await leagues.ban(league, owner, owner)).toBe(false);
            expect(await leagues.ban(league, owner, stranger)).toBe(false);
            expect(await members()).toEqual([owner, friend]);
            expect(await Promise.all([leagues.ban(league, owner, friend), leagues.ban(league, owner, friend)]).then((r) => r.sort())).toEqual([false, true]);
            expect(await db.leagueBan.count()).toBe(1);
        });

        test("the owner sees the banned players and lifts a ban", async () => {
            await leagues.ban(league, owner, friend);
            expect(await leagues.bans(league, owner)).toEqual([{ userId: friend, name: "@friend" }]);
            expect(await leagues.bans(league, stranger)).toEqual([]);
            expect(await leagues.unban(league, stranger, friend)).toBe(false);
            expect(await leagues.join(await code(), friend)).toEqual(OUT);
            expect(await leagues.unban(league, owner, friend)).toBe(true);
            expect(await leagues.unban(league, owner, friend)).toBe(false);
            expect(await leagues.join(await code(), friend)).toEqual({ ok: true, leagueId: league });
            expect(await db.leagueBan.count()).toBe(0);
        });

        test("a player who joins during the ban ends up outside", async () => {
            const invite = await code();
            await Promise.all([leagues.ban(league, owner, friend), leagues.join(invite, friend)]);
            expect(await members()).toEqual([owner]);
        });

        test("the last strike blocks the account, also of two at once", async () => {
            await strikes(STRIKES - 2);
            expect(await isBanned()).toBe(false);
            const [a, b] = [await strike("a"), await strike("b")];
            expect(await Promise.all([leagues.ban(a.id, a.by, friend), leagues.ban(b.id, b.by, friend)])).toEqual([true, true]);
            expect(await isBanned()).toBe(true);
            expect(await isBanned(owner)).toBe(false);
        });

        test("one owner gives one strike, in however many leagues", async () => {
            await strikes(STRIKES - 2);
            await leagues.ban(league, owner, friend);
            const second = (await leagues.create(owner, "Second", ["PL"], true))!.id;
            await leagues.joinPublic(second, friend);
            expect(await leagues.ban(second, owner, friend)).toBe(true);
            expect(await isBanned()).toBe(false);
            // The strike stays with the other ban of the same owner.
            await leagues.unban(second, owner, friend);
            const last = await strike("last");
            await leagues.ban(last.id, last.by, friend);
            expect(await isBanned()).toBe(true);
        });

        test("a deleted league leaves its strike, a lifted ban does not", async () => {
            await strikes(STRIKES - 2);
            await leagues.ban(league, owner, friend);
            await leagues.unban(league, owner, friend);
            const kept = await strike("kept");
            await leagues.ban(kept.id, kept.by, friend);
            await leagues.delete(kept.id, kept.by);
            expect(await isBanned()).toBe(false);
            const last = await strike("last");
            await leagues.ban(last.id, last.by, friend);
            expect(await isBanned()).toBe(true);
        });

        test("strikes do not block an administrator, and block again after the site ban was lifted", async () => {
            await db.user.update({ where: { id: friend }, data: { isAdmin: true } });
            await strikes(STRIKES);
            expect(await isBanned()).toBe(false);
            await db.user.update({ where: { id: friend }, data: { isAdmin: false } });
            await leagues.ban(league, owner, friend);
            expect(await isBanned()).toBe(true);
        });

        test("two owners who ban each other at once do not block one another", async () => {
            const theirs = (await leagues.create(friend, "Theirs", ["PL"], true))!.id;
            await leagues.joinPublic(theirs, owner);
            expect(await Promise.all([leagues.ban(league, owner, friend), leagues.ban(theirs, friend, owner)])).toEqual([true, true]);
        });
    });

    test("the last place goes to one of two players", async () => {
        await db.user.createMany({ data: Array.from({ length: MAX_MEMBERS - 2 }, (_, i) => ({ username: `p${i}` })) });
        const extra = await db.user.findMany({ where: { username: { startsWith: "p" } } });
        await db.privateLeagueMember.createMany({ data: extra.map((u) => ({ leagueId: league, userId: u.id })) });
        const invite = await code();
        const results = await Promise.all([leagues.join(invite, friend), leagues.join(invite, stranger)]);
        expect(results.filter((r) => r.ok)).toHaveLength(1);
        expect(results.find((r) => !r.ok)).toEqual({ ok: false, reason: "full" });
    });

    test("a player can be in a limited number of leagues", async () => {
        const made = await Promise.all(Array.from({ length: MAX_LEAGUES_PER_PLAYER + 1 }, () => leagues.create(friend, "x", ["PL"])));
        expect(made.filter(Boolean)).toHaveLength(MAX_LEAGUES_PER_PLAYER);
        expect(await leagues.join(await code(), friend)).toEqual({ ok: false, reason: "tooMany" });
    });

    test("the table has the members only, with points from before they joined", async () => {
        const season = await db.season.create({ data: { competitionId: PL, year: 2026 } });
        await db.competition.update({ where: { id: PL }, data: { activeSeasonId: season.id } });
        await db.team.createMany({ data: [{ id: 1, name: "A" }, { id: 2, name: "B" }] });
        await db.match.create({
            data: { id: 1, competitionId: PL, seasonId: season.id, homeTeamId: 1, awayTeamId: 2, utcDate: new Date(), status: "FINISHED", homeScoreFt: 2, awayScoreFt: 1 },
        });
        await db.userPrediction.createMany({
            data: [friend, stranger].map((userId) => ({ userId, matchId: 1, homeScore: 2, awayScore: 1, pointsAwarded: 3 })),
        });
        await leagues.join(await code(), friend);
        const board = await new CompetitionsService().getScoreBoardData(PL, "season", await members());
        expect(board.entries.map((e) => [e.userId, e.points])).toEqual([[friend, 3], [owner, 0]]);
        expect((await new CompetitionsService().getScoreBoardData(PL, "season")).entries).toHaveLength(3);
    });

    test("only the owner changes the look, and the pictures it had are given back", async () => {
        const look = { background: "#0b1d33", accent: "#e4002b", button: null };
        const promo = { picture: null, url: null };
        expect(await leagues.setLook(league, friend, look)).toBeNull();
        expect(await leagues.face(league)).toEqual({ avatar: null, banner: null, look: null, promo });

        expect(await leagues.setLook(league, owner, look, { background: "a.webp", banner: "b.webp" })).toEqual({ replaced: [] });
        expect(await leagues.face(league)).toEqual({ avatar: null, banner: "b.webp", look: { ...look, picture: "a.webp" }, promo });

        // pictures that are not named stay
        expect(await leagues.setLook(league, owner, { ...look, button: "#ffffff" })).toEqual({ replaced: [] });
        expect((await leagues.face(league))?.look).toEqual({ ...look, button: "#ffffff", picture: "a.webp" });

        expect(await leagues.setLook(league, owner, look, { background: "c.webp" })).toEqual({ replaced: ["a.webp"] });
        // back to the usual look: the banner stays, the site uses it
        expect(await leagues.setLook(league, owner, null)).toEqual({ replaced: ["c.webp"] });
        expect(await leagues.face(league)).toEqual({ avatar: null, banner: "b.webp", look: null, promo });
    });

    test("only the owner sets the advertising banner", async () => {
        expect(await leagues.setPromoLink(league, friend, "https://example.com/")).toBe(false);
        expect(await leagues.setPicture(league, friend, "promo", "p.webp")).toBeNull();
        expect(await leagues.setPromoLink(league, owner, "https://example.com/")).toBe(true);
        expect(await leagues.setPicture(league, owner, "promo", "p.webp")).toEqual({ replaced: null });
        expect((await leagues.face(league))?.promo).toEqual({ picture: "p.webp", url: "https://example.com/" });
        expect(await leagues.setPicture(league, owner, "promo", null)).toEqual({ replaced: "p.webp" });
    });

    test("a deleted league gives back all its pictures", async () => {
        await leagues.setPicture(league, owner, "avatar", "a.webp");
        await leagues.setPicture(league, owner, "background", "c.webp");
        await leagues.setPicture(league, owner, "promo", "p.webp");
        expect(await leagues.delete(league, owner)).toEqual(["a.webp", "c.webp", "p.webp"]);
    });
});
