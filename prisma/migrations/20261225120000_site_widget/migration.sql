-- AlterTable
ALTER TABLE "private_leagues" ADD COLUMN     "widget_sites" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "prize_awards" ADD COLUMN     "email" VARCHAR(255);

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "widget_email" VARCHAR(255),
ADD COLUMN     "widget_key_hash" VARCHAR(64),
ADD COLUMN     "widget_league_id" UUID,
ADD COLUMN     "widget_name" VARCHAR(32);

-- CreateIndex
CREATE UNIQUE INDEX "users_widget_key_hash_key" ON "users"("widget_key_hash");

-- CreateIndex
CREATE INDEX "users_widget_league_id_idx" ON "users"("widget_league_id");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_widget_league_id_fkey" FOREIGN KEY ("widget_league_id") REFERENCES "private_leagues"("id") ON DELETE CASCADE ON UPDATE CASCADE;

