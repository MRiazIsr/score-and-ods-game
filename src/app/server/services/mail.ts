import { getOptionalEnv } from "@/app/lib/helpers/envHeplper";
import { publicOrigin } from "@/app/lib/oauth/url";

export interface Mail {
    to: string;
    subject: string;
    text: string;
    html: string;
}

/** Without this, recovery is hidden. Development always works: the mail goes to the server log. */
export const isMailConfigured = (): boolean =>
    process.env.NODE_ENV !== "production" || Boolean(getOptionalEnv("RESEND_API_KEY") && publicOrigin());

/** Send one email through Resend. Throws when it was not accepted; the error never contains the mail or the key. */
export async function sendMail(mail: Mail): Promise<void> {
    const apiKey = getOptionalEnv("RESEND_API_KEY");
    if (!apiKey) {
        if (process.env.NODE_ENV === "production") throw new Error("RESEND_API_KEY is not set");
        console.log(`[mail] no RESEND_API_KEY, not sent to ${mail.to}:\n${mail.text}`);
        return;
    }

    const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: getOptionalEnv("MAIL_FROM"), ...mail }),
        signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
        const { message } = (await res.json().catch(() => ({}))) as { message?: string };
        throw new Error(`Resend answered ${res.status}: ${message ?? "no message"}`);
    }
}
