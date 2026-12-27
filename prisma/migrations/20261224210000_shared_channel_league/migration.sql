-- Every channel league gets its private league, with the same id. The invite code is new: the code of the mini app is public.
INSERT INTO "private_leagues" ("id", "owner_id", "name", "competition_id", "invite_code", "created_at")
SELECT "id", "owner_id", "name", (SELECT "id" FROM "competitions" WHERE "id" = 2021),
    substr(replace(gen_random_uuid()::text, '-', ''), 1, 10), "created_at"
FROM "channel_leagues";

INSERT INTO "private_league_tournaments" ("league_id", "code") SELECT "id", 'NHL' FROM "channel_leagues";

INSERT INTO "private_league_members" ("league_id", "user_id", "joined_at") SELECT "id", "owner_id", "created_at" FROM "channel_leagues";

-- AddForeignKey
ALTER TABLE "channel_leagues" ADD CONSTRAINT "channel_leagues_id_fkey" FOREIGN KEY ("id") REFERENCES "private_leagues"("id") ON DELETE CASCADE ON UPDATE CASCADE;
