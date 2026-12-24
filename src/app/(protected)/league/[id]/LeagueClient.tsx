"use client";

import { useOptimistic, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { deleteLeague, leaveLeague, removeLeagueMember, replaceLeagueInvite } from "@/app/actions/leagues";
import { InviteBox } from "@/app/client/components/leagues/InviteBox";
import { LeagueAction } from "@/app/client/components/leagues/LeagueAction";
import { PeriodToggle } from "@/app/client/components/ui/PeriodToggle";
import { ScoreBoardTable } from "@/app/client/components/ui/ScoreBoardTable";
import type { ScoreBoardData, ScoreBoardPeriod } from "@/app/server/modules/competitions/types";
import { PageHead, type LeagueIdentity } from "@/app/client/components/ui/PageHead";

interface LeagueClientProps {
    league: { id: string; name: string; competition: string; identity: LeagueIdentity; ownerId: string; members: { id: string; name: string }[] };
    inviteUrl: string;
    board: ScoreBoardData;
    period: ScoreBoardPeriod;
    me: string;
}

export default function LeagueClient({ league, inviteUrl, board, period, me }: LeagueClientProps) {
    const t = useTranslations("privateLeague");
    const router = useRouter();
    const [loading, start] = useTransition();
    const [shownPeriod, setShownPeriod] = useOptimistic(period);
    const isOwner = league.ownerId === me;

    const changePeriod = (next: ScoreBoardPeriod) =>
        start(() => {
            setShownPeriod(next);
            router.replace(next === "season" ? `/league/${league.id}` : `/league/${league.id}?period=${next}`, { scroll: false });
        });

    return (
        <div className="mx-auto grid w-full max-w-[1080px] gap-6 px-4 pb-12 pt-6 sm:px-6 md:pt-8">
            <PageHead
                eyebrow={
                    <Link href="/leagues" className="tap text-ink2 hover:text-ink" style={{ fontSize: 13, fontWeight: 600 }}>
                        {t("back")}
                    </Link>
                }
                title={league.name}
                league={league.identity}
                text={`${league.competition} · ${t("members", { count: league.members.length })}`}
            >
                <PeriodToggle value={shownPeriod} onChange={changePeriod} />
            </PageHead>

            {league.members.length === 1 && <InviteBox url={inviteUrl} leagueName={league.name} />}

            <div aria-busy={loading} style={{ opacity: loading ? 0.6 : 1, transition: "opacity 0.15s" }}>
                <ScoreBoardTable data={board} currentUserId={me} />
                <p className="text-ink2" style={{ fontSize: 13, lineHeight: 1.5, marginTop: 10 }}>{t("scoringNote")}</p>
            </div>

            {league.members.length > 1 && <InviteBox url={inviteUrl} leagueName={league.name} />}

            <section aria-labelledby="manage-heading" className="card p-4">
                <h2 id="manage-heading" className="font-display" style={{ fontSize: 18, fontWeight: 700 }}>
                    {isOwner ? t("manage") : t("membership")}
                </h2>
                {isOwner ? (
                    <div className="grid gap-4" style={{ marginTop: 12 }}>
                        {league.members.length > 1 && (
                            <ul>
                                {league.members.filter((m) => m.id !== me).map((m, i) => (
                                    <li
                                        key={m.id}
                                        className="flex flex-wrap items-center justify-between gap-2"
                                        style={{ padding: "8px 0", borderTop: i ? "1px solid var(--line-soft)" : "none" }}
                                    >
                                        <span style={{ fontSize: 14, fontWeight: 600, overflowWrap: "anywhere" }}>{m.name}</span>
                                        <LeagueAction
                                            label={t("remove")}
                                            ariaLabel={t("removeName", { name: m.name })}
                                            question={t("removeQuestion", { name: m.name })}
                                            confirm={t("remove")}
                                            action={() => removeLeagueMember(league.id, m.id)}
                                        />
                                    </li>
                                ))}
                            </ul>
                        )}
                        <div className="flex flex-wrap gap-3">
                            <LeagueAction
                                label={t("replaceLink")}
                                question={t("replaceQuestion")}
                                confirm={t("replaceConfirm")}
                                action={() => replaceLeagueInvite(league.id)}
                            />
                            <LeagueAction
                                label={t("delete")}
                                question={t("deleteQuestion")}
                                confirm={t("delete")}
                                action={() => deleteLeague(league.id)}
                            />
                        </div>
                    </div>
                ) : (
                    <div style={{ marginTop: 12 }}>
                        <LeagueAction
                            label={t("leave")}
                            question={t("leaveQuestion")}
                            confirm={t("leave")}
                            action={() => leaveLeague(league.id)}
                        />
                    </div>
                )}
            </section>
        </div>
    );
}
