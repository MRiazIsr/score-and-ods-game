import type { FriendLeague } from "@/app/client/components/stadium/LeaguesSidebar";
import { logError } from "@/app/lib/errors";
import { privateLeagueRepository } from "@/app/server/db/repositories/privateLeagueRepository";

/** The player's private leagues for the sidebar. A failure here must not take the page down. */
export async function getFriendLeagues(userId: string): Promise<FriendLeague[]> {
    try {
        const leagues = await privateLeagueRepository.findAllForMember(userId);
        return leagues.map((l) => ({
            id: l.id,
            name: l.name,
            competition: l.competition.name,
            members: l._count.members,
        }));
    } catch (err) {
        logError("friendLeagues.getFriendLeagues", err, { userId });
        return [];
    }
}
