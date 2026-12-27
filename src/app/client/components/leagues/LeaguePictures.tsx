"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { isFocusLost } from "@/app/client/lib/focus";
import { Button, buttonClass } from "@/app/client/components/ui/Button";
import { PICTURE_MAX_BYTES, PICTURE_TYPES, type PictureKind } from "@/app/lib/leaguePictures";

/** The owner's avatar and banner. The result is seen at the top of the page. */
export function LeaguePictures({ leagueId, has }: { leagueId: string; has: Record<"avatar" | "banner", boolean> }) {
    const t = useTranslations("privateLeague");
    return (
        <fieldset>
            <legend className="eyebrow" style={{ marginBottom: 6 }}>{t("pictures")}</legend>
            <p className="text-ink2" style={{ fontSize: 13, lineHeight: 1.5, marginBottom: 8 }}>{t("picturesHint")}</p>
            <div className="grid gap-3 sm:grid-cols-2">
                <PictureRow leagueId={leagueId} kind="avatar" has={has.avatar} />
                <PictureRow leagueId={leagueId} kind="banner" has={has.banner} />
            </div>
        </fieldset>
    );
}

/** One picture of the league, saved as soon as it is chosen. */
export function PictureRow({ leagueId, kind, has }: { leagueId: string; kind: PictureKind; has: boolean }) {
    const t = useTranslations("privateLeague");
    const router = useRouter();
    const [pending, start] = useTransition();
    const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    // The pressed control is disabled while sending, and "Remove" goes away: both drop the focus.
    useEffect(() => {
        if (result && !pending && isFocusLost()) inputRef.current?.focus();
    }, [result, pending]);

    const send = (file: File | null) =>
        start(async () => {
            try {
                const res = await fetch(`/api/league/${leagueId}/picture/${kind}`, { method: file ? "POST" : "DELETE", body: file });
                const { error } = (await res.json()) as { error?: string };
                setResult(res.ok ? { ok: true, text: t(file ? "pictureSaved" : "pictureRemoved") } : { ok: false, text: error ?? t("errors.failed") });
                if (res.ok) router.refresh();
            } catch {
                setResult({ ok: false, text: t("errors.failed") });
            }
        });

    const choose = (file: File | undefined) => {
        if (!file) return;
        // Told at once; the server checks both again.
        if (file.size > PICTURE_MAX_BYTES) return setResult({ ok: false, text: t("errors.pictureSize") });
        if (!PICTURE_TYPES.includes(file.type)) return setResult({ ok: false, text: t("errors.pictureType") });
        setResult(null);
        send(file);
    };

    return (
        <div style={{ padding: "10px 14px", border: "1.5px solid var(--line)", borderRadius: "var(--r-md)" }}>
            <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 8 }}>{t(kind)}</div>
            <div className="flex flex-wrap items-center gap-2">
                <label className={buttonClass({ variant: "brand", size: "sm" }, "file-button")} aria-disabled={pending}>
                    {pending ? t("pictureSaving") : t(has ? "pictureReplace" : "pictureUpload")}
                    <input
                        ref={inputRef}
                        type="file"
                        className="sr-only"
                        accept={PICTURE_TYPES.join()}
                        aria-label={`${t(has ? "pictureReplace" : "pictureUpload")}: ${t(kind)}`}
                        disabled={pending}
                        onChange={(e) => {
                            choose(e.target.files?.[0]);
                            e.target.value = ""; // the same file can be chosen again
                        }}
                    />
                </label>
                {has && (
                    <Button size="sm" variant="outline" disabled={pending} aria-label={`${t("pictureRemove")}: ${t(kind)}`} onClick={() => send(null)}>
                        {t("pictureRemove")}
                    </Button>
                )}
            </div>
            <p role="status" style={{ fontSize: 13, marginTop: result ? 8 : 0, color: result?.ok ? "var(--win-ink)" : "var(--loss-ink)" }}>{result?.text}</p>
        </div>
    );
}
