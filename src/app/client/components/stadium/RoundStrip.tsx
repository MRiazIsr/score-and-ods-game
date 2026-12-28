"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ButtonLink } from "@/app/client/components/ui/Button";
import { PendingBar } from "@/app/client/components/ui/PendingBar";
import type { Round } from "@/app/server/services/tournamentRounds";

interface Props {
    /** The page of the tournament. */
    path: string;
    /** In the order of play. */
    rounds: Round[];
    /** The one that is played now. */
    current: Round;
    selected: Round;
}

const look = (selected: boolean, current: boolean, played: boolean) => {
    if (selected) return { background: "var(--brand-fill)", color: "var(--on-fill)", borderColor: "var(--brand-fill)" };
    if (current) return { background: "var(--card)", color: "var(--brand)", borderColor: "var(--brand)" };
    if (played) return { background: "var(--line)", color: "var(--ink2)", borderColor: "transparent" };
    return { background: "var(--card)", color: "var(--ink2)", borderColor: "var(--line)" };
};

/** The rounds of a season in one row that scrolls: matchdays, stages or weeks. Each is an address, so "Back" from a match returns to its round. */
export function RoundStrip({ path, rounds, current, selected }: Props) {
    const t = useTranslations();
    const rowRef = useRef<HTMLElement>(null);
    const selectedRef = useRef<HTMLAnchorElement>(null);
    const [more, setMore] = useState({ left: false, right: false });
    const currentAt = rounds.findIndex((r) => r.key === current.key);
    // `replace`: "Back" leaves the tournament and does not walk through the rounds
    const link = (round: Round) => ({ href: `${path}?tab=${encodeURIComponent(round.key)}`, replace: true, scroll: false, prefetch: false });

    useEffect(() => {
        const row = rowRef.current!;
        const update = () => setMore({ left: row.scrollLeft > 2, right: row.scrollLeft + row.clientWidth < row.scrollWidth - 2 });
        const sizes = new ResizeObserver(update);
        sizes.observe(row);
        row.addEventListener("scroll", update, { passive: true });
        return () => {
            sizes.disconnect();
            row.removeEventListener("scroll", update);
        };
    }, []);

    // The first time at once, later smoothly.
    const placed = useRef(false);
    useEffect(() => {
        const row = rowRef.current!;
        const { offsetLeft, clientWidth } = selectedRef.current!;
        row.scrollTo({ left: offsetLeft - (row.clientWidth - clientWidth) / 2, behavior: placed.current ? "auto" : "instant" });
        placed.current = true;
    }, [selected.key]);

    const edge = (side: "left" | "right") => more[side] && (
        <>
            <div aria-hidden className="pointer-events-none absolute inset-y-0 w-9" style={{ [side]: 0, background: `linear-gradient(to ${side}, transparent, var(--paper))` }} />
            <button
                type="button"
                aria-label={t(side === "left" ? "aria.scrollLeft" : "aria.scrollRight")}
                onClick={() => rowRef.current?.scrollBy({ left: (side === "left" ? -0.8 : 0.8) * rowRef.current.clientWidth })}
                className="absolute top-1/2 hidden h-[26px] w-[26px] -translate-y-1/2 items-center justify-center rounded-full md:flex"
                style={{ [side]: 2, background: "var(--card)", border: "1px solid var(--line)", color: "var(--ink)", fontSize: 14, lineHeight: 1, boxShadow: "0 2px 6px rgba(0,0,0,0.08)" }}
            >
                {side === "left" ? "‹" : "›"}
            </button>
        </>
    );

    return (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
            <div className="relative">
                <nav
                    ref={rowRef}
                    aria-label={t("aria.rounds")}
                    className="md-tabs-scroll flex gap-1.5 overflow-x-auto px-0.5 py-1 motion-safe:scroll-smooth"
                    style={{ scrollPaddingInline: 40 /* the fades at the edges */ }}
                >
                    {rounds.map((round, i) => {
                        const isSelected = round.key === selected.key;
                        const isCurrent = i === currentAt;
                        return (
                            <Link
                                key={round.key}
                                {...link(round)}
                                ref={isSelected ? selectedRef : undefined}
                                aria-current={isSelected ? "page" : undefined}
                                // browsers leave a half-visible round where it is
                                onFocus={(e) => e.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" })}
                                className="relative inline-flex shrink-0 items-center gap-1.5 overflow-hidden whitespace-nowrap uppercase"
                                style={{ ...look(isSelected, isCurrent, i < currentAt), padding: "8px 14px", borderWidth: 1, borderStyle: "solid", borderRadius: "var(--r-md)", fontSize: 12, fontWeight: 700, letterSpacing: 0.4 }}
                            >
                                {round.label}
                                {isCurrent && (
                                    <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: isSelected ? "currentColor" : "var(--brand-ink)" }}>
                                        <span className="sr-only">{t("aria.currentRound")}</span>
                                    </span>
                                )}
                                <PendingBar />
                            </Link>
                        );
                    })}
                </nav>
                {edge("left")}
                {edge("right")}
            </div>
            {selected.key !== current.key && (
                <ButtonLink {...link(current)} size="sm" variant="outline" className="justify-self-start">
                    {t("tournament.toCurrent", { round: current.label })}
                </ButtonLink>
            )}
        </div>
    );
}
