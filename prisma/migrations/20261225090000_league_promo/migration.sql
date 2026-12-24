-- The advertising banner of the mini app: a picture and where it leads. Shown when both are set.
ALTER TABLE "private_leagues"
    ADD COLUMN "promo_key" VARCHAR(64),
    ADD COLUMN "promo_url" VARCHAR(500);
