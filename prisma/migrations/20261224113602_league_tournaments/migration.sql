-- DropForeignKey
ALTER TABLE "private_leagues" DROP CONSTRAINT "private_leagues_competition_id_fkey";

-- AlterTable
ALTER TABLE "private_leagues" ALTER COLUMN "competition_id" DROP NOT NULL;

-- CreateTable
CREATE TABLE "private_league_tournaments" (
    "league_id" UUID NOT NULL,
    "code" VARCHAR(8) NOT NULL,

    CONSTRAINT "private_league_tournaments_pkey" PRIMARY KEY ("league_id","code")
);

-- AddForeignKey
ALTER TABLE "private_leagues" ADD CONSTRAINT "private_leagues_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "private_league_tournaments" ADD CONSTRAINT "private_league_tournaments_league_id_fkey" FOREIGN KEY ("league_id") REFERENCES "private_leagues"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Existing leagues keep their tournament. The codes of the football competitions are the codes used here.
INSERT INTO "private_league_tournaments" ("league_id", "code")
SELECT l."id", c."code" FROM "private_leagues" l JOIN "competitions" c ON c."id" = l."competition_id";
