import type { ReactNode } from "react";
import { NhlHead } from "./NhlHead";

export default function NhlLayout({ children }: { children: ReactNode }) {
    return (
        <div className="mx-auto w-full max-w-[1080px] px-4 pb-12 pt-6 sm:px-6 md:pt-8" style={{ display: "grid", gap: 24 }}>
            <NhlHead />
            {children}
        </div>
    );
}
