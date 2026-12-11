"""Stage NBA player biography candidates from an external PlayerIndex snapshot.

Uses only Python standard library; matches exact NBA PERSON_ID, never names.
Run: python3 stage_external_nba_bios.py
Writes review files only. Does not modify the database or other projects.
Review dataset license/rights before distributing data or using it for ML.
"""
import csv, json, time, urllib.parse, urllib.request
from pathlib import Path

DATASET = "tamir25/nba_players_draft_analysis_tamir_sela"
BASE = "https://datasets-server.huggingface.co"
FIELDS = {"position":"POSITION","height":"HEIGHT","weight":"WEIGHT",
          "draft_year":"DRAFT_YEAR","draft_round":"DRAFT_ROUND","draft_pick":"DRAFT_NUMBER"}
def get(endpoint, **params):
    url = BASE + endpoint + "?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"User-Agent":"NBA-Prediction-App/1.0"})
    with urllib.request.urlopen(req, timeout=45) as response:
        return json.load(response)
def clean(value):
    if value is None: return ""
    text = str(value).strip()
    if text.lower() in ("", "nan", "none", "null", "-", "0.0"): return ""
    if text.endswith(".0") and text[:-2].isdigit(): return text[:-2]
    return text
def main():
    root = Path(__file__).resolve().parent
    existing = json.loads((root/"data/player_bios.json").read_text()).get("players", {})
    out = root/"output/nba_external_review"
    out.mkdir(parents=True, exist_ok=True)
    splits = get("/splits", dataset=DATASET)["splits"]
    split = next((s for s in splits if s["split"]=="train"), splits[0])
    candidates = {}
    ambiguous = set()
    total = split.get("num_rows") or 10000
    for offset in range(0,total,100):
        batch = get("/rows",dataset=DATASET,config=split["config"],
                    split=split["split"],offset=offset,length=100).get("rows",[])
        if not batch: break
        for entry in batch:
            row=entry["row"]
            pid=clean(row.get("PERSON_ID"))
            if pid not in existing: continue
            fields={dst:clean(row.get(src)) for dst,src in FIELDS.items()}
            fields={k:v for k,v in fields.items() if v}
            if pid in candidates and candidates[pid]!=fields: ambiguous.add(pid)
            else: candidates[pid]=fields
        time.sleep(.15)
    output=[]
    for pid,fields in sorted(candidates.items()):
        if pid in ambiguous: continue
        old=existing[pid]
        for field,new in fields.items():
            previous=clean(old.get(field))
            if previous==new: continue
            output.append({"nba_id":pid,"field":field,"existing":previous,"candidate":new,
                           "status":"CONFLICT_REVIEW" if previous else "MISSING_REVIEW",
                           "source":DATASET,"approved":"NO"})
    with (out/"proposals.csv").open("w",newline="",encoding="utf-8") as f:
        writer=csv.DictWriter(f,fieldnames=["nba_id","field","existing","candidate","status","source","approved"])
        writer.writeheader();writer.writerows(output)
    summary={"matched_nba_ids":len(candidates),"ambiguous_nba_ids":len(ambiguous),
             "missing_field_proposals":sum(r["status"]=="MISSING_REVIEW" for r in output),
             "conflicts_for_review":sum(r["status"]=="CONFLICT_REVIEW" for r in output),
             "database_modified":False,
             "license_status":"NOT VERIFIED; do not import or use for ML until source rights are reviewed",
             "headshots":"NOT VERIFIED"}
    (out/"summary.json").write_text(json.dumps(summary,indent=2))
    print(json.dumps(summary,indent=2))
if __name__=="__main__":main()
