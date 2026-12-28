import { notFound } from "next/navigation";
import { tournamentCodes, type TournamentCode } from "@/app/server/modules/leagues/tournaments";

export type TournamentParams = { params: Promise<{ code: string }> };

/** The tournament of the address, or the "not found" page. */
export async function findTournament({ params }: TournamentParams): Promise<TournamentCode> {
    const [code] = tournamentCodes([(await params).code]);
    return code ?? notFound();
}
