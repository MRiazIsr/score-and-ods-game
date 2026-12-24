"use client";

import Image from "next/image";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Check, ChevronDown, Star } from "lucide-react";
import { SectionHead } from "@/app/client/components/stadium/SectionHead";
import { Input } from "@/app/client/components/ui/Input";
import { useFeedPrefs } from "@/app/client/lib/feedPrefs";
import type { FeedPrefs, FeedTeam } from "@/app/server/modules/feed/types";
import { TOURNAMENT_CODES, TOURNAMENTS } from "@/app/server/modules/leagues/tournaments";

const switchClass = "flex min-h-[48px] items-center gap-2 px-3 text-left leading-tight md:min-h-[40px]";
const switchStyle = (on: boolean) => ({
    background: on ? "var(--card)" : "transparent",
    border: `1.5px solid ${on ? "var(--brand)" : "var(--field-line)"}`,
    borderRadius: "var(--r-md)",
    color: on ? "var(--ink)" : "var(--ink2)",
    fontSize: 14,
    fontWeight: 600,
});

/** "Atlético" is found by "atletico". */
const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** What the home page shows: a switch for each tournament, and the favourite teams. */
export function FeedSettings({ saved, teams }: { saved: FeedPrefs; teams: FeedTeam[] }) {
    const t = useTranslations("feed");
    const { prefs, change, failed } = useFeedPrefs(saved);
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState("");
    // Favourites come first, in the order of the moment the list was opened: a tap must not move the teams.
    const [first, setFirst] = useState(prefs.teams);

    const count = prefs.teams.football.length + prefs.teams.hockey.length;
    const found = teams
        .filter((team) => plain(`${team.name} ${team.fullName}`).includes(plain(query.trim())))
        .sort((a, b) => Number(first[b.sport].includes(b.id)) - Number(first[a.sport].includes(a.id)));

    return (
        <section style={{ marginBottom: 24 }}>
            <SectionHead title={t("heading")} />
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                <div role="group" aria-label={t("tournaments")} className="contents">
                    {TOURNAMENT_CODES.map((code) => {
                        const on = !prefs.hidden.includes(code);
                        return (
                            <button key={code} type="button" aria-pressed={on} onClick={() => change({ tournament: code, shown: !on })} className={switchClass} style={switchStyle(on)}>
                                <span className="flex flex-shrink-0 items-center justify-center" style={{ width: 28, height: 28, background: "#FFFFFF", borderRadius: "var(--r-sm)" }}>
                                    <Image src={TOURNAMENTS[code].emblem} alt="" width={24} height={24} style={{ width: 24, height: 24, objectFit: "contain", filter: on ? undefined : "grayscale(1)" }} />
                                </span>
                                <span className="flex-1">{TOURNAMENTS[code].name}</span>
                                <Check aria-hidden className="h-4 w-4 flex-shrink-0" style={{ color: "var(--brand)", visibility: on ? undefined : "hidden" }} />
                            </button>
                        );
                    })}
                </div>
                <button
                    type="button"
                    aria-expanded={open}
                    aria-controls="feed-teams"
                    onClick={() => {
                        setFirst(prefs.teams);
                        setQuery("");
                        setOpen(!open);
                    }}
                    className={switchClass}
                    style={switchStyle(count > 0)}
                >
                    <Star aria-hidden className="h-4 w-4 flex-shrink-0" fill={count ? "currentColor" : "none"} style={{ color: "var(--brand)" }} />
                    <span className="flex-1">{count ? t("teamsCount", { count }) : t("teams")}</span>
                    <ChevronDown aria-hidden className={`h-4 w-4 flex-shrink-0 ${open ? "rotate-180" : ""}`} />
                </button>
            </div>
            <p role="alert" style={{ fontSize: 13, color: "var(--loss-ink)", marginTop: failed ? 8 : 0 }}>{failed && t("failed")}</p>

            {open && (
                <div id="feed-teams" className="card" style={{ marginTop: 10, padding: 14 }}>
                    <p className="text-ink2" style={{ fontSize: 13, marginBottom: 10 }}>{t("teamsText")}</p>
                    <Input id="feed-team-search" name="team" type="search" placeHolder="" label={t("search")} autoComplete="off" onChange={(e) => setQuery(e.target.value)} />
                    <div className="grid gap-4 overflow-y-auto" style={{ maxHeight: 360, padding: 2 }}>
                        {found.length === 0 && <p className="text-ink2" style={{ fontSize: 14 }}>{t("nothing")}</p>}
                        {TOURNAMENT_CODES.map((code) => {
                            const list = found.filter((team) => team.tournament === code);
                            return list.length > 0 && (
                                <div key={code} role="group" aria-label={TOURNAMENTS[code].name}>
                                    <div className="eyebrow" style={{ marginBottom: 6 }}>{TOURNAMENTS[code].name}</div>
                                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
                                        {list.map(({ id, sport, name, crest }) => {
                                            const favorite = prefs.teams[sport].includes(id);
                                            return (
                                                <button
                                                    key={id}
                                                    type="button"
                                                    aria-pressed={favorite}
                                                    onClick={() => change({ sport, teamId: id, favorite: !favorite })}
                                                    className="focus-inset flex min-h-[44px] items-center gap-2.5 px-2.5 text-left md:min-h-[40px]"
                                                    style={{ background: favorite ? "var(--brand-soft)" : "transparent", border: "1px solid var(--line)", borderRadius: "var(--r-md)", fontSize: 14, fontWeight: 600 }}
                                                >
                                                    <span className="flex flex-shrink-0 items-center justify-center" style={{ width: 28, height: 28, background: "var(--plate)", borderRadius: "var(--r-sm)" }}>
                                                        {crest && <Image src={crest} alt="" width={22} height={22} style={{ width: 22, height: 22, objectFit: "contain" }} />}
                                                    </span>
                                                    <span className="min-w-0 flex-1">{name}</span>
                                                    <Star aria-hidden className="h-4 w-4 flex-shrink-0" fill={favorite ? "currentColor" : "none"} style={{ color: favorite ? "var(--brand)" : "var(--ink2)" }} />
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}
        </section>
    );
}
