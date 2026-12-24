import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/app/client/components/ui/Button";
import { CompactScoreInput } from "@/app/client/components/ui/CompactScoreInput";
import { EmptyState } from "@/app/client/components/ui/EmptyState";
import { isFocusLost } from "@/app/client/lib/focus";
import {
    afterSave, changedPicks, countIncomplete, type Game, isIncomplete, isOpen, isWhole, type League, nextStart, openFirst, type Results, type Score, shownScore, type Typed, withResults,
} from "./picks";
import { type Access, type Answer, type Failure, request } from "./useLeague";

const MAX_TIMEOUT_MS = 2 ** 31 - 1; // a longer one fires at once

/** The widget starts with so many open games: a week of the NHL is several screens. */
const FIRST_GAMES = 10;

const dateLocale = (locale: string) => (locale === "ru" ? "ru-RU" : "en-GB");

const isPast = (game: Game, now: number) =>
    game.status === "FINISHED" || ((game.status === "CANCELED" || game.status === "POSTPONED") && Date.parse(game.startsAt) <= now);

function byDay(games: Game[], locale: string): [string, Game[]][] {
    const dayFormat = new Intl.DateTimeFormat(dateLocale(locale), { weekday: "short", day: "numeric", month: "long" });
    const days = new Map<string, Game[]>();
    for (const game of games) {
        const day = dayFormat.format(new Date(game.startsAt));
        days.set(day, [...(days.get(day) ?? []), game]);
    }
    return [...days];
}

interface TgGamesProps {
    access: Access;
    league: Answer<League>;
    change: (update: (league: Answer<League>) => Answer<League>) => void;
    /** In the widget: what a visitor enters with the first picks, and what is wrong with it ("taken"). `body` is null while it is wrong, then nothing is sent. */
    widget?: { fields: (failure: Failure | null) => ReactNode; body: () => object | null };
}

export function TgGames({ access, league, change, widget }: TgGamesProps) {
    const t = useTranslations("app");
    const locale = useLocale();
    const [more, setMore] = useState({ open: false, past: false });
    const { skew, joined } = league;
    const games: Game[] = league.games;
    const [now, setNow] = useState(() => Date.now() + skew);
    const [typed, setTyped] = useState<Typed>({});
    const [saving, setSaving] = useState(false);
    const [outcome, setOutcome] = useState<{ saved: number; refused: number } | Failure | null>(null);
    const button = useRef<HTMLButtonElement>(null);
    const status = useRef<HTMLParagraphElement>(null);

    // Closes a game when it starts. A phone stops timers in the background, hence the second event.
    useEffect(() => {
        const tick = () => setNow(Date.now() + skew);
        const next = nextStart(games, now);
        const timer = next === null ? undefined : setTimeout(tick, Math.min(next - Date.now() - skew, MAX_TIMEOUT_MS));
        document.addEventListener("visibilitychange", tick);
        return () => {
            clearTimeout(timer);
            document.removeEventListener("visibilitychange", tick);
        };
    }, [games, now, skew]);

    // The button is disabled while it saves, and after that when nothing is left to save.
    useEffect(() => {
        if (outcome && isFocusLost()) (button.current?.disabled ? status : button).current?.focus({ preventScroll: true });
    }, [outcome]);

    const changed = changedPicks(games, typed, joined, now);
    const incomplete = countIncomplete(games, typed, now);
    const anyOpen = games.some((g) => isOpen(g, now));
    const failure = typeof outcome === "string" ? outcome : null;
    const done = typeof outcome === "string" ? null : outcome;

    // Only what was typed here: picks of another channel are not lost by closing.
    const unsaved = changedPicks(games, typed, true, now).length + incomplete > 0;
    useEffect(() => {
        const app = window.Telegram?.WebApp;
        if (unsaved) app?.enableClosingConfirmation?.();
        else app?.disableClosingConfirmation?.();
    }, [unsaved]);

    const type = (id: number, score: Score) => {
        if (!isWhole(score)) return;
        setTyped((old) => ({ ...old, [id]: score }));
        setOutcome(null);
    };

    const save = async () => {
        const player = joined ? {} : widget?.body();
        if (player === null) return;
        setSaving(true);
        const answer = await request<{ results: Results }>(access, "/picks", { picks: changed, ...player });
        setSaving(false);
        if (typeof answer === "string") return setOutcome(answer);
        const { results } = answer;
        const saved = results.filter((r) => r.result === "saved").length;
        change((old) => ({ ...old, joined: old.joined || saved > 0, games: withResults(old.games, changed, results) }));
        setTyped((old) => afterSave(old, changed, results));
        setOutcome({ saved, refused: results.length - saved });
    };

    const days = (list: Game[], Heading: "h2" | "h3") => byDay(list, locale).map(([day, dayGames]) => (
        <section key={day}>
            <Heading className="tg-plate font-display mb-2 text-base font-bold">{day}</Heading>
            <ul className="card divide-y divide-line">
                {dayGames.map((game) => <GameRow key={game.id} game={game} typed={typed} joined={joined} now={now} onType={type} />)}
            </ul>
        </section>
    ));
    const past = games.filter((g) => isPast(g, now));
    const current = games.filter((g) => !isPast(g, now));
    const shown = !widget ? current : openFirst(current, now).slice(0, more.open ? undefined : FIRST_GAMES);
    const incompleteText = incomplete > 0 && t("games.incompleteCount", { count: incomplete });

    const pastGames = past.length > 0 && (
        <>
            <h2 className="tg-plate font-display text-lg font-bold">{t("games.past")}</h2>
            {days(past, "h3")}
        </>
    );

    return (
        <div className="grid gap-5">
            {games.length > 0 && <p className="tg-plate text-ink2" style={{ fontSize: 13 }}>{t("games.zone")}</p>}
            {!anyOpen && <EmptyState text={t("games.none")} />}
            {days(shown, "h2")}
            {shown.length < current.length && (
                <Button variant="outline" onClick={() => setMore({ ...more, open: true })}>{t("games.more", { count: current.length - shown.length })}</Button>
            )}
            {!widget && pastGames}
            {(anyOpen || outcome) && (
                <div
                    // The widget's frame is as high as its content: there is no edge of a screen to stick to.
                    className={widget ? "card grid gap-3 p-4" : "sticky bottom-0 -mx-4 -mb-4 grid gap-2 border-t border-line bg-paper px-4 pt-3"}
                    style={{ paddingBottom: "calc(12px + max(env(safe-area-inset-bottom, 0px), var(--tg-safe-area-inset-bottom, 0px)))", fontSize: 14, lineHeight: 1.4 }}
                >
                    {!joined && changed.length > 0 && widget?.fields(failure)}
                    <p role="alert" className="empty:hidden" style={{ color: "var(--loss-ink)" }}>{failure && failure !== "taken" && t(`failure.${failure}`)}</p>
                    <p ref={status} role="status" tabIndex={-1} className="empty:hidden" style={{ color: "var(--win-ink)" }}>
                        {done && done.saved > 0 && t("games.done", { count: done.saved })}
                        {done && done.refused > 0 && <span style={{ color: "var(--loss-ink)" }}> {t("games.refused", { count: done.refused })}</span>}
                        {done && incompleteText && <span className="block" style={{ color: "var(--loss-ink)" }}>{incompleteText}</span>}
                    </p>
                    {/* Outside the status while typing: it would be read out after every first number. */}
                    {!done && incompleteText && <p style={{ color: "var(--loss-ink)" }}>{incompleteText}</p>}
                    {!joined && !widget && <p className="text-ink2">{t("games.consent")}</p>}
                    <Button ref={button} size="lg" className="w-full" disabled={changed.length === 0} pending={saving} onClick={save}>
                        {saving ? t("games.saving")
                            : changed.length === 0 ? t("games.save")
                            : t("games.count", { action: failure === "network" ? t("retry") : t("games.save"), count: changed.length })}
                    </Button>
                </div>
            )}
            {widget && (more.past ? pastGames : past.length > 0 && (
                <Button variant="outline" onClick={() => setMore({ ...more, past: true })}>{t("games.past")}</Button>
            ))}
        </div>
    );
}

interface GameRowProps { game: Game; typed: Typed; joined: boolean; now: number; onType: (id: number, score: Score) => void }

function GameRow({ game, typed, joined, now, onType }: GameRowProps) {
    const t = useTranslations("app.games");
    const time = new Intl.DateTimeFormat(dateLocale(useLocale()), { hour: "2-digit", minute: "2-digit" });
    const note = useId();
    const { id, home, away, status, regulation, final, pick, points, tournament } = game;
    const open = isOpen(game, now);
    const teams = `${home.name} – ${away.name}`;
    const score = shownScore(game, typed);

    const state = game.gone ? t("gone")
        : status === "SCHEDULED" || status === "TIMED" ? t("started")
        : regulation ? null
        : t(`state.${status}`);

    return (
        <li className="group flex items-center justify-between gap-3 px-3 py-2.5">
            <div className="min-w-0">
                <p style={{ fontSize: 15, fontWeight: 600, lineHeight: 1.3 }}>{teams}</p>
                <p id={note} className="text-ink2" style={{ fontSize: 13, lineHeight: 1.4 }}>
                    {time.format(new Date(game.startsAt))}{tournament && ` · ${tournament}`}
                    {!open ? state && ` · ${state}`
                        // Not while the player is still in the row, between the two fields.
                        : isIncomplete(game, typed) ? <span className="group-focus-within:hidden" style={{ color: "var(--loss-ink)" }}> · {t("incomplete")}</span>
                        : joined && pick && score.home === pick.home && score.away === pick.away && <span style={{ color: "var(--win-ink)" }}> · {t("saved")}</span>}
                </p>
            </div>
            {open ? (
                <div role="group" aria-label={teams} aria-describedby={note} className="flex-shrink-0 [&_input]:scroll-mb-28">
                    <CompactScoreInput
                        homeScore={score.home}
                        awayScore={score.away}
                        onHomeScoreChange={(value) => onType(id, { ...score, home: value })}
                        onAwayScoreChange={(value) => onType(id, { ...score, away: value })}
                        homeLabel={t("score", { team: home.name })}
                        awayLabel={t("score", { team: away.name })}
                    />
                </div>
            ) : (
                <div className="flex-shrink-0 text-right text-ink2" style={{ fontSize: 13, lineHeight: 1.4 }}>
                    {regulation && (
                        <p>
                            <span className="font-display text-ink" style={{ fontSize: 22, fontWeight: 700, lineHeight: 1.2 }}>{regulation.home}:{regulation.away}</span>
                            {final && ` ${t(final.by, { home: final.home, away: final.away })}`}
                        </p>
                    )}
                    <p>
                        {pick ? t("pick", { home: pick.home, away: pick.away }) : t("noPick")}
                        {points !== null && (
                            <> <b className="font-display ml-1" style={{ fontSize: 15, color: points > 0 ? "var(--brand)" : "var(--ink2)" }}>{points > 0 ? `+${points}` : points}</b></>
                        )}
                    </p>
                </div>
            )}
        </li>
    );
}
