import { requireUser } from "@/app/lib/auth/requireUser";
import { pageTitle } from "@/app/lib/pageTitle";
import { competitionRepository } from "@/app/server/db/repositories/competitionRepository";
import { CompetitionsEntity } from "@/app/server/entities/CompetitionsEntity";
import NewLeagueForm from "./NewLeagueForm";

export const generateMetadata = pageTitle("privateLeague.newHeading");

export default async function NewLeaguePage() {
    await requireUser();
    const ids = CompetitionsEntity.competitionsIdArray;
    const found = await competitionRepository.findManyByIds(ids);
    const competitions = ids.flatMap((id) => found.find((c) => c.id === id) ?? []);
    return <NewLeagueForm competitions={competitions.map(({ id, name }) => ({ id, name }))} />;
}
