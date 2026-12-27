import Image from "next/image";
import type { ReactNode } from "react";
import { initials } from "@/app/client/lib/initials";
import { pictureUrl } from "@/app/lib/leaguePictures";
import type { TournamentCode } from "@/app/server/modules/leagues/tournaments";
import { TournamentLabels } from "./TournamentLabels";

/** Its color is fixed: the avatar belongs to the league, not to the tournament on the page. */
export function LeagueAvatar({ name, picture, className }: { name: string; picture: string | null; className: string }) {
    const src = pictureUrl(picture);
    return (
        <span
            aria-hidden
            className={`relative flex flex-shrink-0 items-center justify-center overflow-hidden font-display ${className}`}
            style={{ background: "#1E3A8A", color: "var(--on-fill)", borderRadius: "var(--r-lg)", fontWeight: 700 }}
        >
            {/* The initials stay below: they show while the picture loads, or when it cannot. */}
            {initials(name)}
            {src && <Image src={src} alt="" fill unoptimized style={{ objectFit: "cover" }} />}
        </span>
    );
}

interface LeagueBandProps {
    name: string;
    text: string;
    tournaments: TournamentCode[];
    /** Names of the pictures in the storage. */
    avatar: string | null;
    banner: string | null;
    /** A link back. */
    eyebrow?: ReactNode;
    heading: "h1" | "h2";
    /** Controls on the pictures, see OwnerLeagueBand. */
    avatarEdit?: ReactNode;
    bannerEdit?: ReactNode;
}

/** The top of a private league: it looks like the league itself, whichever tournament is shown below. */
export function LeagueBand({ name, text, tournaments, avatar, banner, eyebrow, heading: Heading, avatarEdit, bannerEdit }: LeagueBandProps) {
    const bannerUrl = pictureUrl(banner);
    return (
        <div className="league-band" style={{ background: "var(--dark-fill)" }}>
            {bannerUrl && (
                <>
                    <Image src={bannerUrl} alt="" fill unoptimized loading="eager" style={{ objectFit: "cover" }} />
                    {/* Keeps the text readable (4.5:1) even on a white picture. */}
                    <span aria-hidden className="absolute inset-0" style={{ background: "rgba(11,15,10,0.65)" }} />
                </>
            )}
            <div className="relative flex items-center gap-4">
                <div className="relative flex-shrink-0">
                    <LeagueAvatar name={name} picture={avatar} className="h-[72px] w-[72px] text-[26px] sm:h-24 sm:w-24 sm:text-[34px]" />
                    {avatarEdit}
                </div>
                <div className="min-w-0 flex-1">
                    {bannerEdit ? <div className="flex flex-wrap items-center justify-between gap-x-2">{eyebrow}{bannerEdit}</div> : eyebrow}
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
