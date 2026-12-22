import type { Config } from "tailwindcss";

export default {
    content: [
        "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
        "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
        "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
    ],
    theme: {
        extend: {
            spacing: {
                header: "5rem",
            },
            colors: {
                // Stadium palette — values live in src/app/globals.css
                paper: "var(--paper)",
                ink: "var(--ink)",
                ink2: "var(--ink2)",
                line: "var(--line)",
                brand: "var(--brand)",
                "brand-soft": "var(--brand-soft)",
                "brand-ink": "var(--brand-ink)",
                accent: "var(--accent)",
            },
            fontFamily: {
                sans: ['var(--font-inter)', "-apple-system", "system-ui", "sans-serif"],
                display: ['var(--font-display)', "Inter", "system-ui", "sans-serif"],
                hand: ['var(--font-hand)', "cursive"],
                mono: ['var(--font-mono)', "ui-monospace", "monospace"],
            },
            boxShadow: {
                s1: "0 1px 0 rgba(0,0,0,0.04), 0 8px 24px rgba(15,25,15,0.06)",
            },
        },
    },
    plugins: [],
} satisfies Config;
