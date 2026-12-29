import type { User } from "@prisma/client";
import { NextResponse } from "next/server";
import { logError } from "@/app/lib/errors";
import { consumeRateLimit } from "@/app/lib/rateLimit";
import { type Channel, channelLeagueRepository } from "@/app/server/db/repositories/channelLeagueRepository";
import { privateLeagueRepository } from "@/app/server/db/repositories/privateLeagueRepository";
import { userRepository } from "@/app/server/db/repositories/userRepository";
import { telegramConfig } from "@/app/server/modules/telegram/config";
import { type TelegramUser, verifyInitData } from "@/app/server/modules/telegram/initData";

const LIMIT_PER_MINUTE = 60;

export const json = (body: object, status = 200, headers?: Record<string, string>) =>
    NextResponse.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });

const refuse = (status: number, error: string, headers?: Record<string, string>) => json({ error }, status, headers);

export interface Player { league: Channel; user: TelegramUser; account: User | null }

/** The checks all routes of the mini app share. The signature comes first: nothing is looked up for strangers. */
export async function asPlayer(
    request: Request,
    params: Promise<{ code: string }>,
    run: (player: Player) => Promise<NextResponse>,
): Promise<NextResponse> {
    try {
        const config = telegramConfig();
        if (!config) return refuse(404, "notFound");

        const header = request.headers.get("authorization") ?? "";
        const signed = verifyInitData(header.startsWith("tma ") ? header.slice(4) : "", config.token);
        if (!signed.ok) return refuse(401, signed.reason);

        const rate = consumeRateLimit(`tg:${signed.user.id}`, LIMIT_PER_MINUTE, 60_000);
        if (!rate.allowed) return refuse(429, "tooMany", { "Retry-After": String(rate.retryAfterSeconds) });

        const { code } = await params;
        const league = /^[a-z0-9]{10}$/.test(code) ? await channelLeagueRepository.findByCode(code) : null;
        if (!league) return refuse(404, "notFound");

        const account = await userRepository.findByTelegramId(String(signed.user.id));
        if (account && (account.isBanned || account.isDeleted || (await privateLeagueRepository.isBanned(league.id, account.id)))) return refuse(403, "blocked");

        return await run({ league, user: signed.user, account });
    } catch (err) {
        logError("miniApp", err);
        return refuse(500, "failed");
    }
}
