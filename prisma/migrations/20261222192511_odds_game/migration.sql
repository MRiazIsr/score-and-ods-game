-- CreateEnum
CREATE TYPE "BetPick" AS ENUM ('HOME', 'DRAW', 'AWAY');

-- AlterTable
ALTER TABLE "competitions" ADD COLUMN     "odds_synced_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "matches" ADD COLUMN     "odds_away" DECIMAL(6,2),
ADD COLUMN     "odds_draw" DECIMAL(6,2),
ADD COLUMN     "odds_home" DECIMAL(6,2);

-- CreateTable
CREATE TABLE "bet_rounds" (
    "id" UUID NOT NULL,
    "season_id" UUID NOT NULL,
    "stage" VARCHAR(64) NOT NULL,
    "matchday" INTEGER NOT NULL,
    "budget" INTEGER NOT NULL,
    "opened_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bet_rounds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bet_slips" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "round_id" UUID NOT NULL,
    "stake" INTEGER NOT NULL,
    "payout" INTEGER,
    "settled_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bet_slips_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bet_legs" (
    "id" UUID NOT NULL,
    "slip_id" UUID NOT NULL,
    "match_id" INTEGER NOT NULL,
    "pick" "BetPick" NOT NULL,
    "odds" DECIMAL(6,2) NOT NULL,

    CONSTRAINT "bet_legs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "bet_rounds_season_id_stage_matchday_key" ON "bet_rounds"("season_id", "stage", "matchday");

-- CreateIndex
CREATE INDEX "bet_slips_user_id_round_id_idx" ON "bet_slips"("user_id", "round_id");

-- CreateIndex
CREATE INDEX "bet_slips_round_id_idx" ON "bet_slips"("round_id");

-- CreateIndex
CREATE INDEX "bet_legs_match_id_idx" ON "bet_legs"("match_id");

-- CreateIndex
CREATE UNIQUE INDEX "bet_legs_slip_id_match_id_key" ON "bet_legs"("slip_id", "match_id");

-- AddForeignKey
ALTER TABLE "bet_rounds" ADD CONSTRAINT "bet_rounds_season_id_fkey" FOREIGN KEY ("season_id") REFERENCES "seasons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bet_slips" ADD CONSTRAINT "bet_slips_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bet_slips" ADD CONSTRAINT "bet_slips_round_id_fkey" FOREIGN KEY ("round_id") REFERENCES "bet_rounds"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bet_legs" ADD CONSTRAINT "bet_legs_slip_id_fkey" FOREIGN KEY ("slip_id") REFERENCES "bet_slips"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bet_legs" ADD CONSTRAINT "bet_legs_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
