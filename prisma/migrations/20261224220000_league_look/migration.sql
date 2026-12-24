-- The look of the mini app: all empty until the owner of a channel league picks one.
ALTER TABLE "private_leagues"
    ADD COLUMN "look_background" VARCHAR(7),
    ADD COLUMN "look_accent" VARCHAR(7),
    ADD COLUMN "look_button" VARCHAR(7),
    ADD COLUMN "background_key" VARCHAR(64);
