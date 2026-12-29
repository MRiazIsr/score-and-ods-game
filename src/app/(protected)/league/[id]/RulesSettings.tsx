"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { setLeagueRules } from "@/app/actions/leagues";
import { SaveForm } from "@/app/client/components/leagues/SaveForm";
import { Input } from "@/app/client/components/ui/Input";
import type { RulePoints } from "@/app/server/modules/scoring";
import { SCORING_RULES } from "@/app/server/modules/scoring/standard";

const KEYS = ["exact", "goalDiff", "outcome"] as const;

/** An empty field is no number, and not a zero. */
const read = (form: FormData, key: string) => {
    const typed = String(form.get(key)).trim();
    return typed ? Number(typed) : NaN;
};

/** What a prediction earns in the league: by our rules, or by the points of its owner. */
export function RulesSettings({ leagueId, points, own }: { leagueId: string; points: RulePoints; own: boolean }) {
    const t = useTranslations("privateLeague.rules");
    const [chosen, setChosen] = useState(own);
    return (
        <SaveForm
            save={(form) => setLeagueRules(leagueId, chosen ? { exact: read(form, "exact"), goalDiff: read(form, "goalDiff"), outcome: read(form, "outcome") } : null)}
            button={t("save")}
            saved={t("saved")}
        >
            <fieldset>
                <legend className="eyebrow" style={{ marginBottom: 6 }}>{t("heading")}</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                    {([false, true] as const).map((value) => (
                        <label
                            key={String(value)}
                            className="flex cursor-pointer items-center gap-3"
                            style={{ minHeight: 48, padding: "8px 14px", background: "var(--card)", border: "1.5px solid var(--line)", borderRadius: "var(--r-md)" }}
                        >
                            <input
                                type="radio"
                                name="rules"
                                checked={value === chosen}
                                onChange={() => setChosen(value)}
                                style={{ width: 18, height: 18, flexShrink: 0, accentColor: "var(--brand)" }}
                            />
                            <span>
                                <span className="block" style={{ fontSize: 15, fontWeight: 600 }}>{t(value ? "own" : "ours")}</span>
                                <span className="block text-ink2" style={{ fontSize: 13, lineHeight: 1.4 }}>{value ? t("ownHint") : t("oursHint", SCORING_RULES)}</span>
                            </span>
                        </label>
                    ))}
                </div>
            </fieldset>
            {chosen && (
                <div className="mt-3 grid grid-cols-3 items-end gap-3">
                    {KEYS.map((key) => <Input key={key} id={`rules-${key}`} name={key} type="number" label={t(key)} placeHolder="" value={String(points[key])} autoComplete="off" required />)}
                </div>
            )}
            <p className="text-ink2" style={{ fontSize: 13, lineHeight: 1.5, marginTop: chosen ? 0 : 8 }}>{t("hint")}</p>
        </SaveForm>
    );
}
