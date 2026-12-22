"use client";

import { useTranslations } from "next-intl";
import { withNext } from "@/app/lib/auth/nextPath";
import { useNextPath } from "@/app/client/lib/useNextPath";
import { SocialButton } from "./SocialButton";

/**
 * Social auth section: the Google button followed by an "or" divider.
 * Rendered above the email/password form on /login and /signup.
 */
export function SocialAuthBlock() {
    const t = useTranslations("auth.social");
    const next = useNextPath();

    return (
        <div style={{ marginBottom: 22 }}>
            <div className="grid" style={{ gap: 8, marginBottom: 14 }}>
                <SocialButton
                    provider="google"
                    href={withNext("/api/auth/google", next)}
                    label={t("continueGoogle")}
                />
            </div>
            <div
                className="flex items-center"
                style={{ gap: 10, color: "var(--ink2)", fontSize: 12, fontWeight: 600 }}
            >
                <span style={{ height: 1, flex: 1, background: "var(--line)" }} />
                <span className="uppercase" style={{ letterSpacing: 0.6 }}>
                    {t("or")}
                </span>
                <span style={{ height: 1, flex: 1, background: "var(--line)" }} />
            </div>
        </div>
    );
}
