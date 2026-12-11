"""Convert a locally obtained NBA-style Players.csv into the safe staging format.

Usage:
  python3 prepare_nba_players_csv.py --input /path/to/Players.csv
  python3 stage_external_nba_bios.py --csv output/nba_external_review/normalized_players.csv

Candidate source schema: personId, firstName, lastName, height, bodyWeight,
guard, forward, center, draftYear, draftRound, draftNumber.
Review the source's rights before downloading, redistributing or ML use.
No external requests, packages, or database modifications.
"""
import argparse, csv
from pathlib import Path

def val(v):
    s=str(v or "").strip()
    return "" if s.lower() in ("none","null","nan","") else s

def position(row):
    flags=[k for k in ("guard","forward","center") if val(row.get(k)).lower() in ("true","1","yes")]
    return "-".join({"guard":"G","forward":"F","center":"C"}[f] for f in flags)

def main():
    p=argparse.ArgumentParser()
    p.add_argument("--input",type=Path,required=True)
    p.add_argument("--out",type=Path,default=Path("output/nba_external_review/normalized_players.csv"))
    args=p.parse_args()
    with args.input.open(newline="",encoding="utf-8-sig") as f:
        reader=csv.DictReader(f)
        required={"personId","height","bodyWeight","draftYear","draftRound","draftNumber"}
        missing=required-set(reader.fieldnames or [])
        if missing: raise SystemExit("Missing columns: "+", ".join(sorted(missing)))
        args.out.parent.mkdir(parents=True,exist_ok=True)
        with args.out.open("w",newline="",encoding="utf-8") as out:
            writer=csv.DictWriter(out,fieldnames=["PERSON_ID","POSITION","HEIGHT","WEIGHT","DRAFT_YEAR","DRAFT_ROUND","DRAFT_NUMBER"])
            writer.writeheader()
            count=0
            for row in reader:
                if not val(row.get("personId")): continue
                writer.writerow({"PERSON_ID":val(row["personId"]),"POSITION":position(row),
                                 "HEIGHT":val(row.get("height")),"WEIGHT":val(row.get("bodyWeight")),
                                 "DRAFT_YEAR":val(row.get("draftYear")),"DRAFT_ROUND":val(row.get("draftRound")),
                                 "DRAFT_NUMBER":val(row.get("draftNumber"))})
                count+=1
    print("Prepared",count,"candidate rows at",args.out)
    print("No app data modified. Verify source rights and review staging proposals before import.")
if __name__=="__main__": main()
