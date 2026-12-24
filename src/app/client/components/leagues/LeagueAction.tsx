"use client";

import { type ReactNode, useEffect, useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import type { LeagueActionState } from "@/app/actions/leagues";
import { focusOnMount, isFocusLost } from "@/app/client/lib/focus";
import { Button } from "@/app/client/components/ui/Button";

interface LeagueActionProps {
    label: string;
    /** Accessible name when the label alone is unclear, e.g. in a list of players. */
    ariaLabel?: string;
    variant?: "danger" | "brand";
    question: string;
    /** Details under the question. */
    children?: ReactNode;
    confirm: string;
    action: () => Promise<LeagueActionState>;
}

/** A button for something that cannot be undone: it asks once more in place. */
export function LeagueAction({ label, ariaLabel, variant = "danger", question, children, confirm, action }: LeagueActionProps) {
    const t = useTranslations("privateLeague");
    const [asking, setAsking] = useState(false);
    const [error, setError] = useState<string>();
    const [pending, start] = useTransition();
    const trigger = useRef<HTMLButtonElement>(null);
    const wasAsking = useRef(false);

    useEffect(() => {
        if (wasAsking.current && !asking && isFocusLost()) trigger.current?.focus();
        wasAsking.current = asking;
    }, [asking]);

    const run = () =>
        start(async () => {
            const result = await action();
            setError(result?.message);
            setAsking(false);
        });

    return (
        <div>
            {asking ? (
                <div
                    role="group"
                    aria-label={question}
                    onKeyDown={(e) => {
                        if (e.key === "Escape" && !pending) setAsking(false);
                    }}
                >
                    <p style={{ fontSize: 14, lineHeight: 1.45, marginBottom: 8 }}>{question}</p>
                    {children}
                    <div className="flex flex-wrap gap-2">
                        <Button size="sm" onClick={run} pending={pending}>{confirm}</Button>
                        {/* The safe choice has the focus. */}
                        <Button size="sm" variant="outline" ref={focusOnMount} onClick={() => setAsking(false)} disabled={pending}>
                            {t("cancel")}
                        </Button>
                    </div>
                </div>
            ) : (
                <Button
                    size="sm"
                    variant={variant}
                    ref={trigger}
                    aria-label={ariaLabel}
                    onClick={() => {
                        setError(undefined);
                        setAsking(true);
                    }}
                >
                    {label}
                </Button>
            )}
            <p role="alert" style={{ fontSize: 13, color: "var(--loss-ink)", marginTop: error ? 6 : 0 }}>{error}</p>
        </div>
    );
}
