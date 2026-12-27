import Link from "next/link";
import { PendingBar } from "./PendingBar";

interface LinkTabsProps {
    items: { href: string; label: string; active: boolean }[];
    ariaLabel: string;
}

/**
 * Looks like Segmented, but every choice is a page of its own. The browser keeps a preloaded page for up to 5 minutes:
 * an action that changes one of these pages must call revalidatePath.
 */
export function LinkTabs({ items, ariaLabel }: LinkTabsProps) {
    return (
        <nav aria-label={ariaLabel} className="card md-tabs-scroll flex w-fit max-w-full gap-0.5 overflow-x-auto p-[3px]" style={{ borderRadius: "var(--r-md)" }}>
            {items.map(({ href, label, active }) => (
                <Link
                    key={href}
                    href={href}
                    prefetch
                    aria-current={active ? "page" : undefined}
                    className="focus-inset relative shrink-0 whitespace-nowrap px-2.5 py-[7px] sm:px-3.5"
                    style={{
                        fontSize: 13,
                        fontWeight: 600,
                        borderRadius: "var(--r-sm)",
                        background: active ? "var(--red-fill)" : "transparent",
                        color: active ? "var(--on-fill)" : "var(--ink2)",
                    }}
                >
                    {label}
                    <PendingBar />
                </Link>
            ))}
        </nav>
    );
}
