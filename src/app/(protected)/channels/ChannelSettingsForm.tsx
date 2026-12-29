"use client";

import { startTransition, useActionState, useCallback, useMemo, useState } from "react";
import { unstable_rethrow } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import type { ChannelSettingsState } from "@/app/actions/channelLeagues";
import { TournamentPicker } from "@/app/client/components/leagues/TournamentPicker";
import { ErrorNotification } from "@/app/client/components/ui/ErrorNotice";
import { Input } from "@/app/client/components/ui/Input";
import { SubmitButton } from "@/app/client/components/ui/SubmitButton";
import { useFailure } from "@/app/client/lib/useFailure";
import { useHydrated } from "@/app/client/lib/useHydrated";
import { withOffset, zoneName } from "@/app/client/lib/zoneName";
import { LEAGUE_NAME_MAX } from "@/app/lib/leagueName";
import type { ChannelSettings } from "@/app/server/db/repositories/channelLeagueRepository";
import { isTimeZone, localDay, zonedInstant } from "@/app/server/modules/telegram/schedule";

const DEFAULT_ZONE = "Europe/Moscow";
const NEW: Omit<ChannelSettings, "timeZone"> = { name: "", mode: "ALL", gamesTime: "12:00", resultsTime: "09:00" };

/** The zone of this browser. Some report one that Intl itself does not accept. */
function browserZone(): string {
    const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
    return isTimeZone(timeZone) ? timeZone : DEFAULT_ZONE;
}

/** By offset, then by name. */
function zoneOptions(extra: string[], nameOf: (id: string) => string, locale: string, now: Date): { id: string; label: string }[] {
    // The further east, the earlier it is noon.
    const noon = (zone: string) => zonedInstant(now.toISOString().slice(0, 10), "12:00", zone).getTime();
    return [...new Set([...Intl.supportedValuesOf("timeZone"), ...extra])]
        .map((id) => ({ id, label: withOffset(nameOf(id), id, now), noon: noon(id) }))
        .sort((a, b) => b.noon - a.noon || a.label.localeCompare(b.label, locale));
}

/** The browser can know a zone by another id than the server. */
const zoneNameOf = (id: string, { names, locale }: { names: Record<string, string>; locale: string }) => names[id] ?? zoneName(id, locale);

interface ChannelSettingsFormProps {
    action: (state: ChannelSettingsState, form: FormData) => Promise<ChannelSettingsState>;
    /** Without them it is a new league. */
    settings?: ChannelSettings;
    /** From zoneNames, by id. */
    names: Record<string, string>;
}

export default function ChannelSettingsForm({ action, settings, names }: ChannelSettingsFormProps) {
    const t = useTranslations("channels");
    const locale = useLocale();
    const hydrated = useHydrated();
    const failure = useFailure();
    const [state, submit, pending] = useActionState<ChannelSettingsState, FormData>(
        (last, form) => action(last, form).catch((err) => {
            unstable_rethrow(err); // the redirect to a new league
            return { message: failure(err, t("errors.failed")) };
        }),
        {},
    );
    const [edited, setEdited] = useState(false);
    const initial = settings ?? NEW;
    const [chosenZone, setZone] = useState(settings?.timeZone);
    // The block with the games changes it too. An old value here would switch it back with the next save.
    const [mode, setMode] = useState({ saved: initial.mode, chosen: initial.mode });
    if (mode.saved !== initial.mode) setMode({ saved: initial.mode, chosen: initial.mode });
    const [gamesTime, setGamesTime] = useState(initial.gamesTime);
    const [resultsTime, setResultsTime] = useState(initial.resultsTime);
    const [now] = useState(() => new Date());

    const own = hydrated ? browserZone() : null;
    const zone = chosenZone ?? own ?? DEFAULT_ZONE;
    // Kept from the first render: every action brings equal but new names, and the list is slow to build.
    const [list, setList] = useState({ locale, names, stored: settings?.timeZone });
    if (list.locale !== locale) setList({ ...list, locale, names });
    const nameOf = useCallback((id: string) => zoneNameOf(id, list), [list]);
    const zones = useMemo(() => own && zoneOptions(list.stored ? [list.stored, own] : [own], nameOf, list.locale, now), [own, nameOf, list, now]);

    /** The same moment on the admin's own clock. */
    const ownTime = (time: string) => {
        if (!own || own === zone || !time) return undefined;
        const day = localDay(now, zone);
        const at = zonedInstant(day, time, zone);
        const ownDay = localDay(at, own);
        const text = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: own }).format(at);
        return t(ownDay === day ? "form.own" : ownDay < day ? "form.ownPrevious" : "form.ownNext", { time: text, zone: nameOf(own) });
    };

    return (
        <form
            noValidate
            onChange={() => setEdited(true)}
            // Not `action`: React would reset the fields after an answer with an error.
            onSubmit={(e) => {
                e.preventDefault();
                const form = new FormData(e.currentTarget);
                setEdited(false);
                startTransition(() => submit(form));
            }}
        >
            {/* The name of a league is changed in the tab of the league. */}
            {settings ? <input type="hidden" name="name" value={settings.name} /> : <Input
                id="channel-name"
                name="name"
                type="text"
                label={t("form.name")}
                placeHolder={t("form.namePlaceholder")}
                hint={t("form.nameHint", { max: LEAGUE_NAME_MAX })}
                value={initial.name}
                error={state.errors?.name}
                autoComplete="off"
                required
            />}
            {!settings && <div style={{ marginTop: 20 }}><TournamentPicker ticked={["PL"]} /></div>}
            <fieldset style={{ margin: "20px 0" }}>
                <legend className="eyebrow" style={{ marginBottom: 6 }}>{t("form.mode")}</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                    {(["ALL", "SELECTED"] as const).map((value) => (
                        <label
                            key={value}
                            className="flex cursor-pointer items-center gap-3"
                            style={{
                                minHeight: 48,
                                padding: "10px 14px",
                                background: "var(--card)",
                                border: "1.5px solid var(--line)",
                                borderRadius: "var(--r-md)",
                            }}
                        >
                            <input
                                type="radio"
                                name="mode"
                                value={value}
                                checked={value === mode.chosen}
                                onChange={() => setMode({ ...mode, chosen: value })}
                                style={{ width: 18, height: 18, flexShrink: 0, accentColor: "var(--brand)" }}
                            />
                            <span>
                                <span className="block" style={{ fontSize: 15, fontWeight: 600 }}>{t(`form.${value}`)}</span>
                                <span className="block text-ink2" style={{ fontSize: 13, lineHeight: 1.4 }}>{t(`form.${value}Hint`)}</span>
                            </span>
                        </label>
                    ))}
                </div>
            </fieldset>
            <div style={{ marginBottom: 14 }}>
                <label htmlFor="channel-zone" className="eyebrow block" style={{ marginBottom: 6 }}>{t("form.timeZone")}</label>
                <select
                    id="channel-zone"
                    name="timeZone"
                    value={zone}
                    onChange={(e) => setZone(e.target.value)}
                    aria-invalid={!!state.errors?.timeZone}
                    aria-describedby={state.errors?.timeZone ? "channel-zone-error" : undefined}
                    style={{
                        width: "100%",
                        minHeight: 48,
                        padding: "10px 14px",
                        background: "var(--card)",
                        color: "var(--ink)",
                        fontSize: 16,
                        border: "1.5px solid var(--field-line)",
                        borderRadius: "var(--r-md)",
                    }}
                >
                    {zones ? zones.map(({ id, label }) => <option key={id} value={id}>{label}</option>) : <option value={zone}>{names[zone] ?? zone}</option>}
                </select>
                {state.errors?.timeZone && (
                    <p id="channel-zone-error" style={{ marginTop: 6, fontSize: 13, color: "var(--brand-ink)" }}>{state.errors.timeZone}</p>
                )}
            </div>
            <div className="grid gap-x-4 sm:grid-cols-2">
                <Input
                    id="channel-games-time"
                    name="gamesTime"
                    type="time"
                    label={t("form.gamesTime")}
                    placeHolder=""
                    value={initial.gamesTime}
                    onChange={(e) => setGamesTime(e.target.value)}
                    hint={ownTime(gamesTime)}
                    keepHint
                    error={state.errors?.gamesTime}
                    required
                />
                <Input
                    id="channel-results-time"
                    name="resultsTime"
                    type="time"
                    label={t("form.resultsTime")}
                    placeHolder=""
                    value={initial.resultsTime}
                    onChange={(e) => setResultsTime(e.target.value)}
                    hint={ownTime(resultsTime)}
                    keepHint
                    error={state.errors?.resultsTime}
                    required
                />
            </div>
            {/* By the button: at the top of the form it is out of sight on a phone. */}
            <ErrorNotification error={state.message ?? state.errors?.mode} trigger={state} />
            <SubmitButton buttonText={t(settings ? "form.save" : "create")} pending={pending} />
            <p role="status" style={{ fontSize: 13, color: "var(--success)", marginTop: 8 }}>{!pending && !edited && state.saved ? t("form.saved") : null}</p>
        </form>
    );
}
