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

interface LeagueClientProps {
    league: { id: string; name: string; competition: string; ownerId: string; members: { id: string; name: string }[] };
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
            <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
                <div className="min-w-0">
                    <Link href="/leagues" className="tap text-ink2 hover:text-ink" style={{ fontSize: 13, fontWeight: 600 }}>
                        {t("back")}
                    </Link>
                    <h1
                        className="font-display text-[28px] sm:text-[36px]"
                        style={{ fontWeight: 700, letterSpacing: -0.8, marginTop: 6, overflowWrap: "anywhere" }}
                    >
                        {league.name}
                    </h1>
                    <p className="text-ink2" style={{ fontSize: 14, marginTop: 4 }}>
                        {league.competition} · {t("members", { count: league.members.length })}
                    </p>
                </div>
                <div className="flex flex-shrink-0">
                    <PeriodToggle value={shownPeriod} onChange={changePeriod} />
                </div>
            </div>

            {league.members.length === 1 && <InviteBox url={inviteUrl} leagueName={league.name} />}

            <div aria-busy={loading} style={{ opacity: loading ? 0.6 : 1, transition: "opacity 0.15s" }}>
                <ScoreBoardTable data={board} currentUserId={me} />
                <p className="text-ink2" style={{ fontSize: 13, lineHeight: 1.5, marginTop: 10 }}>{t("scoringNote")}</p>
            </div>

            {league.members.length > 1 && <InviteBox url={inviteUrl} leagueName={league.name} />}

            <section aria-labelledby="manage-heading" style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 10, padding: 18 }}>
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
