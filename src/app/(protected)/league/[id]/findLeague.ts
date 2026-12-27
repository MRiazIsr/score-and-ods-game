import { cache } from "react";
import { z } from "zod";
import { privateLeagueRepository } from "@/app/server/db/repositories/privateLeagueRepository";

/** Asked by the layout and by the page of a tab, read once. */
export const findLeague = cache(async (id: string, userId: string) =>
    z.guid().safeParse(id).success ? privateLeagueRepository.findForMember(id, userId) : null,
);
