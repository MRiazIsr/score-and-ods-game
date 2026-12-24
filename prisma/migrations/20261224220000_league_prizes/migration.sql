-- CreateEnum
CREATE TYPE "PrizePeriodKind" AS ENUM ('WEEK', 'SEASON', 'DATES');

-- AlterTable
ALTER TABLE "private_leagues" ADD COLUMN     "prize_note" VARCHAR(200);

-- CreateTable
CREATE TABLE "prize_periods" (
    "id" UUID NOT NULL,
    "league_id" UUID NOT NULL,
    "kind" "PrizePeriodKind" NOT NULL,
    "from_day" DATE NOT NULL,
    "to_day" DATE,
    "tournament" VARCHAR(8),
    "season" VARCHAR(36),
    "prizes" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "prize_periods_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "prize_periods_league_id_idx" ON "prize_periods"("league_id");

-- AddForeignKey
ALTER TABLE "prize_periods" ADD CONSTRAINT "prize_periods_league_id_fkey" FOREIGN KEY ("league_id") REFERENCES "private_leagues"("id") ON DELETE CASCADE ON UPDATE CASCADE;

