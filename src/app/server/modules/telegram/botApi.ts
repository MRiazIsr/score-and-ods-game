import { logError } from "@/app/lib/errors";

/** `username` is null for a private channel. */
export interface ChatName { title: string; username: string | null }

/** `chat`: how the channel is called now, when the answer says so. */
export type SendResult = { kind: "sent"; messageId: number; chat?: ChatName } | { kind: "refused"; gone: boolean; description: string } | { kind: "unknown" };

export interface BotApi {
    sendPost(chatId: number, html: string, button: { text: string; url: string }): Promise<SendResult>;
    /** An answer in the private chat. Failures are logged, not thrown. */
    reply(chatId: number, text: string, keyboard?: unknown): Promise<void>;
    /**
     * Whether this account may post in the channel: its creator, or an administrator with can_post_messages.
     * "unknown" when Telegram gave no clear answer.
     */
    canPost(chatId: number, userId: number): Promise<"yes" | "no" | "unknown">;
    /** The part of the token before ":". */
    botId: number;
}

/** The calls about the bot itself, for the script. They throw the reason, which never holds the token. */
export interface BotAdmin {
    setWebhook(url: string, secret: string): Promise<void>;
    webhookInfo(): Promise<Record<string, unknown>>;
    username(): Promise<string>;
}

/** Status 0: no answer, and the description is the code of the failure. `unsent`: nothing left this machine. */
interface Answer { status: number; result?: Record<string, unknown>; description: string; unsent?: boolean }

const TIMEOUT_MS = 15_000;
/** The first packet to Telegram is often lost, and Node waits only 250 ms for a connection. */
const CONNECT_ATTEMPTS = 4;
/** After a slow failure there is no new attempt: the caller waits. */
const RETRY_WITHIN_MS = 5_000;
/** The connection was never opened, so nothing was sent. */
const NOT_CONNECTED = ["ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "EHOSTUNREACH", "ENETUNREACH", "UND_ERR_CONNECT_TIMEOUT"];

/** Only the code or the name: the error itself can hold the URL, and with it the token. */
function failureCode(e: unknown): string {
    const error = e as { name?: string; code?: unknown; cause?: { code?: unknown } } | null;
    // Node has the code in the cause, Bun in the error. A timeout has only a number there.
    return [error?.cause?.code, error?.code, error?.name].find((c) => typeof c === "string") as string | undefined ?? "no answer";
}

function neverConnected(e: unknown): boolean {
    if (NOT_CONNECTED.includes(failureCode(e))) return true;
    // Node tries every address of the host, and the code is only that of the first attempt.
    const cause = (e as Error | null)?.cause;
    return cause instanceof AggregateError && cause.errors.length > 0 && cause.errors.every((attempt) => attempt?.syscall === "connect");
}

function chatName(chat: unknown): ChatName | undefined {
    const { title, username } = (chat ?? {}) as Record<string, unknown>;
    return typeof title === "string" ? { title, username: typeof username === "string" ? username : null } : undefined;
}

export function createBotApi(token: string, fetcher: typeof fetch = fetch): BotApi & BotAdmin {
    const callOnce = async (method: string, params: object): Promise<Answer> => {
        try {
            const res = await fetcher(`https://api.telegram.org/bot${token}/${method}`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(params),
                signal: AbortSignal.timeout(TIMEOUT_MS),
            });
            const body = await res.json().catch(() => null);
            // Telegram says only "Unauthorized" or "Not Found".
            if (res.status === 401 || res.status === 404) {
                return { status: res.status, description: `the bot token is not accepted (HTTP ${res.status})` };
            }
            return { status: res.status, result: body?.result, description: body?.description ?? `HTTP ${res.status}` };
        } catch (e) {
            return { status: 0, description: failureCode(e), unsent: neverConnected(e) };
        }
    };

    /** Repeats only a call that never left this machine, so nothing is sent twice. */
    const call = async (method: string, params: object): Promise<Answer> => {
        const start = Date.now();
        let answer = await callOnce(method, params);
        for (let i = 1; i < CONNECT_ATTEMPTS && answer.unsent && Date.now() - start < RETRY_WITHIN_MS; i++) {
            answer = await callOnce(method, params);
        }
        return answer;
    };

    const demand = async (method: string, params: object = {}) => {
        const { status, result, description } = await call(method, params);
        if (status !== 200 || !result) throw new Error(description);
        return result;
    };

    return {
        async setWebhook(url, secret) {
            await demand("setWebhook", { url, secret_token: secret, allowed_updates: ["message", "my_chat_member"] });
        },

        webhookInfo: () => demand("getWebhookInfo"),

        async username() {
            const { username } = await demand("getMe");
            if (typeof username !== "string") throw new Error("HTTP 200");
            return username;
        },

        botId: Number(token.split(":")[0]),

        async sendPost(chatId, html, button) {
            const { status, result, description, unsent } = await call("sendMessage", {
                chat_id: chatId, text: html, parse_mode: "HTML", link_preview_options: { is_disabled: true },
                reply_markup: { inline_keyboard: [[button]] },
            });
            if (status === 200 && typeof result?.message_id === "number") {
                return { kind: "sent", messageId: result.message_id, chat: chatName(result.chat) };
            }
            if ((status >= 400 && status < 500) || unsent) {
                return { kind: "refused", gone: status === 403 || /chat not found/i.test(description), description };
            }
            logError("telegram.sendPost", status ? `HTTP ${status}` : description, { chatId });
            return { kind: "unknown" };
        },

        async reply(chatId, text, keyboard) {
            const { status, description } = await call("sendMessage", { chat_id: chatId, text, reply_markup: keyboard });
            if (status !== 200) logError("telegram.reply", description, { status });
        },

        async canPost(chatId, userId) {
            const { status, result, description } = await call("getChatMember", { chat_id: chatId, user_id: userId });
            const member = status === 200 && typeof result?.status === "string" ? result : null;
            if (!member) {
                logError("telegram.canPost", description, { status });
                return status === 400 || status === 403 ? "no" : "unknown";
            }
            return member.status === "creator" || (member.status === "administrator" && member.can_post_messages === true) ? "yes" : "no";
        },
    };
}
