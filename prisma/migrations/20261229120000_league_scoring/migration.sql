-- The rules of a league when its owner changed them, see modules/scoring. NULL: ours.
ALTER TABLE "private_leagues" ADD COLUMN "scoring" JSONB;
