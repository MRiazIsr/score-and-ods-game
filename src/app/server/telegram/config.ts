import { getOptionalEnv } from "@/app/lib/helpers/envHeplper";

/** Null unless all four variables are set: the feature is off then. */
export function telegramConfig(): { token: string; username: string; app: string; webhookSecret: string } | null {
    const token = getOptionalEnv("TELEGRAM_BOT_TOKEN");
    const username = getOptionalEnv("TELEGRAM_BOT_USERNAME");
    const app = getOptionalEnv("TELEGRAM_APP_NAME");
    const webhookSecret = getOptionalEnv("TELEGRAM_WEBHOOK_SECRET");
    return token && username && app && webhookSecret ? { token, username, app, webhookSecret } : null;
}

export function leagueLink({ username, app }: { username: string; app: string }, code: string): string {
    return `https://t.me/${username}/${app}?startapp=${code}`;
}
