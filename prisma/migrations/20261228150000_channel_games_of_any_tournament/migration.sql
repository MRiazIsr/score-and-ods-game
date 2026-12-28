-- A posted match can be of any tournament. The rows that exist are the NHL's.
ALTER TABLE "channel_league_games" ADD COLUMN "tournament" VARCHAR(8) NOT NULL DEFAULT 'NHL';

-- The match is in the tables of its sport, so no foreign key can point to it.
ALTER TABLE "channel_league_games" DROP CONSTRAINT "channel_league_games_game_id_fkey";

-- The version before this one inserts with ON CONFLICT (league_id, game_id). Drop the index and the default one release later.
CREATE UNIQUE INDEX "channel_league_games_league_id_game_id_key" ON "channel_league_games"("league_id", "game_id");

ALTER TABLE "channel_league_games" DROP CONSTRAINT "channel_league_games_pkey",
ADD CONSTRAINT "channel_league_games_pkey" PRIMARY KEY ("league_id", "tournament", "game_id");
