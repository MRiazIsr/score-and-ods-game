-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "BetPick" ADD VALUE 'HOME_DRAW';
ALTER TYPE "BetPick" ADD VALUE 'HOME_AWAY';
ALTER TYPE "BetPick" ADD VALUE 'DRAW_AWAY';
ALTER TYPE "BetPick" ADD VALUE 'OVER_2_5';
ALTER TYPE "BetPick" ADD VALUE 'UNDER_2_5';

-- AlterTable
ALTER TABLE "matches" ADD COLUMN     "odds_over_2_5" DECIMAL(6,2),
ADD COLUMN     "odds_under_2_5" DECIMAL(6,2);

