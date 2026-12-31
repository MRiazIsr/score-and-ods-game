-- The choice of games belongs to the league, with Telegram or without it. NULL: every match counts.
ALTER TABLE "private_leagues" ADD COLUMN "chosen_from" TIMESTAMP(3);

-- Channels where the owner chooses the games already. Where Telegram is off, every match counts now, and that stays.
UPDATE "private_leagues" l SET "chosen_from" = now() AT TIME ZONE 'UTC'
FROM "channel_leagues" c WHERE c."id" = l."id" AND c."is_on" AND c."mode" = 'SELECTED';

-- A league that never had Telegram has ticks too. The ids are the same: a channel league has the id of its league.
ALTER TABLE "channel_league_games" DROP CONSTRAINT "channel_league_games_league_id_fkey",
ADD CONSTRAINT "channel_league_games_league_id_fkey" FOREIGN KEY ("league_id") REFERENCES "private_leagues"("id") ON DELETE CASCADE ON UPDATE CASCADE;
