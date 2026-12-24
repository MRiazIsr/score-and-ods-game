import { pageTitle } from "@/app/lib/pageTitle";
import { requireUser } from "@/app/lib/auth/requireUser";
import { getBetsData } from "@/app/actions/bets";
import { getCompetitions } from "@/app/actions/competitions";
import { CompetitionsEntity } from "@/app/server/entities/CompetitionsEntity";
import BetsClient from "./betsClient";

export const generateMetadata = pageTitle("nav.bets");

export default async function BetsPage() {
    const session = await requireUser();
    const defaultCompetitionId = CompetitionsEntity.competitionsIds.ENGLISH_PREMIER_LEAGUE_ID;
    const [competitions, initialData] = await Promise.all([getCompetitions(), getBetsData(defaultCompetitionId)]);

    return (
        <div className="mx-auto w-full max-w-[1080px] px-4 pb-12 pt-6 sm:px-6 md:pt-8">
            <BetsClient
                competitions={competitions}
                defaultCompetitionId={defaultCompetitionId}
                initialData={initialData}
                currentUserId={session.user?.userId}
            />
        </div>
    );
}
