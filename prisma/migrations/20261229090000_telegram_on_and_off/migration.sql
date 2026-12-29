-- Telegram is a module that the owner of any league switches on and off. Every row that exists is on.
ALTER TABLE "channel_leagues" ADD COLUMN "is_on" BOOLEAN NOT NULL DEFAULT true;

-- Kept by 20261228150000 for the version before it. A match of football and one of the NHL can have the same id.
DROP INDEX "channel_league_games_league_id_game_id_key";
ALTER TABLE "channel_league_games" ALTER COLUMN "tournament" DROP DEFAULT;
