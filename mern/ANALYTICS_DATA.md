# Profiles, lineup and possession data

From the existing mern directory on the model machine:

```sh
git pull --ff-only origin mern-migration
python3 -m venv .venv
.venv/bin/python -m pip install pyarrow
.venv/bin/python collect-analytics.py profiles --season 2027
node apply-profile-supplement.js --apply
```

The roster supplement downloads the daily NBA roster archive at basketball-data.billmill.org and team names; it requires 30 valid teams, 13–21 players per team, unique player IDs and a dated roster snapshot no more than seven days old at application. It uses the two existing archived EPM CSV files only for missing positions and physical measurements. The supplement updates the existing verified clean snapshot by NBA ID without treating absence from the NBA roster as evidence of retirement or free agency. It does not resolve missing draft fields; run enrich-players.js --apply when the NBA endpoint is accessible and audit remaining IDs. Headshot candidates remain unverified. Save and review the local .nba-analytics/profile-supplement-audit.json. Current roster evidence is dated, not valid for every historical season.

After reviewing the profile audit, collect a pilot season:

```sh
.venv/bin/python collect-analytics.py lineups --start 2025 --end 2025
node register-analytics.js
```

Expand to completed regular seasons in the existing database:

```sh
.venv/bin/python collect-analytics.py lineups --start 2004 --end 2026
node register-analytics.js
```

Season labels are ending years: 2004 means 2003–04. The current partial 2026–27 season is not included. Archive files are downloaded once unless --refresh is requested. A failed season stops the run; rerun after resolving the error. Raw and clean data are local Parquet files under .nba-analytics, excluded from Git; Atlas stores only the audit catalog to avoid consuming scarce database storage. Keep the raw files and manifest for model reproducibility; do not commit data files or redistribute source data without checking permissions. Sources:
* https://github.com/ramirobentes/nba_data (possessions and lineup_stats release files)
* https://github.com/llimllib/nba_data/blob/main/docs/DATA_DICTIONARY.md (rosters_daily and team_seasons)

Validated pilot (2024–25 regular season, observed download in development):
- 1,230 games appear in both source tables.
- 246,037 possession rows read, 246,035 valid clean rows after excluding two invalid lineups; no conflicting possession keys.
- 74,418 lineup rows read: home and away mirror views represent the same stint. 37,209 canonical home-perspective stints, no conflicting or unpaired keys.
- Possession key includes game, period, offense team and possession number because numbering restarts each period.
- Each retained lineup row has exactly ten distinct NBA IDs, five per team. Stint mirrors are checked against point and possession counts.
- The two tables are checked for matching game coverage. This does not independently verify score totals against official box scores, nor does it guarantee the source assigned the correct lineup to every possession. Review exclusions, IDs, score reconciliation and team/season coverage before statistical training.

All player IDs in the lineup data must be retained even when a player fails the 30-game selection rule, because the model cannot ignore their effect on other players. Train with time-aware splits and use the original data source timestamps. The current MongoDB app continues to use the original and enriched profile collections.
