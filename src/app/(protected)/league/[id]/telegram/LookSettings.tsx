"use client";

import { startTransition, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { LeagueAction } from "@/app/client/components/leagues/LeagueAction";
import { Button, buttonClass } from "@/app/client/components/ui/Button";
import { lookColors, pictureSchemes, type Scheme, SCHEMES } from "@/app/lib/look";
import { PICTURE_MAX_BYTES, PICTURE_TYPES, pictureUrl } from "@/app/lib/leaguePictures";
import type { Face } from "@/app/tg/picks";
import { LookPreview } from "./LookPreview";

type Draft = Scheme & { button: string | null };
/** A picture chosen here and not saved yet. */
interface Chosen { file: File; url: string }

/** Where the color fields start: the colors of the usual look. */
const USUAL: Draft = { background: "#f4f2ec", accent: "#1e3a8a", button: null };
/** The colors of a picture are taken from a copy this wide. */
const SAMPLE_WIDTH = 64;

async function pixelsOf(picture: Blob): Promise<Uint8ClampedArray> {
    const image = await createImageBitmap(picture);
    const canvas = document.createElement("canvas");
    canvas.width = SAMPLE_WIDTH;
    canvas.height = Math.max(1, Math.round((SAMPLE_WIDTH * image.height) / image.width));
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    image.close();
    return context.getImageData(0, 0, canvas.width, canvas.height).data;
}

/** Lets the browser free a picture that is not shown any more. */
function useRevoked(chosen: Chosen | "remove" | null) {
    useEffect(() => {
        if (chosen && chosen !== "remove") return () => URL.revokeObjectURL(chosen.url);
    }, [chosen]);
}

interface LookSettingsProps {
    leagueId: string;
    /** As the mini app names the channel. */
    title: string;
    username: string | null;
    face: NonNullable<Face>;
    /** Without a picture storage only the colors can be set. */
    canUpload: boolean;
    /** Of a league without a channel: the preview is that of the widget. */
    widget?: boolean;
}

export function LookSettings({ leagueId, title, username, face, canUpload, widget }: LookSettingsProps) {
    const t = useTranslations("channels.look");
    const errors = useTranslations("privateLeague.errors");
    const router = useRouter();
    const saved = face.look;
    const [draft, setDraft] = useState<Draft | null>(saved && { background: saved.background, accent: saved.accent, button: saved.button });
    const [picture, setPicture] = useState<Chosen | "remove" | null>(null);
    const [banner, setBanner] = useState<Chosen | null>(null);
    /** Schemes read from the banner; empty when it could not be read. */
    const [offers, setOffers] = useState<Scheme[] | null>(null);
    const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
    const [pending, start] = useTransition();
    const heading = useRef<HTMLParagraphElement>(null);
    useRevoked(picture);
    useRevoked(banner);

    const pick = (patch: Partial<Draft>) => {
        setDraft((old) => ({ ...(old ?? USUAL), ...patch }));
        setResult(null);
    };

    /** Told at once; the server checks both again. */
    const chosen = (file: File | undefined): Chosen | null => {
        if (!file) return null;
        const wrong = file.size > PICTURE_MAX_BYTES ? "pictureSize" : PICTURE_TYPES.includes(file.type) ? null : "pictureType";
        setResult(wrong && { ok: false, text: errors(wrong) });
        return wrong ? null : { file, url: URL.createObjectURL(file) };
    };

    const readColors = async (source: () => Promise<Blob>) => {
        try {
            setOffers(pictureSchemes(await pixelsOf(await source())));
        } catch {
            setOffers([]);
        }
    };
    const hasBanner = !!(banner || face.banner);
    const readBanner = () =>
        readColors(async () => {
            if (banner) return banner.file;
            const response = await fetch(pictureUrl(face.banner)!);
            if (!response.ok) throw new Error();
            return response.blob();
        });

    const fileInput = (label: string, onFile: (file: Chosen) => void) => (
        <label className={buttonClass({ variant: "outline", size: "sm" }, "file-button")} aria-disabled={pending}>
            {label}
            <input
                type="file"
                className="sr-only"
                accept={PICTURE_TYPES.join()}
                disabled={pending}
                onChange={(e) => {
                    const file = chosen(e.target.files?.[0]);
                    if (file) onFile(file);
                    e.target.value = ""; // the same file can be chosen again
                }}
            />
        </label>
    );
    const newBanner = (label: string) =>
        fileInput(label, (file) => {
            setBanner(file);
            readColors(async () => file.file);
        });

    const color = (label: string, value: string, set: (value: string) => void) => (
        <label className="flex items-center gap-2" style={{ fontSize: 15, fontWeight: 600 }}>
            <input type="color" value={value} onChange={(e) => set(e.target.value)} className="h-11 w-14 cursor-pointer bg-[ButtonFace]" />
            {label}
        </label>
    );

    const changed = !!draft && (!saved || draft.background !== saved.background || draft.accent !== saved.accent || draft.button !== saved.button || !!picture || !!banner);
    const pictureShown = picture === "remove" ? null : picture?.url ?? pictureUrl(saved?.picture ?? null);
    const forget = () => {
        setPicture(null);
        setBanner(null);
        setOffers(null);
    };

    const save = () =>
        start(async () => {
            const form = new FormData();
            form.set("background", draft!.background);
            form.set("accent", draft!.accent);
            if (draft!.button) form.set("button", draft!.button);
            if (picture === "remove") form.set("removePicture", "1");
            else if (picture) form.set("picture", picture.file);
            if (banner) form.set("banner", banner.file);
            try {
                const response = await fetch(`/api/league/${leagueId}/look`, { method: "POST", body: form });
                const { error } = (await response.json()) as { error?: string };
                if (!response.ok) return setResult({ ok: false, text: error ?? errors("failed") });
                // In one step with the new page, or the preview would show the old pictures for a moment.
                startTransition(() => {
                    router.refresh();
                    forget();
                    setResult({ ok: true, text: t("saved") });
                });
                heading.current?.focus({ preventScroll: true }); // the pressed button is disabled now
            } catch {
                setResult({ ok: false, text: errors("failed") });
            }
        });

    const reset = async () => {
        const response = await fetch(`/api/league/${leagueId}/look`, { method: "DELETE" }).catch(() => null);
        if (!response?.ok) return { message: errors("failed") };
        startTransition(() => {
            router.refresh();
            setDraft(null);
            forget();
            setResult(null);
        });
        heading.current?.focus({ preventScroll: true }); // the pressed button goes away
        return null;
    };

    return (
        <div className="grid gap-5">
            <fieldset>
                <legend className="eyebrow" style={{ marginBottom: 6 }}>{t("schemes")}</legend>
                <div className="flex flex-wrap gap-2">
                    {SCHEMES.map(({ id, background, accent }) => (
                        <SchemeButton
                            key={id}
                            label={t(id)}
                            scheme={{ background, accent }}
                            active={draft?.background === background && draft.accent === accent}
                            onClick={() => pick({ background, accent })}
                        />
                    ))}
                </div>
            </fieldset>

            {(hasBanner || canUpload) && (
                <div className="grid gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                        {hasBanner ? <Button variant="outline" size="sm" onClick={readBanner}>{t("fromBanner")}</Button> : newBanner(t("fromBanner"))}
                        {offers && hasBanner && canUpload && newBanner(t("otherBanner"))}
                        {offers?.map((offer, i) => (
                            <SchemeButton
                                key={i}
                                label={t("variant", { n: i + 1 })}
                                scheme={offer}
                                active={draft?.background === offer.background && draft.accent === offer.accent}
                                onClick={() => pick(offer)}
                            />
                        ))}
                    </div>
                    <p role="status" className="empty:hidden" style={{ fontSize: 13, color: offers?.length === 0 ? "var(--loss-ink)" : "var(--ink2)" }}>
                        {offers?.length === 0 ? t("noColors") : banner && t("bannerNew")}
                    </p>
                </div>
            )}

            <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                {color(t("background"), (draft ?? USUAL).background, (background) => pick({ background }))}
                {canUpload && fileInput(t("picture"), (file) => {
                    setPicture(file);
                    pick({}); // a picture needs the colors beside it
                })}
                {pictureShown && (
                    <Button variant="outline" size="sm" onClick={() => setPicture(saved?.picture ? "remove" : null)}>{t("pictureRemove")}</Button>
                )}
            </div>
            <div className="grid gap-2">
                {color(t("accent"), (draft ?? USUAL).accent, (accent) => pick({ accent }))}
                {draft && lookColors(draft).accentAdjusted && <p className="text-ink2" style={{ fontSize: 13 }}>{t("adjusted")}</p>}
            </div>

            <details>
                <summary className="cursor-pointer" style={{ fontSize: 14, fontWeight: 600, padding: "10px 0" }}>{t("button")}</summary>
                <div className="flex flex-wrap items-center gap-4" style={{ marginTop: 4 }}>
                    {color(t("button"), draft?.button ?? (draft ?? USUAL).accent, (button) => pick({ button }))}
                    {draft?.button && <Button variant="outline" size="sm" onClick={() => pick({ button: null })}>{t("buttonAsAccent")}</Button>}
                </div>
                <p className="text-ink2" style={{ fontSize: 13, marginTop: 4 }}>{t("buttonHint")}</p>
            </details>

            <div>
                <p ref={heading} tabIndex={-1} className="eyebrow" style={{ marginBottom: 8 }}>{t("preview")}</p>
                <LookPreview
                    title={title}
                    username={username}
                    avatar={face.avatar}
                    banner={banner?.url ?? pictureUrl(face.banner)}
                    look={draft}
                    picture={draft ? pictureShown : null}
                    promo={face.promo}
                    widget={widget}
                />
                <p className="text-ink2" style={{ fontSize: 13, marginTop: 8 }}>{t("pictures")}</p>
            </div>

            <div className="flex flex-wrap items-start gap-2">
                <Button onClick={save} disabled={!changed} pending={pending}>{t("save")}</Button>
                {saved ? (
                    <LeagueAction label={t("reset")} question={t("resetQuestion")} confirm={t("reset")} action={reset} />
                ) : (
                    draft && <Button variant="outline" size="sm" onClick={() => { setDraft(null); forget(); setResult(null); }}>{t("reset")}</Button>
                )}
            </div>
            <p role="status" className="empty:hidden" style={{ fontSize: 14, color: result?.ok ? "var(--win-ink)" : "var(--loss-ink)" }}>{result?.text}</p>
        </div>
    );
}

/** A scheme shows itself: its accent on its background. */
function SchemeButton({ label, scheme, active, onClick }: { label: string; scheme: Scheme; active: boolean; onClick: () => void }) {
    return (
        <button
            type="button"
            aria-pressed={active}
            onClick={onClick}
            className="flex min-h-11 items-center gap-2 px-3"
            style={{
                fontSize: 13,
                fontWeight: 600,
                borderRadius: "var(--r-md)",
                border: `${active ? 2.5 : 1.5}px solid var(${active ? "--brand" : "--line"})`,
            }}
        >
            <span aria-hidden className="relative h-6 w-6 rounded-full" style={{ background: scheme.background, boxShadow: "0 0 0 1px var(--field-line)" }}>
                <span className="absolute inset-1.5 rounded-full" style={{ background: scheme.accent }} />
            </span>
            {label}
        </button>
    );
}
