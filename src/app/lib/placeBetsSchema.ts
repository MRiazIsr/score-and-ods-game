import { z } from "zod";
import type { BoardStake } from "@/app/client/components/bets/BetsBoard";

/** The bets as the board sends them. A browser can send anything, so the schema below decides what is taken. */
export interface BetOrder {
    roundId: string;
    slips: BoardStake<string>[];
}

/** What a browser sends to place bets. `picks` is the enum of the sport. */
export const placeBetsSchema = <P extends Record<string, string>>(picks: P) =>
    z.object({
        roundId: z.guid(),
        slips: z
            .array(
                z.object({
                    stake: z.number().int().min(1).max(2_147_483_647), // the column is a 32-bit integer
                    picks: z
                        .array(
                            z.object({
                                matchId: z.number().int(),
                                pick: z.enum(picks),
                                odds: z.string().regex(/^\d{1,4}\.\d{2}$/),
                                /** The line of a total, when it differs by match. */
                                line: z.string().regex(/^\d{1,2}\.[05]$/).optional(),
                            }),
                        )
                        .min(1)
                        .max(50),
                }),
            )
            .min(1)
            .max(200), // more than every pick of a Champions League round
    });
