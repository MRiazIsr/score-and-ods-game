import type { PublicLeague } from "@/app/client/components/leagues/PublicLeagues";
import type { FriendLeague } from "@/app/client/components/stadium/LeaguesSidebar";
import { logError } from "@/app/lib/errors";
import { tournamentCodes } from "@/app/server/modules/leagues/tournaments";
import { privateLeagueRepository, type LeagueInvite } from "@/app/server/db/repositories/privateLeagueRepository";

const summary = (l: LeagueInvite): FriendLeague => ({
    id: l.id,
    name: l.name,
    tournaments: tournamentCodes(l.tournaments.map((x) => x.code)),
    avatar: l.avatarKey,
    members: l._count.members,
});

/** The player's private leagues for the sidebar. A failure here must not take the page down. */
export async function getFriendLeagues(userId: string): Promise<FriendLeague[]> {
    try {
        return (await privateLeagueRepository.findAllForMember(userId)).map(summary);
    } catch (err) {
        logError("friendLeagues.getFriendLeagues", err, { userId });
        return [];
    }
}

/** Public leagues the player can join. A failure here must not take the page down either. */
export async function getPublicLeagues(userId: string): Promise<PublicLeague[]> {
    try {
        return (await privateLeagueRepository.findPublic(userId)).map((l) => ({ ...summary(l), owner: l.owner.username }));
    } catch (err) {
        logError("friendLeagues.getPublicLeagues", err, { userId });
        return [];
    }
}
