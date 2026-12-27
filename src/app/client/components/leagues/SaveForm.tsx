"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import type { LeagueActionState } from "@/app/actions/leagues";
import { isFocusLost } from "@/app/client/lib/focus";
import { Button } from "@/app/client/components/ui/Button";

interface SaveFormProps {
    save: (form: FormData) => Promise<LeagueActionState>;
    button: string;
    saved: string;
    children: ReactNode;
}

/** One setting of the league with its own button. */
export function SaveForm({ save, button, saved, children }: SaveFormProps) {
    const [pending, start] = useTransition();
    const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
    const saveRef = useRef<HTMLButtonElement>(null);
    // The button is disabled while saving, which drops the focus.
    useEffect(() => {
        if (result && !pending && isFocusLost()) saveRef.current?.focus();
    }, [result, pending]);
    return (
        <form
            noValidate
            onChange={() => setResult(null)}
            onSubmit={(e) => {
                e.preventDefault(); // not a form action: React would empty the form after an error
                const form = new FormData(e.currentTarget);
                start(async () => {
                    const error = await save(form);
                    setResult(error ? { ok: false, text: error.message } : { ok: true, text: saved });
                });
            }}
        >
            {children}
            <div className="mt-3 flex flex-wrap items-center gap-3">
                <Button ref={saveRef} type="submit" size="sm" variant="brand" pending={pending}>{button}</Button>
                <span role="status" style={{ fontSize: 13, color: result?.ok ? "var(--win-ink)" : "var(--loss-ink)" }}>{result?.text}</span>
            </div>
        </form>
    );
}
