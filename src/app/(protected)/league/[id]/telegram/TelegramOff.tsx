import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { switchTelegramOn } from "@/app/actions/channelLeagues";
import { zoneNames } from "@/app/client/lib/zoneName";
import { channelLeagueRepository } from "@/app/server/db/repositories/channelLeagueRepository";
import { channelTableRepository } from "@/app/server/db/repositories/channelTableRepository";
import { gameModeOf } from "@/app/server/db/repositories/privateLeagueRepository";
import { tournamentCodes } from "@/app/server/modules/leagues/tournaments";
import { tableOnSite } from "@/app/server/modules/leagues/view";
import { telegramConfig } from "@/app/server/modules/telegram/config";
import { peopleIn } from "@/app/server/services/friendLeagues";
import { findLeague } from "../findLeague";
import { Players } from "./ChannelLeagueClient";
import ChannelSettingsForm from "./ChannelSettingsForm";
import { Note, Section } from "./Section";
import { TabState } from "./TabState";

const MAX_PLAYERS = 100;

/** The tab of a league without Telegram: what it does, and the way to switch it on. */
export async function TelegramOff({ id, me }: { id: string; me: string }) {
    const league = telegramConfig() && await findLeague(id, me);
    // For its owner only: to everybody else the page does not exist.
    if (!league || league.ownerId !== me) notFound();

    const now = new Date();
    const scope = { tournaments: tournamentCodes(league.tournaments.map((x) => x.code)), channel: false, chosenFrom: league.chosenFrom, rules: league.rules };
    const [t, tGuide, locale, settings, { entries }, players, playing] = await Promise.all([
        getTranslations("channels"),
        getTranslations("guide.telegram"),
        getLocale(),
        channelLeagueRepository.lastSettings(id, me),
        tableOnSite(id, me, "all", now),
        league.wasInTelegram ? channelTableRepository.playersForAdmin(id, scope, now, MAX_PLAYERS) : null,
        peopleIn(league),
    ]);

    return (
        <TabState on={false}>
            <div>
                <Note>{t("intro")} {t("free")}</Note>
                <Link href="/how-it-works#telegram" className="inline-flex items-center underline" style={{ minHeight: 44, fontSize: 14, fontWeight: 600 }}>
                    {tGuide("link")}
                </Link>
            </div>

            <Section title={t("on.button")}>
                <ChannelSettingsForm action={switchTelegramOn.bind(null, id)} names={zoneNames(locale)} settings={{ ...settings, mode: gameModeOf(league) }} button={t("on.button")}>
                    <div className="grid gap-2" style={{ margin: "4px 0 16px" }}>
                        <Note>{t("on.text")}</Note>
                        {entries[0]?.points > 0 && <p style={{ fontSize: 14, lineHeight: 1.5, fontWeight: 600 }}>{t("on.points")}</p>}
                    </div>
                </ChannelSettingsForm>
            </Section>

            {/* Those from Telegram are still in the table, and only here can they be hidden or banned. */}
            {players && (
                <Section title={t("players.heading")}>
                    <Players leagueId={id} ownerId={me} {...players} count={playing} max={MAX_PLAYERS} />
                </Section>
            )}
        </TabState>
    );
}
