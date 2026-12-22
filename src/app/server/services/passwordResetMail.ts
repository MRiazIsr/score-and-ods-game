import type { Mail } from "./mail";

/** Nothing here comes from a user, so the HTML needs no escaping. Mail clients ignore stylesheets: styles are inline. */
export function passwordResetMail(t: (key: string) => string, url: string): Omit<Mail, "to"> {
    return {
        subject: t("subject"),
        text: `${t("intro")}\n\n${url}\n\n${t("expiry")}\n${t("ignore")}\n`,
        html: `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#0B0F0A">
<p>${t("intro")}</p>
<p><a href="${url}" style="display:inline-block;padding:12px 20px;background:#9D0010;color:#FFFFFF;border-radius:6px;text-decoration:none;font-weight:bold">${t("button")}</a></p>
<p>${t("expiry")}<br>${t("ignore")}</p>
</div>`,
    };
}
