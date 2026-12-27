-- CreateTable
CREATE TABLE "prize_awards" (
    "id" UUID NOT NULL,
    "league_id" UUID NOT NULL,
    "kind" "PrizePeriodKind" NOT NULL,
    "from_day" DATE NOT NULL,
    "to_day" DATE NOT NULL,
    "tournament" VARCHAR(8),
    "user_id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "place" INTEGER NOT NULL,
    "from_bottom" BOOLEAN NOT NULL,
    "prize" VARCHAR(80) NOT NULL,
    "handed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "prize_awards_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "prize_awards_league_id_to_day_idx" ON "prize_awards"("league_id", "to_day");

-- CreateIndex
CREATE INDEX "prize_awards_user_id_idx" ON "prize_awards"("user_id");

-- AddForeignKey
ALTER TABLE "prize_awards" ADD CONSTRAINT "prize_awards_league_id_fkey" FOREIGN KEY ("league_id") REFERENCES "private_leagues"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prize_awards" ADD CONSTRAINT "prize_awards_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

