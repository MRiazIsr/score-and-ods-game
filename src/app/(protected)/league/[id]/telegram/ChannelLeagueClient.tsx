"use client";

import { type ComponentProps, type ReactNode, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { ChannelGameMode } from "@prisma/client";
import { useLocale, useTranslations } from "next-intl";
import { connectChannel, postChannelNow, setChannelPlayerHidden } from "@/app/actions/channelLeagues";
import { banLeagueMember, selectLeagueGames, setLeagueGameMode } from "@/app/actions/leagues";
import { LeagueAction } from "@/app/client/components/leagues/LeagueAction";
import { Chip } from "@/app/client/components/stadium/Chip";
import { Button, buttonClass } from "@/app/client/components/ui/Button";
import { SubmitButton } from "@/app/client/components/ui/SubmitButton";
import { isFocusLost } from "@/app/client/lib/focus";
import { useFailure } from "@/app/client/lib/useFailure";
import { useHydrated } from "@/app/client/lib/useHydrated";
import type { AdminPlayer } from "@/app/server/db/repositories/channelTableRepository";
import type { Connection } from "./connection";

/** `id`: see wireId. `tournament`: only when the league has several. */
export interface GameToTick { id: number; startsAt: string; teams: string; tournament?: string; posted: boolean; ticked: boolean }

function ErrorText({ children }: { children?: string | null }) {
    return <p role="alert" style={{ fontSize: 13, color: "var(--loss-ink)", marginTop: children ? 6 : 0 }}>{children}</p>;
}

/** Runs `run` at once, without a question. Gets the focus back that it lost while it was disabled. */
function ActionButton({ run, ...look }: ComponentProps<typeof Button> & { run: () => void | Promise<void> }) {
    const [pending, start] = useTransition();
    const button = useRef<HTMLButtonElement>(null);
    const wasPending = useRef(false);
    useEffect(() => {
        if (wasPending.current && !pending && isFocusLost()) button.current?.focus({ preventScroll: true });
        wasPending.current = pending;
    }, [pending]);
    return <Button ref={button} pending={pending} onClick={() => start(run)} {...look} />;
}

/** The state of the channel, and the way to connect it. `children`: what to do, while it is not connected. */
export function ConnectChannel({ leagueId, state, text, children }: { leagueId: string; state: Connection; text: string; children: ReactNode }) {
    const t = useTranslations("channels.connect");
    const tErrors = useTranslations("channels.errors");
    const failure = useFailure();
    const router = useRouter();
    const [result, setResult] = useState<{ url?: string; message?: string }>({});
    const status = useRef<HTMLParagraphElement>(null);
    const connected = state === "connected";

    const wasConnected = useRef(connected);

    // The buttons are gone then, and the focus with them.
    useEffect(() => {
        if (connected && !wasConnected.current && isFocusLost()) status.current?.focus();
        wasConnected.current = connected;
    }, [connected]);

    const open = async () => {
        // Opened by the click itself: a browser blocks a tab that comes after the answer of the server.
        const tab = window.open("", "_blank");
        if (tab) tab.opener = null;
        const answer = await connectChannel(leagueId).catch((err) => ({ message: failure(err, tErrors("failed")) }));
        setResult(answer);
        if ("url" in answer) tab?.location.replace(answer.url);
        else tab?.close();
    };

    return (
        <>
            <p ref={status} role="status" tabIndex={-1} style={{ fontSize: 15, fontWeight: 600, lineHeight: 1.45, overflowWrap: "anywhere" }}>{text}</p>
            {!connected && (
                <>
                    {children}
                    <div className="flex flex-wrap gap-2" style={{ marginTop: 14 }}>
                        <ActionButton run={open}>{t("button")}</ActionButton>
                        <ActionButton run={() => router.refresh()} variant="outline">{t("refresh")}</ActionButton>
                    </div>
                    <div role="status" style={{ fontSize: 14, lineHeight: 1.5, marginTop: result.url ? 12 : 0 }}>
                        {result.url && (
                            <>
                                <p>{t("opened")}</p>
                                <a href={result.url} target="_blank" rel="noreferrer" className={buttonClass({ variant: "outline", size: "sm" }, "mt-2")}>
                                    {t("link")}
                                </a>
                            </>
                        )}
                    </div>
                    <ErrorText>{result.message}</ErrorText>
                </>
            )}
        </>
    );
}

/** `day`: the one of plannedPosts, null when there is nothing to post. The outcome stays when the button goes. */
export function PostNow({ leagueId, day, question, children }: { leagueId: string; day: string | null; question: string; children: ReactNode }) {
    const t = useTranslations("channels.next");
    const tOutcome = useTranslations("channels.outcome");
    const failure = useFailure();
    const [result, setResult] = useState<{ ok: boolean; message: string }>();
    const outcome = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (result && isFocusLost()) outcome.current?.focus();
    }, [result, day]);

    return (
        <div style={{ marginTop: day || result ? 14 : 0 }}>
            {day && (
                <LeagueAction
                    label={t("now")}
                    variant="brand"
                    question={question}
                    confirm={t("confirm")}
                    action={async () => {
                        setResult(undefined);
                        // Without an answer from the server the post may have been sent all the same.
                        setResult(await postChannelNow(leagueId, day).catch((err) => ({ ok: false, message: failure(err, tOutcome("unknown")) })));
                        return null;
                    }}
                >
                    {children}
                </LeagueAction>
            )}
            <div ref={outcome} tabIndex={-1} style={{ fontSize: 14, fontWeight: 600, lineHeight: 1.45, marginTop: result && day ? 8 : 0 }}>
                <p role="status" style={{ color: "var(--success)" }}>{result?.ok ? result.message : null}</p>
                <p role="alert" style={{ color: "var(--loss-ink)" }}>{result && !result.ok ? result.message : null}</p>
            </div>
        </div>
    );
}

/** Switches to the other way of choosing the games. `telegram`: it is on. */
export function SwitchMode({ leagueId, mode, telegram }: { leagueId: string; mode: ChannelGameMode; telegram: boolean }) {
    const t = useTranslations("channels.games");
    const tErrors = useTranslations("channels.errors");
    const failure = useFailure();
    const [error, setError] = useState<string>();
    const change = () => setLeagueGameMode(leagueId, mode === "ALL" ? "SELECTED" : "ALL").catch((err) => ({ message: failure(err, tErrors("failed")) }));
    // Here the played games get into the table at once, and choosing again does not take them out.
    if (mode === "SELECTED" && !telegram) {
        return <div style={{ marginTop: 14 }}><LeagueAction label={t("countAll")} question={t("countAllQuestion")} confirm={t("countAll")} action={change} /></div>;
    }
    return (
        <div style={{ marginTop: 14 }}>
            <ActionButton
                variant="outline"
                run={async () => {
                    const answer = await change();
                    setError(answer?.message);
                }}
            >
                {t(mode === "ALL" ? "choose" : "postAll")}
            </ActionButton>
            <ErrorText>{error}</ErrorText>
        </div>
    );
}

/** `timeZone`: of the channel. Without one the days are those of the viewer, which the server does not know: hidden until hydration. */
export function GameTicks({ leagueId, games, timeZone }: { leagueId: string; games: GameToTick[]; timeZone?: string }) {
    const t = useTranslations("channels.games");
    const tErrors = useTranslations("channels.errors");
    const failure = useFailure();
    const tag = useLocale() === "ru" ? "ru-RU" : "en-GB";
    const hydrated = useHydrated();
    const [ticked, setTicked] = useState(() => new Set(games.filter((g) => g.ticked).map((g) => g.id)));
    const [pending, start] = useTransition();
    const [result, setResult] = useState<{ error?: string }>();

    const toggle = (id: number) => {
        setResult(undefined);
        const next = new Set(ticked);
        if (!next.delete(id)) next.add(id);
        setTicked(next);
    };
    const save = () => start(async () => {
        // Only what is on the page: a game that has started meanwhile is not there any more.
        const answer = await selectLeagueGames(leagueId, games.filter((g) => !g.posted && ticked.has(g.id)).map((g) => g.id))
            .catch((err) => ({ message: failure(err, tErrors("failed")) }));
        setResult({ error: answer?.message });
    });

    const format = (options: Intl.DateTimeFormatOptions) =>
        new Intl.DateTimeFormat(tag, { hourCycle: "h23", timeZone: timeZone ?? (hydrated ? undefined : "UTC"), ...options });
    const dayTitle = format({ weekday: "short", day: "numeric", month: "long" });
    const time = format({ hour: "2-digit", minute: "2-digit" });
    const byDay = new Map<string, GameToTick[]>();
    for (const game of games) {
        const title = dayTitle.format(new Date(game.startsAt));
        byDay.set(title, [...(byDay.get(title) ?? []), game]);
    }
    const days = [...byDay].map(([title, games]) => ({ title, games }));
    const done = days.filter((d) => d.games.every((g) => g.posted));
    const list = (shown: typeof days) => (
        <div className="grid gap-5" style={{ marginBottom: 18 }}>
            {shown.map((day) => (
                <fieldset key={day.title}>
                    <legend className="font-display" style={{ fontSize: 15, fontWeight: 700, marginBottom: 4 }}>{day.title}</legend>
                    <div className="grid gap-x-6 sm:grid-cols-2">
                        {day.games.map((g) => (
                            <label key={g.id} className={`flex items-center gap-3 ${g.posted ? "" : "cursor-pointer"}`} style={{ minHeight: 44, fontSize: 14 }}>
                                <input
                                    type="checkbox"
                                    checked={g.posted || ticked.has(g.id)}
                                    disabled={g.posted || pending}
                                    onChange={() => toggle(g.id)}
                                    style={{ width: 18, height: 18, flexShrink: 0, accentColor: "var(--brand)" }}
                                />
                                <span className="font-display text-ink2" style={{ fontWeight: 600, minWidth: 42 }}>{time.format(new Date(g.startsAt))}</span>
                                <span style={{ minWidth: 0 }}>
                                    {g.teams}
                                    {(g.tournament || g.posted) && <span className="block text-ink2" style={{ fontSize: 12 }}>{[g.tournament, g.posted && t("posted")].filter(Boolean).join(" · ")}</span>}
                                </span>
                            </label>
                        ))}
                    </div>
                </fieldset>
            ))}
        </div>
    );

    return (
        <form
            style={{ visibility: timeZone || hydrated ? undefined : "hidden" }}
            onSubmit={(e) => {
                e.preventDefault();
                save();
            }}
        >
            {/* The posted days must not push the open games out of sight. */}
            {done.length > 0 && (
                <details style={{ marginBottom: 14 }}>
                    <summary className="cursor-pointer" style={{ padding: "12px 0", fontSize: 14, fontWeight: 600 }}>
                        {t("postedDays", { count: done.flatMap((d) => d.games).length })}
                    </summary>
                    {list(done)}
                </details>
            )}
            {/* Two weeks are up to a hundred games: they must not push the next post out of sight. */}
            <div className="max-h-[460px] overflow-y-auto" style={{ marginBottom: 18 }}>{list(days.filter((d) => !done.includes(d)))}</div>
            <SubmitButton buttonText={t("save")} pending={pending} />
            <p role="status" style={{ fontSize: 13, color: "var(--success)", marginTop: 8 }}>{result && !result.error ? t("saved") : null}</p>
            <ErrorText>{result?.error}</ErrorText>
        </form>
    );
}

type Row = Pick<AdminPlayer, "userId" | "name" | "hidden" | "site"> & Partial<AdminPlayer>;

/** `max`: how many of the newest are asked for at most. */
export function Players({ leagueId, ownerId, first, newest, count, max, hint }: { leagueId: string; ownerId: string; first: Row[]; newest: Row[]; count: number; max: number; hint?: string }) {
    const t = useTranslations("channels.players");
    const tLeague = useTranslations("privateLeague");
    const heading = useRef<HTMLParagraphElement>(null);
    const changed = useRef(false);

    // A player hidden in the folded list moves to the first one, and the button that had the focus is gone.
    useEffect(() => {
        if (changed.current && isFocusLost()) heading.current?.focus({ preventScroll: true });
        changed.current = false;
    }, [first]);

    const list = (rows: Row[]) => (
        <ul>
            {rows.map((p, i) => (
                <li
                    key={p.userId}
                    className="flex flex-wrap items-center justify-between gap-2"
                    style={{ padding: "8px 0", borderTop: i ? "1px solid var(--line-soft)" : "none", fontSize: 14 }}
                >
                    <span className="flex min-w-0 flex-1 items-baseline gap-3">
                        {p.place && <span className="font-display text-ink2" style={{ fontWeight: 600, minWidth: 28 }}>{p.place}</span>}
                        <span className="min-w-0">
                            <span className="flex flex-wrap items-center gap-2" style={{ fontWeight: 600, overflowWrap: "anywhere" }}>
                                <bdi className="min-w-0">{p.name}</bdi>
                                {p.hidden && <Chip>{t("hidden")}</Chip>}
                                {p.site && <Chip>{t("site")}</Chip>}
                            </span>
                            {p.points !== undefined && <span className="block text-ink2" style={{ fontSize: 13 }}>{t("points", { count: p.points })}</span>}
                        </span>
                    </span>
                    <div className="flex flex-wrap gap-2">
                        {!p.site && <HidePlayer leagueId={leagueId} player={p} onChange={() => { changed.current = true; }} />}
                        {p.userId !== ownerId && (
                            <LeagueAction
                                label={tLeague("ban")}
                                ariaLabel={tLeague("banName", { name: p.name })}
                                question={tLeague("banQuestion", { name: p.name })}
                                confirm={tLeague("ban")}
                                action={() => {
                                    changed.current = true;
                                    return banLeagueMember(leagueId, p.userId);
                                }}
                            />
                        )}
                    </div>
                </li>
            ))}
        </ul>
    );

    return (
        <>
            <p ref={heading} tabIndex={-1} style={{ fontSize: 15, fontWeight: 600, marginBottom: 4 }}>{t("count", { count })}</p>
            <p className="text-ink2" style={{ fontSize: 14, lineHeight: 1.5 }}>{hint ?? t("hint")}</p>
            <p style={{ padding: "12px 0 4px", fontSize: 14, fontWeight: 600 }}>{t("season")}</p>
            {/* A hundred rows would push the settings out of sight. Without an anchor, or it would scroll up with a player who gets hidden. */}
            <div className="max-h-[460px] overflow-y-auto [overflow-anchor:none]">{list(first)}</div>
            {newest.length > 0 && (
                <details>
                    <summary className="cursor-pointer" style={{ padding: "12px 0", fontSize: 14, fontWeight: 600 }}>
                        {newest.length === max ? t("listNewest", { max }) : t("list")}
                    </summary>
                    {list(newest)}
                </details>
            )}
        </>
    );
}

function HidePlayer({ leagueId, player, onChange }: { leagueId: string; player: Row; onChange: () => void }) {
    const t = useTranslations("channels.players");
    const tErrors = useTranslations("channels.errors");
    const failure = useFailure();
    const [error, setError] = useState<string>();
    const change = player.hidden ? "show" : "hide";
    return (
        <div>
            <ActionButton
                size="sm"
                variant="outline"
                aria-label={t(`${change}Name`, { name: player.name })}
                run={async () => {
                    onChange();
                    const answer = await setChannelPlayerHidden(leagueId, player.userId, !player.hidden).catch((err) => ({ message: failure(err, tErrors("failed")) }));
                    setError(answer?.message);
                }}
            >
                {t(change)}
            </ActionButton>
            <ErrorText>{error}</ErrorText>
        </div>
    );
}
