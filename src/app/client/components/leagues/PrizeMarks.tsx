"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import type { Marks } from "@/app/server/services/prizes";

// The marks next to a winner's name. Their colors are the same in every theme: a white ring around
// a dark outline keeps them visible on light, dark and loud backgrounds alike.

const OUTLINE = "#33240F";
const METALS = { 1: "#F6C445", 2: "#CBD3DC", 3: "#DD9157" };
const RED = "#D7192D";

const CUP = "M6 3H18V5H22V8C22 11 20 12.8 17 13C16 14.8 14.7 15.8 13.3 16.2V18.5H16V21.5H8V18.5H10.7V16.2"
    + "C9.3 15.8 8 14.8 7 13C4 12.8 2 11 2 8V5H6Z"
    + "M4 7V8C4 9.5 4.9 10.5 6.4 10.9C6.1 10 6 9 6 8V7Z"
    + "M20 7H18V8C18 9 17.9 10 17.6 10.9C19.1 10.5 20 9.5 20 8Z";
const WRAPPERS = "M2 7.5L7 12L2 16.5ZM22 7.5L17 12L22 16.5Z";
const BLADE = "M12 12C12.3 9 14 7.2 16.2 7.8A6 6 0 0 1 17.9 11C15.6 9.9 13.5 10.2 12 12Z";

/** `label` is the name for screen readers and the tooltip, in the language of the page. */
function Mark({ label, size = 20, children }: { label: string; size?: number; children: ReactNode }) {
    return (
        <svg role="img" aria-label={label} width={size} height={size} viewBox="0 0 24 24" className="inline-block flex-shrink-0 align-middle">
            <title>{label}</title>
            {children}
        </svg>
    );
}

const Ring = ({ d }: { d: string }) => <path d={d} fill="none" stroke="#FFFFFF" strokeWidth={3} strokeLinejoin="round" />;

/** Gold, silver or bronze, with the number of the place, so that the color is not the only difference. */
export function Cup({ place, ...mark }: { place: 1 | 2 | 3; label: string; size?: number }) {
    return (
        <Mark {...mark}>
            <Ring d={CUP} />
            <path d={CUP} fill={METALS[place]} fillRule="evenodd" stroke={OUTLINE} strokeWidth={1} strokeLinejoin="round" />
            <text x={12} y={12} textAnchor="middle" fontSize={10} fontWeight={800} fill={OUTLINE}>{place}</text>
        </Mark>
    );
}

/** For the place from the bottom. */
export function Candy(mark: { label: string; size?: number }) {
    return (
        <Mark {...mark}>
            <Ring d={WRAPPERS} />
            <circle cx={12} cy={12} r={6.5} fill="none" stroke="#FFFFFF" strokeWidth={3} />
            <path d={WRAPPERS} fill="#FFFFFF" stroke={RED} strokeWidth={1.2} strokeLinejoin="round" />
            <circle cx={12} cy={12} r={6.5} fill="#FFFFFF" />
            {[0, 90, 180, 270].map((turn) => <path key={turn} d={BLADE} fill={RED} transform={`rotate(${turn} 12 12)`} />)}
            <circle cx={12} cy={12} r={6.5} fill="none" stroke={OUTLINE} strokeWidth={1} />
        </Mark>
    );
}

const CUPS = ["gold", "silver", "bronze"] as const;

/** What a player has collected, next to the name: "×2" for two of a kind. */
export function MarkList({ marks }: { marks: Marks | undefined }) {
    const t = useTranslations("prizes.marks");
    if (!marks) return null;
    const collected = [
        ...CUPS.map((color, i) => ({ key: color, count: marks.cups[i], icon: (label: string) => <Cup place={(i + 1) as 1 | 2 | 3} label={label} size={18} /> })),
        { key: "candy" as const, count: marks.candies, icon: (label: string) => <Candy label={label} size={18} /> },
    ].filter((mark) => mark.count > 0);
    return collected.map(({ key, count, icon }) => (
        <span key={key} className="ml-1 whitespace-nowrap">
            {icon(count > 1 ? `${t(key)} ×${count}` : t(key))}
            {count > 1 && <span aria-hidden style={{ fontSize: 12, fontWeight: 700 }}>×{count}</span>}
        </span>
    ));
}
