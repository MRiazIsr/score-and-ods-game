// Stadium design tokens — ported from the Pick The Score design bundle.
// Deep navy (#1E3A8A) is the accent; deep red (#9D0010) is the brand surface.
// Body ink stays conservative near-black so text remains readable on bone paper.
// Color values live in src/app/globals.css.

export const S1 = {
  bg: "var(--paper)",
  ink: "var(--ink)",
  ink2: "var(--ink2)",
  line: "var(--line)",
  card: "var(--card)",
  brand: "var(--brand)",
  brandSoft: "var(--brand-soft)",
  brandInk: "var(--brand-ink)",
  accent: "var(--accent)",
  danger: "var(--danger)",
  chip: "var(--chip)",
  shadow: "0 1px 0 rgba(0,0,0,0.04), 0 8px 24px rgba(15,25,15,0.06)",
  font: '"Inter", -apple-system, system-ui, sans-serif',
  display: '"Space Grotesk", "Inter", system-ui, sans-serif',
  hand: '"Architects Daughter", cursive',
  mono: '"JetBrains Mono", ui-monospace, monospace',
} as const;
