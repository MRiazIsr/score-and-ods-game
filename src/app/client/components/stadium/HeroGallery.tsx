"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { Pause, Play } from "lucide-react";
import { ButtonLink, buttonClass } from "@/app/client/components/ui/Button";

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
const onMotionChange = (callback: () => void) => {
    const query = window.matchMedia(REDUCED_MOTION);
    query.addEventListener("change", callback);
    return () => query.removeEventListener("change", callback);
};

export function HeroGallery() {
    const t = useTranslations();
    const [i, setI] = useState(0);
    const reducedMotion = useSyncExternalStore(onMotionChange, () => window.matchMedia(REDUCED_MOTION).matches, () => false);
    // null until the visitor presses something: the system setting decides.
    const [chosen, setPlaying] = useState<boolean | null>(null);
    const playing = chosen ?? !reducedMotion;

    const frames = [
        {
            eyebrow: t("hero.frame2.eyebrow"),
            h1a: t("hero.frame2.h1a"),
            h1b: t("hero.frame2.h1b"),
            copy: t("hero.frame2.copy"),
            label: t("hero.frame2.label"),
            ctaPrimary: { label: t("cta.predictNow"), href: "/signup" },
            ctaSecondary: { label: t("cta.scoringWorks"), href: "#scoring" },
        },
        {
            eyebrow: t("hero.frame1.eyebrow"),
            h1a: t("hero.frame1.h1a"),
            h1b: t("hero.frame1.h1b"),
            copy: t("hero.frame1.copy"),
            label: t("hero.frame1.label"),
            ctaPrimary: { label: t("cta.createLeague"), href: "/league/new" },
            ctaSecondary: { label: t("cta.scoringWorks"), href: "#scoring" },
        },
    ];

    useEffect(() => {
        if (!playing) return;
        const timer = setInterval(() => setI((v) => (v + 1) % frames.length), 5600);
        return () => clearInterval(timer);
    }, [frames.length, playing]);

    const f = frames[i];

    return (
        <section className="relative mx-auto" style={{ padding: "56px 16px 24px", maxWidth: 1080 }}>
            <div className="text-center">
                <div
                    className="inline-flex items-center gap-2 uppercase"
                    style={{
                        marginBottom: 20,
                        background: "var(--brand-soft)",
                        color: "var(--brand)",
                        padding: "6px 12px",
                        borderRadius: 999,
                        fontSize: 12,
                        fontWeight: 700,
                        letterSpacing: 0.5,
                    }}
                >
                    <span style={{ width: 6, height: 6, borderRadius: 999, background: "var(--brand)" }} /> {f.eyebrow}
                </div>

                <h1
                    className="font-hand"
                    style={{
                        fontSize: "clamp(44px, 8vw, 76px)",
                        lineHeight: 0.95,
                        margin: 0,
                        letterSpacing: -2.4,
                        fontWeight: 400,
                        color: "var(--brand)",
                    }}
                >
                    {f.h1a}
                    <br />
                    <span style={{ color: "var(--headline-red)", fontStyle: "italic" }}>{f.h1b}</span>
                </h1>

                <p
                    className="mx-auto text-ink2"
                    style={{ fontSize: 18, lineHeight: 1.5, maxWidth: 640, marginTop: 22 }}
                >
                    {f.copy}
                </p>

                <div className="flex flex-wrap gap-2.5 justify-center" style={{ marginTop: 28 }}>
                    <ButtonLink href={f.ctaPrimary.href} size="lg">{f.ctaPrimary.label} →</ButtonLink>
                    <a href={f.ctaSecondary.href} className={buttonClass({ variant: "outline", size: "lg" })}>
                        {f.ctaSecondary.label}
                    </a>
                </div>
            </div>

            <div className="flex gap-1.5 justify-center" style={{ marginTop: 28 }}>
                {frames.map((_, n) => (
                    <button
                        key={n}
                        type="button"
                        onClick={() => {
                            setI(n);
                            setPlaying(false);
                        }}
                        aria-label={t("aria.slide", { n: n + 1, total: frames.length })}
                        aria-current={n === i}
                        className="flex items-center justify-center"
                        style={{ minWidth: 28, height: 28, background: "transparent", border: "none", cursor: "pointer" }}
                    >
                        <span
                            style={{
                                width: n === i ? 28 : 8,
                                height: 8,
                                borderRadius: "var(--r-sm)",
                                background: n === i ? "var(--brand-ink)" : "var(--line)",
                                transition: "width 0.3s, background 0.2s",
                            }}
                        />
                    </button>
                ))}
                <button
                    type="button"
                    onClick={() => setPlaying(!playing)}
                    aria-label={t(playing ? "aria.pauseSlides" : "aria.playSlides")}
                    className="flex items-center justify-center text-ink2"
                    style={{ minWidth: 28, height: 28, background: "transparent", border: "none", cursor: "pointer" }}
                >
                    {playing ? <Pause size={14} aria-hidden /> : <Play size={14} aria-hidden />}
                </button>
            </div>
            <div className="text-center text-ink2" style={{ marginTop: 10, fontSize: 12, letterSpacing: 0.3 }}>
                <span style={{ fontWeight: 700, color: "var(--ink)" }}>{String(i + 1).padStart(2, "0")}</span> / 02 ·{" "}
                {f.label}
            </div>
        </section>
    );
}
