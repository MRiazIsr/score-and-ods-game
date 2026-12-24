import type { Prisma, PrismaClient } from "@prisma/client";

/** For database tests: a channel league with its private league, without the limits and without a competition. */
export async function addChannelLeague(db: PrismaClient, data: Omit<Prisma.ChannelLeagueUncheckedCreateInput, "id">) {
    const { ownerId, name } = data;
    const { id } = await db.privateLeague.create({
        data: { ownerId, name, inviteCode: crypto.randomUUID().slice(0, 10), members: { create: { userId: ownerId } }, tournaments: { create: { code: "NHL" } } },
    });
    return db.channelLeague.create({ data: { ...data, id } });
}
