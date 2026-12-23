"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { X } from "lucide-react";
import type { BetPick } from "@prisma/client";
import { getBetsData, placeBets, type PlaceBetsInput } from "@/app/actions/bets";
import { Spinner } from "@/app/client/components/ui/Spinner";
import { focusOnMount } from "@/app/client/lib/focus";
import { Chip } from "@/app/client/components/stadium/Chip";
import { SectionHead } from "@/app/client/components/stadium/SectionHead";
import { CompetitionDropdown } from "@/app/client/components/ui/CompetitionDropdown";
import { possiblePayout, totalOdds } from "@/app/client/lib/betMath";
import { stageLabel } from "@/app/client/lib/stageLabel";
import type { Competition } from "@/app/server/modules/competitions/types";
import type { BetLeaderboardRow } from "@/app/server/db/repositories/betRepository";
import type { BetMatch, BetsData, BetSlipView, BetTeam } from "@/app/server/services/BetsService";

const TABS = ["matches", "slips", "leaderboard", "rules"] as const;
const RULES = ["odds", "express", "time", "cancelled", "final", "coins"] as const;
/** Stages where the matchday alone names the round. */
const LEAGUE_STAGES = ["", "REGULAR_SEASON", "LEAGUE_STAGE", "GROUP_STAGE"];

const card = { background: "var(--card)", border: "1px solid var(--line)", borderRadius: 10 } as const;
const muted = { fontSize: 13, color: "var(--ink2)" } as const;

/** Shown side by side, in this order. */
const MARKETS: BetPick[][] = [
    ["HOME", "DRAW", "AWAY"],
    ["HOME_DRAW", "HOME_AWAY", "DRAW_AWAY"],
    ["OVER_2_5", "UNDER_2_5"],
];
const PICK_GAP = 6;

interface Slip {
    roundId: string;
    /** `stake` is what the player typed for this pick as a single. */
    picks: { matchId: number; pick: BetPick; stake: string }[];
}

interface SelectedPick {
    match: BetMatch;
    pick: BetPick;
    odds: string;
    stake: string;
}

interface Props {
    competitions: Competition[];
    defaultCompetitionId: number;
    currentUserId?: string;
}

function useFormat() {
    const t = useTranslations();
    const tag = useLocale() === "ru" ? "ru-RU" : "en-GB";
    return {
        coins: (n: number) => n.toLocaleString(tag),
        signed: (n: number) => (n > 0 ? "+" : "") + n.toLocaleString(tag),
        kickoff: (iso: string) =>
            new Date(iso).toLocaleString(tag, {
                weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
            }),
        round: ({ stage, matchday }: { stage: string; matchday: number }) =>
            [
                LEAGUE_STAGES.includes(stage) ? "" : stageLabel(t, stage),
                matchday > 0 ? t("competition.mdLabel", { md: matchday }) : "",
            ].filter(Boolean).join(" · "),
    };
}

const pickText = (t: ReturnType<typeof useTranslations<"bets">>, pick: BetPick, match: BetMatch) =>
    `${t(`pick.${pick}`)} · ${t(`pickLabel.${pick}`, { home: match.home.name, away: match.away.name })}`;

export default function BetsClient({ competitions, defaultCompetitionId, currentUserId }: Props) {
    const t = useTranslations("bets");
    const format = useFormat();
    const [competitionId, setCompetitionId] = useState(defaultCompetitionId);
    const [data, setData] = useState<BetsData | null>(null);
    const [loading, setLoading] = useState(true);
    const [tab, setTab] = useState<(typeof TABS)[number]>("matches");
    const [slip, setSlip] = useState<Slip | null>(null);
    const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
    // Only the latest request may write: a slow answer for another competition is dropped.
    const requestRef = useRef(0);

    const load = useCallback(async (id: number) => {
        const request = ++requestRef.current;
        const fresh = await getBetsData(id).catch(() => null);
        if (request !== requestRef.current) return;
        setData(fresh);
        setLoading(false);
    }, []);

    useEffect(() => {
        load(competitionId);
    }, [competitionId, load]);

    const selectCompetition = (id: number) => {
        if (id === competitionId) return;
        setCompetitionId(id);
        setData(null);
        setLoading(true);
        setSlip(null);
        setNotice(null);
    };

    const toggle = (roundId: string, matchId: number, pick: BetPick) => {
        setSlip((current) => {
            const picks = current?.roundId === roundId ? current.picks : [];
            const others = picks.filter((p) => p.matchId !== matchId || p.pick !== pick);
            return { roundId, picks: others.length < picks.length ? others : [...picks, { matchId, pick, stake: "" }] };
        });
        const dropped = slip?.roundId !== roundId && (slip?.picks.length ?? 0) > 0;
        setNotice(dropped ? { ok: false, text: t("slip.otherRound") } : null);
    };

    const slipRound = data?.rounds.find((r) => r.id === slip?.roundId);
    // Looked up in the loaded data, so a refresh brings new odds and drops started matches.
    const selected = (slip?.picks ?? []).flatMap(({ matchId, pick, stake }): SelectedPick[] => {
        const match = slipRound?.matches.find((m) => m.id === matchId);
        const odds = match?.odds[pick];
        return match && odds ? [{ match, pick, odds, stake }] : [];
    });

    return (
        <div style={{ display: "grid", gap: 24 }}>
            <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
                <div>
                    <div className="uppercase" style={{ fontSize: 12, fontWeight: 700, letterSpacing: 0.6, color: "var(--ink2)" }}>
                        {t("label")}
                    </div>
                    <h1 className="font-display text-[28px] sm:text-[36px]" style={{ fontWeight: 700, letterSpacing: -0.8, marginTop: 6 }}>
                        {t("heading")}
                    </h1>
                    {data && (
                        <div className="text-ink2" style={{ fontSize: 14, marginTop: 4 }}>
                            {t("subheading", { season: format.coins(data.seasonBudget), round: format.coins(data.roundBudget) })}
                        </div>
                    )}
                </div>
                <CompetitionDropdown competitions={competitions} selectedCompetitionId={competitionId} onSelect={selectCompetition} />
            </div>

            {loading ? (
                <Spinner />
            ) : !data ? (
                <Empty text={t("loadFailed")} />
            ) : (
                <>
                    <BankBar
                        items={[
                            { label: t("bank"), value: format.coins(data.bank.bank) },
                            { label: t("inPlay"), value: format.coins(data.bank.inPlay) },
                            { label: t("profit"), value: format.signed(data.bank.profit) },
                        ]}
                    />

                    <Tabs ids={TABS} active={tab} label={(id) => t(`tab.${id}`)} onSelect={setTab} />

                    {tab === "matches" && (
                        <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-6 items-start">
                            <div style={{ display: "grid", gap: 24 }}>
                                {data.rounds.length === 0 && <Empty text={t("noOdds")} />}
                                {data.rounds.map((round) => (
                                    <section key={round.id}>
                                        <SectionHead title={format.round(round)} />
                                        <div style={{ display: "grid", gap: 8 }}>
                                            {round.matches.map((match) => (
                                                <MatchRow
                                                    key={match.id}
                                                    match={match}
                                                    // The same columns in every match of the round, even if one lacks some odds.
                                                    markets={MARKETS.filter((picks) => round.matches.some((m) => picks.some((p) => m.odds[p])))}
                                                    selected={slip?.roundId === round.id ? slip.picks.filter((p) => p.matchId === match.id).map((p) => p.pick) : []}
                                                    onPick={(pick) => toggle(round.id, match.id, pick)}
                                                />
                                            ))}
                                        </div>
                                    </section>
                                ))}
                                {selected.length > 0 && (
                                    // On a phone the slip is below all the matches: this stays in view until it is reached.
                                    <a
                                        href="#slip"
                                        className="lg:hidden sticky text-center"
                                        style={{ bottom: "calc(var(--tab-bar) + 12px)", padding: "12px 14px", borderRadius: 6, fontSize: 14, fontWeight: 700, background: "var(--red-fill)", color: "var(--on-fill)" }}
                                    >
                                        {t("slip.goTo", { count: selected.length })}
                                    </a>
                                )}
                            </div>
                            {(data.rounds.length > 0 || notice) && (
                                <SlipPanel
                                    selected={selected}
                                    maxPayout={data.maxPayout}
                                    notice={notice}
                                    onStake={(target, stake) =>
                                        setSlip((current) => current && {
                                            ...current,
                                            picks: current.picks.map((p) => (p.matchId === target.match.id && p.pick === target.pick ? { ...p, stake } : p)),
                                        })
                                    }
                                    onRemove={({ match, pick }) => toggle(slip!.roundId, match.id, pick)}
                                    onPlace={async (slips) => {
                                        const result = await placeBets({ roundId: slip!.roundId, slips }).catch(() => ({ success: false, message: t("place.failed") }));
                                        if (result.success) setSlip(null);
                                        setNotice({ ok: result.success, text: result.message });
                                        await load(competitionId);
                                        return result.success;
                                    }}
                                />
                            )}
                        </div>
                    )}
                    {tab === "slips" && <SlipList slips={data.slips} maxPayout={data.maxPayout} />}
                    {tab === "leaderboard" && <Leaderboard rows={data.leaderboard} currentUserId={currentUserId} />}
                    {tab === "rules" && <Rules data={data} />}
                </>
            )}
        </div>
    );
}

function Empty({ text }: { text: string }) {
    return <div style={{ ...card, padding: "28px 20px", textAlign: "center", fontSize: 14, color: "var(--ink2)" }}>{text}</div>;
}

function Tabs<T extends string>({
    ids,
    active,
    label,
    onSelect,
    disabled,
}: {
    ids: readonly T[];
    active: T;
    label: (id: T) => string;
    onSelect: (id: T) => void;
    disabled?: boolean;
}) {
    return (
        <div className="flex" style={{ ...card, borderRadius: 6, padding: 3, gap: 2, justifySelf: "start" }}>
            {ids.map((id) => (
                <button
                    key={id}
                    type="button"
                    aria-pressed={id === active}
                    disabled={disabled}
                    onClick={() => onSelect(id)}
                    className="px-2 sm:px-3.5 whitespace-nowrap"
                    style={{
                        paddingBlock: 7, fontSize: 13, fontWeight: 600, borderRadius: 4, border: "none", cursor: "pointer",
                        background: id === active ? "var(--red-fill)" : "transparent",
                        color: id === active ? "var(--on-fill)" : "var(--ink2)",
                    }}
                >
                    {label(id)}
                </button>
            ))}
        </div>
    );
}

/** One strip of equal cells; the first one is the number to look at. */
function BankBar({ items }: { items: { label: string; value: string }[] }) {
    return (
        <dl className="grid grid-cols-3" style={{ ...card, overflow: "hidden" }}>
            {items.map(({ label, value }, i) => (
                <div
                    key={label}
                    className="min-w-0 px-3 py-3 sm:flex sm:items-center sm:justify-between sm:gap-3 sm:px-4"
                    style={{
                        background: i === 0 ? "var(--brand-fill)" : undefined,
                        color: i === 0 ? "var(--on-fill)" : undefined,
                        borderLeft: i > 1 ? "1px solid var(--line-soft)" : undefined,
                    }}
                >
                    <dt style={{ fontSize: 14, color: i === 0 ? undefined : "var(--ink2)" }}>{label}</dt>
                    <dd className="font-display text-[20px] sm:text-[24px]" style={{ fontWeight: 700, lineHeight: 1.3, letterSpacing: -0.5 }}>
                        {value}
                    </dd>
                </div>
            ))}
        </dl>
    );
}

function TeamName({ team }: { team: BetTeam }) {
    return (
        <span className="inline-flex items-center gap-2">
            {team.crest && <Image src={team.crest} alt="" width={20} height={20} style={{ width: 20, height: 20, objectFit: "contain", background: "var(--plate-bare)", borderRadius: 4 }} />}
            <span>{team.name}</span>
        </span>
    );
}

function MatchRow({
    match,
    markets,
    selected,
    onPick,
}: {
    match: BetMatch;
    markets: BetPick[][];
    selected: BetPick[];
    onPick: (pick: BetPick) => void;
}) {
    const format = useFormat();
    return (
        <div role="group" aria-label={`${match.home.name} – ${match.away.name}`} style={{ ...card, padding: "12px 14px 14px" }}>
            <div className="flex flex-col-reverse gap-x-4 gap-y-1 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1" style={{ fontSize: 15, fontWeight: 600 }}>
                    <TeamName team={match.home} />
                    <span aria-hidden style={{ color: "var(--ink2)" }}>–</span>
                    <TeamName team={match.away} />
                </div>
                <div className="flex-shrink-0" style={{ fontSize: 12, color: "var(--ink2)" }}>{format.kickoff(match.utcDate)}</div>
            </div>
            <div className="flex flex-col sm:flex-row sm:gap-4" style={{ marginTop: 10, rowGap: PICK_GAP }}>
                {markets.map((picks) => (
                    // The basis is the group's inner gaps, so all buttons of the row come out equally wide.
                    <div
                        key={picks[0]}
                        className="grid"
                        style={{ flex: `${picks.length} 1 ${(picks.length - 1) * PICK_GAP}px`, gridTemplateColumns: `repeat(${picks.length}, minmax(0, 1fr))`, gap: PICK_GAP }}
                    >
                        {picks.map((pick) => (
                            <PickButton key={pick} match={match} pick={pick} active={selected.includes(pick)} onPick={onPick} />
                        ))}
                    </div>
                ))}
            </div>
        </div>
    );
}

function PickButton({ match, pick, active, onPick }: { match: BetMatch; pick: BetPick; active: boolean; onPick: (pick: BetPick) => void }) {
    const t = useTranslations("bets");
    const odds = match.odds[pick];
    return (
        <button
            type="button"
            aria-pressed={active}
            disabled={!odds}
            onClick={() => onPick(pick)}
            style={{
                minHeight: 48, padding: "6px 4px", borderRadius: 6, cursor: odds ? "pointer" : "not-allowed", lineHeight: 1.3,
                background: active ? "var(--brand-fill)" : "var(--paper)",
                color: active ? "var(--on-fill)" : "var(--ink)",
                border: `1px solid ${active ? "var(--brand)" : "var(--line)"}`,
            }}
        >
            <span className="whitespace-nowrap" style={{ display: "block", fontSize: 12, fontWeight: 600, color: active ? undefined : "var(--ink2)" }}>
                {t(`pick.${pick}`)}
            </span>
            <span className="sr-only"> · {t(`pickLabel.${pick}`, { home: match.home.name, away: match.away.name })}, </span>
            <span style={{ fontSize: 15, fontWeight: 700 }}>{odds ?? "–"}</span>
        </button>
    );
}

function SlipPanel({
    selected,
    maxPayout,
    notice,
    onStake,
    onRemove,
    onPlace,
}: {
    selected: SelectedPick[];
    maxPayout: number;
    notice: { ok: boolean; text: string } | null;
    onStake: (pick: SelectedPick, stake: string) => void;
    onRemove: (pick: SelectedPick) => void;
    onPlace: (slips: PlaceBetsInput["slips"]) => Promise<boolean>;
}) {
    const t = useTranslations("bets");
    const format = useFormat();
    const [express, setExpress] = useState(false);
    const [expressStake, setExpressStake] = useState("");
    const [pending, startTransition] = useTransition();
    const slips = express
        ? [{ stake: Number(expressStake), picks: selected }]
        : selected.map((s) => ({ stake: Number(s.stake), picks: [s] }));
    const total = slips.reduce((sum, s) => sum + s.stake, 0);
    const payout = slips.reduce((sum, s) => sum + (s.stake > 0 ? possiblePayout(s.stake, s.picks.map((p) => p.odds), maxPayout) : 0), 0);
    const expressReady = selected.length > 1 && new Set(selected.map((s) => s.match.id)).size === selected.length;
    const hint =
        express && !expressReady ? t("slip.expressRule")
        : slips.some((s) => s.stake < 1) ? t(slips.length > 1 ? "slip.enterStakes" : "slip.enterStake")
        : null;
    // The confirmation is for exactly these bets: any change asks again.
    const slipKey = JSON.stringify(slips.map((s) => [s.stake, s.picks.map((p) => [p.match.id, p.pick, p.odds])]));
    const [confirming, setConfirming] = useState<string | null>(null);
    const panelRef = useRef<HTMLElement>(null);
    // The confirmation buttons go away, and the focus with them.
    const endConfirmation = () => {
        setConfirming(null);
        panelRef.current?.focus({ preventScroll: true });
    };

    const place = () =>
        startTransition(async () => {
            const placed = await onPlace(
                slips.map((s) => ({ stake: s.stake, picks: s.picks.map((p) => ({ matchId: p.match.id, pick: p.pick, odds: p.odds })) })),
            );
            if (placed) setExpressStake("");
            endConfirmation();
        });

    const button = { padding: "11px 14px", borderRadius: 6, fontSize: 14, fontWeight: 700, cursor: "pointer", width: "100%" } as const;
    const primary = { ...button, background: "var(--red-fill)", color: "var(--on-fill)", border: "none" };
    const confirmText = t("slip.confirm", { count: slips.length, stake: total });

    return (
        <aside ref={panelRef} id="slip" tabIndex={-1} aria-label={t("slip.title")} className="lg:sticky" style={{ top: 72 }}>
            <SectionHead title={t("slip.title")} />
            <div style={{ ...card, padding: 16, display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 12 }}>
                {selected.length === 0 ? (
                    <div style={muted}>{t("slip.empty")}</div>
                ) : (
                    <Tabs
                        ids={["singles", "express"]}
                        active={express ? "express" : "singles"}
                        label={(id) => t(`slip.${id}`)}
                        onSelect={(id) => setExpress(id === "express")}
                        disabled={pending}
                    />
                )}
                {selected.map((s) => {
                    const name = `${s.match.home.name} – ${s.match.away.name}`;
                    return (
                        <div key={`${s.match.id} ${s.pick}`} style={{ borderBottom: "1px solid var(--line-soft)", paddingBottom: 10 }}>
                            <div className="flex items-center gap-2">
                                <div className="truncate" style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 600 }}>{name}</div>
                                <button
                                    type="button"
                                    disabled={pending}
                                    aria-label={t("slip.remove", { match: `${name}, ${t(`pick.${s.pick}`)}` })}
                                    onClick={() => onRemove(s)}
                                    className="flex items-center justify-center"
                                    style={{ width: 32, height: 32, marginRight: -8, color: "var(--ink2)", cursor: "pointer" }}
                                >
                                    <X aria-hidden className="h-4 w-4" />
                                </button>
                            </div>
                            <div style={muted}>{pickText(t, s.pick, s.match)}</div>
                            <div className="flex items-center justify-between gap-3" style={{ marginTop: 6, fontSize: 14 }}>
                                <span>
                                    <span style={{ color: "var(--ink2)" }}>{t("slip.odds")}</span> <strong>{s.odds}</strong>
                                </span>
                                {!express && (
                                    <StakeInput
                                        label={t("slip.stakeFor", { match: name, pick: t(`pick.${s.pick}`) })}
                                        value={s.stake}
                                        disabled={pending}
                                        onChange={(stake) => onStake(s, stake)}
                                    />
                                )}
                            </div>
                        </div>
                    );
                })}

                {selected.length > 0 && (
                    <>
                        {express ? (
                            <>
                                {expressReady && <Line label={t("slip.odds")} value={totalOdds(selected.map((s) => s.odds))} />}
                                <div className="flex items-center justify-between gap-3" style={{ fontSize: 14 }}>
                                    <span style={{ color: "var(--ink2)" }}>{t("slip.stake")}</span>
                                    <StakeInput label={t("slip.stake")} value={expressStake} disabled={pending} onChange={setExpressStake} />
                                </div>
                            </>
                        ) : (
                            slips.length > 1 && <Line label={t("slip.total")} value={format.coins(total)} />
                        )}
                        {!(express && !expressReady) && (
                            <Line label={t("slip.return")} value={payout > 0 ? format.coins(payout) : "–"} />
                        )}
                        {hint && <div style={muted}>{hint}</div>}

                        {confirming === slipKey ? (
                            <div ref={focusOnMount} tabIndex={-1} role="group" aria-label={confirmText} style={{ display: "grid", gap: 8 }}>
                                <div style={{ fontSize: 14 }}>{confirmText}</div>
                                <button type="button" disabled={pending} onClick={place} style={primary}>
                                    {pending ? t("slip.placing") : t("slip.confirmYes")}
                                </button>
                                <button
                                    type="button"
                                    disabled={pending}
                                    onClick={endConfirmation}
                                    style={{ ...button, background: "transparent", color: "var(--ink2)", border: "1px solid var(--line)" }}
                                >
                                    {t("slip.confirmNo")}
                                </button>
                            </div>
                        ) : (
                            <button
                                type="button"
                                disabled={hint !== null}
                                onClick={() => setConfirming(slipKey)}
                                style={hint ? { ...primary, background: "var(--line)", color: "var(--ink2)", cursor: "not-allowed" } : primary}
                            >
                                {t("slip.place", { count: slips.length })}
                            </button>
                        )}
                    </>
                )}

                {/* Always mounted, so a screen reader hears the change. While empty it leaves the grid, and its gap. */}
                <div role="status" className="empty:absolute" style={{ fontSize: 14, fontWeight: 600, color: notice?.ok ? "var(--success)" : "var(--loss-ink)" }}>
                    {confirming === slipKey ? null : notice?.text}
                </div>
            </div>
        </aside>
    );
}

function StakeInput({ label, value, disabled, onChange }: { label: string; value: string; disabled: boolean; onChange: (value: string) => void }) {
    return (
        <input
            aria-label={label}
            inputMode="numeric"
            autoComplete="off"
            placeholder="0"
            value={value}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 9))}
            style={{
                width: 96, padding: "8px 10px", textAlign: "right", fontSize: 16, fontWeight: 700,
                border: "1.5px solid var(--field-line)", borderRadius: 6, background: "var(--paper)", color: "var(--ink)",
            }}
        />
    );
}

function Line({ label, value }: { label: string; value: string }) {
    return (
        <div className="flex items-center justify-between" style={{ fontSize: 14 }}>
            <span style={{ color: "var(--ink2)" }}>{label}</span>
            <strong style={{ fontSize: 16 }}>{value}</strong>
        </div>
    );
}

function SlipList({ slips, maxPayout }: { slips: BetSlipView[]; maxPayout: number }) {
    const t = useTranslations("bets");
    const format = useFormat();
    if (slips.length === 0) return <Empty text={t("slips.empty")} />;
    return (
        <div style={{ display: "grid", gap: 12 }}>
            {slips.map((s) => {
                const state =
                    s.payout === null ? "open"
                    : s.payout === 0 ? "lost"
                    : s.legs.every((l) => l.cancelled) ? "returned"
                    : "won";
                return (
                    <article key={s.id} style={{ ...card, padding: 16, display: "grid", gap: 10 }}>
                        <div className="flex items-center justify-between gap-3">
                            <strong style={{ fontSize: 14 }}>
                                {t(s.legs.length > 1 ? "slips.express" : "slips.single")} · {format.round(s)}
                            </strong>
                            <Chip tone={({ open: "default", lost: "warn", returned: "final", won: "brand" } as const)[state]}>
                                {t(`state.${state}`)}
                            </Chip>
                        </div>
                        {s.legs.map((l) => (
                            <div key={l.matchId} className="flex items-baseline justify-between gap-3" style={{ fontSize: 14 }}>
                                <span style={{ minWidth: 0 }}>
                                    {l.home} {l.score ? `${l.score.home}:${l.score.away}` : "–"} {l.away}
                                    {!l.score && <span style={{ ...muted, marginLeft: 8 }}>{format.kickoff(l.utcDate)}</span>}
                                </span>
                                <span style={{ whiteSpace: "nowrap", fontWeight: 600 }}>
                                    {t(`pick.${l.pick}`)} · {l.cancelled ? "1.00" : l.odds}
                                </span>
                            </div>
                        ))}
                        <div className="flex flex-wrap gap-x-4 gap-y-1" style={{ ...muted, borderTop: "1px solid var(--line-soft)", paddingTop: 10 }}>
                            <span>{t("slips.stake", { stake: format.coins(s.stake) })}</span>
                            <span>{t("slips.odds", { odds: totalOdds(s.odds) })}</span>
                            <strong style={{ color: "var(--ink)" }}>
                                {s.payout === null
                                    ? t("slips.possible", { payout: format.coins(possiblePayout(s.stake, s.odds, maxPayout)) })
                                    : t("slips.payout", { payout: format.coins(s.payout) })}
                            </strong>
                        </div>
                    </article>
                );
            })}
        </div>
    );
}

function Rules({ data }: { data: BetsData }) {
    const t = useTranslations("bets");
    const format = useFormat();
    const numbers = {
        season: format.coins(data.seasonBudget), round: format.coins(data.roundBudget), max: format.coins(data.maxPayout),
    };
    return (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            <section>
                <SectionHead title={t("rules.picksTitle")} />
                <dl style={{ ...card, padding: "4px 16px" }}>
                    {MARKETS.flat().map((pick, i) => (
                        <div key={pick} className="flex items-baseline gap-3" style={{ padding: "10px 0", borderTop: i ? "1px solid var(--line-soft)" : undefined }}>
                            <dt style={{ width: 72, flexShrink: 0, fontSize: 14, fontWeight: 700 }}>{t(`pick.${pick}`)}</dt>
                            <dd style={{ fontSize: 14 }}>{t(`rules.pick.${pick}`)}</dd>
                        </div>
                    ))}
                </dl>
            </section>
            <section>
                <SectionHead title={t("rules.gameTitle")} />
                <ul className="list-disc" style={{ ...card, padding: "14px 16px 14px 34px", display: "grid", gap: 10, fontSize: 14 }}>
                    {RULES.map((id) => (
                        <li key={id}>{t(`rules.${id}`, numbers)}</li>
                    ))}
                </ul>
            </section>
        </div>
    );
}

function Leaderboard({ rows, currentUserId }: { rows: BetLeaderboardRow[]; currentUserId?: string }) {
    const t = useTranslations("bets");
    const format = useFormat();
    if (rows.length === 0) return <Empty text={t("leaderboard.empty")} />;
    const cell = { padding: "10px 12px", textAlign: "right" } as const;
    return (
        <div style={{ ...card, overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
                <thead>
                    <tr style={{ fontSize: 12, color: "var(--ink2)" }}>
                        <th scope="col" style={{ ...cell, textAlign: "left" }}>#</th>
                        <th scope="col" style={{ ...cell, textAlign: "left" }}>{t("leaderboard.player")}</th>
                        <th scope="col" style={cell}>{t("leaderboard.profit")}</th>
                        <th scope="col" style={cell}>{t("leaderboard.bank")}</th>
                        <th scope="col" style={cell}>{t("leaderboard.won")}</th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map((r, i) => (
                        <tr
                            key={r.userId}
                            style={{ borderTop: "1px solid var(--line-soft)", background: r.userId === currentUserId ? "var(--brand-soft)" : undefined }}
                        >
                            <td style={{ ...cell, textAlign: "left", fontWeight: 700 }}>{i + 1}</td>
                            <td style={{ ...cell, textAlign: "left", fontWeight: 600 }}>{r.tag || `@${r.username}`}</td>
                            <td style={{ ...cell, fontWeight: 700 }}>{format.signed(r.profit)}</td>
                            <td style={cell}>{format.coins(r.bank)}</td>
                            <td style={cell}>{r.won}/{r.settled}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
