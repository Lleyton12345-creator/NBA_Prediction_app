"""Prepare a safe Basketball-Reference audit reconciliation; no database writes.

Run from project root:
  python3 reconcile_bref_players.py --candidates output/bref_review/candidates.csv

Uses NBA master IDs to restore names, preserves raw BRef positions and normalizes
only compatible labels. Name matches remain unverified; nothing is imported.
"""
import argparse, csv, json, re
from collections import Counter, defaultdict
from pathlib import Path
import pandas as pd

def clean(x):
    return str(x).strip() if x is not None and str(x).strip().lower() not in ('', 'nan', 'none', 'null') else ''

def group(pos):
    pos=clean(pos).upper().replace(' ', '')
    if pos in ('PG','SG','G'): return 'G'
    if pos in ('SF','PF','F'): return 'F'
    if pos=='C': return 'C'
    if pos in ('G-F','F-G','GF'): return 'G-F'
    if pos in ('F-C','C-F','FC'): return 'F-C'
    return pos

def compatible(existing, incoming):
    a,b=clean(existing).upper(),clean(incoming).upper()
    if not a or not b: return True
    if a==b: return True
    # Broad NBA role versus more specific Basketball-Reference position.
    if a=='G' and b in ('PG','SG'): return True
    if a=='F' and b in ('SF','PF'): return True
    if a in ('G-F','F-G') and b in ('PG','SG','SF','PF','G','F'): return True
    if a in ('F-C','C-F') and b in ('SF','PF','C','F'): return True
    return False

def main():
    p=argparse.ArgumentParser()
    p.add_argument('--candidates',type=Path,default=Path('output/bref_review/candidates.csv'))
    p.add_argument('--master',type=Path,default=Path('data/players.csv.gz'))
    p.add_argument('--bios',type=Path,default=Path('data/player_bios.json'))
    p.add_argument('--out',type=Path,default=Path('output/bref_review'))
    args=p.parse_args()
    master=pd.read_csv(args.master,dtype=str,low_memory=False).fillna('')
    if 'player_id' not in master: raise ValueError('Master file lacks player_id')
    name_cols=[c for c in ('player_name','full_name','name','display_name','player') if c in master]
    names={}
    if name_cols:
        for _,r in master.iterrows():
            pid=clean(r['player_id'])
            for c in name_cols:
                name=clean(r[c])
                if pid and name:
                    names.setdefault(pid,name);break
    bios=json.loads(args.bios.read_text()).get('players',{})
    with args.candidates.open(newline='',encoding='utf-8-sig') as f:
        rows=list(csv.DictReader(f))
    bref_to_nba=defaultdict(set)
    for r in rows:
        if clean(r.get('bref_id')): bref_to_nba[clean(r['bref_id'])].add(clean(r['nba_id']))
    report=[]; counts=Counter()
    for r in rows:
        pid=clean(r.get('nba_id')); bref=clean(r.get('bref_id'))
        name=clean(r.get('player_name')) or names.get(pid,'')
        original=clean(r.get('existing_position')) or clean(bios.get(pid,{}).get('position'))
        bref_pos=clean(r.get('position'))
        issues=[]
        if not name: issues.append('missing_name')
        if not bref: issues.append('no_bref_match')
        if bref and len(bref_to_nba[bref])>1: issues.append('shared_bref_id')
        if not compatible(original,bref_pos): issues.append('position_disagreement')
        if pid not in bios: issues.append('missing_bio_record')
        if bref: issues.append('identity_not_verified')
        if not issues: issues.append('no_bref_match')
        for issue in issues: counts[issue]+=1
        report.append({'nba_id':pid,'player_name':name,'existing_position':original,
                       'bref_position':bref_pos,'bref_general_position':group(bref_pos),
                       'bref_id':bref,'source_url':clean(r.get('source_url')),
                       'review_issues':';'.join(issues),'approved':'NO'})
    args.out.mkdir(parents=True,exist_ok=True)
    path=args.out/'reconciled_candidates.csv'
    with path.open('w',newline='',encoding='utf-8') as f:
        w=csv.DictWriter(f,fieldnames=list(report[0]) if report else [])
        w.writeheader();w.writerows(report)
    summary={'rows':len(rows),'restored_names':sum(not clean(r.get('player_name')) and bool(names.get(clean(r.get('nba_id')))) for r in rows),
             'issue_counts':dict(counts),'database_modified':False,
             'notes':'Basketball Reference candidates are not verified by name; broad and specific positions are retained separately.'}
    (args.out/'reconciliation_summary.json').write_text(json.dumps(summary,indent=2))
    print(json.dumps(summary,indent=2))
if __name__=='__main__':main()
