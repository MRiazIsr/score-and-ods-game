import type { ReactNode } from "react";
import { initials } from "@/app/client/lib/initials";
import type { TournamentCode } from "@/app/server/modules/leagues/tournaments";
import { TournamentLabels } from "./TournamentLabels";

/** Its color is fixed: the avatar belongs to the league, not to the tournament on the page. */
export function LeagueAvatar({ name, className }: { name: string; className: string }) {
    return (
        <span
            aria-hidden
            className={`flex flex-shrink-0 items-center justify-center font-display ${className}`}
            style={{ background: "#1E3A8A", color: "var(--on-fill)", borderRadius: "var(--r-lg)", fontWeight: 700 }}
        >
            {initials(name)}
        </span>
    );
}

interface LeagueBandProps {
    name: string;
    text: string;
    tournaments: TournamentCode[];
    /** A link back. */
    eyebrow?: ReactNode;
    heading: "h1" | "h2";
}

/** The top of a private league: it looks like the league itself, whichever tournament is shown below. */
export function LeagueBand({ name, text, tournaments, eyebrow, heading: Heading }: LeagueBandProps) {
    return (
        <div className="league-band" style={{ background: "var(--dark-fill)" }}>
            <div className="flex items-center gap-4">
                <LeagueAvatar name={name} className="h-[72px] w-[72px] text-[26px] sm:h-24 sm:w-24 sm:text-[34px]" />
                <div className="min-w-0">
                    {eyebrow}
                    <Heading className="font-display text-[24px] sm:text-[32px]" style={{ fontWeight: 700, letterSpacing: -0.6, lineHeight: 1.2, overflowWrap: "anywhere" }}>
                        {name}
                    </Heading>
                    <p className="text-ink2" style={{ fontSize: 14, margin: "4px 0 10px" }}>{text}</p>
                    <TournamentLabels codes={tournaments} />
                </div>
            </div>
        </div>
    );
}
