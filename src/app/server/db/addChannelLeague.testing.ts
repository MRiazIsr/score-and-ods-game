import type { Prisma, PrismaClient } from "@prisma/client";
import type { TournamentCode } from "@/app/server/modules/leagues/tournaments";
import { standardRules } from "@/app/server/modules/scoring";

/** For database tests: a channel league with its private league, without the limits and without a competition. */
export async function addChannelLeague(db: PrismaClient, data: Omit<Prisma.ChannelLeagueUncheckedCreateInput, "id">, tournaments: TournamentCode[] = ["NHL"]) {
    const { ownerId, name } = data;
    const { id } = await db.privateLeague.create({
        data: { ownerId, name, chosenFrom: data.mode === "SELECTED" ? new Date(0) : null, inviteCode: crypto.randomUUID().slice(0, 10), members: { create: { userId: ownerId } }, tournaments: { create: tournaments.map((code) => ({ code })) } },
    });
    return { ...(await db.channelLeague.create({ data: { ...data, id } })), tournaments, rules: standardRules };
}
