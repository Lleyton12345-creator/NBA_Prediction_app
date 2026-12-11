"""Stage externally sourced NBA biographies without bulk API row requests.

Usage (no installs):
  python3 stage_external_nba_bios.py --csv /path/to/authorized_player_data.csv
  python3 stage_external_nba_bios.py --url https://example.org/authorized_players.csv --rights-reviewed

Only exact NBA PERSON_ID/player_id matches are accepted. This writes review files,
not the app database. Confirm the dataset's license and NBA-data reuse rights first.
"""
import argparse, csv, io, json, time, urllib.error, urllib.request
from collections import Counter
from pathlib import Path

FIELDS = {"position":("POSITION","position","pos"),
          "height":("HEIGHT","height"),"weight":("WEIGHT","weight"),
          "draft_year":("DRAFT_YEAR","draft_year"),
          "draft_round":("DRAFT_ROUND","draft_round"),
          "draft_pick":("DRAFT_NUMBER","draft_number","draft_pick")}
IDS=("PERSON_ID","person_id","player_id","PLAYER_ID","nba_id")
def clean(v):
    s=str(v or "").strip()
    if s.lower() in ("","nan","none","null","-","undrafted"): return ""
    return s[:-2] if s.endswith(".0") and s[:-2].isdigit() else s

def read_csv(args):
    if args.csv:
        with args.csv.open(newline="",encoding="utf-8-sig") as f:
            yield from csv.DictReader(f)
        return
    if not args.rights_reviewed:
        raise SystemExit("Remote download blocked: review source rights, then pass --rights-reviewed.")
    if not args.url.lower().startswith("https://"):
        raise SystemExit("Only HTTPS URLs are accepted.")
    req=urllib.request.Request(args.url,headers={"User-Agent":"NBA-Prediction-App/1.0"})
    try:
        with urllib.request.urlopen(req,timeout=60) as response:
            if int(response.headers.get("Content-Length","0"))>50_000_000:
                raise SystemExit("Source exceeds 50 MB download limit")
            raw=response.read(50_000_001)
            if len(raw)>50_000_000: raise SystemExit("Source exceeds 50 MB download limit")
    except urllib.error.HTTPError as exc:
        if exc.code==429:
            raise SystemExit("Source rate-limited (HTTP 429). Stop and wait; no automatic retries.")
        raise SystemExit("Download failed with HTTP "+str(exc.code))
    yield from csv.DictReader(io.StringIO(raw.decode("utf-8-sig")))

def main():
    p=argparse.ArgumentParser()
    source=p.add_mutually_exclusive_group(required=True)
    source.add_argument("--csv",type=Path,help="Previously obtained authorized CSV")
    source.add_argument("--url",help="Direct HTTPS URL to one authorized CSV file")
    p.add_argument("--rights-reviewed",action="store_true",help="Confirm you reviewed source permissions")
    args=p.parse_args()
    root=Path(__file__).resolve().parent
    bios=json.loads((root/"data/player_bios.json").read_text()).get("players",{})
    candidates={}; conflicts=set(); row_count=0
    for row in read_csv(args):
        row_count+=1
        pid=next((clean(row.get(k)) for k in IDS if clean(row.get(k))),"")
        if pid not in bios: continue
        values={dest:next((clean(row.get(key)) for key in keys if clean(row.get(key))),"")
                for dest,keys in FIELDS.items()}
        values={k:v for k,v in values.items() if v}
        if pid in candidates:
            for key,val in values.items():
                if key in candidates[pid] and candidates[pid][key]!=val:
                    conflicts.add((pid,key))
                else: candidates[pid][key]=val
        else: candidates[pid]=values
    out=root/"output/nba_external_review"
    out.mkdir(parents=True,exist_ok=True)
    proposals=[]
    for pid,values in sorted(candidates.items()):
        for key,val in values.items():
            if (pid,key) in conflicts: continue
            previous=clean(bios[pid].get(key))
            if previous==val: continue
            proposals.append({"nba_id":pid,"field":key,"existing":previous,"candidate":val,
                              "status":"CONFLICT_REVIEW" if previous else "MISSING_REVIEW",
                              "approved":"NO"})
    with (out/"proposals.csv").open("w",newline="",encoding="utf-8") as f:
        writer=csv.DictWriter(f,fieldnames=["nba_id","field","existing","candidate","status","approved"])
        writer.writeheader();writer.writerows(proposals)
    summary={"source":str(args.csv or args.url),"rows_read":row_count,
             "matched_nba_ids":len(candidates),"ambiguous_id_fields":len(conflicts),
             "missing_field_proposals":sum(r["status"]=="MISSING_REVIEW" for r in proposals),
             "conflicts_for_review":sum(r["status"]=="CONFLICT_REVIEW" for r in proposals),
             "database_modified":False,
             "headshots":"Not collected",
             "next_step":"Review proposals and source rights before any import or ML training."}
    (out/"summary.json").write_text(json.dumps(summary,indent=2))
    print(json.dumps(summary,indent=2))
if __name__=="__main__":main()
