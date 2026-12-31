import type { ChannelGameMode, ChannelLeague } from "@prisma/client";
import { getLocale, getTranslations } from "next-intl/server";
import { withOffset, zoneName } from "@/app/client/lib/zoneName";
import { matchesToTick } from "@/app/server/modules/leagues/choice";
import { TOURNAMENTS, type TournamentCode } from "@/app/server/modules/leagues/tournaments";
import { wireId } from "@/app/server/modules/matches";
import { connectionOf } from "./telegram/connection";
import { GameTicks, SwitchMode } from "./telegram/ChannelLeagueClient";

interface GameChoiceProps {
    leagueId: string;
    tournaments: TournamentCode[];
    mode: ChannelGameMode;
    /** Null: Telegram is off. */
    channel: Pick<ChannelLeague, "chatId" | "chatTitle" | "timeZone"> | null;
}

/** Which games count in the league, and with Telegram on, which ones the bot posts. For the owner only. */
export async function GameChoice({ leagueId, tournaments, mode, channel }: GameChoiceProps) {
    const now = new Date();
    const [t, locale, found] = await Promise.all([
        getTranslations("channels.games"),
        getLocale(),
        mode === "SELECTED" ? matchesToTick({ id: leagueId, tournaments }, now) : [],
    ]);
    const games = found.map(({ match, posted, ticked }) => ({
        id: wireId(match), startsAt: match.startsAt, teams: `${match.home.name} – ${match.away.name}`, posted, ticked,
        tournament: tournaments.length > 1 ? TOURNAMENTS[match.tournament].name : undefined,
    }));

    const text = () => {
        if (mode === "ALL") return t(channel ? "all" : "allCount");
        if (!games.length) return t("none");
        if (!channel) return t("hintCount");
        const { timeZone } = channel;
        return `${t(connectionOf(channel) === "new" ? "hintNew" : "hint")} ${t("zone", { zone: withOffset(zoneName(timeZone, locale), timeZone, now) })}`;
    };
    return (
        <section aria-labelledby="choice-heading" className="card p-4">
            <h2 id="choice-heading" className="font-display" style={{ fontSize: 18, fontWeight: 700 }}>{t("heading")}</h2>
            <p className="text-ink2" style={{ fontSize: 14, lineHeight: 1.5, margin: "6px 0 14px" }}>{text()}</p>
            {games.length > 0 && <GameTicks leagueId={leagueId} games={games} timeZone={channel?.timeZone} />}
            <SwitchMode leagueId={leagueId} mode={mode} telegram={channel !== null} />
        </section>
    );
}
