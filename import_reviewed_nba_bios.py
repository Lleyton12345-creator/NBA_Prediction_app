"""Safely apply reviewed NBA-ID-matched biography CSV to the app's player_bios.json.

By default dry-run only. --apply writes a timestamped backup and updates ONLY
blank fields, after validating IDs and checking for conflicting duplicate rows.

Example:
  python3 import_reviewed_nba_bios.py --csv output/nba_external_review/normalized_players.csv
  python3 import_reviewed_nba_bios.py --csv output/nba_external_review/normalized_players.csv --apply

Review source usage rights, match report, and headshot rights separately.
No external requests or dependencies.
"""
import argparse
import csv
import json
import shutil
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

FIELDS = {"POSITION": "position", "HEIGHT": "height", "WEIGHT": "weight",
          "DRAFT_YEAR": "draft_year", "DRAFT_ROUND": "draft_round",
          "DRAFT_NUMBER": "draft_pick"}
ALIASES = {"position": ("position", "POSITION"),
           "height": ("height", "HEIGHT"), "weight": ("weight", "WEIGHT"),
           "draft_year": ("draft_year", "DRAFT_YEAR"),
           "draft_round": ("draft_round", "DRAFT_ROUND"),
           "draft_pick": ("draft_pick", "draft_number", "DRAFT_NUMBER")}
EMPTY = {"", "none", "null", "nan", "n/a", "unknown", "undrafted", "0"}

def clean(value):
    if value is None: return ""
    value = str(value).strip()
    return "" if value.lower() in EMPTY else value

def main():
    p = argparse.ArgumentParser()
    p.add_argument("--csv", required=True, type=Path)
    p.add_argument("--bios", type=Path, default=Path("data/player_bios.json"))
    p.add_argument("--report", type=Path, default=Path("output/nba_external_review/import_review.json"))
    p.add_argument("--apply", action="store_true")
    args = p.parse_args()
    original = json.loads(args.bios.read_text(encoding="utf-8"))
    if not isinstance(original, dict):
        raise SystemExit("Expected player_bios.json to be an NBA-ID-keyed JSON object")
    players = original.get("players", original)
    if not isinstance(players, dict):
        raise SystemExit("Expected players to be an NBA-ID-keyed JSON object")
    staged = defaultdict(list)
    with args.csv.open(newline="", encoding="utf-8-sig") as fh:
        reader = csv.DictReader(fh)
        if not {"PERSON_ID", *FIELDS}.issubset(set(reader.fieldnames or [])):
            raise SystemExit("Missing PERSON_ID or required biography columns")
        for row in reader:
            pid = clean(row["PERSON_ID"])
            if pid: staged[pid].append(row)
    conflicts = {}
    for pid, rows in staged.items():
        if len(rows) > 1:
            for field in FIELDS:
                values = {clean(row.get(field)) for row in rows} - {""}
                if len(values) > 1:
                    conflicts.setdefault(pid, {})[field] = sorted(values)
    changes = []
    unmatched = []
    for pid, rows in staged.items():
        if pid in conflicts: continue
        bio = players.get(pid)
        if not isinstance(bio, dict):
            unmatched.append(pid)
            continue
        for source, target in FIELDS.items():
            value = next((clean(row.get(source)) for row in rows if clean(row.get(source))), "")
            if not value: continue
            if any(clean(bio.get(alias)) for alias in ALIASES[target]): continue
            bio[target] = value
            changes.append({"player_id": pid, "field": target, "value": value})
    report = {"staged_player_ids": len(staged), "matched_players": len(staged)-len(unmatched)-len(conflicts),
              "unmatched_player_ids": unmatched, "conflicting_player_ids": conflicts,
              "proposed_field_updates": len(changes), "changes": changes,
              "database_modified": False}
    args.report.parent.mkdir(parents=True, exist_ok=True)
    if args.apply:
        if conflicts:
            raise SystemExit("Conflicting duplicate source IDs. Resolve conflicts before --apply.")
        if changes:
            backup = args.bios.with_name(args.bios.stem + ".backup-" + datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ") + args.bios.suffix)
            shutil.copy2(args.bios, backup)
            args.bios.write_text(json.dumps(original, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
            report["database_modified"] = True
            report["backup"] = str(backup)
    args.report.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({k: v for k, v in report.items() if k not in ("changes", "unmatched_player_ids", "conflicting_player_ids")}, indent=2))
    print("Full report:", args.report)

if __name__ == "__main__":
    main()
