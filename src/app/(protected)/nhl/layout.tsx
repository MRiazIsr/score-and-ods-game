import type { ReactNode } from "react";
import { SportToggle } from "@/app/client/components/stadium/SportToggle";
import { NhlHead } from "./NhlHead";

export default function NhlLayout({ children }: { children: ReactNode }) {
    return (
        // The width and the top are those of the leagues page, so the switch stays in place.
        <div className="mx-auto w-full max-w-[1200px] px-4 pb-12 pt-6 md:px-6" style={{ display: "grid", gap: 20 }}>
            <div>
                <SportToggle active="hockey" />
            </div>
            <NhlHead />
            {children}
        </div>
    );
}
