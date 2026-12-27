"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/app/client/components/ui/Button";
import { Segmented } from "@/app/client/components/ui/Segmented";

/** The line the owner puts into the website. */
export function WidgetCode({ script, leagueId }: { script: string; leagueId: string }) {
    const t = useTranslations("privateLeague.widget");
    const [lang, setLang] = useState<"ru" | "en">("ru");
    const [status, setStatus] = useState("");
    const field = useRef<HTMLTextAreaElement>(null);
    const code = `<script src="${script}" data-league="${leagueId}" data-lang="${lang}" async></script>`;

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(code);
            setStatus(t("copied"));
        } catch {
            field.current?.select();
            setStatus(t("copyByHand"));
        }
    };

    return (
        <div className="grid justify-items-start gap-3">
            <Segmented
                ariaLabel={t("language")}
                options={[{ id: "ru" as const, label: "Русский" }, { id: "en" as const, label: "English" }]}
                value={lang}
                onChange={(id) => {
                    setLang(id);
                    setStatus("");
                }}
            />
            <textarea
                ref={field}
                readOnly
                rows={5}
                value={code}
                aria-label={t("code")}
                onFocus={(e) => e.currentTarget.select()}
                className="w-full p-3"
                style={{ fontFamily: "var(--font-mono), monospace", fontSize: 13, lineHeight: 1.5, background: "var(--paper)", border: "1.5px solid var(--field-line)", borderRadius: "var(--r-md)", resize: "none", overflowWrap: "anywhere" }}
            />
            <div className="flex flex-wrap items-center gap-3">
                <Button variant="brand" size="sm" onClick={copy}>{t("copy")}</Button>
                <span role="status" style={{ fontSize: 13, color: "var(--win-ink)" }}>{status}</span>
            </div>
        </div>
    );
}
