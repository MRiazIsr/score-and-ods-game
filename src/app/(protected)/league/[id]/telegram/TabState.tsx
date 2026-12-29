"use client";

import { type ReactNode, useEffect, useRef } from "react";

/** Around both states of the tab. After a switch the pressed button is gone, so the new state is shown from its top and gets the focus. */
export function TabState({ on, children }: { on: boolean; children: ReactNode }) {
    const top = useRef<HTMLDivElement>(null);
    const was = useRef(on);
    useEffect(() => {
        if (was.current === on) return;
        was.current = on;
        top.current?.scrollIntoView();
        top.current?.focus({ preventScroll: true });
    }, [on]);
    return <div ref={top} tabIndex={-1} className="grid max-w-[760px] scroll-mt-20 grid-cols-[minmax(0,1fr)] gap-7 outline-none">{children}</div>;
}
