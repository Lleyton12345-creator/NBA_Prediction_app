# NBA player biography source evaluation (December 2026)

## Goal
Enrich 4,483 existing NBA-ID-keyed player records with missing names, positions,
height, weight, draft year/round/pick and eventually headshots, without replacing
nonempty fields or touching unrelated projects.

## Candidate sources (NOT YET APPROVED FOR IMPORT)

1. NBA Stats `CommonPlayerInfo` — documented fields `PERSON_ID`,
   `DISPLAY_FIRST_LAST`, `POSITION`, `HEIGHT`, `WEIGHT`,
   `DRAFT_YEAR`, `DRAFT_ROUND`, `DRAFT_NUMBER`.
   Documentation: https://github.com/swar/nba_api/blob/master/docs/nba_api/stats/endpoints/commonplayerinfo.md
   It is an NBA Stats endpoint, not a blanket license for redistribution,
   scraping or ML training. Confirm applicable terms before use.

2. nickth3man/nba_dex historical players table — its published schema
   documents `personId`, `firstName`, `lastName`, `height`,
   `bodyWeight`, `guard`, `forward`, `center`, `draftYear`,
   `draftRound`, `draftNumber` (6,533 rows in 2025 snapshot).
   Schema: https://github.com/nickth3man/nba_dex/blob/main/schema.md
   Dataset file access and permission for redistribution/ML have NOT been
   confirmed. Do not infer license from public GitHub visibility.

## Existing tools
- `prepare_nba_players_csv.py --input <authorized Players.csv>` converts
  matching schema to an NBA-ID-keyed normalized CSV.
- `stage_external_nba_bios.py --csv <authorized normalized.csv>` generates
  proposals without altering player biographies.
- Review `output/nba_external_review/proposals.csv` and source rights before
  implementing a separate reviewed import.
- No automated bulk requests to Basketball Reference or rate-limited endpoints.

## Remaining
Obtain a verifiably reusable dataset; validate exact NBA IDs and row-level
provenance; resolve conflicting values; separately assess image/headshot rights;
then prepare leakage-safe, time-split ML training data. No training is complete.
