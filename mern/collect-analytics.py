"""Download dated roster evidence and audited possession/stint Parquet data.
Raw analytics stay on disk rather than filling a free Atlas cluster.
"""
import argparse
import collections
import csv
import datetime as dt
import gzip
import hashlib
import json
import math
import re
import shutil
import urllib.request
from pathlib import Path
import pyarrow as pa
import pyarrow.parquet as pq

BASE = Path(__file__).resolve().parent
ROOT = BASE / ".nba-analytics"
SOURCE = "https://github.com/ramirobentes/nba_data/releases/download"
ROSTER_SOURCE = "https://basketball-data.billmill.org/nba/stats"
TODAY = dt.date.today()

def write_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, indent=2, default=str) + "\n")
    tmp.replace(path)

def fetch(url, path, refresh=False):
    path.parent.mkdir(parents=True, exist_ok=True)
    if refresh or not path.exists():
        tmp = path.with_suffix(".download")
        try:
            with urllib.request.urlopen(url, timeout=60) as response, tmp.open("wb") as f:
                shutil.copyfileobj(response, f)
            pq.ParquetFile(tmp) # check actual file before replacing existing data
            tmp.replace(path)
        finally:
            tmp.unlink(missing_ok=True)
    digest=hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda:f.read(1024*1024),b""):digest.update(block)
    return {"url": url,"sha256":digest.hexdigest(),"bytes":path.stat().st_size}

def require(table, fields):
    absent = set(fields) - set(table.column_names)
    if absent: raise ValueError(f"Missing required columns: {sorted(absent)}")

def profiles(season):
    files = {}
    tables = {}
    for table in ["rosters_daily","team_seasons"]:
        path = ROOT / "raw" / f"{table}_{season}.parquet"
        files[table] = fetch(f"{ROSTER_SOURCE}/{table}/season={season}/data.parquet",path,refresh=True)
        tables[table] = pq.read_table(path)
    require(tables["rosters_daily"],["season","as_of_date","player_id","team_id","position"])
    require(tables["team_seasons"],["season","team_id","full_name","is_nba"])
    rosters = tables["rosters_daily"].to_pylist()
    latest = max(r["as_of_date"] for r in rosters if r["season"]==season)
    if latest > TODAY: raise ValueError("Roster source date is in the future.")
    teams = {str(r["team_id"]):r["full_name"] for r in tables["team_seasons"].to_pylist() if r["season"]==season and r["is_nba"]}
    latest_rows = [r for r in rosters if r["season"]==season and r["as_of_date"]==latest]
    counts = collections.Counter(str(r["team_id"]) for r in latest_rows)
    ids = [str(r["player_id"]) for r in latest_rows]
    if len(teams)!=30 or set(counts)!=set(teams) or any(not 13<=n<=21 for n in counts.values()) or len(set(ids))!=len(ids):
        raise ValueError("Incomplete or conflicting roster snapshot; not safe to apply.")
    supplement={}
    # Supplemental position/measurements from local archived EPM rows, not predicted metrics.
    for folder in sorted((BASE.parent/"data").glob("????-??")):
        file=folder/"epm.csv.gz"
        if not file.exists():continue
        with gzip.open(file,"rt",encoding="utf-8-sig",newline="") as f:
            for r in csv.DictReader(f):
                if r.get("season_type")!="regular_season" or not (r.get("player_id") or "").isdigit():continue
                row=supplement.setdefault(r["player_id"],{})
                for field in ("position","weight","height_inches"):
                    if r.get(field):row[field]={"value":r[field],"source":str(file.relative_to(BASE.parent)),"season":folder.name}
    for r in latest_rows:
        pid=str(r["player_id"]);row=supplement.setdefault(pid,{})
        row["roster"]={"team_id":str(r["team_id"]),"team_name":teams[str(r["team_id"])],"position":r["position"],"as_of_date":str(latest),"two_way":r.get("two_way")}
    output={"season":season,"roster_as_of":str(latest),"source":files,"teams":len(teams),"roster_count":len(latest_rows),"profiles":supplement}
    write_json(ROOT/"profile-supplement.json",output)
    print(f"Roster snapshot {latest}: {len(latest_rows)} distinct players, {len(teams)} teams; {len(supplement)} profile supplement IDs.")

def lineup_ids(value):
    if not isinstance(value,str):return None
    parts=re.split(r",\s*(?=\d+\s)",value.strip())
    found=[re.match(r"^(\d+)\s+.+$",part) for part in parts]
    if len(parts)!=5 or not all(found):return None
    ids=sorted(m.group(1) for m in found)
    return ids if len(set(ids))==5 and all(int(i)>0 for i in ids) else None

def pair(r):
    a,b=lineup_ids(r.get("lineup_team")),lineup_ids(r.get("lineup_opp"))
    return (a,b) if a and b and not set(a)&set(b) else None

def integer(x,minval=0):
    return isinstance(x,(int,float)) and math.isfinite(x) and x==int(x) and x>=minval

def number(x):
    return isinstance(x,(int,float)) and math.isfinite(x) and x>=0

def unique(rows,key):
    out={}; conflicts=set(); duplicates=0
    for r in rows:
        k=key(r)
        if k in conflicts:continue
        if k in out:
            if r==out[k]:duplicates+=1
            else:conflicts.add(k);out.pop(k,None)
        else:out[k]=r
    return out,duplicates,conflicts

def clean_possessions(rows,season,kind):
    valid=[];issues=collections.Counter()
    for r in rows:
        sides=pair(r)
        if not sides:issues["invalid_lineup"]+=1;continue
        if r.get("season")!=season or r.get("season_type")!=kind or not r.get("game_id") or not integer(r.get("period"),1) or not integer(r.get("poss_num_team"),1) or not number(r.get("pts_poss")) or not r.get("team_poss") or not r.get("opp") or r["team_poss"]==r["opp"]:
            issues["invalid_possession"]+=1;continue
        valid.append({"season":season,"season_type":kind,"game_id":r["game_id"],"period":int(r["period"]),"offense_team":r["team_poss"],"defense_team":r["opp"],"possession_number":int(r["poss_num_team"]),"offense_player_ids":sides[0],"defense_player_ids":sides[1],"points":r["pts_poss"],"start_time":r.get("start_time"),"end_time":r.get("end_time")})
    bykey,dups,conflicts=unique(valid,lambda r:(r["game_id"],r["period"],r["offense_team"],r["possession_number"]))
    issues["identical_duplicates"]=dups;issues["conflicting_keys"]=len(conflicts)
    return list(bykey.values()),dict(issues)

def clean_stints(rows,season,kind):
    valid=[];issues=collections.Counter()
    for r in rows:
        sides=pair(r)
        if not sides:issues["invalid_lineup"]+=1;continue
        if r.get("season")!=season or r.get("season_type")!=kind or not r.get("game_id") or not integer(r.get("period"),1) or not integer(r.get("stint"),1) or r.get("location_team") not in ["home","away"] or not r.get("team") or not r.get("opp") or r["team"]==r["opp"] or any(not number(r.get(f)) for f in ["secs_game_start","secs_game_end","secs_played","poss_team","pts_team","poss_opp","pts_opp"]) or r["secs_game_end"]<r["secs_game_start"]:
            issues["invalid_stint"]+=1;continue
        valid.append({**r,"ids_team":sides[0],"ids_opp":sides[1]})
    bykey,dups,conflicts=unique(valid,lambda r:(r["game_id"],r["period"],r["stint"],r["location_team"]))
    issues["identical_duplicates"]=dups;issues["conflicting_keys"]=len(conflicts)
    out=[]
    for key,h in bykey.items():
        if key[-1]!="home":continue
        a=bykey.get((*key[:-1],"away"))
        pairs=[("team","opp"),("opp","team"),("ids_team","ids_opp"),("ids_opp","ids_team"),("pts_team","pts_opp"),("pts_opp","pts_team"),("poss_team","poss_opp"),("poss_opp","poss_team"),("secs_game_start","secs_game_start"),("secs_game_end","secs_game_end"),("secs_played","secs_played")]
        if a is None or any(h[x]!=a[y] for x,y in pairs):issues["missing_or_mismatched_mirror"]+=1;continue
        out.append({"season":season,"season_type":kind,"game_id":h["game_id"],"period":int(h["period"]),"stint":int(h["stint"]),"home_team":h["team"],"away_team":h["opp"],"home_player_ids":h["ids_team"],"away_player_ids":h["ids_opp"],"seconds":h["secs_played"],"home_points":h["pts_team"],"away_points":h["pts_opp"],"home_possessions":h["poss_team"],"away_possessions":h["poss_opp"],"start_seconds":h["secs_game_start"],"end_seconds":h["secs_game_end"]})
    issues["unpaired_away"]=sum(k[-1]=="away" and (*k[:-1],"home") not in bykey for k in bykey)
    return out,dict(issues)

def game_counts(rows):
    return collections.Counter(r["game_id"] for r in rows)

def collect(start,end,kind,refresh=False):
    manifest_path=ROOT/"lineup-possession-manifest.json"
    manifest=json.loads(manifest_path.read_text()) if manifest_path.exists() else {"source":"ramirobentes/nba_data","seasons":{}}
    for season in range(start,end+1):
        record={"season_end":season,"season_type":kind,"collected_at":dt.datetime.now(dt.timezone.utc).isoformat(),"tables":{}}
        game_sets={}
        for table,clean,required in [("possessions",clean_possessions,["game_id","period","team_poss","opp","poss_num_team","pts_poss","lineup_team","lineup_opp"]),("lineup_stats",clean_stints,["game_id","period","stint","location_team","team","opp","lineup_team","lineup_opp","secs_game_start","secs_game_end","secs_played","poss_team","pts_team","poss_opp","pts_opp"])]:
            filename=f"{table}_{kind}_{season}.parquet"
            raw=ROOT/"raw"/filename
            url=f"{SOURCE}/{table}/{filename}"
            provenance=fetch(url,raw,refresh=refresh)
            t=pq.read_table(raw);require(t,["season","season_type",*required])
            rows,issues=clean(t.to_pylist(),season,kind)
            if not rows:raise ValueError(f"No valid rows in {filename}")
            clean_path=ROOT/"clean"/filename;clean_path.parent.mkdir(parents=True,exist_ok=True)
            tmp=clean_path.with_suffix(".tmp");pq.write_table(pa.Table.from_pylist(rows),tmp,compression="zstd");tmp.replace(clean_path)
            record["tables"][table]={**provenance,"raw_rows":t.num_rows,"clean_rows":len(rows),"games":len(game_counts(rows)),"issues":issues,"clean_file":str(clean_path.relative_to(ROOT)),"clean_bytes":clean_path.stat().st_size}
            game_sets[table]=set(game_counts(rows))
            print(f"{season} {kind} {table}: {t.num_rows:,} raw, {len(rows):,} clean, {len(game_sets[table]):,} games; issues={issues}",flush=True)
        record["game_coverage_matches"]=game_sets["possessions"]==game_sets["lineup_stats"]
        record["games_missing_possessions"]=sorted(game_sets["lineup_stats"]-game_sets["possessions"])
        record["games_missing_stints"]=sorted(game_sets["possessions"]-game_sets["lineup_stats"])
        manifest["seasons"][f"{kind}-{season}"]=record
        write_json(manifest_path,manifest)
    print("Updated",manifest_path)
    print("Use clean files for modeling; audit the reported exclusions and coverage first.")

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    sub=parser.add_subparsers(dest="mode",required=True)
    p=sub.add_parser("profiles");p.add_argument("--season",type=int,default=2027)
    c=sub.add_parser("lineups");c.add_argument("--start",type=int,default=2025);c.add_argument("--end",type=int,default=2025);c.add_argument("--kind",choices=["regular","playoffs"],default="regular");c.add_argument("--refresh",action="store_true")
    args=parser.parse_args()
    if args.mode=="profiles":profiles(args.season)
    else:
        if not 1997<=args.start<=args.end<=2027:parser.error("Invalid season range")
        collect(args.start,args.end,args.kind,args.refresh)
if __name__=="__main__":main()
