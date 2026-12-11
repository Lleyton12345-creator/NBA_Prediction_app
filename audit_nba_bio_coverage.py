"""Audit player biography completeness without dependencies or data modifications.

Run: python3 audit_nba_bio_coverage.py
Outputs a per-player missing-fields CSV and a JSON summary.
"""
import argparse
import csv
import json
from collections import Counter
from pathlib import Path

FIELDS = ("name", "position", "height", "weight", "draft_year", "draft_round", "draft_pick")
ALIASES = {
    "name": ("name", "full_name", "display_name", "player_name", "PLAYER_NAME"),
    "position": ("position", "POSITION", "pos"),
    "height": ("height", "HEIGHT"),
    "weight": ("weight", "WEIGHT"),
    "draft_year": ("draft_year", "DRAFT_YEAR", "draftYear"),
    "draft_round": ("draft_round", "DRAFT_ROUND", "draftRound"),
    "draft_pick": ("draft_pick", "draft_number", "DRAFT_NUMBER", "draftNumber"),
}
EMPTY = {"", "none", "null", "nan", "n/a", "unknown", "undrafted", "0"}

def present(record, field):
    for key in ALIASES[field]:
        value = record.get(key)
        if value is not None and str(value).strip().lower() not in EMPTY:
            return True
    return False

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--bios", type=Path, default=Path("data/player_bios.json"))
    parser.add_argument("--out", type=Path, default=Path("output/nba_bio_coverage"))
    args = parser.parse_args()
    bios = json.loads(args.bios.read_text(encoding="utf-8"))
    if isinstance(bios, dict) and "players" in bios and isinstance(bios["players"], (list, dict)):
        bios = bios["players"]
    if isinstance(bios, dict):
        entries = [(str(k), v) for k, v in bios.items() if isinstance(v, dict)]
    elif isinstance(bios, list):
        entries = [(str(row.get("PERSON_ID") or row.get("player_id") or row.get("id") or i), row)
                   for i, row in enumerate(bios) if isinstance(row, dict)]
    else:
        raise SystemExit("Unsupported player biography JSON shape")
    counts = Counter()
    args.out.mkdir(parents=True, exist_ok=True)
    with (args.out / "missing_fields.csv").open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(["player_id", *("missing_" + field for field in FIELDS)])
        for player_id, record in entries:
            missing = [not present(record, field) for field in FIELDS]
            for field, is_missing in zip(FIELDS, missing):
                counts[field] += int(is_missing)
            writer.writerow([player_id, *(int(value) for value in missing)])
    summary = {
        "total_players": len(entries),
        "missing_by_field": dict(counts),
        "present_by_field": {field: len(entries) - counts[field] for field in FIELDS},
        "source": str(args.bios),
        "database_modified": False,
        "note": "Draft fields for undrafted players may be legitimately blank. Review field aliases and source schema."
    }
    (args.out / "summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(summary, indent=2))

if __name__ == "__main__":
    main()
