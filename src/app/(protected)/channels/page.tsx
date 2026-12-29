import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { createChannelLeague } from "@/app/actions/channelLeagues";
import { Chip } from "@/app/client/components/stadium/Chip";
import { SectionHead } from "@/app/client/components/stadium/SectionHead";
import { PageHead } from "@/app/client/components/ui/PageHead";
import { zoneNames } from "@/app/client/lib/zoneName";
import { requireUser } from "@/app/lib/auth/requireUser";
import { pageTitle } from "@/app/lib/pageTitle";
import { channelLeagueRepository, MAX_CHANNEL_LEAGUES } from "@/app/server/db/repositories/channelLeagueRepository";
import { telegramConfig } from "@/app/server/modules/telegram/config";
import ChannelSettingsForm from "./ChannelSettingsForm";
import { connectionOf } from "./connection";

export const generateMetadata = pageTitle("channels.title");

export default async function ChannelsPage() {
    const session = await requireUser();
    if (!telegramConfig()) notFound();
    const [t, tGuide, locale, leagues] = await Promise.all([
        getTranslations("channels"),
        getTranslations("guide"),
        getLocale(),
        channelLeagueRepository.listForOwner(session.user.userId),
    ]);

    return (
        <div className="mx-auto grid w-full max-w-[640px] gap-7 px-4 pb-12 pt-6 sm:px-6 md:pt-8">
            <div>
                <PageHead title={t("title")} text={`${t("intro")} ${t("free")}`} />
                <Link href="/how-it-works#telegram" className="inline-flex items-center underline" style={{ minHeight: 44, fontSize: 14, fontWeight: 600 }}>
                    {tGuide("telegram.link")}
                </Link>
            </div>

            {leagues.length > 0 && (
                <section>
                    <SectionHead title={t("yours")} />
                    <ul className="card px-4 py-1">
                        {leagues.map((league, i) => {
                            const state = connectionOf(league);
                            return (
                                <li key={league.id} style={{ borderTop: i ? "1px solid var(--line-soft)" : "none" }}>
                                    <Link
                                        href={`/league/${league.id}/telegram`}
                                        className="flex items-center justify-between gap-3 hover:text-ink2"
                                        style={{ minHeight: 44, padding: "10px 0" }}
                                    >
                                        <span style={{ minWidth: 0 }}>
                                            <span className="block" style={{ fontSize: 14, fontWeight: 700, overflowWrap: "anywhere" }}>{league.name}</span>
                                            {league.chatTitle && (
                                                <span className="block text-ink2" style={{ fontSize: 13, marginTop: 2, overflowWrap: "anywhere" }}>{league.chatTitle}</span>
                                            )}
                                        </span>
                                        <span className="flex shrink-0 items-center gap-3">
                                            <Chip tone={state === "disconnected" ? "warn" : state === "connected" ? "brand" : "default"}>{t(`state.${state}`)}</Chip>
                                            <span aria-hidden style={{ color: "var(--brand)" }}>→</span>
                                        </span>
                                    </Link>
                                </li>
                            );
                        })}
                    </ul>
                </section>
            )}

            {leagues.length < MAX_CHANNEL_LEAGUES ? (
                <section>
                    <SectionHead title={t("newHeading")} />
                    <ChannelSettingsForm action={createChannelLeague} names={zoneNames(locale)} />
                </section>
            ) : (
                <p className="text-ink2" style={{ fontSize: 14, lineHeight: 1.5 }}>{t("limit", { max: MAX_CHANNEL_LEAGUES })}</p>
            )}
        </div>
    );
}
