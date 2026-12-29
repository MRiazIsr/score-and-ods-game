import type { runDuePosts } from "@/app/server/modules/telegram/posting";
import { type BotAdmin, type BotApi, createBotApi } from "@/app/server/modules/telegram/botApi";
import { telegramConfig } from "@/app/server/modules/telegram/config";

interface Deps {
    runDuePosts: typeof runDuePosts;
    createBot: (token: string) => BotApi & BotAdmin;
}

/** One run of the script. Returns the exit code. */
export async function run(args: string[], deps: Pick<Deps, "runDuePosts"> & Partial<Deps>): Promise<number> {
    const config = telegramConfig();
    if (!config) {
        console.log("[channels] off");
        return 0;
    }
    try {
        const bot = (deps.createBot ?? createBotApi)(config.token);
        const [mode, ...rest] = args;
        if (mode === undefined) {
            const { sent, refused, unknown, failed } = await deps.runDuePosts(bot);
            // Silent when nothing was due: this runs 288 times a day.
            if (sent + refused + unknown + failed > 0) {
                console.log(`[channels] sent ${sent}, refused ${refused}, unknown ${unknown}, failed ${failed}`);
            }
            if (failed > 0) return 1;
        } else if (mode === "--set-webhook" && !rest.length) {
            const origin = process.env.APP_ORIGIN ?? "";
            if (!origin.startsWith("https://")) throw new Error("APP_ORIGIN must be set to an https address");
            await bot.setWebhook(new URL("/api/telegram/webhook", origin).href, config.webhookSecret);
            const info = await bot.webhookInfo();
            for (const key of ["url", "pending_update_count", "last_error_message", "allowed_updates"]) {
                console.log(`${key}: ${info[key] ?? "-"}`);
            }
        } else if (mode === "--check" && !rest.length) {
            const username = await bot.username();
            // Telegram usernames do not depend on case.
            const same = username.toLowerCase() === config.username.toLowerCase();
            console.log(`bot: @${username}, equals TELEGRAM_BOT_USERNAME: ${same ? "yes" : "no"}`);
        } else {
            // A mistyped flag must not send posts.
            throw new Error(`unknown arguments: ${args.join(" ")}`);
        }
        return 0;
    } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        console.error(`[channels] failed: ${message.replace(/\s+/g, " ").trim()}`);
        return 1;
    }
}
