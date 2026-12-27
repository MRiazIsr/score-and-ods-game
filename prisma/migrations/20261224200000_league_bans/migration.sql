-- CreateTable
CREATE TABLE "league_bans" (
    "id" UUID NOT NULL,
    "league_id" UUID,
    "user_id" UUID NOT NULL,
    "banned_by_id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "league_bans_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "league_bans_user_id_idx" ON "league_bans"("user_id");

-- CreateIndex
CREATE INDEX "league_bans_banned_by_id_idx" ON "league_bans"("banned_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "league_bans_league_id_user_id_key" ON "league_bans"("league_id", "user_id");

-- AddForeignKey
ALTER TABLE "league_bans" ADD CONSTRAINT "league_bans_league_id_fkey" FOREIGN KEY ("league_id") REFERENCES "private_leagues"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "league_bans" ADD CONSTRAINT "league_bans_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "league_bans" ADD CONSTRAINT "league_bans_banned_by_id_fkey" FOREIGN KEY ("banned_by_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

