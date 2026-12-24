import { pageTitle } from "@/app/lib/pageTitle";
import { requireUser } from "@/app/lib/auth/requireUser";
import { getCompetitions } from "@/app/actions/competitions";
import { getScoreBoardData } from "@/app/actions/scoreboard";
import { CompetitionsEntity } from "@/app/server/entities/CompetitionsEntity";
import ScoreboardClient from "./scoreboardClient";

export const generateMetadata = pageTitle("nav.scoreboard");

export default async function ScoreboardPage() {
  const session = await requireUser();

  const defaultCompetitionId = CompetitionsEntity.competitionsIds.ENGLISH_PREMIER_LEAGUE_ID;
  const [competitions, initialData] = await Promise.all([getCompetitions(), getScoreBoardData(defaultCompetitionId, "season")]);

  return (
    <div className="mx-auto w-full max-w-[1080px] px-4 pb-12 pt-6 sm:px-6 md:pt-8">
      <ScoreboardClient
        competitions={competitions}
        defaultCompetitionId={defaultCompetitionId}
        initialData={initialData}
        currentUserId={session.user?.userId}
      />
    </div>
  );
}
