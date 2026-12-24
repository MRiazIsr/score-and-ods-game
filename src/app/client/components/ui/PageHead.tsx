import Image from "next/image";
import type { ReactNode } from "react";

/** Whose page this is. `code` also picks the palette, see the league palettes in globals.css. */
export interface LeagueIdentity {
    code: string;
    emblem: string;
}

interface PageHeadProps {
    /** Small line above the title: a plain text, or a link back. */
    eyebrow?: ReactNode;
    title: string;
    text?: ReactNode;
    /** Puts the title on a band with the logo, and the whole page into the colors of the league. */
    league?: LeagueIdentity;
    /** Filters and the like: right of the title, under it on a phone or with a league. */
    children?: ReactNode;
}

/** The logo is drawn for a light background, so it stands on a white plate in both themes. */
export function LeagueLogo({ emblem, className }: { emblem: string; className: string }) {
    return (
        <span className={`flex flex-shrink-0 items-center justify-center p-1 ${className}`} style={{ background: "#FFFFFF", borderRadius: "var(--r-lg)" }}>
            <Image src={emblem} alt="" loading="eager" width={96} height={96} className="h-full w-full object-contain" />
        </span>
    );
}

/** The top of a page behind the sign-in. */
export function PageHead({ eyebrow, title, text, league, children }: PageHeadProps) {
    const words = (
        <div className="min-w-0">
            {typeof eyebrow === "string" ? <div className="eyebrow">{eyebrow}</div> : eyebrow}
            <h1
                className="font-display text-[28px] sm:text-[36px]"
                style={{ fontWeight: 700, letterSpacing: -0.8, lineHeight: 1.2, marginTop: 4, overflowWrap: "anywhere" }}
            >
                {title}
            </h1>
            {text && <p className="text-ink2" style={{ fontSize: 14, lineHeight: 1.5, marginTop: 4, maxWidth: 640 }}>{text}</p>}
        </div>
    );
    const controls = children && <div className="flex flex-shrink-0 flex-wrap items-center gap-3">{children}</div>;

    if (!league) {
        return (
            <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
                {words}
                {controls}
            </div>
        );
    }
    return (
        <div data-league={league.code} className="flex flex-col gap-4">
            <div className="league-band">
                {league.emblem && <Image src={league.emblem} alt="" loading="eager" width={220} height={220} className="league-mark" />}
                <div className="relative flex items-center gap-4">
                    {league.emblem && <LeagueLogo emblem={league.emblem} className="h-[72px] w-[72px] sm:h-24 sm:w-24" />}
                    {words}
                </div>
            </div>
            {controls}
        </div>
    );
}
