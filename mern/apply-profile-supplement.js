import { readFile } from 'node:fs/promises';
import { database,close } from './db.js';
const missing=v=>v==null||/^(?:\s*|[-—]+|n\/?a|nan|null|none|unknown)$/i.test(String(v).trim());
const validPosition=v=>/^(?:[GFC]|PG|SG|SF|PF)(?:[-/](?:[GFC]|PG|SG|SF|PF))*$/.test(String(v??'').trim().toUpperCase());
const apply=process.argv.includes('--apply');
const root=new URL('./.nba-analytics/',import.meta.url);

const input=JSON.parse(await readFile(new URL('profile-supplement.json',root),'utf8'));
if(input.teams!==30||input.roster_count<390||input.roster_count>630||!/^\d{4}-\d{2}-\d{2}$/.test(input.roster_as_of))throw Error('Invalid roster supplement.');
const localDate=new Date().toLocaleDateString('en-CA',{year:'numeric',month:'2-digit',day:'2-digit'});
const rosterAge=(Date.parse(localDate)-Date.parse(input.roster_as_of))/86400000;
if(!Number.isFinite(rosterAge)||rosterAge<0||rosterAge>7)throw Error('Roster snapshot is stale or future-dated; collect fresh source data before applying.');
const entries=Object.entries(input.profiles??{}),rostered=entries.filter(([,p])=>p.roster);
const rosterTeams=new Set(rostered.map(([,p])=>p.roster.team_id));
if(rostered.length!==input.roster_count||rosterTeams.size!==30||rostered.some(([id,p])=>!/^\d+$/.test(id)||p.roster.as_of_date!==input.roster_as_of||!p.roster.team_name||!/^\d+$/.test(p.roster.team_id)))throw Error('Roster supplement failed row validation.');
const db=await database();
try{
  if(db.databaseName!=='nba_prediction')throw Error('Expected nba_prediction database.');
  const audit=await db.collection('data_audits').findOne({'database.cleanPlayers':{$gt:0}},{sort:{createdAt:-1}});
  if(!audit)throw Error('No verified clean snapshot found.');
  const snapshotId=audit.snapshotId,col=db.collection('clean_players');
  const players=await col.find({snapshotId}).toArray();
  if(players.length!==audit.database.cleanPlayers)throw Error('Snapshot count mismatch.');
  const fields=['position','height','weight','draft_year','draft_round','draft_pick','current_team','roster_status'];
  const absent=(p,k)=>missing(p[k])&&!(p.draft_status==='undrafted'&&['draft_year','draft_round','draft_pick'].includes(k));
  const count=list=>Object.fromEntries(fields.map(k=>[k,list.filter(p=>absent(p,k)).length]));
  const before=count(players),plans=[],preview=[];
  let rosterMatches=0;
  for(const p of players){
    const s=input.profiles[String(p.nbaId)],set={};
    if(s){
      const evidence=(field,val,source,asOf)=>{set[field]=val;set['profileEvidence.'+field]={source,asOf};};
      if(missing(p.position)){
        if(s.roster&&validPosition(s.roster.position))evidence('position',s.roster.position,'NBA daily roster archive',input.roster_as_of);
        else if(validPosition(s.position?.value))evidence('position',s.position.value,s.position.source,s.position.season);
      }
      if(missing(p.height)){
        const h=Number(s.height_inches?.value);
        if(Number.isInteger(h)&&h>=60&&h<=100)evidence('height',Math.floor(h/12)+'-'+h%12,s.height_inches.source,s.height_inches.season);
      }
      if(missing(p.weight)){
        const w=Number(s.weight?.value);
        if(Number.isFinite(w)&&w>=100&&w<=500)evidence('weight',w,s.weight.source,s.weight.season);
      }
      if(s.roster){
        rosterMatches++;
        const previous=String(p.roster_as_of??p.enrichmentSources?.current_team?.retrievedAt??'').slice(0,10);
        if(!previous||previous<=input.roster_as_of){
          evidence('current_team',s.roster.team_name,'NBA daily roster archive',input.roster_as_of);
          evidence('current_team_id',s.roster.team_id,'NBA daily roster archive',input.roster_as_of);
          evidence('roster_status','active','NBA daily roster archive',input.roster_as_of);
          set.roster_as_of=input.roster_as_of;set.two_way=s.roster.two_way??null;
        }
      }
    }
    if(Object.keys(set).length)plans.push({updateOne:{filter:{_id:p._id,snapshotId},update:{$set:set}}});
    preview.push({...p,...Object.fromEntries(Object.entries(set).filter(([k])=>!k.includes('.')))});
  }
  if(apply)for(let i=0;i<plans.length;i+=200)await col.bulkWrite(plans.slice(i,i+200),{ordered:true});
  const result=apply?await col.find({snapshotId}).toArray():preview;
  if(result.length!==players.length)throw Error('Post-update snapshot count mismatch.');
  const after=count(result),unresolved=result.map(p=>({nbaId:p.nbaId,name:p.name,missing:fields.filter(k=>absent(p,k)),draftStatus:p.draft_status,rosterStatus:p.roster_status})).filter(p=>p.missing.length);
  const report={snapshotId,rosterAsOf:input.roster_as_of,source:input.source,rosterMatches,updatedPlayers:plans.length,before,after,unresolved,createdAt:new Date().toISOString()};
  if(apply)await db.collection('player_enrichment_audits').insertOne(report);
  const {writeFile}=await import('node:fs/promises');
  await writeFile(new URL('profile-supplement-audit.json',root),JSON.stringify(report,null,2)+'\n',{mode:0o600});
  console.table(fields.map(field=>({field,before:before[field],after:after[field],resolved:before[field]-after[field]})));
  console.log('Matched roster players:',rosterMatches,'planned updates:',plans.length,'mode:',apply?'applied':'preview');
  console.log('Players not listed on the roster snapshot are NOT automatically classified as retired or free agents.');
}finally{await close();}
