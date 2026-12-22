interface SectionHeadProps {
    title: string;
    chip?: string;
}

export function SectionHead({ title, chip }: SectionHeadProps) {
    return (
        <div className="flex items-baseline justify-between gap-3" style={{ marginBottom: 10 }}>
            <div
                className="font-display"
                style={{ fontSize: 18, fontWeight: 700, letterSpacing: -0.3 }}
            >
                {title}
            </div>
            {chip && <div className="flex-shrink-0" style={{ fontSize: 12, color: "var(--ink2)" }}>{chip}</div>}
        </div>
    );
}
