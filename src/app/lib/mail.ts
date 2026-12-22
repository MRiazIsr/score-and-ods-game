import { getOptionalEnv } from "@/app/lib/helpers/envHeplper";
import { publicOrigin } from "@/app/lib/oauth/url";

const RESEND_URL = "https://api.resend.com/emails";

interface Mail {
    to: string;
    subject: string;
    text: string;
    html: string;
}

/** Links in letters need the public origin too: they must never be built from request headers. */
export const isMailConfigured = (): boolean =>
    Boolean(getOptionalEnv("RESEND_API_KEY") && getOptionalEnv("MAIL_FROM") && publicOrigin());

export async function sendMail(mail: Mail): Promise<void> {
    const response = await fetch(RESEND_URL, {
        method: "POST",
        headers: {
            Authorization: `Bearer ${getOptionalEnv("RESEND_API_KEY")}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({ from: `Pick The Score <${getOptionalEnv("MAIL_FROM")}>`, ...mail }),
        signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
        throw new Error(`Mail provider answered ${response.status}: ${(await response.text()).slice(0, 300)}`);
    }
}
