import { expect, test } from "bun:test";
import { roundLabel } from "./stageLabel";

const t = (key: string, values?: Record<string, unknown>) =>
    key === "competition.mdLabel" ? `MD ${values?.md}` : key === "competition.stage.LAST_16" ? "Round of 16" : key;

test("a league match shows its matchday", () => {
    expect(roundLabel(t, { matchday: 17, stage: "REGULAR_SEASON" })).toBe("MD 17");
});

test("a knockout match shows its stage, never matchday 0", () => {
    expect(roundLabel(t, { matchday: 0, stage: "LAST_16" })).toBe("Round of 16");
});

test("nothing to show without a matchday in a league", () => {
    expect(roundLabel(t, { matchday: 0, stage: "REGULAR_SEASON" })).toBe("");
});
