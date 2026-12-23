"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";

const button: React.CSSProperties = { minHeight: 44, padding: "10px 16px", borderRadius: 6, fontSize: 14, fontWeight: 700, cursor: "pointer" };

export function InviteBox({ url, leagueName }: { url: string; leagueName: string }) {
    const t = useTranslations("privateLeague");
    const [status, setStatus] = useState("");
    const [canShare, setCanShare] = useState(false);
    const field = useRef<HTMLInputElement>(null);

    useEffect(() => setCanShare(typeof navigator.share === "function"), []);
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
        <section aria-labelledby="invite-heading" style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 10, padding: 18 }}>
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
                        borderRadius: 6,
                    }}
                />
                <button type="button" onClick={copy} style={{ ...button, background: "var(--brand-fill)", color: "var(--on-fill)" }}>
                    {t("copy")}
                </button>
                {canShare && (
                    <button type="button" onClick={share} style={{ ...button, border: "1.5px solid var(--line)" }}>
                        {t("share")}
                    </button>
                )}
            </div>
            <p role="status" style={{ fontSize: 13, color: "var(--success)", minHeight: 20, marginTop: 6 }}>{status}</p>
        </section>
    );
}
