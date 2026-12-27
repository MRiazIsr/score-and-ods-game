"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { removeLeaguePrizes, saveLeaguePrizeNote, saveLeaguePrizes } from "@/app/actions/prizes";
import { LeagueAction } from "@/app/client/components/leagues/LeagueAction";
import { PrizePicture } from "@/app/client/components/leagues/LeaguePictures";
import { SaveForm } from "@/app/client/components/leagues/SaveForm";
import { Button } from "@/app/client/components/ui/Button";
import { Input } from "@/app/client/components/ui/Input";
import { Segmented } from "@/app/client/components/ui/Segmented";
import { TOURNAMENTS, type TournamentCode } from "@/app/server/modules/leagues/tournaments";
import type { PrizeSettings as Settings } from "@/app/server/services/prizes";

// The limits of services/prizes.ts, which checks them; here they only shape the form.
const NOTE_MAX = 200;
const ROWS_MAX = 10;
const KINDS = ["WEEK", "SEASON", "DATES"] as const;
type Kind = (typeof KINDS)[number];

/** The block "Prizes" of "Manage the league". */
export function PrizeSettings({ leagueId, settings, canUpload }: { leagueId: string; settings: Settings; canUpload: boolean }) {
    const t = useTranslations("prizes");
    const [kind, setKind] = useState<Kind>("WEEK");
    const [chosen, setChosen] = useState<TournamentCode>();
    // A tournament stays chosen only while its season runs.
    const tournament = settings.seasonTournaments.find((code) => code === chosen) ?? settings.seasonTournaments[0];
    const period = settings.periods.find((p) => p.kind === kind && (kind !== "SEASON" || p.tournament === tournament));
    // The fields are emptied when the period goes away. Not when it appears: the form would lose its "saved".
    const [seen, setSeen] = useState({ id: period?.id, gone: 0 });
    if (seen.id !== period?.id) setSeen({ id: period?.id, gone: period ? seen.gone : seen.gone + 1 });

    return (
        <section aria-labelledby="prizes-settings-heading">
            <h3 id="prizes-settings-heading" style={{ fontSize: 14, fontWeight: 700 }}>{t("heading")}</h3>
            <p className="text-ink2" style={{ fontSize: 13, lineHeight: 1.5, margin: "4px 0 10px" }}>{t("settings.rules")}</p>
            <Segmented ariaLabel={t("settings.kind")} options={KINDS.map((id) => ({ id, label: t(`settings.${id}`) }))} value={kind} onChange={setKind} />

            {kind === "SEASON" && !tournament ? (
                <p className="text-ink2" style={{ fontSize: 14, marginTop: 12 }}>{t("settings.noSeason")}</p>
            ) : (
                <div className="mt-3 grid gap-3">
                    {kind === "SEASON" && settings.seasonTournaments.length > 1 && (
                        <Segmented
                            ariaLabel={t("settings.tournament")}
                            options={settings.seasonTournaments.map((id) => ({ id, label: TOURNAMENTS[id].name }))}
                            value={tournament}
                            onChange={setChosen}
                        />
                    )}
                    <PeriodForm
                        key={`${kind} ${tournament} ${seen.gone}`}
                        leagueId={leagueId}
                        kind={kind}
                        tournament={kind === "SEASON" ? tournament : undefined}
                        period={period}
                        today={settings.today}
                        canUpload={canUpload}
                    />
                    {period && (
                        <LeagueAction
                            key={period.id}
                            label={t("settings.off")}
                            question={t("settings.offQuestion")}
                            confirm={t("settings.offConfirm")}
                            action={() => removeLeaguePrizes(leagueId, { kind, tournament: kind === "SEASON" ? tournament : undefined })}
                        />
                    )}
                </div>
            )}

            <div style={{ marginTop: 16 }}>
                <SaveForm save={(form) => saveLeaguePrizeNote(leagueId, String(form.get("note")))} button={t("settings.saveNote")} saved={t("settings.noteSaved")}>
                    <label htmlFor="prize-note" style={{ display: "block", fontSize: 14, fontWeight: 700, marginBottom: 6 }}>{t("settings.note")}</label>
                    <textarea
                        key={settings.note}
                        id="prize-note"
                        name="note"
                        rows={3}
                        maxLength={NOTE_MAX}
                        defaultValue={settings.note ?? ""}
                        aria-describedby="prize-note-hint"
                        style={{ width: "100%", padding: "10px 14px", background: "var(--card)", color: "var(--ink)", fontSize: 16, border: "1.5px solid var(--field-line)", borderRadius: "var(--r-md)" }}
                    />
                    <p id="prize-note-hint" className="text-ink2" style={{ fontSize: 13 }}>{t("settings.noteHint", { max: NOTE_MAX })}</p>
                </SaveForm>
            </div>
        </section>
    );
}

interface PeriodFormProps {
    leagueId: string;
    kind: Kind;
    tournament?: TournamentCode;
    period: Settings["periods"][number] | undefined;
    today: string;
    canUpload: boolean;
}

/** What the fields of a prize start with. `fresh`: added here, with the next free place filled in for the owner. */
interface Row { id: number; from: number; to?: number; text?: string; picture?: string; range?: boolean; fresh?: boolean }

/** The prizes of one period with its own button. */
function PeriodForm({ leagueId, kind, tournament, period, today, canUpload }: PeriodFormProps) {
    const t = useTranslations("prizes.settings");
    const top = period?.prizes.flatMap((p) => ("from" in p ? [p] : [])) ?? [];
    const bottom = period?.prizes.flatMap((p) => ("fromBottom" in p ? [p] : []))[0];
    const [rows, setRows] = useState<Row[]>(() => top.length ? top.map((p, id) => ({ ...p, id, range: p.to > p.from })) : [{ id: 0, from: 1, fresh: true }]);
    const [bottomPicture, setBottomPicture] = useState(bottom?.picture);
    const nextRow = useRef(rows.length);
    const change = (id: number, part: Partial<Row>) => setRows((old) => old.map((r) => (r.id === id ? { ...r, ...part } : r)));
    const sorted = (pictures: (string | undefined)[]) => pictures.filter(Boolean).sort().join();
    const picturesChanged = sorted([...rows.map((r) => r.picture), bottomPicture]) !== sorted(period?.prizes.map((p) => p.picture) ?? []);
    const begun = kind === "DATES" && !!period && period.from <= today;

    const save = (form: FormData) => {
        const text = (name: string) => String(form.get(name) ?? "").trim();
        const bottomPlace = text("bottom-place");
        const bottomText = text("bottom-text");
        return saveLeaguePrizes(leagueId, {
            kind,
            tournament,
            repeats: form.has("repeats"),
            from: text("from") || undefined,
            to: text("to") || undefined,
            rows: rows.flatMap(({ id, from, picture, fresh }) => {
                const [first, last, prize] = [text(`first-${id}`), text(`last-${id}`), text(`text-${id}`)];
                const untouched = !prize && !picture && !last && (!first || (fresh && first === String(from)));
                return untouched ? [] : [{ from: Number(first), to: Number(last || first), text: prize, picture }];
            }),
            bottom: bottomPlace || bottomText || bottomPicture ? { place: Number(bottomPlace || 1), text: bottomText, picture: bottomPicture } : null,
        });
    };

    const addRow = (form: HTMLFormElement) => {
        const values = new FormData(form);
        const used = rows.flatMap((r) => [Number(values.get(`first-${r.id}`)), Number(values.get(`last-${r.id}`))]);
        setRows([...rows, { id: nextRow.current++, from: Math.max(0, ...used) + 1, fresh: true }]);
    };
    const switchRange = ({ id, range }: Row, form: HTMLFormElement) =>
        change(id, range ? { range: false } : { range: true, to: Number(new FormData(form).get(`first-${id}`)) + 1 });

    const number = (id: string, label: string, value?: number, placeHolder = "") => (
        <div style={{ width: 92 }}>
            <Input id={id} name={id} type="number" label={label} placeHolder={placeHolder} value={value === undefined ? undefined : String(value)} />
        </div>
    );

    return (
        <SaveForm save={save} button={t("save")} saved={t("saved")}>
            {period && <p className="text-ink2" style={{ fontSize: 13, lineHeight: 1.5, marginBottom: 10 }}>{t("seen")}</p>}
            {kind === "WEEK" && (
                <label className="flex cursor-pointer items-center gap-3" style={{ minHeight: 44, fontSize: 15, fontWeight: 600, marginBottom: 6 }}>
                    <input type="checkbox" name="repeats" defaultChecked={!period || period.to === null} style={{ width: 18, height: 18, accentColor: "var(--brand)" }} />
                    {t("repeat")}
                </label>
            )}
            {kind === "DATES" && (begun ? (
                <p style={{ fontSize: 14, marginBottom: 10 }}>{t("fixedDates", { from: period.from, to: period.to! })}</p>
            ) : (
                <div className="flex flex-wrap gap-3">
                    <Input id="from" name="from" type="date" label={t("from")} placeHolder="" value={period?.from} />
                    <Input id="to" name="to" type="date" label={t("to")} placeHolder="" value={period?.to ?? undefined} />
                </div>
            ))}
            {rows.map((row, i) => (
                <fieldset key={row.id} className="flex flex-wrap items-start gap-x-2">
                    <legend className="sr-only">{t("text")} {i + 1}</legend>
                    {number(`first-${row.id}`, t(row.range ? "placeFrom" : "place"), row.from)}
                    {row.range && number(`last-${row.id}`, t("placeTo"), row.to)}
                    <Button variant="outline" size="sm" className="mt-6 h-[50px]" onClick={(e) => switchRange(row, e.currentTarget.form!)}>{t(row.range ? "single" : "range")}</Button>
                    <div className="min-w-[180px] flex-1">
                        <Input id={`text-${row.id}`} name={`text-${row.id}`} type="text" label={t("text")} placeHolder="" value={row.text} autoComplete="off" />
                    </div>
                    {canUpload && <PrizePicture leagueId={leagueId} picture={row.picture} onChange={(picture) => change(row.id, { picture })} />}
                    <Button variant="outline" size="sm" className="mt-6 h-[50px]" aria-label={t("removePrize", { n: i + 1 })} onClick={() => setRows(rows.filter((r) => r !== row))}>×</Button>
                </fieldset>
            ))}
            {rows.length < ROWS_MAX && (
                <Button variant="outline" size="sm" onClick={(e) => addRow(e.currentTarget.form!)}>{t("addPrize")}</Button>
            )}
            <fieldset className="mt-4 flex flex-wrap items-start gap-x-2" aria-describedby="bottom-hint">
                <legend style={{ fontSize: 14, fontWeight: 700, marginBottom: 6 }}>{t("bottom")}</legend>
                {number("bottom-place", t("place"), bottom?.fromBottom, "1")}
                <div className="min-w-[180px] flex-1">
                    <Input id="bottom-text" name="bottom-text" type="text" label={t("text")} placeHolder="" value={bottom?.text} autoComplete="off" />
                </div>
                {canUpload && <PrizePicture leagueId={leagueId} picture={bottomPicture} onChange={setBottomPicture} />}
                <p id="bottom-hint" className="w-full text-ink2" style={{ fontSize: 13, marginTop: -8 }}>{t("bottomHint")}</p>
            </fieldset>
            {picturesChanged && <p role="status" style={{ fontSize: 13, marginTop: 10 }}>{t("picturesChanged")}</p>}
        </SaveForm>
    );
}
