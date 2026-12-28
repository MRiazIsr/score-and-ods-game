import { getTranslations } from "next-intl/server";
import { stageLabel } from "@/app/client/lib/stageLabel";
import { nhlWeekLabel } from "@/app/lib/nhlWeekLabel";
import { competitionRepository } from "@/app/server/db/repositories/competitionRepository";
import { matchRepository } from "@/app/server/db/repositories/matchRepository";
import { nhlRepository } from "@/app/server/db/repositories/nhlRepository";
import { tabKey } from "@/app/server/modules/competitions/types";
import { TOURNAMENTS, type Sport, type TournamentCode } from "@/app/server/modules/leagues/tournaments";
import { footballMatch, hockeyMatch, type MatchView } from "@/app/server/services/matchView";
import { nhlToday, pickWeek } from "@/app/server/services/nhlWeek";
import { withForm } from "@/app/server/services/teamForm";

/** A matchday, a stage or a week. */
export interface Round {
    /** Stands in the address. */
    key: string;
    label: string;
}

interface Source {
    rounds: (Round & { matches: (userId: string) => Promise<MatchView[]> })[];
    /** The key of the round that is played now, if it is known. */
    current?: string;
}

const SOURCES: Record<Sport, (code: TournamentCode) => Promise<Source>> = {
    async football(code) {
        const competitionId = TOURNAMENTS[code].competitionId!;
        const [t, competition] = await Promise.all([getTranslations(), competitionRepository.findByIdWithActiveSeason(competitionId)]);
        const seasonId = competition?.activeSeason?.id;
        if (!seasonId) return { rounds: [] };
        const tabs = await matchRepository.getMatchTabsForCompetitionSeason(competitionId, seasonId);
        return {
            current: `md:${competition.currentMatchday}`,
            rounds: tabs.map((tab) => ({
                key: tabKey(tab),
                label: tab.kind === "matchday" ? t("competition.mdLabel", { md: tab.matchday }) : stageLabel(t, tab.stage),
                matches: async (userId) => {
                    const round = tab.kind === "matchday" ? { matchday: tab.matchday } : { matchday: null, stage: tab.stage };
                    return (await matchRepository.findWithPick({ competitionId, seasonId, ...round }, userId)).flatMap((m) => footballMatch(m) ?? []);
                },
            })),
        };
    },
    async hockey() {
        const [label, season] = await Promise.all([nhlWeekLabel(), nhlRepository.currentSeason()]);
        if (season === null) return { rounds: [] };
        const weeks = await nhlRepository.weeks(season);
        const key = (week: number) => `wk:${week}`;
        const current = pickWeek(weeks, nhlToday());
        return {
            current: current ? key(current.week) : undefined,
            rounds: weeks.map(({ week, start }) => ({
                key: key(week),
                label: label(week, start),
                matches: async (userId) => (await nhlRepository.findWeek(season, week, userId)).map((g) => hockeyMatch(g)),
            })),
        };
    },
};

export interface RoundPage {
    rounds: Round[];
    current: Round;
    /** The asked round, or the current one. */
    selected: Round;
    matches: MatchView[];
}

/** The matches of one round of a tournament, or null before its schedule is loaded. */
export async function getRoundPage(code: TournamentCode, userId: string, asked?: string): Promise<RoundPage | null> {
    const source = await SOURCES[TOURNAMENTS[code].sport](code);
    const current = source.rounds.find((r) => r.key === source.current) ?? source.rounds[0];
    if (!current) return null;
    const selected = source.rounds.find((r) => r.key === asked) ?? current;
    return {
        rounds: source.rounds.map(({ key, label }) => ({ key, label })),
        current: { key: current.key, label: current.label },
        selected: { key: selected.key, label: selected.label },
        matches: await withForm(await selected.matches(userId)),
    };
}
