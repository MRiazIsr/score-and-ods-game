import { cache, type ReactNode } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import { getSession } from "@/app/actions/auth";
import { deleteChannelLeague, saveChannelSettings } from "@/app/actions/channelLeagues";
import { LeagueAction } from "@/app/client/components/leagues/LeagueAction";
import { Chip } from "@/app/client/components/stadium/Chip";
import { SectionHead } from "@/app/client/components/stadium/SectionHead";
import { PageHead } from "@/app/client/components/ui/PageHead";
import { withOffset, zoneName, zoneNames } from "@/app/client/lib/zoneName";
import { requireUser } from "@/app/lib/auth/requireUser";
import { channelLeagueRepository } from "@/app/server/db/repositories/channelLeagueRepository";
import { channelTableRepository } from "@/app/server/db/repositories/channelTableRepository";
import { nhlRepository } from "@/app/server/db/repositories/nhlRepository";
import { postNowEffect } from "@/app/server/services/channelPlan";
import { plannedPosts } from "@/app/server/services/channelPosting";
import { nhlToday, pickWeek } from "@/app/server/services/nhlWeek";
import { telegramConfig } from "@/app/server/telegram/config";
import ChannelSettingsForm from "../ChannelSettingsForm";
import { connectionOf } from "../connection";
import { ConnectChannel, type DayOfGames, GameTicks, HidePlayer, PostNow } from "./ChannelLeagueClient";

type ChannelParams = { params: Promise<{ id: string }> };

const LAST_POSTS = 10;
const NEWEST_PLAYERS = 100;

const findLeague = cache(async (id: string, userId: string) =>
    telegramConfig() && z.guid().safeParse(id).success ? channelLeagueRepository.findForOwner(id, userId) : null,
);

/** Games of this and the next NHL week. */
async function gamesToSelect(leagueId: string, now: Date) {
    const season = await nhlRepository.currentSeason();
    if (season === null) return [];
    const weeks = await nhlRepository.weeks(season);
    const at = weeks.indexOf(pickWeek(weeks, nhlToday(now))!);
    return channelLeagueRepository.gamesToSelect(leagueId, season, weeks.slice(at, at + 2).map((w) => w.week), now);
}

export async function generateMetadata({ params }: ChannelParams): Promise<Metadata> {
    const session = await getSession();
    const league = session.isLoggedIn ? await findLeague((await params).id, session.user.userId) : null;
    return league ? { title: league.name } : {};
}

function Section({ title, children }: { title: string; children: ReactNode }) {
    return (
        <section>
            <SectionHead title={title} />
            <div className="card p-4">{children}</div>
        </section>
    );
}

const Note = ({ children }: { children: ReactNode }) => <p className="text-ink2" style={{ fontSize: 14, lineHeight: 1.5 }}>{children}</p>;

const GameList = ({ days }: { days: DayOfGames[] }) => (
    <div className="grid gap-3" style={{ margin: "10px 0" }}>
        {days.map((day) => (
            <div key={day.title}>
                <p style={{ fontSize: 13, fontWeight: 700 }}>{day.title}</p>
                <ul>
                    {day.games.map((g) => (
                        <li key={g.id} className="flex gap-3" style={{ fontSize: 14, padding: "3px 0" }}>
                            <span className="font-display text-ink2" style={{ fontWeight: 600, minWidth: 42 }}>{g.time}</span>
                            <span>{g.teams}</span>
                        </li>
                    ))}
                </ul>
            </div>
        ))}
    </div>
);

export default async function ChannelLeaguePage({ params }: ChannelParams) {
    const session = await requireUser();
    const league = await findLeague((await params).id, session.user.userId);
    if (!league) notFound();

    const now = new Date();
    const { id, timeZone, mode } = league;
    const state = connectionOf(league);
    const channel = league.chatTitle ?? "";
    const [t, locale, planned, choice, posts, players, playing] = await Promise.all([
        getTranslations("channels"),
        getLocale(),
        plannedPosts(league, now),
        mode === "SELECTED" && state !== "new" ? gamesToSelect(id, now) : [],
        channelTableRepository.posts(id, LAST_POSTS),
        channelTableRepository.players(id, NEWEST_PLAYERS),
        channelTableRepository.playerCount(id),
    ]);

    // Everything is written here and not in the browser: it is in the channel's zone, the same for both.
    const format = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale === "ru" ? "ru-RU" : "en-GB", { hourCycle: "h23", ...options });
    const dayTitle = format({ weekday: "short", day: "numeric", month: "long", timeZone });
    const time = format({ hour: "2-digit", minute: "2-digit", timeZone });
    const dayAndTime = format({ day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone });
    const postDay = format({ day: "numeric", month: "long", timeZone: "UTC" });

    type Game = { id: number; startsAt: Date; posted?: boolean; ticked?: boolean } & Record<"home" | "away", { shortName: string }>;
    const byDay = (games: Game[]): DayOfGames[] => {
        const days = new Map<string, DayOfGames>();
        for (const g of games) {
            const title = dayTitle.format(g.startsAt);
            if (!days.has(title)) days.set(title, { title, games: [] });
            days.get(title)!.games.push({
                id: g.id, time: time.format(g.startsAt), teams: `${g.home.shortName} – ${g.away.shortName}`, posted: !!g.posted, ticked: !!g.ticked,
            });
        }
        return [...days.values()];
    };

    const { replacesScheduled, notScheduled } = postNowEffect(planned, timeZone);
    const choiceDays = byDay(choice.map((g) => ({ ...g, home: g.homeTeam, away: g.awayTeam })));

    const nextPost = () => {
        if (state !== "connected") return <Note>{t("next.disconnected")}</Note>;
        if (planned.scheduled) {
            const { at, games } = planned.scheduled;
            return (
                <>
                    <p style={{ fontSize: 15, fontWeight: 600, lineHeight: 1.45 }}>{t("next.at", { time: dayAndTime.format(at), count: games.length })}</p>
                    <GameList days={byDay(games)} />
                </>
            );
        }
        if (planned.now) return <Note>{t("next.notScheduled")}</Note>;
        return <Note>{t(choice.some((g) => !g.posted) ? "next.noneSelected" : "next.none")}</Note>;
    };

    return (
        <div className="mx-auto grid w-full max-w-[760px] gap-7 px-4 pb-12 pt-6 sm:px-6 md:pt-8">
            <PageHead
                eyebrow={
                    <Link href="/channels" className="tap text-ink2 hover:text-ink" style={{ fontSize: 13, fontWeight: 600 }}>
                        {t("back")}
                    </Link>
                }
                title={league.name}
                text={`${t("free")} ${t("zoneNote", { zone: withOffset(zoneName(timeZone, locale), timeZone, now) })}`}
            />

            <Section title={t("connect.heading")}>
                <ConnectChannel leagueId={id} state={state} text={t(`connect.${state}`, { channel })}>
                    {state === "new" ? (
                        <ol className="list-decimal pl-5" style={{ fontSize: 14, lineHeight: 1.6, marginTop: 8 }}>
                            {(["step1", "step2", mode === "SELECTED" ? "step3Selected" : "step3"] as const).map((step) => <li key={step}>{t(`connect.${step}`)}</li>)}
                        </ol>
                    ) : (
                        <div style={{ marginTop: 4 }}><Note>{t("connect.again")}</Note></div>
                    )}
                </ConnectChannel>
            </Section>

            {state !== "new" && (
                <>
                    <Section title={t("next.heading")}>
                        {nextPost()}
                        {notScheduled.length > 0 && (
                            <div style={{ marginTop: 14 }}>
                                <p style={{ fontSize: 15, fontWeight: 600, lineHeight: 1.45 }}>{t("next.notByItself")}</p>
                                <GameList days={byDay(notScheduled)} />
                            </div>
                        )}
                        <PostNow
                            leagueId={id}
                            day={planned.now?.day ?? null}
                            question={t("next.question", { count: planned.now?.games.length ?? 0, channel })}
                        >
                            {planned.now && replacesScheduled && <Note>{t("next.otherDay", { day: postDay.format(new Date(planned.now.day)) })}</Note>}
                            {planned.now && <GameList days={byDay(planned.now.games)} />}
                        </PostNow>
                    </Section>

                    {mode === "SELECTED" && (
                        <Section title={t("games.heading")}>
                            {choiceDays.length ? (
                                <>
                                    <div style={{ marginBottom: 14 }}><Note>{t("games.hint")}</Note></div>
                                    <GameTicks leagueId={id} days={choiceDays} />
                                </>
                            ) : (
                                <Note>{t("games.none")}</Note>
                            )}
                        </Section>
                    )}

                    <Section title={t("posts.heading")}>
                        {posts.length === 0 && <Note>{t("posts.none")}</Note>}
                        <ul className="grid gap-3">
                            {[...new Set(posts.map((p) => p.day))].map((day) => {
                                const ofDay = posts.filter((p) => p.day === day);
                                return (
                                    <li key={day}>
                                        <ul style={{ fontSize: 14, lineHeight: 1.6 }}>
                                            {ofDay.map((p, i) => (
                                                <li key={i} style={{ color: p.sentAt ? "var(--ink2)" : "var(--loss-ink)" }}>
                                                    <span style={{ fontWeight: 700 }}>{t(`posts.${p.kind}`, { day: postDay.format(new Date(day)) })}</span>: {p.sentAt ? t("posts.sent", { time: dayAndTime.format(p.sentAt) }) : t("posts.unknown")}
                                                </li>
                                            ))}
                                        </ul>
                                        <p className="text-ink2" style={{ fontSize: 14 }}>{t("posts.predictions", { count: ofDay[0].predictions })}</p>
                                    </li>
                                );
                            })}
                        </ul>
                    </Section>

                    <Section title={t("players.heading")}>
                        {players.length === 0 ? (
                            <Note>{t("players.none")}</Note>
                        ) : (
                            <>
                                <p style={{ fontSize: 15, fontWeight: 600, marginBottom: 4 }}>{t("players.count", { count: playing })}</p>
                                <Note>{t("players.hint")}</Note>
                                <details>
                                    <summary className="cursor-pointer" style={{ padding: "12px 0", fontSize: 14, fontWeight: 600 }}>
                                        {players.length === NEWEST_PLAYERS ? t("players.listNewest", { max: NEWEST_PLAYERS }) : t("players.list")}
                                    </summary>
                                    <ul>
                                        {players.map((p, i) => (
                                            <li
                                                key={p.userId}
                                                className="flex flex-wrap items-center justify-between gap-2"
                                                style={{ padding: "8px 0", borderTop: i ? "1px solid var(--line-soft)" : "none" }}
                                            >
                                                <span className="flex min-w-0 flex-wrap items-center gap-2" style={{ fontSize: 14, fontWeight: 600, overflowWrap: "anywhere" }}>
                                                    {p.name}
                                                    {p.hidden && <Chip>{t("players.hidden")}</Chip>}
                                                </span>
                                                <HidePlayer leagueId={id} player={p} />
                                            </li>
                                        ))}
                                    </ul>
                                </details>
                            </>
                        )}
                    </Section>
                </>
            )}

            <Section title={t("settings")}>
                <ChannelSettingsForm
                    action={saveChannelSettings.bind(null, id)}
                    names={zoneNames(locale)}
                    settings={{ name: league.name, mode, timeZone, gamesTime: league.gamesTime, resultsTime: league.resultsTime }}
                />
            </Section>

            <Section title={t("delete.heading")}>
                <LeagueAction
                    label={t("delete.button")}
                    question={t("delete.question")}
                    confirm={t("delete.button")}
                    action={deleteChannelLeague.bind(null, id)}
                />
            </Section>
        </div>
    );
}
