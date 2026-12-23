-- CreateTable
CREATE TABLE "private_leagues" (
    "id" UUID NOT NULL,
    "name" VARCHAR(40) NOT NULL,
    "competition_id" INTEGER NOT NULL,
    "owner_id" UUID NOT NULL,
    "invite_code" VARCHAR(16) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "private_leagues_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "private_league_members" (
    "league_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "joined_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "private_league_members_pkey" PRIMARY KEY ("league_id","user_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "private_leagues_invite_code_key" ON "private_leagues"("invite_code");

-- CreateIndex
CREATE INDEX "private_leagues_owner_id_idx" ON "private_leagues"("owner_id");

-- CreateIndex
CREATE INDEX "private_league_members_user_id_idx" ON "private_league_members"("user_id");

-- AddForeignKey
ALTER TABLE "private_leagues" ADD CONSTRAINT "private_leagues_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "private_leagues" ADD CONSTRAINT "private_leagues_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "private_league_members" ADD CONSTRAINT "private_league_members_league_id_fkey" FOREIGN KEY ("league_id") REFERENCES "private_leagues"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "private_league_members" ADD CONSTRAINT "private_league_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

