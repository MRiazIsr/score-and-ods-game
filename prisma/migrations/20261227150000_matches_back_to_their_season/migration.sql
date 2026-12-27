-- On 2026-08-29 the fetcher put the 189 Champions League matches of 2025/26 into the season 2026/27.
-- Every match goes back to the season that the API gave with it.
UPDATE "matches" m
SET "season_id" = s."id"
FROM "seasons" s
WHERE s."competition_id" = m."competition_id"
  AND s."year" = left(m."raw_data"->'season'->>'startDate', 4)::int
  AND s."id" <> m."season_id";
