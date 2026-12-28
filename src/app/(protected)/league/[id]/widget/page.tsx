import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { setWidgetSites, switchWidgetOff } from "@/app/actions/leagues";
import { LeagueAction } from "@/app/client/components/leagues/LeagueAction";
import { SectionHead } from "@/app/client/components/stadium/SectionHead";
import { ButtonLink } from "@/app/client/components/ui/Button";
import { requireUser } from "@/app/lib/auth/requireUser";
import { publicUrl } from "@/app/lib/oauth/url";
import { MAX_SITES } from "@/app/lib/widgetSites";
import { privateLeagueRepository } from "@/app/server/db/repositories/privateLeagueRepository";
import { widgetPlayersForOwner } from "@/app/server/modules/leagues/view";
import { isPictureStorageConfigured } from "@/app/server/services/pictureStorage";
import { telegramConfig } from "@/app/server/modules/telegram/config";
import { findLeague } from "../findLeague";
import { Players } from "../telegram/ChannelLeagueClient";
import { LookSettings } from "../telegram/LookSettings";
import { SitesForm } from "./SitesForm";
import { WidgetCode } from "./WidgetCode";

type WidgetParams = { params: Promise<{ id: string }> };

const MAX_PLAYERS = 100;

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
    // For its owner only: to everybody else the page does not exist.
    if (league?.ownerId !== session.user.userId) notFound();

    const { id, channel, widgetSites: sites } = league;
    const isOn = sites.length > 0;
    const [t, face, players] = await Promise.all([
        getTranslations("privateLeague.widget"),
        privateLeagueRepository.face(id),
        channel ? null : widgetPlayersForOwner(id, MAX_PLAYERS),
    ]);
    const toTelegram = channel && telegramConfig() && <div><ButtonLink href={`/league/${id}/telegram`} variant="outline" size="sm">{t("toTelegram")}</ButtonLink></div>;

    return (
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
    );
}
