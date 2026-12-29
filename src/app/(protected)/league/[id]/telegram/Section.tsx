import type { ReactNode } from "react";
import { SectionHead } from "@/app/client/components/stadium/SectionHead";

export function Section({ title, children }: { title: string; children: ReactNode }) {
    return (
        <section>
            <SectionHead title={title} />
            <div className="card p-4">{children}</div>
        </section>
    );
}

export const Note = ({ children }: { children: ReactNode }) => <p className="text-ink2" style={{ fontSize: 14, lineHeight: 1.5 }}>{children}</p>;
