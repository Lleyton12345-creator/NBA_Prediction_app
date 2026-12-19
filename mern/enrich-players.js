// Enrich an already-verified clean snapshot with NBA PlayerIndex data.
import { readFile,writeFile,mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const missing=v=>v==null||/^(?:\s*|[-—]+|n\/?a|nan|null|none|unknown)$/i.test(String(v).trim());
const text=v=>missing(v)?null:String(v).trim();
const positive=v=>{const n=Number(v);return !missing(v)&&Number.isFinite(n)&&n>0?n:null;};
const integer=v=>{const n=positive(v);return Number.isInteger(n)?n:null;};
const isUndrafted=v=>/^(undrafted|not drafted)$/i.test(String(v??'').trim());
const normalizePosition=v=>{const s=text(v);if(!s)return null;const t=s.toUpperCase().replace(/GUARD/g,'G').replace(/FORWARD/g,'F').replace(/CENTER/g,'C').replace(/\s+/g,'');return /^(?:[GFC]|PG|SG|SF|PF)(?:[-/](?:[GFC]|PG|SG|SF|PF))*$/.test(t)?t:null;};
const normalizeHeight=v=>{const s=text(v);if(!s)return null;const m=s.match(/^(\d)\s*[-']\s*(\d{1,2})\s*"?$/);return m&&Number(m[1])>=5&&Number(m[1])<=8&&Number(m[2])<=11?m[1]+'-'+m[2]:null;};
const idOf=r=>String(r?.PERSON_ID??'');
const rosterValue=r=>String(r?.ROSTER_STATUS??r?.ROSTERSTATUS??'').toLowerCase().trim();
const validTeam=r=>integer(r?.TEAM_ID)>=1610612737&&integer(r?.TEAM_ID)<=1610612766;
const active=r=>['1','active'].includes(rosterValue(r));
const inactive=r=>['0','inactive'].includes(rosterValue(r));
const teamName=r=>{const c=text(r?.TEAM_CITY),n=text(r?.TEAM_NAME);return n?(c&&!n.toLowerCase().startsWith(c.toLowerCase())?c+' '+n:n):null;};
const sourceUrl='https://stats.nba.com/stats/';
const checkedFields=['position','height','weight','draft_year','draft_round','draft_pick','current_team','roster_status'];
const delay=ms=>new Promise(r=>setTimeout(r,ms));

export function decodeRows(payload,name){
  if(Array.isArray(payload)&&payload.every(r=>r&&typeof r==='object'&&!Array.isArray(r)))return payload;
  const sets=payload?.resultSets??payload?.resultSet;
  const set=(Array.isArray(sets)?sets:[sets]).find(x=>x?.name===name);
  if(!set||!Array.isArray(set.headers)||!Array.isArray(set.rowSet)||!set.headers.includes('PERSON_ID'))throw Error('Invalid NBA response: '+name);
  if(set.rowSet.some(row=>!Array.isArray(row)||row.length!==set.headers.length))throw Error('Invalid NBA row shape: '+name);
  return set.rowSet.map(row=>Object.fromEntries(set.headers.map((k,i)=>[k,row[i]])));
}
export function byPlayerId(rows){
  const map=new Map(),conflicts=new Set();
  for(const row of rows){
    const id=idOf(row);if(!/^\d+$/.test(id)||Number(id)<1||conflicts.has(id))continue;
    if(map.has(id)&&JSON.stringify(map.get(id))!==JSON.stringify(row)){map.delete(id);conflicts.add(id);}
    else map.set(id,row);
  }
  return {map,conflicts:[...conflicts]};
}
function draftFrom(r){
  if(!r)return null;
  const round=integer(r.DRAFT_ROUND),pick=integer(r.DRAFT_NUMBER);
  const undrafted=[r.DRAFT_YEAR,r.DRAFT_ROUND,r.DRAFT_NUMBER].some(isUndrafted);
  if(undrafted&&(round||pick))return null;
  if(undrafted)return {draft_status:'undrafted',draft_round:'Undrafted',draft_pick:'Undrafted',draft_year:'Undrafted',...(integer(r.DRAFT_YEAR)?{draft_eligibility_year:integer(r.DRAFT_YEAR)}:{})};
  if(round&&pick)return {draft_status:'drafted',draft_round:round,draft_pick:pick,...(integer(r.DRAFT_YEAR)?{draft_year:integer(r.DRAFT_YEAR)}:{})};
  return null;
}
function missingField(p,f){
  return missing(p[f])&&!(p.draft_status==='undrafted'&&['draft_year','draft_round','draft_pick'].includes(f));
}
export function planPlayer(p,h,c,d){
  const rows=[d,c,h].filter(r=>r&&idOf(r)===String(p.nbaId));
  const fields={},source={},conflicts=[];
  const src=r=>r===d?'CommonPlayerInfo':r===c?'PlayerIndex current':'PlayerIndex historical';
  const set=(k,v,r)=>{fields[k]=v;source[k]=src(r);};
  for(const [field,header,normal] of [['position','POSITION',normalizePosition],['height','HEIGHT',normalizeHeight],['weight','WEIGHT',v=>{const n=positive(v);return n>=100&&n<=500?n:null;}]]){
    for(const r of rows){const v=normal(r[header]);if(v==null)continue;if(missingField(p,field))set(field,v,r);break;}
  }
  const candidates=rows.map(r=>({r,value:draftFrom(r)})).filter(x=>x.value);
  const pairs=new Set(candidates.map(({value:v})=>[v.draft_status,v.draft_round,v.draft_pick].join('|')));
  const existing=p.draft_status;
  const existingPair=existing==='drafted'&&integer(p.draft_round)&&integer(p.draft_pick)?['drafted',integer(p.draft_round),integer(p.draft_pick)].join('|'):existing==='undrafted'?'undrafted|Undrafted|Undrafted':null;
  if(pairs.size>1||(existingPair&&pairs.size&&![...pairs].includes(existingPair)))conflicts.push({field:'draft',reason:'source disagreements; existing record preserved'});
  else if(candidates.length){
    const {r,value}=candidates[0];
    if(value.draft_status==='undrafted'&&!value.draft_eligibility_year&&integer(p.draft_year)&&!p.draft_eligibility_year)value.draft_eligibility_year=integer(p.draft_year);
    for(const [k,v] of Object.entries(value)){
      if(value.draft_status==='undrafted'&&['draft_year','draft_round','draft_pick'].includes(k))set(k,v,r);
      else if(k==='draft_status'&&['unknown','conflicting',null,undefined].includes(existing))set(k,v,r);
      else if(missingField(p,k)||existing==='conflicting')set(k,v,r);
    }
  }
  if(missingField(p,'draft_year')&&!fields.draft_year&&pairs.size<=1){
    const years=rows.map(r=>integer(r.DRAFT_YEAR)).filter(y=>y&&y>=1947&&y<=new Date().getFullYear());
    if(new Set(years).size===1){const r=rows.find(r=>integer(r.DRAFT_YEAR)===years[0]);set('draft_year',years[0],r);}
  }
  // Historical team association is not evidence of current employment.
  const currentRows=[d,c].filter(r=>r&&idOf(r)===String(p.nbaId));
  const assigned=currentRows.filter(r=>active(r)&&validTeam(r)&&teamName(r));
  const teamIds=new Set(assigned.map(r=>String(r.TEAM_ID)));
  if(teamIds.size>1)conflicts.push({field:'roster',reason:'current sources list different team IDs'});
  else if(assigned.length&&currentRows.every(r=>!inactive(r))){
    const r=assigned[0];set('current_team',teamName(r),r);set('current_team_id',String(r.TEAM_ID),r);set('roster_status','active',r);
  }else if(currentRows.length&&currentRows.every(r=>/^(retired)$/i.test(rosterValue(r)))){set('current_team',null,currentRows[0]);set('current_team_id',null,currentRows[0]);set('roster_status','retired',currentRows[0]);}
  else if(currentRows.length&&currentRows.every(r=>/^(fa|free agent)$/i.test(rosterValue(r)))){set('current_team',null,currentRows[0]);set('current_team_id',null,currentRows[0]);set('roster_status','fa',currentRows[0]);}
  else if((h&&idOf(h)===String(p.nbaId)&&inactive(h)&&!currentRows.some(active))||currentRows.some(inactive)&&!currentRows.some(active)){
    const r=currentRows.find(inactive)??h;
    // Inactive does not mean retired or free agent. Do not assert a current team.
    if(!['retired','fa'].includes(p.roster_status)){set('roster_status','inactive',r);set('current_team',null,r);set('current_team_id',null,r);}
  }
  return {fields,source,conflicts};
}

async function getNBA(endpoint,params){
  const u=new URL(endpoint,sourceUrl);u.search=new URLSearchParams(params);
  const res=await fetch(u,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(20000)});
  if(!res.ok)throw Error('NBA source returned HTTP '+res.status);
  return res.json();
}
const indexParams=(season,historical)=>({Active:'',AllStar:'',College:'',Country:'',DraftPick:'',DraftRound:'',DraftYear:'',Height:'',Historical:String(historical),LeagueID:'00',PlayerPosition:'',Season:season,TeamID:'0',Weight:''});
const cacheDir=path.resolve('.nba-profile-cache');
async function index(season,historical,localFile){
  const payload=localFile?JSON.parse(await readFile(localFile,'utf8')):await getNBA('playerindex',indexParams(season,historical));
  const rows=decodeRows(payload,'PlayerIndex');
  if(!rows.length)throw Error('PlayerIndex returned no rows');
  return rows;
}
async function details(id){
  const f=path.join(cacheDir,id+'.json');
  try{const cached=JSON.parse(await readFile(f,'utf8'));if(Date.now()-Date.parse(cached.retrievedAt)<86400000&&idOf(cached.row)===id)return cached.row;}catch{}
  const payload=await getNBA('commonplayerinfo',{LeagueID:'00',PlayerID:id});
  const row=decodeRows(payload,'CommonPlayerInfo').find(x=>idOf(x)===id);
  if(!row)throw Error('No matching player ID from NBA');
  await mkdir(cacheDir,{recursive:true});await writeFile(f,JSON.stringify({retrievedAt:new Date().toISOString(),row}),{mode:0o600});
  return row;
}
const countMissing=players=>Object.fromEntries(checkedFields.map(f=>[f,players.filter(p=>missingField(p,f)).length]));
async function main(){
  const flags=process.argv.slice(2),apply=flags.includes('--apply');
  const option=k=>flags.find(x=>x.startsWith(k+'='))?.slice(k.length+1);
  if(flags.some(x=>x!=='--apply'&&!/^--(?:details|historical-json|current-json|season)=.+$/.test(x)))throw Error('Usage: node enrich-players.js [--apply] [--details=20] [--historical-json=file] [--current-json=file] [--season=2026-27]');
  const limit=Number(option('--details')??0);
  if(!Number.isInteger(limit)||limit<0||limit>30)throw Error('Use a detail limit from 0 to 30.');
  const {database,close}=await import('./db.js');
  try{
    const db=await database();if(db.databaseName!=='nba_prediction')throw Error('Expected nba_prediction database.');
    const audit=await db.collection('data_audits').findOne({'database.cleanPlayers':{$gt:0}},{sort:{createdAt:-1}});
    if(!audit)throw Error('Run and verify clean-data.js --apply first.');
    const snapshotId=audit.snapshotId,players=await db.collection('clean_players').find({snapshotId}).toArray();
    if(players.length!==audit.database.cleanPlayers)throw Error('Clean snapshot count does not match verified audit.');
    const season=option('--season')??audit.currentSeason;if(!/^\d{4}-\d{2}$/.test(season))throw Error('Invalid season');
    const errors=[],empty={map:new Map(),conflicts:[]};
    const load=async(historical,localFile)=>{try{return byPlayerId(await index(season,historical,localFile));}catch(e){errors.push({source:historical?'historical':'current',error:e.message});return empty;}};
    console.log('Fetching historical NBA player index…');
    const historical=await load(1,option('--historical-json'));
    await delay(1000);
    console.log('Fetching current NBA player index…');
    const current=await load(0,option('--current-json'));
    if(!historical.map.size&&!current.map.size){console.log(errors);throw Error('Both NBA sources unavailable; no records changed. Supply JSON exports or try later.');}
    console.log('Matched source IDs:',historical.map.size,current.map.size);
    const before=countMissing(players),plans=[],after=[],unresolved=[],conflicts=[];
    let attempted=0,detailStopped=false,matched=0;
    for(const p of players){
      const id=String(p.nbaId),h=historical.map.get(id),c=current.map.get(id);
      if(h||c)matched++;
      let plan=planPlayer(p,h,c,null);
      const combined={...p,...plan.fields};
      if(limit>attempted&&!detailStopped&&['position','weight','height','draft_round','draft_pick'].some(f=>missingField(combined,f))){
        attempted++;
        try{const d=await details(id);plan=planPlayer(p,h,c,d);await delay(1500);}
        catch(e){errors.push({source:'CommonPlayerInfo',nbaId:id,error:e.message});detailStopped=true;}
      }
      if(Object.keys(plan.fields).length)plans.push({nbaId:id,...plan});
      if(plan.conflicts.length)conflicts.push({nbaId:id,name:p.name,conflicts:plan.conflicts});
      const next={...p,...plan.fields};after.push(next);
      const absent=checkedFields.filter(f=>missingField(next,f));
      if(absent.length)unresolved.push({nbaId:id,name:p.name,missing:absent,rosterStatus:next.roster_status,draftStatus:next.draft_status});
    }
    const retrievedAt=new Date().toISOString();
    const report={snapshotId,season,retrievedAt,mode:apply?'apply':'preview',players:players.length,matched,plannedUpdates:plans.length,before,after:countMissing(after),
      sourceCounts:{historical:historical.map.size,current:current.map.size},sourceDuplicateIds:{historical:historical.conflicts,current:current.conflicts},conflicts,errors,unresolved,
      notes:['Headshot candidate URLs are not verified; no photo claims made. Historical team values are not current rosters. Inactive is not proof of retirement or free agency.','Source retrieval date is stored to avoid future-data leakage. Do not use current roster or bio updates as historical training features without point-in-time evidence.']};
    if(apply){
      const collection=db.collection('clean_players');
      for(let i=0;i<plans.length;i+=200){
        const batch=plans.slice(i,i+200);
        await collection.bulkWrite(batch.map(p=>({updateOne:{filter:{snapshotId,nbaId:p.nbaId},update:{$set:{...p.fields,...Object.fromEntries(Object.entries(p.source).map(([k,v])=>['enrichmentSources.'+k,{source:v,retrievedAt,season}])),enrichedAt:retrievedAt}}}})),{ordered:true});
      }
      const stored=await collection.find({snapshotId}).toArray();
      report.after=countMissing(stored);report.verifiedPlayers=stored.length;
      await db.collection('player_enrichment_audits').insertOne({...report});
    }
    await writeFile('nba-player-enrichment.json',JSON.stringify(report,null,2)+'\n',{mode:0o600});
    console.table(Object.keys(before).map(field=>({field,before:before[field],after:report.after[field],resolved:before[field]-report.after[field]})));
    console.log(apply?'Verified updated snapshot:':'Preview only:',snapshotId,'matched',matched,'planned updates',plans.length);
    console.log('Source errors:',errors.length,'Conflicts:',conflicts.length,'Report: nba-player-enrichment.json');
  }finally{await close();}
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(e=>{console.error('Enrichment stopped:',e.name,e.code??'',String(e.message).replace(/mongodb(?:\+srv)?:\/\/[^\s]+/gi,'[redacted URI]'));process.exitCode=1;});
