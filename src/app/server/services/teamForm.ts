import { nhlRepository } from "@/app/server/db/repositories/nhlRepository";
import { CompetitionsEntity } from "@/app/server/entities/CompetitionsEntity";
import type { Sport } from "@/app/server/modules/leagues/tournaments";
import { CompetitionsService, type TeamFormResult } from "@/app/server/services/auth/CompetitionsService";
import type { MatchView, TeamView } from "@/app/server/services/matchView";
import { toForm } from "@/app/server/services/nhlGamePage";

const FORM_GAMES = 5;

type FormByTeam = Record<number, TeamFormResult[]>;

const FORM: Record<Sport, (teamIds: number[]) => Promise<FormByTeam>> = {
    football: (ids) => new CompetitionsService().getRecentMatchResultsBatch(ids, CompetitionsEntity.competitionsIdArray, FORM_GAMES),
    hockey: async (ids) => {
        const games = await nhlRepository.lastGamesByTeam(ids, FORM_GAMES);
        return Object.fromEntries(ids.map((id) => [id, toForm(games.get(id) ?? [], id)]));
    },
};

/** The same matches with the last results of their teams. */
export async function withForm(matches: MatchView[]): Promise<MatchView[]> {
    const of = async (sport: Sport): Promise<FormByTeam> => {
        const ids = new Set(matches.flatMap((m) => (m.sport === sport ? [m.home.id, m.away.id] : [])));
        return ids.size ? FORM[sport]([...ids]) : {};
    };
    const [football, hockey] = await Promise.all([of("football"), of("hockey")]);
    const forms = { football, hockey };
    const filled = (m: MatchView, team: TeamView) => ({ ...team, form: forms[m.sport][team.id] ?? [] });
    return matches.map((m) => ({ ...m, home: filled(m, m.home), away: filled(m, m.away) }));
}
