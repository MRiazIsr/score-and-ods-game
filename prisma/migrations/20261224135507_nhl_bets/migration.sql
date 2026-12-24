-- CreateEnum
CREATE TYPE "NhlBetPick" AS ENUM ('HOME', 'DRAW', 'AWAY', 'HOME_DRAW', 'HOME_AWAY', 'DRAW_AWAY', 'OVER', 'UNDER');

-- AlterTable
ALTER TABLE "nhl_games" ADD COLUMN     "odds_at" TIMESTAMP(3),
ADD COLUMN     "odds_away" DECIMAL(6,2),
ADD COLUMN     "odds_draw" DECIMAL(6,2),
ADD COLUMN     "odds_home" DECIMAL(6,2),
ADD COLUMN     "odds_over" DECIMAL(6,2),
ADD COLUMN     "odds_under" DECIMAL(6,2),
ADD COLUMN     "total_line" DECIMAL(3,1);

-- CreateTable
CREATE TABLE "nhl_bet_rounds" (
    "id" UUID NOT NULL,
    "season" INTEGER NOT NULL,
    "week" INTEGER NOT NULL,
    "budget" INTEGER NOT NULL,
    "opened_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "nhl_bet_rounds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "nhl_bet_slips" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "round_id" UUID NOT NULL,
    "stake" INTEGER NOT NULL,
    "payout" INTEGER,
    "settled_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "nhl_bet_slips_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "nhl_bet_legs" (
    "id" UUID NOT NULL,
    "slip_id" UUID NOT NULL,
    "game_id" INTEGER NOT NULL,
    "pick" "NhlBetPick" NOT NULL,
    "odds" DECIMAL(6,2) NOT NULL,
    "line" DECIMAL(3,1),

    CONSTRAINT "nhl_bet_legs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "nhl_bet_rounds_season_week_key" ON "nhl_bet_rounds"("season", "week");

-- CreateIndex
CREATE INDEX "nhl_bet_slips_user_id_round_id_idx" ON "nhl_bet_slips"("user_id", "round_id");

-- CreateIndex
CREATE INDEX "nhl_bet_slips_round_id_idx" ON "nhl_bet_slips"("round_id");

-- CreateIndex
CREATE INDEX "nhl_bet_legs_game_id_idx" ON "nhl_bet_legs"("game_id");

-- CreateIndex
CREATE UNIQUE INDEX "nhl_bet_legs_slip_id_game_id_key" ON "nhl_bet_legs"("slip_id", "game_id");

-- AddForeignKey
ALTER TABLE "nhl_bet_slips" ADD CONSTRAINT "nhl_bet_slips_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nhl_bet_slips" ADD CONSTRAINT "nhl_bet_slips_round_id_fkey" FOREIGN KEY ("round_id") REFERENCES "nhl_bet_rounds"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nhl_bet_legs" ADD CONSTRAINT "nhl_bet_legs_slip_id_fkey" FOREIGN KEY ("slip_id") REFERENCES "nhl_bet_slips"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nhl_bet_legs" ADD CONSTRAINT "nhl_bet_legs_game_id_fkey" FOREIGN KEY ("game_id") REFERENCES "nhl_games"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
