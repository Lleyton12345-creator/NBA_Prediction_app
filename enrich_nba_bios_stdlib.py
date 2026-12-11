"""Safe NBA player biography enrichment from existing NBA-ID-keyed season files.

No pip installs, no Basketball Reference scraping, no changes to other projects.
Reads existing data/*.csv.gz; writes a proposal and coverage report by default.
Use --apply only after reviewing the proposed changes. Never replaces nonempty data.
"""
import argparse, csv, gzip, json
from pathlib import Path
from collections import Counter

ALIASES = {
    "position": ("position", "pos", "player_position"),
    "height": ("height", "player_height", "height_display"),
    "weight": ("weight", "player_weight", "weight_lbs"),
    "draft_year": ("draft_year", "year_drafted"),
    "draft_round": ("draft_round",),
    "draft_pick": ("draft_number", "draft_pick", "draft_overall", "draft_pick_number"),
}
NAMES = ("player_name", "full_name", "name", "display_name", "player")
def clean(v):
    v = str(v or "").strip()
    return "" if v.lower() in ("", "nan", "none", "null", "-") else v

def rows(path):
    opener = gzip.open if path.suffix == ".gz" else open
    with opener(path, "rt", newline="", encoding="utf-8-sig") as f:
        yield from csv.DictReader(f)

def main():
    p = argparse.ArgumentParser()
    p.add_argument("--data", type=Path, default=Path("data"))
    p.add_argument("--out", type=Path, default=Path("output/nba_bio_enrichment"))
    p.add_argument("--apply", action="store_true", help="Apply reviewed missing fields to data/player_bios.json")
    args = p.parse_args()
    bios_path = args.data / "player_bios.json"
    existing = json.loads(bios_path.read_text())
    bios = existing.get("players", {})
    master = args.data / "players.csv.gz"
    if not master.exists(): raise FileNotFoundError(master)
    valid = set()
    names = {}
    for row in rows(master):
        pid = clean(row.get("player_id"))
        if not pid: continue
        valid.add(pid)
        for field in NAMES:
            if clean(row.get(field)):
                names.setdefault(pid, clean(row[field]))
                break
    proposed = {}
    counts = Counter()
    files = [master] + sorted(args.data.glob("*/player_seasons.csv.gz")) + sorted(args.data.glob("*/player_season_stats.csv.gz"))
    for path in files:
        for row in rows(path):
            pid = clean(row.get("player_id"))
            if pid not in valid: continue
            before = bios.get(pid, {})
            update = proposed.setdefault(pid, {})
            for field, keys in ALIASES.items():
                if clean(before.get(field)) or clean(update.get(field)): continue
                for key in keys:
                    val = clean(row.get(key))
                    if val:
                        update[field] = val
                        counts[field] += 1
                        break
    proposed = {pid: fields for pid, fields in proposed.items() if fields}
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "proposed_updates.json").write_text(json.dumps({"source":"Existing NBA-ID-keyed local season files","players":proposed}, indent=2))
    (args.out / "player_names.json").write_text(json.dumps(names, indent=2))
    report = {"total_master_players":len(valid),"proposed_player_updates":len(proposed),
              "proposed_fields":dict(counts),"restored_names_available":len(names),
              "database_modified":bool(args.apply),
              "notes":["Only exact NBA player IDs used","Nonempty biography values never overwritten",
                       "Basketball Reference name-only matches are not imported",
                       "Review source permissions before redistribution or ML use"]}
    if args.apply:
        for pid, fields in proposed.items():
            target = bios.setdefault(pid, {"nba_id":pid})
            for key, value in fields.items():
                if not clean(target.get(key)): target[key] = value
        existing["players"] = bios
        bios_path.write_text(json.dumps(existing, separators=(",", ":")))
    (args.out / "summary.json").write_text(json.dumps(report, indent=2))
    print(json.dumps(report, indent=2))
if __name__ == "__main__": main()
