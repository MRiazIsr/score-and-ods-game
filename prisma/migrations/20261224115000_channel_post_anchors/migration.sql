-- AlterTable
ALTER TABLE "channel_leagues" ADD COLUMN "results_from" TIMESTAMP(3);

-- Leagues that are connected already keep one start for both posts.
UPDATE "channel_leagues" SET "results_from" = "active_from";

-- AlterTable
ALTER TABLE "channel_league_games" ADD COLUMN "selected_at" TIMESTAMP(3);

-- The time of the old ticks is not known. Prisma keeps UTC in these columns.
UPDATE "channel_league_games" SET "selected_at" = now() AT TIME ZONE 'UTC' WHERE "selected";

-- AlterTable
ALTER TABLE "channel_league_games" DROP COLUMN "selected";
