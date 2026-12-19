# Enrich verified NBA player profiles

Run from mern, after clean-data.js --apply has completed:

```sh
git pull --ff-only origin mern-migration
node enrich-players.js --apply
```

This asks NBA Stats PlayerIndex for historical and current player rows, matches exact numeric NBA IDs, and updates only the verified clean_players snapshot. It writes nba-player-enrichment.json with before/after missing counts, sources, conflicts and unresolved player IDs. The original players and seasons collections remain unchanged. The MERN player API overlays the clean profile onto the original player record.

Run without --apply for a read-only preview. If the bulk source leaves gaps, use --details=20 --apply to request up to 20 additional CommonPlayerInfo records at a paced rate. Successful detail responses are cached locally for one day; do not commit the cache. If the endpoint is unavailable or denies access, the program stops further detail lookups instead of bypassing the restriction. If both bulk requests fail, no data is modified. You can optionally pass authorized PlayerIndex JSON exports with --historical-json=PATH and --current-json=PATH; ensure the current export is fresh. The retrieval timestamp for local exports means import time, not independent data freshness verification.

NBA source references:
* https://github.com/swar/nba_api/blob/master/src/nba_api/stats/endpoints/playerindex.py
* https://github.com/swar/nba_api/blob/master/docs/nba_api/stats/endpoints/commonplayerinfo.md
* https://www.nba.com/stats/players

Only explicitly confirmed undrafted players display Undrafted for year, round and pick. Unknown draft details do not imply undrafted. Inactive does not prove retired or free agent. Roster data is a dated snapshot, not permanent. Headshot candidates are not verified portrait assets. Review unresolved rows and source conflicts before asserting completeness. If clean-data.js --apply is rerun on the same snapshot, repeat enrichment afterward because clean imports replace the profile records. No future-dated profile data should be used as a historical training feature without time-aware evidence. Check NBA terms and licensing before commercial use.
