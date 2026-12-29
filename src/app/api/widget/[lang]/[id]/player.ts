import { z } from "zod";
import { EmailSchema, UsernameSchema } from "@/app/lib/auth/definitions";
import { playerName } from "@/app/server/modules/telegram/texts";

export const Email = EmailSchema.max(255);

/** What a visitor enters to play. */
export const NewPlayer = z.object({
    name: z.string().trim().min(1).max(32).transform((name) => playerName({ first_name: name })),
    tag: z.string().transform((tag) => tag.trim().replace(/^@/, "")).pipe(UsernameSchema),
    email: Email.optional(),
});
