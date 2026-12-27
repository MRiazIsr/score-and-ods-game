import type { Ref } from "react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { LeagueAvatar } from "@/app/client/components/leagues/LeagueBand";
import { Button } from "@/app/client/components/ui/Button";

interface TgHeaderProps {
    title: string;
    /** The name of the picture in the storage. */
    avatar: string | null;
    /** An address: in the preview it can be a picture that is not saved yet. */
    banner: string | null;
    headingRef?: Ref<HTMLHeadingElement>;
    /** Without it there is no button: the channel has no public name. */
    subscribe?: () => void;
}

/** The top of the mini app: the channel's banner with its avatar and name on it, or whatever of these it has. */
export function TgHeader({ title, avatar, banner, headingRef, subscribe }: TgHeaderProps) {
    const t = useTranslations("app");

    const row = (
        <>
            {avatar && <LeagueAvatar name={title} picture={avatar} className="h-10 w-10 text-sm" />}
            <h1
                ref={headingRef}
                tabIndex={-1}
                className="font-display line-clamp-2 min-w-0 flex-1"
                style={{ fontSize: 20, fontWeight: 700, lineHeight: 1.25, overflowWrap: "anywhere" }}
            >
                {title}
            </h1>
            {subscribe && (
                <Button variant="outline" size="sm" className="flex-shrink-0 bg-[var(--card)]" onClick={subscribe}>
                    {t("subscribe")}
                </Button>
            )}
        </>
    );

    if (!banner) return <header className="tg-head flex items-center gap-3">{row}</header>;
    return (
        <header className="relative flex min-h-[7.5rem] flex-col justify-end overflow-hidden" style={{ borderRadius: "var(--r-lg)", background: "var(--card)" }}>
            <Image src={banner} alt="" fill unoptimized loading="eager" style={{ objectFit: "cover" }} />
            {/* Keeps the name readable (4.5:1) even on a white picture. */}
            <div className="relative flex items-center gap-3 p-2.5 text-white" style={{ background: "rgba(0,0,0,0.65)" }}>
                {row}
            </div>
        </header>
    );
}
