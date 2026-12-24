-- AlterTable
ALTER TABLE "users" ADD COLUMN     "favorite_nhl_team_ids" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
ADD COLUMN     "favorite_team_ids" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
ADD COLUMN     "hidden_tournaments" TEXT[] DEFAULT ARRAY[]::TEXT[];

