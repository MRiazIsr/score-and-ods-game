import type { ReactNode } from "react";

interface PageHeadProps {
    /** Small line above the title: a plain text, or a link back. */
    eyebrow?: ReactNode;
    title: string;
    text?: ReactNode;
    /** Left of the title, e.g. an emblem. */
    media?: ReactNode;
    /** Filters and the like: right of the title, under it on a phone. */
    children?: ReactNode;
}

/** The top of a page behind the sign-in. */
export function PageHead({ eyebrow, title, text, media, children }: PageHeadProps) {
    return (
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div className="flex min-w-0 items-center gap-4">
                {media}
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
            </div>
            {children && <div className="flex flex-shrink-0 flex-wrap items-center gap-3">{children}</div>}
        </div>
    );
}
