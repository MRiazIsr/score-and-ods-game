"use client";

import { useEffect, useRef } from "react";
import { isFocusLost } from "@/app/client/lib/focus";
import { Button } from "./Button";

export const SubmitButton = ({ buttonText, pending }: { buttonText: string; pending: boolean }) => {
    const ref = useRef<HTMLButtonElement>(null);
    const wasPending = useRef(false);

    // Disabling the button dropped the focus: put it on the first wrong field, or back here.
    useEffect(() => {
        if (wasPending.current && !pending && isFocusLost()) {
            (ref.current?.form?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? ref.current)?.focus();
        }
        wasPending.current = pending;
    }, [pending]);

    return (
        <Button ref={ref} type="submit" size="lg" pending={pending} className="relative w-full">
            <span style={{ opacity: pending ? 0 : 1 }}>{buttonText}</span>
            {pending && (
                <span
                    style={{
                        position: "absolute",
                        inset: 0,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                    }}
                >
                    <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24">
                        <circle
                            cx="12"
                            cy="12"
                            r="10"
                            stroke="currentColor"
                            strokeWidth="4"
                            fill="none"
                            opacity="0.25"
                        />
                        <path
                            fill="currentColor"
                            opacity="0.75"
                            d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                        />
                    </svg>
                </span>
            )}
        </Button>
    );
};
