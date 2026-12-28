import { timingSafeEqual } from "crypto";
import { logError } from "@/app/lib/errors";
import { handleUpdate } from "@/app/server/modules/telegram/bot";
import { createBotApi } from "@/app/server/modules/telegram/botApi";
import { telegramConfig } from "@/app/server/modules/telegram/config";

const empty = (status: number) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });

function sameSecret(given: string, secret: string): boolean {
    const [a, b] = [Buffer.from(given), Buffer.from(secret)];
    return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request): Promise<Response> {
    const config = telegramConfig();
    if (!config) return empty(404);
    if (!sameSecret(request.headers.get("x-telegram-bot-api-secret-token") ?? "", config.webhookSecret)) return empty(401);

    // Not logged: the parser's message quotes the body.
    const update = await request.json().catch(() => null);
    try {
        await handleUpdate(update, createBotApi(config.token), config.username);
    } catch (e) {
        // Only the kind of error: a message of the database can quote the update.
        const { code, name } = (e ?? {}) as { code?: string; name?: string };
        const id = (update as { update_id?: unknown } | null)?.update_id;
        logError("telegram.webhook", code ?? name ?? "unknown", { update_id: typeof id === "number" ? id : undefined });
    }
    // Always 200, or Telegram repeats the update.
    return empty(200);
}
