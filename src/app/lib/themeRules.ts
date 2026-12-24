/** For tests only: the tokens of globals.css and what is written on what. */
import { readFileSync } from "fs";
import { join } from "path";
import { contrast } from "./look";

const css = readFileSync(join(__dirname, "../globals.css"), "utf8");
export const block = (selector: string): Record<string, string> => {
    const body = css.split(`${selector} {`)[1].split("\n}")[0];
    return Object.fromEntries([...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]]));
};
export const light = block(":root");
export const dark = { ...light, ...block(':root[data-theme="dark"]') };

/** Text and what it is written on. */
const TEXT: [string, string[]][] = [
    ["--ink", ["--paper", "--card", "--brand-soft"]],
    ["--ink2", ["--paper", "--card", "--line", "--line-soft"]],
    ["--brand", ["--paper", "--card", "--brand-soft"]],
    ["--brand-ink", ["--paper", "--card"]],
    ["--headline-red", ["--paper"]],
    ["--on-fill", ["--brand-fill", "--red-fill", "--dark-fill", "--busy-fill", "--logo-fill", "--logo-football"]],
    ["--plate-ink", ["--plate", "--plate-raised"]],
    ["--chip-ink", ["--line-soft"]],
    ["--live-ink", ["--live-soft", "--live-wash"]],
    ["--win-ink", ["--win-soft", "--card"]],
    ["--loss-ink", ["--loss-soft", "--error-wash", "--card"]],
    ["--success", ["--card", "--paper"]],
];

/** The pairs of TEXT that do not reach 4.5:1. */
export const weakText = (tokens: Record<string, string>) =>
    TEXT.flatMap(([fg, backgrounds]) =>
        backgrounds
            .map((bg) => ({ fg, bg, ratio: contrast(tokens[fg], tokens[bg]) }))
            .filter(({ ratio }) => ratio < 4.5),
    );
