import { readFile, writeFile, readdir } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const missing = v => v == null || /^(?:\s*|[-—]+|n\/?a|nan|null|none|unknown)$/i.test(String(v).trim());
const str = v => missing(v) ? null : String(v).trim();
const num = v => missing(v) || !Number.isFinite(Number(v)) ? null : Number(v);
const validId = v => /^\d+$/.test(String(v ?? '')) && Number(v) > 0;
const first = (...xs) => xs.find(x => !missing(x)) ?? null;
const positiveInt = v => {const n=num(v); return Number.isInteger(n)&&n>0?n:null;};
const undrafted = v => /^(?:undrafted|not drafted)$/i.test(String(v??'').trim());
const key = (id,season) => id+'|'+season;
const sourceRoot = fileURLToPath(new URL('../data/', import.meta.url));
const teamNames = ['Atlanta Hawks','Boston Celtics','Cleveland Cavaliers','New Orleans Pelicans','Chicago Bulls','Dallas Mavericks','Denver Nuggets','Golden State Warriors','Houston Rockets','LA Clippers','Los Angeles Lakers','Miami Heat','Milwaukee Bucks','Minnesota Timberwolves','Brooklyn Nets','New York Knicks','Orlando Magic','Indiana Pacers','Philadelphia 76ers','Phoenix Suns','Portland Trail Blazers','Sacramento Kings','San Antonio Spurs','Oklahoma City Thunder','Toronto Raptors','Utah Jazz','Memphis Grizzlies','Washington Wizards','Detroit Pistons','Charlotte Hornets'];
const franchise = id => teamNames[Number(id)-1610612737]??null;
const sourceText = new Set(['season_type','player_id','team_id','player_last_team_id','country','college','player_height','draft_year','draft_round','draft_number']);
const stats = row => Object.fromEntries(Object.entries(row).filter(([k])=>k!=='season').map(([k,v])=>[k,sourceText.has(k)?str(v):num(v)]));
const fields = ['position','height','weight','draft_year','draft_round','draft_pick','headshot','current_team','roster_status'];

export function makeProfile(id, master, bio, seasons) {
  const newest = [...seasons].sort((a,b)=>b.season.localeCompare(a.season));
  const latest = newest[0];
  const rowValues = field => newest.map(x=>x.totals[field]);
  const y = positiveInt(first(bio.draft_year,...rowValues('draft_year')));
  const pairs= [[bio.draft_round,bio.draft_pick],...newest.map(x=>[x.totals.draft_round,x.totals.draft_number])];
  const validPairs=pairs.map(([a,b])=>[positiveInt(a),positiveInt(b)]).filter(([a,b])=>a&&b);
  const uniquePairs=new Set(validPairs.map(x=>x.join('|')));
  const explicit=[bio.draft_status,bio.draft_year,bio.draft_round,bio.draft_pick,...newest.flatMap(x=>[x.totals.draft_year,x.totals.draft_round,x.totals.draft_number])].some(undrafted);
  const conflict=uniquePairs.size>1||(explicit&&uniquePairs.size>0);
  const draft=conflict?'conflicting':explicit?'undrafted':uniquePairs.size?'drafted':'unknown';
  const [round,pick]=draft==='drafted'?validPairs[0]:[null,null];
  return {
    nbaId:id, name:str(master.name)??null, first_season:num(master.first_season),last_season:num(master.last_season),
    position:str(bio.position),height:str(first(bio.height,...rowValues('player_height'))),
    weight:num(first(bio.weight,...rowValues('player_weight'))),
    draft_year:draft==='undrafted'?'Undrafted':y,draft_round:draft==='undrafted'?'Undrafted':round,draft_pick:draft==='undrafted'?'Undrafted':pick,
    ...(draft==='undrafted'&&y?{draft_eligibility_year:y}:{}),
    draft_status:draft,draft_conflict:conflict,
    headshot:null,headshot_candidate_url:'https://cdn.nba.com/headshots/nba/latest/1040x760/'+id+'.png',
    last_observed_season:latest?.season??null,last_observed_team_id:latest?.lastObservedTeamId??null,
    last_observed_franchise:franchise(latest?.lastObservedTeamId), // not a current roster assertion
    current_team:null,roster_status:'unknown',
    qualifying:seasons.some(s=>s.qualifyingSeason), season_count:seasons.length,
    source:'repository players.csv.gz + player_bios.json + regular-season totals (latest nonmissing bio fallback)'
  };
}

export function makeSeason(season, total, perGame, currentSeason) {
  const id=String(total.player_id), games=positiveInt(total.gp);
  if (!validId(id)||!games||total.season_type!=='regular_season') return null;
  const lastObservedTeamId=str(first(total.player_last_team_id,total.team_id));
  const count=positiveInt(total.team_count);
  return {nbaId:id,season,seasonType:'regular_season',games,age:num(total.age),
    teamCount:count,lastObservedTeamId,lastObservedFranchise:franchise(lastObservedTeamId),
    combinedStats:count!=null&&count>1,partialSeason:season===currentSeason,
    qualifyingSeason:season===currentSeason?games>=1:games>=30,
    totals:stats(total),perGame:perGame?stats(perGame):null,
    source:'data/'+season+'/player_season_stats.csv.gz + player_season_stats_per_game.csv.gz'};
}

export function uniqueBy(rows, getKey, issues, label) {
  const map=new Map(), conflicting=new Set();
  for(const row of rows){const k=getKey(row);if(!k){issues.push({type:'invalid_key',dataset:label});continue;}
    if(conflicting.has(k))continue;
    if(map.has(k)){
      const same=JSON.stringify(map.get(k))===JSON.stringify(row);
      issues.push({type:same?'identical_duplicate':'conflicting_duplicate',dataset:label,key:k});
      if(!same){map.delete(k);conflicting.add(k);}
    }else map.set(k,row);
  }
  return map;
}

async function run() {
  const flags=new Set(process.argv.slice(2));
  if([...flags].some(x=>!['--apply','--check-db'].includes(x)))throw Error('Use: node clean-data.js [--apply] [--check-db]');
  const {parse}=await import('csv-parse/sync');
  const hash=createHash('sha256'), issues=[], coverage=[];
  const read=async p=>{const b=await readFile(path.join(sourceRoot,p));hash.update(p).update(b);return b;};
  const csv=async p=>parse(gunzipSync(await read(p)),{columns:true,skip_empty_lines:true,bom:true});
  const manifest=JSON.parse(await read('manifest.json'));
  const bios=JSON.parse(await read('player_bios.json')).players;
  const master=uniqueBy(await csv('players.csv.gz'),r=>validId(r.player_id)?String(r.player_id):null,issues,'players');
  const seasonNames=(await readdir(sourceRoot)).filter(x=>/^\d{4}-\d{2}$/.test(x)).sort();
  const expected=Object.keys(manifest.seasons??{}).sort();
  for(const season of expected)if(!seasonNames.includes(season))issues.push({type:'missing_season',season});
  // The repository's newest season is the incomplete snapshot, not a completed training label.
  const currentSeason=expected.at(-1)??seasonNames.at(-1);
  const all=[], grouped=new Map();
  for(const season of seasonNames){
    const total=await csv(season+'/player_season_stats.csv.gz');
    const per=await csv(season+'/player_season_stats_per_game.csv.gz');
    const regular=rows=>rows.filter(x=>x.season_type==='regular_season');
    const rowKey=r=>validId(r.player_id)?String(r.player_id):null;
    const totals=uniqueBy(regular(total),rowKey,issues,season+' totals');
    const rates=uniqueBy(regular(per),rowKey,issues,season+' per-game');
    const impact=new Map();
    if(manifest.seasons?.[season]?.openrapm){
      const raw=await csv(season+'/openrapm.csv.gz');
      if(raw.length!==manifest.seasons[season].openrapm)issues.push({type:'manifest_count_mismatch',season,dataset:'openrapm',actual:raw.length,expected:manifest.seasons[season].openrapm});
      for(const [id,r] of uniqueBy(raw,rowKey,issues,season+' openrapm')){
        impact.set(id,{source:'repository openrapm.csv.gz',built:str(r.built),possessions:num(r.possessions),offense:num(r.o_rating),defense:num(r.d_rating),overall:num(r.rating)});
      }
    }
    for(const [label,n] of [['player_season_stats',total.length],['player_season_stats_per_game',per.length]]){
      if(manifest.seasons?.[season]?.[label]!==n)issues.push({type:'manifest_count_mismatch',season,dataset:label,actual:n,expected:manifest.seasons?.[season]?.[label]??null});
    }
    let imported=0,combined=0;
    for(const [id,t] of totals){
      if(!master.has(id)){issues.push({type:'missing_player_identity',season,nbaId:id});continue;}
      const rate=rates.get(id);
      if(!rate)issues.push({type:'missing_per_game',season,nbaId:id});
      if(rate&&num(rate.gp)!==num(t.gp)){issues.push({type:'games_mismatch',season,nbaId:id});continue;}
      const s=makeSeason(season,t,rate,currentSeason);
      if(!s){issues.push({type:'invalid_games',season,nbaId:id});continue;}
      if(s.totals.fgm>s.totals.fga||s.totals.fg3m>s.totals.fg3a||s.totals.ftm>s.totals.fta)issues.push({type:'invalid_shooting_totals',season,nbaId:id});
      if(s.lastObservedTeamId&&!s.lastObservedFranchise)issues.push({type:'unknown_franchise_id',season,nbaId:id,id:s.lastObservedTeamId});
      if(s.combinedStats)combined++;
      s.openrapm=impact.get(id)??null;
      imported++;all.push(s);if(!grouped.has(id))grouped.set(id,[]);grouped.get(id).push(s);
    }
    for(const id of rates.keys())if(!totals.has(id))issues.push({type:'missing_totals',season,nbaId:id});
    coverage.push({season,partial:season===currentSeason,sourceRows:total.length,regularRows:regular(total).length,uniqueCleanRows:imported,combinedRows:combined,openrapmRows:all.filter(s=>s.season===season&&s.openrapm?.overall!=null).length,qualifyingRows:all.filter(s=>s.season===season&&s.qualifyingSeason).length});
  }
  const players=[...master].map(([id,row])=>makeProfile(id,row,bios[id]??{},grouped.get(id)??[]));
  const eligible=new Set(players.filter(p=>p.qualifying).map(p=>p.nbaId));
  const cleanPlayers=players.filter(p=>eligible.has(p.nbaId));
  const cleanSeasons=all.filter(s=>eligible.has(s.nbaId));
  for(const p of cleanPlayers)if(p.draft_conflict)issues.push({type:'draft_conflict',nbaId:p.nbaId});
  const missingFields=Object.fromEntries(fields.map(f=>[f,cleanPlayers.filter(p=>missing(p[f])&&!(p.draft_status==='undrafted'&&['draft_year','draft_round','draft_pick'].includes(f))).length]));
  const metricCoverage=Object.fromEntries(['pts','min','ast','reb','tov','ts_pct','usg_pct','off_rating','def_rating','net_rating','poss'].map(f=>[f,cleanSeasons.filter(s=>s.perGame?.[f]!=null).length]));
  const snapshotId=hash.digest('hex').slice(0,20)+'-v1';
  const blockers=issues.filter(x=>['missing_season','conflicting_duplicate','manifest_count_mismatch','missing_player_identity','invalid_key','missing_per_game','missing_totals','games_mismatch','invalid_games','invalid_shooting_totals'].includes(x.type));
  const report={snapshotId,createdAt:new Date().toISOString(),currentSeason,seasonCoverage:coverage,identityRows:master.size,qualifyingPlayers:cleanPlayers.length,cleanPlayerSeasons:cleanSeasons.length,missingFields,metricCoverage,
    draftStatus:Object.fromEntries(['drafted','undrafted','unknown','conflicting'].map(x=>[x,cleanPlayers.filter(p=>p.draft_status===x).length])),
    unresolvedPlayers:cleanPlayers.filter(p=>p.draft_status==='unknown'||p.draft_conflict||!p.position||!p.height||p.weight==null).map(p=>({nbaId:p.nbaId,name:p.name,missing:['position','height','weight'].filter(f=>missing(p[f])),draftStatus:p.draft_status})),
    blockers,issues,notes:['Existing source totals with team_count > 1 are retained as combined; conflicting rows are quarantined instead of summed.','Roster status and headshots are unverified. Franchise label is a last observed franchise, not a current roster or historical branding.','Draft blanks are unknown, not automatically undrafted.','Current partial-season rows must not be used as completed future targets. OpenRAPM build dates must be checked against training cutoff to avoid leakage; source methodology not independently verified.','Source coverage is internal validation, not independent verification against NBA records.']};
  const out='nba-data-audit.json';
  const save=async()=>writeFile(out,JSON.stringify(report,null,2)+'\n',{mode:0o600});
  await save();
  console.table(coverage);console.log('Qualified players:',cleanPlayers.length,'Player-seasons:',cleanSeasons.length);console.table(missingFields);console.log('Blocking issues:',blockers.length,'Report:',out);
  if(flags.has('--apply')&&blockers.length)throw Error('Import blocked: inspect audit report first.');
  if(flags.has('--apply')||flags.has('--check-db')){
    const {database,close}=await import('./db.js');
    try{
      const db=await database();
      if(db.databaseName!=='nba_prediction')throw Error('Expected nba_prediction database; refusing other database.');
      report.database={name:db.databaseName,rawPlayers:await db.collection('players').countDocuments(),rawSeasonRows:await db.collection('seasons').countDocuments()};
      if(flags.has('--apply')){
        const write=async(name,rows,index)=>{
          const collection=db.collection(name);
          await collection.createIndex(index,{unique:true});
          for(let i=0;i<rows.length;i+=250)await collection.bulkWrite(rows.slice(i,i+250).map(row=>{
            const replacement={...row,snapshotId};const filter=Object.fromEntries(Object.keys(index).map(k=>[k,replacement[k]]));
            return {replaceOne:{filter,replacement,upsert:true}};
          }),{ordered:true});
          const count=await collection.countDocuments({snapshotId});if(count!==rows.length)throw Error('Post-import count mismatch for '+name);return count;
        };
        report.database.cleanPlayers=await write('clean_players',cleanPlayers,{snapshotId:1,nbaId:1});
        report.database.cleanPlayerSeasons=await write('clean_player_seasons',cleanSeasons,{snapshotId:1,nbaId:1,season:1});
        await db.collection('data_audits').replaceOne({_id:snapshotId},{_id:snapshotId,...report},{upsert:true});
        console.log('Verified database counts:',report.database.cleanPlayers,report.database.cleanPlayerSeasons);
      }else{
        report.database.cleanPlayers=await db.collection('clean_players').countDocuments({snapshotId});
        report.database.cleanPlayerSeasons=await db.collection('clean_player_seasons').countDocuments({snapshotId});
      }
      await save();console.log('Database counts:',report.database);
    }finally{await close();}
  }
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  run().catch(e=>{console.error('Audit/import failed:',e.name,e.code??'',String(e.message).replace(/mongodb(?:\+srv)?:\/\/[^\s]+/gi,'[redacted URI]'));process.exitCode=1;});
}
