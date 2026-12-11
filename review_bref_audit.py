"""Review Basketball Reference position audit without modifying player biographies.

Usage:
  python review_bref_audit.py --audit output/bref_position_audit.csv
  python review_bref_audit.py --audit output/bref_position_audit.csv --approved review/approved_bref_ids.csv

Approval CSV requires nba_id,bref_id and must be independently verified.
This script produces a proposed enrichment JSON, never overwrites data/player_bios.json.
"""
import argparse
import csv
import json
from collections import Counter, defaultdict
from pathlib import Path

FIELDS = ("nba_id", "player_name", "position", "bref_id", "source_url", "match_status")
def norm(value):
    return (value or "").strip()
def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--audit", type=Path, default=Path("output/bref_position_audit.csv"))
    parser.add_argument("--bios", type=Path, default=Path("data/player_bios.json"))
    parser.add_argument("--approved", type=Path, help="Optional manually verified NBA-ID/BRef-ID crosswalk")
    parser.add_argument("--out", type=Path, default=Path("output/bref_review"))
    args = parser.parse_args()
    with args.audit.open(newline="", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        missing = set(FIELDS) - set(reader.fieldnames or [])
        if missing:
            raise ValueError("Audit missing columns: " + ", ".join(sorted(missing)))
        rows = [{k: norm(v) for k, v in row.items()} for row in reader]
    bios = json.loads(args.bios.read_text(encoding="utf-8")).get("players", {})
    counts = Counter(row["match_status"] for row in rows)
    ids = Counter(row["nba_id"] for row in rows)
    bref_ids = defaultdict(set)
    for row in rows:
        if row["bref_id"]:
            bref_ids[row["bref_id"]].add(row["nba_id"])
    review = []
    for row in rows:
        flags = []
        if not row["nba_id"] or row["nba_id"] not in bios:
            flags.append("missing_nba_id_in_bios")
        if not row["player_name"]:
            flags.append("missing_name")
        if ids[row["nba_id"]] > 1:
            flags.append("duplicate_nba_id")
        if row["match_status"] != "matched_by_name_review_required":
            flags.append("not_single_name_candidate")
        if not row["bref_id"]:
            flags.append("missing_bref_id")
        if row["bref_id"] and len(bref_ids[row["bref_id"]]) > 1:
            flags.append("bref_id_maps_to_multiple_nba_ids")
        if row["bref_id"]:
            expected = "https://www.basketball-reference.com/players/" + row["bref_id"][0] + "/" + row["bref_id"] + ".html"
            if row["source_url"] != expected:
                flags.append("unexpected_source_url")
        if row["position"] and bios.get(row["nba_id"], {}).get("position") and row["position"] != bios[row["nba_id"]]["position"]:
            flags.append("position_conflict")
        review.append({**row, "existing_position": bios.get(row["nba_id"], {}).get("position", ""), "review_flags": ";".join(flags), "verified": "NO"})
    args.out.mkdir(parents=True, exist_ok=True)
    with (args.out / "candidates.csv").open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=[*FIELDS, "existing_position", "review_flags", "verified"])
        writer.writeheader()
        writer.writerows(review)
    approved = {}
    if args.approved:
        with args.approved.open(newline="", encoding="utf-8-sig") as f:
            for row in csv.DictReader(f):
                key, bref = norm(row.get("nba_id")), norm(row.get("bref_id"))
                if not key or not bref or key in approved:
                    raise ValueError("Approval IDs must be nonempty and unique")
                approved[key] = bref
    proposed = {}
    for row in review:
        if approved.get(row["nba_id"]) != row["bref_id"] or row["review_flags"]:
            continue
        if row["position"] and not bios.get(row["nba_id"], {}).get("position"):
            proposed[row["nba_id"]] = {"position": row["position"], "bref_id": row["bref_id"], "source_url": row["source_url"]}
    (args.out / "proposed_enrichment.json").write_text(json.dumps({"players": proposed}, indent=2), encoding="utf-8")
    summary = {"audit_rows": len(rows), "statuses": dict(counts), "flagged_rows": sum(bool(r["review_flags"]) for r in review), "approved_position_proposals": len(proposed), "database_modified": False}
    (args.out / "summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(json.dumps(summary, indent=2))
if __name__ == "__main__":
    main()
