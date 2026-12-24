-- AlterTable
ALTER TABLE "channel_posts" DROP CONSTRAINT "channel_posts_pkey",
ADD COLUMN "part" INTEGER NOT NULL DEFAULT 0,
ADD CONSTRAINT "channel_posts_pkey" PRIMARY KEY ("league_id", "kind", "day", "part");
