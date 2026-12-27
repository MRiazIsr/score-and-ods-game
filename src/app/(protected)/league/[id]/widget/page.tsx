import { cache, type ReactNode } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { getSession } from "@/app/actions/auth";
import { setWidgetSites, switchWidgetOff } from "@/app/actions/leagues";
import { LeagueAction } from "@/app/client/components/leagues/LeagueAction";
import { LeagueBand } from "@/app/client/components/leagues/LeagueBand";
import { SectionHead } from "@/app/client/components/stadium/SectionHead";
import { ButtonLink } from "@/app/client/components/ui/Button";
import { requireUser } from "@/app/lib/auth/requireUser";
import { publicUrl } from "@/app/lib/oauth/url";
import { MAX_SITES } from "@/app/lib/widgetSites";
import { privateLeagueRepository } from "@/app/server/db/repositories/privateLeagueRepository";
import { tournamentCodes } from "@/app/server/modules/leagues/tournaments";
import { widgetPlayersForOwner } from "@/app/server/services/channelPlay";
import { peopleIn } from "@/app/server/services/friendLeagues";
import { isPictureStorageConfigured } from "@/app/server/services/pictureStorage";
import { telegramConfig } from "@/app/server/telegram/config";
import { LeagueTabs } from "../LeagueTabs";
import { Players } from "../telegram/ChannelLeagueClient";
import { LookSettings } from "../telegram/LookSettings";
import { SitesForm } from "./SitesForm";
import { WidgetCode } from "./WidgetCode";

type WidgetParams = { params: Promise<{ id: string }> };

const MAX_PLAYERS = 100;

/** For its owner only: to everybody else the page does not exist. */
const findLeague = cache(async (id: string, userId: string) => {
    const league = z.guid().safeParse(id).success ? await privateLeagueRepository.findForMember(id, userId) : null;
    return league?.ownerId === userId ? league : null;
});

export async function generateMetadata({ params }: WidgetParams): Promise<Metadata> {
    const session = await getSession();
    const league = session.isLoggedIn ? await findLeague((await params).id, session.user.userId) : null;
    return league ? { title: league.name } : {};
}

function Section({ title, children }: { title: string; children: ReactNode }) {
    return (
        <section>
            <SectionHead title={title} />
            <div className="card grid grid-cols-[minmax(0,1fr)] gap-3 p-4">{children}</div>
        </section>
    );
}

const Note = ({ children }: { children: ReactNode }) => <p className="text-ink2" style={{ fontSize: 14, lineHeight: 1.5 }}>{children}</p>;

export default async function LeagueWidgetPage({ params }: WidgetParams) {
    const session = await requireUser();
    const league = await findLeague((await params).id, session.user.userId);
    if (!league) notFound();

    const { id, channel, widgetSites: sites } = league;
    const isOn = sites.length > 0;
    const tournaments = tournamentCodes(league.tournaments.map((x) => x.code));
    const [t, tLeague, people, face, players] = await Promise.all([
        getTranslations("privateLeague.widget"),
        getTranslations("privateLeague"),
        peopleIn(league),
        privateLeagueRepository.face(id),
        channel ? null : widgetPlayersForOwner(id, MAX_PLAYERS),
    ]);
    const toTelegram = channel && telegramConfig() && <div><ButtonLink href={`/league/${id}/telegram`} variant="outline" size="sm">{t("toTelegram")}</ButtonLink></div>;

    return (
        // The colors of the tournament, as on the page of the league.
        <div data-league={tournaments.length === 1 ? tournaments[0] : undefined} className="mx-auto grid w-full max-w-[1080px] grid-cols-[minmax(0,1fr)] gap-6 px-4 pb-12 pt-6 sm:px-6 md:pt-8">
            <LeagueBand
                heading="h1"
                eyebrow={
                    <Link href="/leagues" className="tap text-ink2 hover:text-ink" style={{ fontSize: 13, fontWeight: 600 }}>
                        {tLeague("back")}
                    </Link>
                }
                name={league.name}
                text={tLeague(channel ? "channel.playing" : "members", { count: people })}
                tournaments={tournaments}
                avatar={league.avatarKey}
                banner={league.bannerKey}
            />
            <LeagueTabs id={id} active="widget" telegram={!!channel && telegramConfig() !== null} />
            <div className="grid max-w-[760px] grid-cols-[minmax(0,1fr)] gap-7">
                <Note>{t("intro")}</Note>

                <Section title={t("sites.heading")}>
                    <Note>{t("sites.text", { max: MAX_SITES })}</Note>
                    {!isOn && <p style={{ fontSize: 14, lineHeight: 1.5, fontWeight: 600 }}>{t("sites.warning")}</p>}
                    {channel && channel.chatId === null && <Note>{t("sites.noChannel")}</Note>}
                    <SitesForm save={setWidgetSites.bind(null, id)} sites={sites} />
                    {isOn && <LeagueAction label={t("off")} question={t("offQuestion")} confirm={t("off")} action={switchWidgetOff.bind(null, id)} />}
                </Section>

                {isOn && (
                    <Section title={t("code")}>
                        <Note>{t("codeText")}</Note>
                        <WidgetCode script={publicUrl("/widget.js").href} leagueId={id} />
                        <Note>{t("builders")}</Note>
                    </Section>
                )}

                {isOn && face && (
                    <Section title={t("look")}>
                        {channel ? <><Note>{t("lookInTelegram")}</Note>{toTelegram}</> : (
                            <LookSettings leagueId={id} title={league.name} username={null} face={{ ...face, promo: { picture: null, url: null } }} canUpload={isPictureStorageConfigured()} widget />
                        )}
                    </Section>
                )}

                {(isOn || !!players?.count) && (
                    <Section title={t("players")}>
                        {channel ? <><Note>{t("playersInTelegram")}</Note>{toTelegram}</>
                            : players!.count === 0 ? <Note>{t("noPlayers")}</Note>
                            : <div><Players leagueId={id} ownerId={league.ownerId} {...players!} max={MAX_PLAYERS} hint={t("playersHint")} /></div>}
                    </Section>
                )}
            </div>
        </div>
    );
}
