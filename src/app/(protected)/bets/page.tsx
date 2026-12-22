import { redirect } from "next/navigation";
import { getSession } from "@/app/actions/auth";
import { getCompetitions } from "@/app/actions/competitions";
import { CompetitionsEntity } from "@/app/server/entities/CompetitionsEntity";
import BetsClient from "./betsClient";

export default async function BetsPage() {
    const session = await getSession();
    if (!session.isLoggedIn) redirect("/login");

    return (
        <div className="mx-auto w-full max-w-[1080px] px-4 pb-12 pt-6 sm:px-6 md:pt-8">
            <BetsClient
                competitions={await getCompetitions()}
                defaultCompetitionId={CompetitionsEntity.competitionsIds.ENGLISH_PREMIER_LEAGUE_ID}
                currentUserId={session.user?.userId}
            />
        </div>
    );
}
