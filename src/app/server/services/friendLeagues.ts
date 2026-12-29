import type { PublicLeague } from "@/app/client/components/leagues/PublicLeagues";
import type { FriendLeague } from "@/app/client/components/stadium/LeaguesSidebar";
import { logError } from "@/app/lib/errors";
import { tournamentCodes } from "@/app/server/modules/leagues/tournaments";
import { channelTableRepository } from "@/app/server/db/repositories/channelTableRepository";
import { privateLeagueRepository, type LeagueInvite } from "@/app/server/db/repositories/privateLeagueRepository";

/** Those who play in a channel league, most of them in Telegram, or the members of another one. */
export const peopleIn = async (l: LeagueInvite) => (l.channel ? channelTableRepository.playerCount(l.id, tournamentCodes(l.tournaments.map((x) => x.code))) : l._count.members);

const summary = async (l: LeagueInvite): Promise<FriendLeague> => ({
    id: l.id,
    name: l.name,
    tournaments: tournamentCodes(l.tournaments.map((x) => x.code)),
    avatar: l.avatarKey,
    members: await peopleIn(l),
    channel: l.channel && { title: l.channel.chatTitle },
});

/** The player's private leagues for the sidebar. A failure here must not take the page down. */
export async function getFriendLeagues(userId: string): Promise<FriendLeague[]> {
    try {
        return await Promise.all((await privateLeagueRepository.findAllForMember(userId)).map(summary));
    } catch (err) {
        logError("friendLeagues.getFriendLeagues", err, { userId });
        return [];
    }
}

/** Public leagues the player can join. A failure here must not take the page down either. */
export async function getPublicLeagues(userId: string): Promise<PublicLeague[]> {
    try {
        const leagues = await privateLeagueRepository.findPublic(userId);
        return await Promise.all(leagues.map(async (l) => ({ ...(await summary(l)), owner: l.owner.username, widget: l.widgetSites.length > 0 })));
    } catch (err) {
        logError("friendLeagues.getPublicLeagues", err, { userId });
        return [];
    }
}
