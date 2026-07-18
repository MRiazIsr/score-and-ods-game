-- AlterTable
ALTER TABLE "matches" ADD COLUMN     "away_score_pen" INTEGER,
ADD COLUMN     "away_score_reg" INTEGER,
ADD COLUMN     "duration" VARCHAR(32),
ADD COLUMN     "home_score_pen" INTEGER,
ADD COLUMN     "home_score_reg" INTEGER;

-- AlterTable
ALTER TABLE "user_predictions" ADD COLUMN     "points_rule" VARCHAR(16),
ADD COLUMN     "rules_version" INTEGER,
ADD COLUMN     "scored_actual_away" INTEGER,
ADD COLUMN     "scored_actual_home" INTEGER,
ADD COLUMN     "scored_at" TIMESTAMP(3);
