"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import type { LeagueActionState } from "@/app/actions/leagues";
import { focusOnMount, isFocusLost } from "@/app/client/lib/focus";

interface LeagueActionProps {
    label: string;
    /** Accessible name when the label alone is unclear, e.g. in a list of players. */
    ariaLabel?: string;
    question: string;
    confirm: string;
    action: () => Promise<LeagueActionState>;
}

const button: React.CSSProperties = {
    minHeight: 40,
    padding: "8px 14px",
    borderRadius: 6,
    fontSize: 13,
    fontWeight: 700,
    cursor: "pointer",
};

/** A button for something that cannot be undone: it asks once more in place. */
export function LeagueAction({ label, ariaLabel, question, confirm, action }: LeagueActionProps) {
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
                    <div className="flex flex-wrap gap-2">
                        <button
                            type="button"
                            onClick={run}
                            disabled={pending}
                            aria-busy={pending}
                            style={{ ...button, background: pending ? "var(--busy-fill)" : "var(--red-fill)", color: "var(--on-fill)" }}
                        >
                            {confirm}
                        </button>
                        {/* The safe choice has the focus. */}
                        <button
                            ref={focusOnMount}
                            type="button"
                            onClick={() => setAsking(false)}
                            disabled={pending}
                            style={{ ...button, border: "1.5px solid var(--line)" }}
                        >
                            {t("cancel")}
                        </button>
                    </div>
                </div>
            ) : (
                <button
                    ref={trigger}
                    type="button"
                    aria-label={ariaLabel}
                    onClick={() => {
                        setError(undefined);
                        setAsking(true);
                    }}
                    style={{ ...button, border: "1.5px solid var(--line)", color: "var(--brand-ink)" }}
                >
                    {label}
                </button>
            )}
            <p role="alert" style={{ fontSize: 13, color: "var(--loss-ink)", marginTop: error ? 6 : 0 }}>{error}</p>
        </div>
    );
}
