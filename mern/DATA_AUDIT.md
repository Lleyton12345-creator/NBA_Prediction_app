# NBA data audit and clean import

From the existing `mern` directory, run:

```sh
node clean-data.js
```

This reads only repository data, writes `nba-data-audit.json`, and reports counts, missing values, duplicate keys, conflicting draft information and coverage. No Atlas connection is needed. Do not commit the local report unless you intentionally want to publish it.

To compare the snapshot with your configured MongoDB database without writing records:

```sh
node clean-data.js --check-db
```

To write the cleaned snapshot after reviewing the audit:

```sh
node clean-data.js --apply
```

The import refuses a database named anything other than nba_prediction and stops if blocking source errors exist. Existing players and seasons collections are never changed. The script upserts clean_players, clean_player_seasons and a data_audits report; unique snapshot/player and snapshot/player/season indexes prevent duplicate keys. It verifies written document counts. Identical source snapshots can be rerun safely; a changed snapshot creates a separate version, so watch Atlas storage before repeated imports. No automatic deletion of old snapshots occurs. If a write is interrupted, rerun the same snapshot to finish it. Use only a snapshot with a completed data_audits document.

The eligibility rule is at least 30 regular-season games in any completed source season, or at least one game in the latest partial source season. Earlier seasons of qualified players are retained. For modeling, filter the target season by qualifyingSeason if required, and exclude partialSeason when selecting completed future labels. Source player totals with team_count > 1 are treated as already combined; team metadata is last observed, not a confirmed current team. Conflicting duplicate rows are excluded and block the write. Missing draft fields stay unknown; explicitly confirmed undrafted players get Undrafted for year, round and pick. Unverified headshots and current roster statuses stay unknown; candidate image URLs are not checked. Current franchise names are used as labels, not historical team names. Historical game-level and lineup collections are not imported by this script. OpenRAPM values from the repository carry the source build date when available; check that date, methodology and licensing before using any metric in model training.

This is an internal data consistency audit, not an independently verified historical dataset. Resolve the unresolved-player list using reliable player-specific sources before claiming complete coverage. The current React app still reads its original collections. These new collections are a safe foundation for the upcoming analytics and prediction features.
