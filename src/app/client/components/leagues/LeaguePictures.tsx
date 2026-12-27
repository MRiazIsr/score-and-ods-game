"use client";

import { useEffect, useRef, useState, useTransition, type ComponentProps } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Camera, Trash2 } from "lucide-react";
import { isFocusLost } from "@/app/client/lib/focus";
import { Button, buttonClass } from "@/app/client/components/ui/Button";
import { PICTURE_MAX_BYTES, PICTURE_TYPES, type PictureKind } from "@/app/lib/leaguePictures";
import { LeagueBand } from "./LeagueBand";

type Result = { kind: PictureKind; ok: boolean; text: string } | null;

/** One picture of the league, saved as soon as it is chosen. `input` goes into a label with the class "file-button". */
function usePicture(leagueId: string, kind: PictureKind, has: boolean, [result, setResult]: [Result, (result: Result) => void]) {
    const t = useTranslations("privateLeague");
    const router = useRouter();
    const [pending, start] = useTransition();
    const inputRef = useRef<HTMLInputElement>(null);
    // The pressed control is disabled while sending, and "Remove" goes away: both drop the focus.
    useEffect(() => {
        if (result?.kind === kind && !pending && isFocusLost()) inputRef.current?.focus();
    }, [result, kind, pending]);

    const send = (file: File | null) =>
        start(async () => {
            try {
                const res = await fetch(`/api/league/${leagueId}/picture/${kind}`, { method: file ? "POST" : "DELETE", body: file });
                const { error } = (await res.json()) as { error?: string };
                setResult(res.ok ? { kind, ok: true, text: t(file ? "pictureSaved" : "pictureRemoved") } : { kind, ok: false, text: error ?? t("errors.failed") });
                if (res.ok) router.refresh();
            } catch {
                setResult({ kind, ok: false, text: t("errors.failed") });
            }
        });

    const choose = (file: File | undefined) => {
        if (!file) return;
        // Told at once; the server checks both again.
        if (file.size > PICTURE_MAX_BYTES) return setResult({ kind, ok: false, text: t("errors.pictureSize") });
        if (!PICTURE_TYPES.includes(file.type)) return setResult({ kind, ok: false, text: t("errors.pictureType") });
        setResult(null);
        send(file);
    };

    const input = (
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
    );
    return { input, pending, remove: () => send(null), removeLabel: `${t("pictureRemove")}: ${t(kind)}` };
}

function PictureStatus({ result, className }: { result: Result; className?: string }) {
    return (
        <p role="status" className={className} style={{ fontSize: 13, marginTop: result ? 8 : 0, color: result?.ok ? "var(--win-ink)" : "var(--loss-ink)" }}>{result?.text}</p>
    );
}

export function PictureRow({ leagueId, kind, has }: { leagueId: string; kind: PictureKind; has: boolean }) {
    const t = useTranslations("privateLeague");
    const state = useState<Result>(null);
    const { input, pending, remove, removeLabel } = usePicture(leagueId, kind, has, state);
    return (
        <div style={{ padding: "10px 14px", border: "1.5px solid var(--line)", borderRadius: "var(--r-md)" }}>
            <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 8 }}>{t(kind)}</div>
            <div className="flex flex-wrap items-center gap-2">
                <label className={buttonClass({ variant: "brand", size: "sm" }, "file-button")} aria-disabled={pending}>
                    {pending ? t("pictureSaving") : t(has ? "pictureReplace" : "pictureUpload")}
                    {input}
                </label>
                {has && (
                    <Button size="sm" variant="outline" disabled={pending} aria-label={removeLabel} onClick={remove}>
                        {t("pictureRemove")}
                    </Button>
                )}
            </div>
            <PictureStatus result={state[0]} />
        </div>
    );
}

/** The top of the league for its owner: the avatar and the banner are changed right on them. */
export function OwnerLeagueBand({ leagueId, ...band }: { leagueId: string } & ComponentProps<typeof LeagueBand>) {
    const t = useTranslations("privateLeague");
    const state = useState<Result>(null); // one for both: only the last result is of interest
    const avatar = usePicture(leagueId, "avatar", band.avatar !== null, state);
    const banner = usePicture(leagueId, "banner", band.banner !== null, state);
    return (
        <div>
            <LeagueBand
                {...band}
                avatarEdit={
                    <>
                        {/* The whole avatar can be pressed, the camera only shows it. */}
                        <label className="file-button absolute inset-0 rounded-[var(--r-lg)]" aria-disabled={avatar.pending} aria-busy={avatar.pending} title={t("picturesHint")}>
                            <span aria-hidden className={`on-picture absolute -bottom-2 -right-2 flex h-7 w-7 items-center justify-center rounded-full ${avatar.pending ? "animate-pulse" : ""}`}>
                                <Camera className="h-4 w-4" />
                            </span>
                            {avatar.input}
                        </label>
                        {band.avatar !== null && !avatar.pending && (
                            <button
                                type="button"
                                aria-label={avatar.removeLabel}
                                title={t("pictureRemove")}
                                onClick={avatar.remove}
                                className="tap-free on-picture absolute -right-2 -top-2 flex h-7 w-7 items-center justify-center rounded-full after:absolute after:-inset-2"
                            >
                                <Trash2 aria-hidden className="h-4 w-4" />
                            </button>
                        )}
                    </>
                }
                bannerEdit={
                    // Not higher than the link beside it, so the band keeps its height.
                    <div className="flex gap-2 md:-my-1.5">
                        <label className="btn btn-sm file-button on-picture" aria-disabled={banner.pending} aria-busy={banner.pending} title={t("picturesHint")}>
                            <Camera aria-hidden className={`h-4 w-4 ${banner.pending ? "animate-pulse" : ""}`} />
                            {/* No room for it on a phone. */}
                            <span className="hidden sm:inline">{t(banner.pending ? "pictureSaving" : "banner")}</span>
                            {banner.input}
                        </label>
                        {band.banner !== null && !banner.pending && (
                            <button type="button" aria-label={banner.removeLabel} title={t("pictureRemove")} onClick={banner.remove} className="btn btn-sm on-picture">
                                <Trash2 aria-hidden className="h-4 w-4" />
                            </button>
                        )}
                    </div>
                }
            />
            {/* Success is seen on the band itself. */}
            <PictureStatus result={state[0]} className={state[0]?.ok ? "sr-only" : undefined} />
        </div>
    );
}
