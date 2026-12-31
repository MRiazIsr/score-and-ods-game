import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import { saveChannelSettings, switchTelegramOff } from "@/app/actions/channelLeagues";
import { LeagueAction } from "@/app/client/components/leagues/LeagueAction";
import { withOffset, zoneName, zoneNames } from "@/app/client/lib/zoneName";
import { requireUser } from "@/app/lib/auth/requireUser";
import { channelLeagueRepository } from "@/app/server/db/repositories/channelLeagueRepository";
import { channelTableRepository } from "@/app/server/db/repositories/channelTableRepository";
import { privateLeagueRepository } from "@/app/server/db/repositories/privateLeagueRepository";
import { postNowEffect } from "@/app/server/modules/telegram/plan";
import { matchesToTick } from "@/app/server/modules/leagues/choice";
import { plannedPosts } from "@/app/server/modules/telegram/posting";
import { localDay, nextDay } from "@/app/server/modules/telegram/schedule";
import { isPictureStorageConfigured } from "@/app/server/services/pictureStorage";
import { telegramConfig } from "@/app/server/modules/telegram/config";
import ChannelSettingsForm from "./ChannelSettingsForm";
import { ConnectChannel, Players, PostNow } from "./ChannelLeagueClient";
import { connectionOf } from "./connection";
import { LookSettings } from "./LookSettings";
import { PromoSettings } from "./PromoSettings";
import { Note, Section } from "./Section";
import { TabState } from "./TabState";
import { TelegramOff } from "./TelegramOff";

type ChannelParams = { params: Promise<{ id: string }> };

const capitalized = (text: string) => text[0].toUpperCase() + text.slice(1);

const LAST_POSTS = 10;
const MAX_PLAYERS = 100;

const findChannel = async (id: string, userId: string) =>
    telegramConfig() && z.guid().safeParse(id).success ? channelLeagueRepository.findForOwner(id, userId) : null;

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
    const { id } = await params;
    const league = await findChannel(id, session.user.userId);
    if (!league) return <TelegramOff id={id} me={session.user.userId} />;

    const now = new Date();
    const { timeZone, mode } = league;
    const scope = { tournaments: league.tournaments, channel: true, chosenFrom: null, rules: league.rules };
    const state = connectionOf(league);
    const channel = league.chatTitle ?? "";
    const [t, locale, planned, choice, posts, players, playing, face] = await Promise.all([
        getTranslations("channels"),
        getLocale(),
        plannedPosts(league, now),
        mode === "SELECTED" ? matchesToTick(league, now) : [],
        channelTableRepository.posts(id, league.tournaments, LAST_POSTS),
        channelTableRepository.playersForAdmin(id, scope, now, MAX_PLAYERS),
        channelTableRepository.playerCount(id, scope),
        privateLeagueRepository.face(id),
    ]);

    // Everything is written here and not in the browser: it is in the channel's zone, the same for both.
    const format = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale === "ru" ? "ru-RU" : "en-GB", { hourCycle: "h23", ...options });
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

    type Game = { id: number; startsAt: Date } & Record<"home" | "away", { name: string }>;
    const listed = (games: Game[]) => games.map((g) => ({
        id: g.id, day: dayName(g.startsAt, shortDay), time: time.format(g.startsAt), teams: `${g.home.name} – ${g.away.name}`,
    }));

    const { replacesScheduled, notScheduled } = postNowEffect(planned, timeZone);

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
        <TabState on>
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
                    settings={{ mode, timeZone, gamesTime: league.gamesTime, resultsTime: league.resultsTime }}
                    button={t("form.save")}
                />
            </Section>

            <Section title={t("off.button")}>
                <div style={{ marginBottom: 14 }}><Note>{t("off.text")}</Note></div>
                <LeagueAction label={t("off.button")} question={t("off.question")} confirm={t("off.confirm")} action={switchTelegramOff.bind(null, id)} />
            </Section>
        </TabState>
    );
}
