interface SegmentedProps<T extends string> {
    options: readonly { id: T; label: string }[];
    value: T;
    onChange: (id: T) => void;
    ariaLabel?: string;
    disabled?: boolean;
}

/** One choice out of a few, side by side. Scrolls sideways when the labels do not fit. */
export function Segmented<T extends string>({ options, value, onChange, ariaLabel, disabled }: SegmentedProps<T>) {
    return (
        <div role="group" aria-label={ariaLabel} className="card md-tabs-scroll flex w-fit max-w-full gap-0.5 overflow-x-auto p-[3px]" style={{ borderRadius: "var(--r-md)" }}>
            {options.map(({ id, label }) => {
                const active = id === value;
                return (
                    <button
                        key={id}
                        type="button"
                        aria-pressed={active}
                        disabled={disabled}
                        onClick={() => onChange(id)}
                        className="focus-inset flex-shrink-0 whitespace-nowrap px-2.5 py-[7px] sm:px-3.5"
                        style={{
                            fontSize: 13,
                            fontWeight: 600,
                            borderRadius: "var(--r-sm)",
                            background: active ? "var(--red-fill)" : "transparent",
                            color: active ? "var(--on-fill)" : "var(--ink2)",
                            transition: "background 0.15s, color 0.15s",
                        }}
                    >
                        {label}
                    </button>
                );
            })}
        </div>
    );
}
