"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/app/client/components/ui/Button";
import { useHydrated } from "@/app/client/lib/useHydrated";

export function InviteBox({ url, leagueName }: { url: string; leagueName: string }) {
    const t = useTranslations("privateLeague");
    const [status, setStatus] = useState("");
    const canShare = useHydrated() && typeof navigator.share === "function";
    const field = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (!status) return;
        const timer = setTimeout(() => setStatus(""), 4000);
        return () => clearTimeout(timer);
    }, [status]);

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(url);
            setStatus(t("copied"));
        } catch {
            // No permission or no https: select it, so that it can be copied by hand.
            field.current?.focus();
            field.current?.select();
            setStatus(t("copyByHand"));
        }
    };
    // Closing the share sheet rejects too, so there is nothing to report.
    const share = () => navigator.share({ title: leagueName, text: t("shareText", { name: leagueName }), url }).catch(() => {});

    return (
        <section aria-labelledby="invite-heading" className="card p-4">
            <h2 id="invite-heading" className="font-display" style={{ fontSize: 18, fontWeight: 700 }}>{t("inviteHeading")}</h2>
            <p className="text-ink2" style={{ fontSize: 14, lineHeight: 1.5, marginTop: 4 }}>{t("inviteText")}</p>
            <div className="flex flex-wrap gap-2" style={{ marginTop: 12 }}>
                <input
                    ref={field}
                    readOnly
                    value={url}
                    aria-label={t("inviteLink")}
                    onFocus={(e) => e.currentTarget.select()}
                    className="min-w-0"
                    style={{
                        flex: "1 1 240px",
                        minHeight: 44,
                        padding: "8px 12px",
                        fontSize: 16,
                        background: "var(--paper)",
                        color: "var(--ink)",
                        border: "1.5px solid var(--field-line)",
                        borderRadius: "var(--r-md)",
                    }}
                />
                <Button variant="brand" onClick={copy}>{t("copy")}</Button>
                {canShare && (
                    <Button variant="outline" onClick={share}>{t("share")}</Button>
                )}
            </div>
            <p role="status" style={{ fontSize: 13, color: "var(--success)", minHeight: 20, marginTop: 6 }}>{status}</p>
        </section>
    );
}
