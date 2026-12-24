-- CreateTable
CREATE TABLE "nhl_teams" (
    "id" INTEGER NOT NULL,
    "name" VARCHAR(128) NOT NULL,
    "short_name" VARCHAR(64) NOT NULL,
    "abbrev" VARCHAR(8) NOT NULL,
    "logo_url" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "nhl_teams_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "nhl_games" (
    "id" INTEGER NOT NULL,
    "season" INTEGER NOT NULL,
    "game_type" INTEGER NOT NULL,
    "week" INTEGER NOT NULL,
    "game_date" DATE NOT NULL,
    "starts_at" TIMESTAMP(3) NOT NULL,
    "status" "MatchStatus" NOT NULL,
    "home_team_id" INTEGER NOT NULL,
    "away_team_id" INTEGER NOT NULL,
    "home_score" INTEGER,
    "away_score" INTEGER,
    "home_score_reg" INTEGER,
    "away_score_reg" INTEGER,
    "last_period" VARCHAR(8),
    "synced_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "nhl_games_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "nhl_predictions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "game_id" INTEGER NOT NULL,
    "home_score" INTEGER NOT NULL,
    "away_score" INTEGER NOT NULL,
    "points_awarded" INTEGER,
    "points_rule" VARCHAR(16),
    "scored_actual_home" INTEGER,
    "scored_actual_away" INTEGER,
    "rules_version" INTEGER,
    "scored_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "nhl_predictions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "nhl_games_season_week_idx" ON "nhl_games"("season", "week");

-- CreateIndex
CREATE INDEX "nhl_games_status_idx" ON "nhl_games"("status");

-- CreateIndex
CREATE INDEX "nhl_predictions_game_id_idx" ON "nhl_predictions"("game_id");

-- CreateIndex
CREATE UNIQUE INDEX "nhl_predictions_user_id_game_id_key" ON "nhl_predictions"("user_id", "game_id");

-- AddForeignKey
ALTER TABLE "nhl_games" ADD CONSTRAINT "nhl_games_home_team_id_fkey" FOREIGN KEY ("home_team_id") REFERENCES "nhl_teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nhl_games" ADD CONSTRAINT "nhl_games_away_team_id_fkey" FOREIGN KEY ("away_team_id") REFERENCES "nhl_teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nhl_predictions" ADD CONSTRAINT "nhl_predictions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nhl_predictions" ADD CONSTRAINT "nhl_predictions_game_id_fkey" FOREIGN KEY ("game_id") REFERENCES "nhl_games"("id") ON DELETE CASCADE ON UPDATE CASCADE;
