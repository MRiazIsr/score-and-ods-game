-- CreateEnum
CREATE TYPE "ChannelGameMode" AS ENUM ('ALL', 'SELECTED');

-- CreateEnum
CREATE TYPE "ChannelPostKind" AS ENUM ('GAMES', 'RESULTS');

-- CreateTable
CREATE TABLE "channel_leagues" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "name" VARCHAR(40) NOT NULL,
    "mode" "ChannelGameMode" NOT NULL,
    "time_zone" VARCHAR(64) NOT NULL,
    "games_time" VARCHAR(5) NOT NULL,
    "results_time" VARCHAR(5) NOT NULL,
    "code" VARCHAR(16) NOT NULL,
    "chat_id" BIGINT,
    "chat_title" VARCHAR(255),
    "chat_username" VARCHAR(64),
    "active_from" TIMESTAMP(3),
    "results_from" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "channel_leagues_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "channel_connect_codes" (
    "code_hash" VARCHAR(64) NOT NULL,
    "league_id" UUID NOT NULL,
    "telegram_id" VARCHAR(32),
    "claimed_at" TIMESTAMP(3),
    "expires_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "channel_connect_codes_pkey" PRIMARY KEY ("code_hash")
);

-- CreateTable
CREATE TABLE "channel_league_games" (
    "league_id" UUID NOT NULL,
    "game_id" INTEGER NOT NULL,
    "selected_at" TIMESTAMP(3),
    "day" DATE,
    "posted_start" TIMESTAMP(3),

    CONSTRAINT "channel_league_games_pkey" PRIMARY KEY ("league_id","game_id")
);

-- CreateTable
CREATE TABLE "channel_league_players" (
    "league_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "name" VARCHAR(64) NOT NULL,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "joined_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "channel_league_players_pkey" PRIMARY KEY ("league_id","user_id")
);

-- CreateTable
CREATE TABLE "channel_posts" (
    "league_id" UUID NOT NULL,
    "kind" "ChannelPostKind" NOT NULL,
    "day" DATE NOT NULL,
    "part" INTEGER NOT NULL DEFAULT 0,
    "message_id" INTEGER,
    "sent_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "channel_posts_pkey" PRIMARY KEY ("league_id","kind","day","part")
);

-- CreateIndex
CREATE UNIQUE INDEX "channel_leagues_code_key" ON "channel_leagues"("code");

-- CreateIndex
CREATE UNIQUE INDEX "channel_leagues_chat_id_key" ON "channel_leagues"("chat_id");

-- CreateIndex
CREATE INDEX "channel_leagues_owner_id_idx" ON "channel_leagues"("owner_id");

-- CreateIndex
CREATE INDEX "channel_league_games_league_id_day_idx" ON "channel_league_games"("league_id", "day");

-- CreateIndex
CREATE INDEX "channel_league_players_user_id_idx" ON "channel_league_players"("user_id");

-- AddForeignKey
ALTER TABLE "channel_leagues" ADD CONSTRAINT "channel_leagues_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "channel_connect_codes" ADD CONSTRAINT "channel_connect_codes_league_id_fkey" FOREIGN KEY ("league_id") REFERENCES "channel_leagues"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "channel_league_games" ADD CONSTRAINT "channel_league_games_league_id_fkey" FOREIGN KEY ("league_id") REFERENCES "channel_leagues"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "channel_league_games" ADD CONSTRAINT "channel_league_games_game_id_fkey" FOREIGN KEY ("game_id") REFERENCES "nhl_games"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "channel_league_players" ADD CONSTRAINT "channel_league_players_league_id_fkey" FOREIGN KEY ("league_id") REFERENCES "channel_leagues"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "channel_league_players" ADD CONSTRAINT "channel_league_players_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "channel_posts" ADD CONSTRAINT "channel_posts_league_id_fkey" FOREIGN KEY ("league_id") REFERENCES "channel_leagues"("id") ON DELETE CASCADE ON UPDATE CASCADE;

