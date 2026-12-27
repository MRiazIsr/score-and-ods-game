import { pageTitle } from "@/app/lib/pageTitle";
import { requireUser } from "@/app/lib/auth/requireUser";
import { getScoreBoardEntries } from "@/app/actions/scoreboard";
import ScoreboardClient from "./scoreboardClient";

export const generateMetadata = pageTitle("nav.scoreboard");

export default async function ScoreboardPage() {
  const session = await requireUser();

  return (
    <div className="mx-auto w-full max-w-[1080px] px-4 pb-12 pt-6 sm:px-6 md:pt-8">
      <ScoreboardClient
        defaultTournament="PL"
        initialEntries={await getScoreBoardEntries("PL", "season")}
        currentUserId={session.user?.userId}
      />
    </div>
  );
}
