"use client";

import Image from "next/image";
import { useRef, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { X } from "lucide-react";
import { Chip } from "@/app/client/components/stadium/Chip";
import { LocalTime } from "@/app/client/components/stadium/LocalTime";
import { SectionHead } from "@/app/client/components/stadium/SectionHead";
import { Button, buttonClass } from "@/app/client/components/ui/Button";
import { EmptyState } from "@/app/client/components/ui/EmptyState";
import { Segmented } from "@/app/client/components/ui/Segmented";
import { possiblePayout, totalOdds } from "@/app/client/lib/betMath";
import { focusOnMount } from "@/app/client/lib/focus";
import { useFailure } from "@/app/client/lib/useFailure";
import type { Bank, BetLeaderboardRow } from "@/app/server/services/betBank";

const TABS = ["matches", "slips", "leaderboard", "rules"] as const;
export type BetsTab = (typeof TABS)[number];

const muted = { fontSize: 13, color: "var(--ink2)" } as const;
const PICK_GAP = 6;

export interface BoardTeam {
    name: string;
    crest: string;
}

/** `P` is the set of picks of a sport. */
export interface BoardMatch<P extends string> {
    id: number;
    utcDate: string;
    home: BoardTeam;
    away: BoardTeam;
    /** Text with two decimals, sent back as it is when the slip is placed. */
    odds: Partial<Record<P, string>>;
    /** The line of the total, when it differs by match. */
    line?: string;
}

export interface BoardRound<P extends string> {
    id: string;
    label: string;
    matches: BoardMatch<P>[];
}

export interface BoardSlip<P extends string> {
    id: string;
    roundLabel: string;
    stake: number;
    payout: number | null;
    /** Odds that count: without the void picks. */
    odds: string[];
    legs: {
        matchId: number;
        home: string;
        away: string;
        utcDate: string;
        pick: P;
        line?: string;
        odds: string;
        /** Counts with odds 1.00: cancelled, or a total on the line. */
        void: boolean;
        /** "3:3" */
        score: string | null;
    }[];
}

/** One slip to place. */
export interface BoardStake<P extends string> {
    stake: number;
    picks: { matchId: number; pick: P; odds: string; line?: string }[];
}

export interface BoardData<P extends string> {
    bank: Bank;
    maxPayout: number;
    rounds: BoardRound<P>[];
    slips: BoardSlip<P>[];
    leaderboard: BetLeaderboardRow[];
}

interface PickNames<P extends string> {
    /** Short: on a button. */
    pickName: (pick: P, line?: string) => string;
    /** In words: in the slip and for screen readers. */
    pickLabel: (pick: P, match: BoardMatch<P>) => string;
}

interface BoardRules {
    picks: { name: string; text: string }[];
    game: string[];
}

interface BetsBoardProps<P extends string> {
    data: BoardData<P>;
    /** Shown side by side, in this order. */
    markets: P[][];
    names: PickNames<P>;
    rules: BoardRules;
    noOdds: string;
    tab: BetsTab;
    onTab: (tab: BetsTab) => void;
    currentUserId?: string;
    onPlace: (roundId: string, slips: BoardStake<P>[]) => Promise<{ success: boolean; message: string }>;
    /** Loads `data` again. */
    onRefresh: () => Promise<void> | void;
}

interface Slip<P extends string> {
    roundId: string;
    /** `stake` is what the player typed for this pick as a single. */
    picks: { matchId: number; pick: P; stake: string }[];
}

interface SelectedPick<P extends string> {
    match: BoardMatch<P>;
    pick: P;
    odds: string;
    stake: string;
}

function useFormat() {
    const tag = useLocale() === "ru" ? "ru-RU" : "en-GB";
    return {
        coins: (n: number) => n.toLocaleString(tag),
        signed: (n: number) => (n > 0 ? "+" : "") + n.toLocaleString(tag),
        kickoff: (iso: string, timeZone?: string) =>
            new Date(iso).toLocaleString(tag, {
                weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone,
            }),
    };
}

/** Bank, matches with odds, the slip, placed slips, table and rules: the same for every sport. */
export function BetsBoard<P extends string>({ data, markets, names, rules, noOdds, tab, onTab, currentUserId, onPlace, onRefresh }: BetsBoardProps<P>) {
    const t = useTranslations("bets");
    const failure = useFailure();
    const format = useFormat();
    const [slip, setSlip] = useState<Slip<P> | null>(null);
    const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

    const toggle = (roundId: string, matchId: number, pick: P) => {
        setSlip((current) => {
            const picks = current?.roundId === roundId ? current.picks : [];
            const others = picks.filter((p) => p.matchId !== matchId || p.pick !== pick);
            return { roundId, picks: others.length < picks.length ? others : [...picks, { matchId, pick, stake: "" }] };
        });
        const dropped = slip?.roundId !== roundId && (slip?.picks.length ?? 0) > 0;
        setNotice(dropped ? { ok: false, text: t("slip.otherRound") } : null);
    };

    const slipRound = data.rounds.find((r) => r.id === slip?.roundId);
    // Looked up in the loaded data, so a refresh brings new odds and drops started matches.
    const selected = (slip?.picks ?? []).flatMap(({ matchId, pick, stake }): SelectedPick<P>[] => {
        const match = slipRound?.matches.find((m) => m.id === matchId);
        const odds = match?.odds[pick];
        return match && odds ? [{ match, pick, odds, stake }] : [];
    });

    return (
        <>
            <BankBar
                items={[
                    { label: t("bank"), value: format.coins(data.bank.bank) },
                    { label: t("inPlay"), value: format.coins(data.bank.inPlay) },
                    { label: t("profit"), value: format.signed(data.bank.profit) },
                ]}
            />

            <Segmented options={TABS.map((id) => ({ id, label: t(`tab.${id}`) }))} value={tab} onChange={onTab} />

            {tab === "matches" && (
                <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-6 items-start">
                    <div style={{ display: "grid", gap: 24 }}>
                        {data.rounds.length === 0 && <EmptyState text={noOdds} />}
                        {data.rounds.map((round) => (
                            <section key={round.id}>
                                <SectionHead title={round.label} />
                                <div style={{ display: "grid", gap: 8 }}>
                                    {round.matches.map((match) => (
                                        <MatchRow
                                            key={match.id}
                                            match={match}
                                            // The same columns in every match of the round, even if one lacks some odds.
                                            names={names}
                                            markets={markets.filter((picks) => round.matches.some((m) => picks.some((p) => m.odds[p])))}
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
                                className={buttonClass({}, "sticky lg:hidden")}
                                style={{ bottom: "calc(var(--tab-bar) + 12px)" }}
                            >
                                {t("slip.goTo", { count: selected.length })}
                            </a>
                        )}
                    </div>
                    {(data.rounds.length > 0 || notice) && (
                        <SlipPanel
                            selected={selected}
                            names={names}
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
                                const result = await onPlace(slip!.roundId, slips).catch((err) => ({ success: false, message: failure(err, t("place.failed")) }));
                                if (result.success) setSlip(null);
                                setNotice({ ok: result.success, text: result.message });
                                await onRefresh();
                                return result.success;
                            }}
                        />
                    )}
                </div>
            )}
            {tab === "slips" && <SlipList slips={data.slips} names={names} maxPayout={data.maxPayout} />}
            {tab === "leaderboard" && <Leaderboard rows={data.leaderboard} currentUserId={currentUserId} />}
            {tab === "rules" && <Rules {...rules} />}
        </>
    );
}

/** One strip of equal cells; the first one is the number to look at. */
function BankBar({ items }: { items: { label: string; value: string }[] }) {
    return (
        <dl className="card grid grid-cols-3 overflow-hidden">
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

function TeamName({ team }: { team: BoardTeam }) {
    return (
        <span className="inline-flex items-center gap-2">
            {team.crest && <Image src={team.crest} alt="" width={20} height={20} style={{ width: 20, height: 20, objectFit: "contain", background: "var(--plate-bare)", borderRadius: "var(--r-sm)" }} />}
            <span>{team.name}</span>
        </span>
    );
}

function MatchRow<P extends string>({
    match,
    markets,
    names,
    selected,
    onPick,
}: {
    match: BoardMatch<P>;
    markets: P[][];
    names: PickNames<P>;
    selected: P[];
    onPick: (pick: P) => void;
}) {
    const format = useFormat();
    return (
        <div role="group" aria-label={`${match.home.name} – ${match.away.name}`} className="card" style={{ padding: "12px 14px 14px" }}>
            <div className="flex flex-col-reverse gap-x-4 gap-y-1 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1" style={{ fontSize: 14, fontWeight: 600 }}>
                    <TeamName team={match.home} />
                    <span aria-hidden style={{ color: "var(--ink2)" }}>–</span>
                    <TeamName team={match.away} />
                </div>
                <div className="shrink-0" style={{ fontSize: 12, color: "var(--ink2)" }}><LocalTime format={(tz) => format.kickoff(match.utcDate, tz)} /></div>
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
                            <PickButton key={pick} match={match} pick={pick} names={names} active={selected.includes(pick)} onPick={onPick} />
                        ))}
                    </div>
                ))}
            </div>
        </div>
    );
}

interface PickButtonProps<P extends string> {
    match: BoardMatch<P>;
    pick: P;
    names: PickNames<P>;
    active: boolean;
    onPick: (pick: P) => void;
}

function PickButton<P extends string>({ match, pick, names, active, onPick }: PickButtonProps<P>) {
    const odds = match.odds[pick];
    return (
        <button
            type="button"
            aria-pressed={active}
            disabled={!odds}
            onClick={() => onPick(pick)}
            style={{
                minHeight: 48, padding: "6px 4px", borderRadius: "var(--r-md)", cursor: odds ? "pointer" : "not-allowed", lineHeight: 1.3,
                background: active ? "var(--brand-fill)" : "var(--paper)",
                color: active ? "var(--on-fill)" : "var(--ink)",
                border: `1px solid ${active ? "var(--brand)" : "var(--line)"}`,
            }}
        >
            <span className="whitespace-nowrap" style={{ display: "block", fontSize: 12, fontWeight: 600, color: active ? undefined : "var(--ink2)" }}>
                {names.pickName(pick, match.line)}
            </span>
            <span className="sr-only"> · {names.pickLabel(pick, match)}, </span>
            <span style={{ fontSize: 14, fontWeight: 700 }}>{odds ?? "–"}</span>
        </button>
    );
}

function SlipPanel<P extends string>({
    selected,
    names,
    maxPayout,
    notice,
    onStake,
    onRemove,
    onPlace,
}: {
    selected: SelectedPick<P>[];
    names: PickNames<P>;
    maxPayout: number;
    notice: { ok: boolean; text: string } | null;
    onStake: (pick: SelectedPick<P>, stake: string) => void;
    onRemove: (pick: SelectedPick<P>) => void;
    onPlace: (slips: BoardStake<P>[]) => Promise<boolean>;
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
    const slipKey = JSON.stringify(slips.map((s) => [s.stake, s.picks.map((p) => [p.match.id, p.pick, p.odds, p.match.line])]));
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
                slips.map((s) => ({ stake: s.stake, picks: s.picks.map((p) => ({ matchId: p.match.id, pick: p.pick, odds: p.odds, line: p.match.line })) })),
            );
            if (placed) setExpressStake("");
            endConfirmation();
        });

    const confirmText = t("slip.confirm", { count: slips.length, stake: total });

    return (
        <aside ref={panelRef} id="slip" tabIndex={-1} aria-label={t("slip.title")} className="lg:sticky" style={{ top: 72 }}>
            <SectionHead title={t("slip.title")} />
            <div className="card" style={{ padding: 16, display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 12 }}>
                {selected.length === 0 ? (
                    <div style={muted}>{t("slip.empty")}</div>
                ) : (
                    <Segmented
                        options={(["singles", "express"] as const).map((id) => ({ id, label: t(`slip.${id}`) }))}
                        value={express ? "express" : "singles"}
                        onChange={(id) => setExpress(id === "express")}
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
                                    aria-label={t("slip.remove", { match: `${name}, ${names.pickName(s.pick, s.match.line)}` })}
                                    onClick={() => onRemove(s)}
                                    className="flex items-center justify-center"
                                    style={{ width: 32, height: 32, marginRight: -8, color: "var(--ink2)", cursor: "pointer" }}
                                >
                                    <X aria-hidden className="h-4 w-4" />
                                </button>
                            </div>
                            <div style={muted}>{names.pickName(s.pick, s.match.line)} · {names.pickLabel(s.pick, s.match)}</div>
                            <div className="flex items-center justify-between gap-3" style={{ marginTop: 6, fontSize: 14 }}>
                                <span>
                                    <span style={{ color: "var(--ink2)" }}>{t("slip.odds")}</span> <strong>{s.odds}</strong>
                                </span>
                                {!express && (
                                    <StakeInput
                                        label={t("slip.stakeFor", { match: name, pick: names.pickName(s.pick, s.match.line) })}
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
                                <Button pending={pending} onClick={place}>
                                    {pending ? t("slip.placing") : t("slip.confirmYes")}
                                </Button>
                                <Button variant="outline" disabled={pending} onClick={endConfirmation}>
                                    {t("slip.confirmNo")}
                                </Button>
                            </div>
                        ) : (
                            <Button disabled={hint !== null} onClick={() => setConfirming(slipKey)}>
                                {t("slip.place", { count: slips.length })}
                            </Button>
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
                border: "1.5px solid var(--field-line)", borderRadius: "var(--r-md)", background: "var(--paper)", color: "var(--ink)",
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

function SlipList<P extends string>({ slips, names, maxPayout }: { slips: BoardSlip<P>[]; names: PickNames<P>; maxPayout: number }) {
    const t = useTranslations("bets");
    const format = useFormat();
    if (slips.length === 0) return <EmptyState text={t("slips.empty")} />;
    return (
        <div style={{ display: "grid", gap: 12 }}>
            {slips.map((s) => {
                const state =
                    s.payout === null ? "open"
                    : s.payout === 0 ? "lost"
                    : s.legs.every((l) => l.void) ? "returned"
                    : "won";
                return (
                    <article key={s.id} className="card" style={{ padding: 16, display: "grid", gap: 10 }}>
                        <div className="flex items-center justify-between gap-3">
                            <strong style={{ fontSize: 14 }}>
                                {t(s.legs.length > 1 ? "slips.express" : "slips.single")} · {s.roundLabel}
                            </strong>
                            <Chip tone={({ open: "default", lost: "warn", returned: "final", won: "brand" } as const)[state]}>
                                {t(`state.${state}`)}
                            </Chip>
                        </div>
                        {s.legs.map((l) => (
                            <div key={l.matchId} className="flex items-baseline justify-between gap-3" style={{ fontSize: 14 }}>
                                <span style={{ minWidth: 0 }}>
                                    {l.home} {l.score ?? "–"} {l.away}
                                    {!l.score && <span style={{ ...muted, marginLeft: 8 }}>{format.kickoff(l.utcDate)}</span>}
                                </span>
                                <span style={{ whiteSpace: "nowrap", fontWeight: 600 }}>
                                    {names.pickName(l.pick, l.line)} · {l.void ? "1.00" : l.odds}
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

function Rules({ picks, game }: BoardRules) {
    const t = useTranslations("bets");
    return (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            <section>
                <SectionHead title={t("rules.picksTitle")} />
                <dl className="card" style={{ padding: "4px 16px" }}>
                    {picks.map(({ name, text }, i) => (
                        <div key={name} className="flex items-baseline gap-3" style={{ padding: "10px 0", borderTop: i ? "1px solid var(--line-soft)" : undefined }}>
                            <dt style={{ width: 72, flexShrink: 0, fontSize: 14, fontWeight: 700 }}>{name}</dt>
                            <dd style={{ fontSize: 14 }}>{text}</dd>
                        </div>
                    ))}
                </dl>
            </section>
            <section>
                <SectionHead title={t("rules.gameTitle")} />
                <ul className="card list-disc" style={{ padding: "14px 16px 14px 34px", display: "grid", gap: 10, fontSize: 14 }}>
                    {game.map((rule) => (
                        <li key={rule}>{rule}</li>
                    ))}
                </ul>
            </section>
        </div>
    );
}

function Leaderboard({ rows, currentUserId }: { rows: BetLeaderboardRow[]; currentUserId?: string }) {
    const t = useTranslations("bets");
    const format = useFormat();
    if (rows.length === 0) return <EmptyState text={t("leaderboard.empty")} />;
    const cell = { padding: "10px 12px", textAlign: "right" } as const;
    return (
        <div className="card" style={{ overflowX: "auto" }}>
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
