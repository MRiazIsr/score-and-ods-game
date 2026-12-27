import { getLocale, getTranslations } from "next-intl/server";
import { withOffset, zoneName } from "@/app/client/lib/zoneName";
import { channelLeagueRepository } from "@/app/server/db/repositories/channelLeagueRepository";
import { nhlRepository } from "@/app/server/db/repositories/nhlRepository";
import { nhlToday, pickWeek } from "@/app/server/services/nhlWeek";
import { connectionOf } from "../../channels/connection";
import { type DayOfGames, GameTicks, SwitchMode } from "./telegram/ChannelLeagueClient";

/** Games of this and the next NHL week. */
export async function gamesToSelect(leagueId: string, now: Date) {
    const season = await nhlRepository.currentSeason();
    if (season === null) return [];
    const weeks = await nhlRepository.weeks(season);
    const at = weeks.indexOf(pickWeek(weeks, nhlToday(now))!);
    return channelLeagueRepository.gamesToSelect(leagueId, season, weeks.slice(at, at + 2).map((w) => w.week), now);
}

/** Which games the bot posts in the channel. For the owner only. */
export async function GameChoice({ leagueId, ownerId }: { leagueId: string; ownerId: string }) {
    const league = await channelLeagueRepository.findForOwner(leagueId, ownerId);
    if (!league) return null;
    const { mode, timeZone } = league;
    const now = new Date();
    const [t, locale, games] = await Promise.all([
        getTranslations("channels.games"),
        getLocale(),
        mode === "SELECTED" ? gamesToSelect(leagueId, now) : [],
    ]);

    // Written here and not in the browser: it is in the channel's zone.
    const format = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale === "ru" ? "ru-RU" : "en-GB", { hourCycle: "h23", timeZone, ...options });
    const dayTitle = format({ weekday: "short", day: "numeric", month: "long" });
    const time = format({ hour: "2-digit", minute: "2-digit" });
    const days = new Map<string, DayOfGames>();
    for (const g of games) {
        const title = dayTitle.format(g.startsAt);
        if (!days.has(title)) days.set(title, { title, games: [] });
        days.get(title)!.games.push({
            id: g.id, time: time.format(g.startsAt), teams: `${g.homeTeam.shortName} – ${g.awayTeam.shortName}`, posted: g.posted, ticked: g.ticked,
        });
    }

    const text = mode === "ALL" ? t("all")
        : !days.size ? t("none")
        : `${t(connectionOf(league) === "new" ? "hintNew" : "hint")} ${t("zone", { zone: withOffset(zoneName(timeZone, locale), timeZone, now) })}`;
    return (
        <section aria-labelledby="choice-heading" className="card p-4">
            <h2 id="choice-heading" className="font-display" style={{ fontSize: 18, fontWeight: 700 }}>{t("heading")}</h2>
            <p className="text-ink2" style={{ fontSize: 14, lineHeight: 1.5, margin: "6px 0 14px" }}>{text}</p>
            {days.size > 0 && <GameTicks leagueId={leagueId} days={[...days.values()]} />}
            <SwitchMode leagueId={leagueId} mode={mode} />
        </section>
    );
}
