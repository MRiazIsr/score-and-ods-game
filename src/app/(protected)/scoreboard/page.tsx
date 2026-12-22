import { pageTitle } from "@/app/lib/pageTitle";
import { requireUser } from "@/app/lib/auth/requireUser";
import { getCompetitions } from "@/app/actions/competitions";
import { CompetitionsEntity } from "@/app/server/entities/CompetitionsEntity";
import ScoreboardClient from "./scoreboardClient";
import {Competition} from "@/app/server/modules/competitions/types";

export const generateMetadata = pageTitle("nav.scoreboard");

export default async function ScoreboardPage() {
  const session = await requireUser();

  const competitions: Competition[] = await getCompetitions();

  const defaultCompetitionId = CompetitionsEntity.competitionsIds.ENGLISH_PREMIER_LEAGUE_ID;

  return (
    <div className="mx-auto w-full max-w-[1080px] px-4 pb-12 pt-6 sm:px-6 md:pt-8">
      <ScoreboardClient
        competitions={competitions}
        defaultCompetitionId={defaultCompetitionId}
        currentUserId={session.user?.userId}
      />
    </div>
  );
}
