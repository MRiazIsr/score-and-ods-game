import type { ChannelLeague } from "@prisma/client";

export type Connection = "new" | "connected" | "disconnected";

/** The title stays after a disconnection, so without one the league never had a channel. */
export function connectionOf({ chatId, chatTitle }: Pick<ChannelLeague, "chatId" | "chatTitle">): Connection {
    if (chatId !== null) return "connected";
    return chatTitle === null ? "new" : "disconnected";
}
