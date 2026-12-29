import type { User } from "@prisma/client";
import type { Channel } from "@/app/server/db/repositories/channelLeagueRepository";
import { channelPostRepository } from "@/app/server/db/repositories/channelPostRepository";
import { channelTableRepository } from "@/app/server/db/repositories/channelTableRepository";
import { prizeRepository } from "@/app/server/db/repositories/prizeRepository";
import { userRepository } from "@/app/server/db/repositories/userRepository";
import { type PickInput, postedGames } from "@/app/server/modules/leagues/view";
import { fromWire, MATCHES, type PickResult, wireId } from "@/app/server/modules/matches";
import { leagueDay } from "@/app/server/services/leaguePrizes";
import type { TelegramUser } from "./initData";
import { playerName } from "./texts";

// What the mini app does. `account` is that of the Telegram player, null before the first save.

type League = Pick<Channel, "id" | "name" | "chatTitle" | "chatUsername" | "tournaments" | "rules">;

export async function openLeague(league: League, user: TelegramUser, account: User | null, now: Date = new Date()) {
    const joined = !!account && await channelTableRepository.isPlayer(league.id, account.id);
    if (joined) await channelTableRepository.rename(league.id, account.id, playerName(user));
    return {
        channel: { title: league.chatTitle ?? league.name, username: league.chatUsername },
        joined,
        rules: league.rules.points,
        prizes: await prizeRepository.hasPeriods(league.id, leagueDay(now, league.tournaments)) || await prizeRepository.hasAwards(league.id),
        games: await postedGames(league, account?.id ?? null, now),
    };
}

export async function savePicks(league: League, user: TelegramUser, account: User | null, picks: PickInput[], now?: Date):
    Promise<{ gameId: number; result: PickResult }[]> {
    const posted = await channelPostRepository.postedAmong(league, picks.map((p) => p.gameId), now ?? new Date());
    const open = new Map(posted.map((m) => [wireId(m), m.open]));
    const checked = picks.map((pick) => {
        const result: PickResult | null = !open.has(pick.gameId) ? "unknown" : open.get(pick.gameId) ? null : "closed";
        return { ...pick, result };
    });
    // Nothing to save: a request like that must not make an account or a player.
    if (checked.every((p) => p.result)) return checked.map((p) => ({ gameId: p.gameId, result: p.result! }));

    // A neutral seed: no Telegram name may appear on the site.
    const { id } = account ?? await userRepository.createWithTelegram(String(user.id), "tg");
    const results: { gameId: number; result: PickResult }[] = [];
    try {
        for (const { gameId, home, away, result } of checked) {
            const match = fromWire(gameId);
            results.push({ gameId, result: result ?? await MATCHES[match.sport].save(id, match.id, { home, away }, now) });
        }
    } finally {
        // Also after a failure: a saved pick must count in the table.
        if (results.some((r) => r.result === "saved")) await channelTableRepository.join(league.id, id, playerName(user));
    }
    return results;
}
