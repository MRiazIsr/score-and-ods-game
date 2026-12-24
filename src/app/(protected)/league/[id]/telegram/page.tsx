import { cache, type ReactNode } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import { getSession } from "@/app/actions/auth";
import { saveChannelSettings } from "@/app/actions/channelLeagues";
import { LeagueBand } from "@/app/client/components/leagues/LeagueBand";
import { SectionHead } from "@/app/client/components/stadium/SectionHead";
import { withOffset, zoneName, zoneNames } from "@/app/client/lib/zoneName";
import { requireUser } from "@/app/lib/auth/requireUser";
import { channelLeagueRepository } from "@/app/server/db/repositories/channelLeagueRepository";
import { channelTableRepository } from "@/app/server/db/repositories/channelTableRepository";
import { nhlRepository } from "@/app/server/db/repositories/nhlRepository";
import { privateLeagueRepository } from "@/app/server/db/repositories/privateLeagueRepository";
import { postNowEffect } from "@/app/server/services/channelPlan";
import { plannedPosts } from "@/app/server/services/channelPosting";
import { localDay, nextDay } from "@/app/server/services/channelSchedule";
import { isPictureStorageConfigured } from "@/app/server/services/pictureStorage";
import { nhlToday, pickWeek } from "@/app/server/services/nhlWeek";
import { telegramConfig } from "@/app/server/telegram/config";
import ChannelSettingsForm from "../../../channels/ChannelSettingsForm";
import { connectionOf } from "../../../channels/connection";
import { LeagueTabs } from "../LeagueTabs";
import { ConnectChannel, type DayOfGames, GameTicks, Players, PostNow, SwitchMode } from "./ChannelLeagueClient";
import { LookSettings } from "./LookSettings";
import { PromoSettings } from "./PromoSettings";

type ChannelParams = { params: Promise<{ id: string }> };

const capitalized = (text: string) => text[0].toUpperCase() + text.slice(1);

const LAST_POSTS = 10;
const MAX_PLAYERS = 100;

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

const GameList = ({ games }: { games: { id: number; day: string; time: string; teams: string }[] }) => (
    <ul className="grid gap-x-3 gap-y-1.5" style={{ gridTemplateColumns: "max-content max-content 1fr", margin: "10px 0", fontSize: 14 }}>
        {games.map((g) => (
            <li key={g.id} className="contents">
                <span className="text-ink2">{g.day}</span>
                <span className="font-display text-ink2" style={{ fontWeight: 600 }}>{g.time}</span>
                <span>{g.teams}</span>
            </li>
        ))}
    </ul>
);

export default async function ChannelLeaguePage({ params }: ChannelParams) {
    const session = await requireUser();
    const league = await findLeague((await params).id, session.user.userId);
    if (!league) notFound();

    const now = new Date();
    const { id, timeZone, mode } = league;
    const state = connectionOf(league);
    const channel = league.chatTitle ?? "";
    const [t, tLeague, locale, planned, choice, posts, players, playing, face] = await Promise.all([
        getTranslations("channels"),
        getTranslations("privateLeague"),
        getLocale(),
        plannedPosts(league, now),
        mode === "SELECTED" ? gamesToSelect(id, now) : [],
        channelTableRepository.posts(id, LAST_POSTS),
        nhlRepository.currentSeason().then((season) => channelTableRepository.playersForAdmin(id, season ?? 0, MAX_PLAYERS)),
        channelTableRepository.playerCount(id),
        privateLeagueRepository.face(id),
    ]);

    // Everything is written here and not in the browser: it is in the channel's zone, the same for both.
    const format = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale === "ru" ? "ru-RU" : "en-GB", { hourCycle: "h23", ...options });
    const dayTitle = format({ weekday: "short", day: "numeric", month: "long", timeZone });
    const time = format({ hour: "2-digit", minute: "2-digit", timeZone });
    const dayAndTime = format({ day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone });
    const postDay = format({ day: "numeric", month: "long", timeZone: "UTC" });
    const dayMonth = format({ day: "numeric", month: "long", timeZone });
    const shortDay = format({ weekday: "short", day: "numeric", month: "short", timeZone });
    const relative = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
    const today = localDay(now, timeZone);
    /** "today" and "tomorrow": the games of one evening go past midnight, and two dates confuse. */
    const dayName = (at: Date, other: Intl.DateTimeFormat) => {
        const ahead = [today, nextDay(today)].indexOf(localDay(at, timeZone));
        return ahead < 0 ? other.format(at) : relative.format(ahead, "day");
    };

    type Game = { id: number; startsAt: Date; posted?: boolean; ticked?: boolean } & Record<"home" | "away", { shortName: string }>;
    const teams = (g: Game) => `${g.home.shortName} – ${g.away.shortName}`;
    const listed = (games: Game[]) => games.map((g) => ({ id: g.id, day: dayName(g.startsAt, shortDay), time: time.format(g.startsAt), teams: teams(g) }));
    const byDay = (games: Game[]): DayOfGames[] => {
        const days = new Map<string, DayOfGames>();
        for (const g of games) {
            const title = dayTitle.format(g.startsAt);
            if (!days.has(title)) days.set(title, { title, games: [] });
            days.get(title)!.games.push({
                id: g.id, time: time.format(g.startsAt), teams: teams(g), posted: !!g.posted, ticked: !!g.ticked,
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
                    <p style={{ fontSize: 15, fontWeight: 600, lineHeight: 1.45 }}>{t("next.at", { day: capitalized(dayName(at, dayMonth)), time: time.format(at), count: games.length })}</p>
                    <GameList games={listed(games)} />
                </>
            );
        }
        if (planned.now) return <Note>{t("next.notScheduled")}</Note>;
        return <Note>{t(choice.some((g) => !g.posted) ? "next.noneSelected" : "next.none")}</Note>;
    };

    return (
        <div data-league="NHL" className="mx-auto grid w-full max-w-[1080px] grid-cols-[minmax(0,1fr)] gap-6 px-4 pb-12 pt-6 sm:px-6 md:pt-8">
            <LeagueBand
                heading="h1"
                eyebrow={
                    <Link href="/leagues" className="tap text-ink2 hover:text-ink" style={{ fontSize: 13, fontWeight: 600 }}>
                        {tLeague("back")}
                    </Link>
                }
                name={league.name}
                text={tLeague("channel.playing", { count: playing })}
                tournaments={["NHL"]}
                avatar={face?.avatar ?? null}
                banner={face?.banner ?? null}
            />
            <LeagueTabs id={id} active="telegram" telegram />
            <div className="grid max-w-[760px] grid-cols-[minmax(0,1fr)] gap-7">
                <Note>{t("free")} {t("zoneNote", { zone: withOffset(zoneName(timeZone, locale), timeZone, now) })}</Note>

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
                    {state === "connected" && <div style={{ marginTop: 4 }}><Note>{t("connect.move")}</Note></div>}
                </Section>

                <Section title={t("games.heading")}>
                    {mode === "ALL" ? (
                        <Note>{t("games.all")}</Note>
                    ) : choiceDays.length ? (
                        <>
                            <div style={{ marginBottom: 14 }}><Note>{t(state === "new" ? "games.hintNew" : "games.hint")}</Note></div>
                            <GameTicks leagueId={id} days={choiceDays} />
                        </>
                    ) : (
                        <Note>{t("games.none")}</Note>
                    )}
                    <SwitchMode leagueId={id} mode={mode} />
                </Section>

                {state !== "new" && (
                    <>
                        <Section title={t("next.heading")}>
                            {nextPost()}
                            {notScheduled.length > 0 && (
                                <div style={{ marginTop: 14 }}>
                                    <p style={{ fontSize: 15, fontWeight: 600, lineHeight: 1.45 }}>{t("next.notByItself")}</p>
                                    <GameList games={listed(notScheduled)} />
                                </div>
                            )}
                            <PostNow
                                leagueId={id}
                                day={planned.now?.day ?? null}
                                question={t("next.question", { count: planned.now?.games.length ?? 0, channel })}
                            >
                                {planned.now && !replacesScheduled && <GameList games={listed(planned.now.games)} />}
                            </PostNow>
                            {replacesScheduled && planned.scheduled && (
                                <div style={{ marginTop: 6 }}>
                                    <Note>{t("next.noRepeat", { day: dayName(planned.scheduled.at, dayMonth), time: time.format(planned.scheduled.at) })}</Note>
                                </div>
                            )}
                        </Section>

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
                            {players.first.length === 0 ? (
                                <Note>{t("players.none")}</Note>
                            ) : (
                                <Players leagueId={id} ownerId={league.ownerId} {...players} count={playing} max={MAX_PLAYERS} />
                            )}
                        </Section>
                    </>
                )}

                {face && (
                    <Section title={t("look.heading")}>
                        <LookSettings
                            leagueId={id}
                            title={league.chatTitle ?? league.name}
                            username={league.chatUsername}
                            face={face}
                            canUpload={isPictureStorageConfigured()}
                        />
                    </Section>
                )}

                {face && isPictureStorageConfigured() && (
                    <Section title={t("promo.heading")}>
                        <PromoSettings leagueId={id} promo={face.promo} />
                    </Section>
                )}

                <Section title={t("settings")}>
                    <ChannelSettingsForm
                        action={saveChannelSettings.bind(null, id)}
                        names={zoneNames(locale)}
                        settings={{ name: league.name, mode, timeZone, gamesTime: league.gamesTime, resultsTime: league.resultsTime }}
                    />
                </Section>
            </div>
        </div>
    );
}
