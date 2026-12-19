import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {buildPathway} from './development-pathway.js';

export function readSnapshot() {
  const root = new URL('./dev-profile-snapshot/', import.meta.url);
  const manifest = JSON.parse(readFileSync(new URL('manifest.json', root), 'utf8'));
  const shards = manifest.shards.map(f => readFileSync(new URL(f, root), 'utf8'));
  const id = createHash('sha256').update(shards.join('')).digest('hex').slice(0,20);
  if (id !== manifest.snapshot_id) throw Error('Profile snapshot checksum mismatch');
  const rows = shards.flatMap(s => JSON.parse(gunzipSync(Buffer.from(s.trim(), 'base64'))));
  if (rows.length !== manifest.master_rows || new Set(rows.map(p=>p.nbaId)).size !== rows.length ||
      rows.some(p=>!/^\d+$/.test(p.nbaId)||(p.qualifying&&!p.name)) ||
      rows.filter(p=>p.qualifying).length !== manifest.qualified_rows) throw Error('Profile snapshot identity validation failed');
  return {manifest, rows};
}

const fields = ['draft_year','draft_round','draft_pick'];
const positiveInt = v => /^\d+$/.test(String(v??'')) && Number(v)>0;
const undrafted = v => /^(undrafted|not drafted)$/i.test(String(v??'').trim());
const unknown = v => v==null || /^(|---|--|-|unknown|n\/a|na|null|none)$/i.test(String(v).trim());
export function resolveDraft(player, development) {
  if(development?.draft_source_conflict||development?.verification?.draft?.status==='conflict_review')return {player,conflict:true};
  const draft=development?.draft_record;
  if(!draft&&development?.draft_status_evidence==='undrafted'){
    if(String(player.draft_status??'').toLowerCase()==='conflicting'||String(player.draft_status??'').toLowerCase()==='drafted'||positiveInt(player.draft_round)||positiveInt(player.draft_pick))return {player,conflict:true};
    return {player:{...player,draft_status:'undrafted',draft_year:'Undrafted',draft_round:'Undrafted',draft_pick:'Undrafted'},conflict:false};
  }
  if (!draft || ![draft.year,draft.round,draft.pick].every(positiveInt)) return {player, conflict:false};
  const values=[draft.year,draft.round,draft.pick];
  if ([player.draft_status,...fields.map(f=>player[f])].some(undrafted) ||
      String(player.draft_status??'').toLowerCase()==='conflicting' ||
      fields.some((f,i)=>!unknown(player[f])&&(!positiveInt(player[f])||Number(player[f])!==Number(values[i])))) {
    return {player,conflict:true};
  }
  const result={...player,draft_status:'drafted'};
  fields.forEach((f,i)=>{if(unknown(result[f]))result[f]=values[i]});
  return {player:result,conflict:false};
}

async function main() {
  const {manifest,rows}=readSnapshot();
  console.log('Validated snapshot:',manifest.snapshot_id);
  console.table(manifest.qualified);
  if(manifest.cross_source_audit)console.table(manifest.cross_source_audit.qualified_verification);
  const pathways=rows.map(p=>({...p,development_pathway:buildPathway(p)}));
  console.log('Qualifying players with pre-NBA evidence:',pathways.filter(p=>p.qualifying&&p.development_pathway.hasPreNbaEvidence).length);
  if (!process.argv.includes('--apply')) {console.log('Dry run only. Use --apply to import.');return}
  const {database,close}=await import('./db.js');
  try {
    const db=await database();
    if(db.databaseName !== 'nba_prediction') throw Error('Unexpected database name; refusing to write: '+db.databaseName);
    const projection={nbaId:1,draft_status:1,draft_year:1,draft_round:1,draft_pick:1,first_season:1,_id:0};
    const sourcePlayers=await db.collection('players').find({}, {projection}).toArray();
    const existing=new Map(sourcePlayers.map(p=>[String(p.nbaId),p]));
    const latest=await db.collection('data_audits').findOne({'database.cleanPlayers':{$gt:0}},{sort:{createdAt:-1},projection:{snapshotId:1}});
    if(latest) {
      const clean=await db.collection('clean_players').find({snapshotId:latest.snapshotId},{projection}).toArray();
      for(const c of clean) {
        const p=existing.get(String(c.nbaId));
        if(p)for(const k of fields.concat('draft_status'))if(!unknown(c[k])&&c[k]!=='conflicting')p[k]=c[k];
        if(p&&c.draft_status==='conflicting')p.draft_status='conflicting';
      }
    }
    const known=new Set(existing.keys());
    const missing=rows.filter(p=>!known.has(p.nbaId));
    if(missing.length)throw Error('Database master does not contain '+missing.length+' snapshot player IDs. Seed the matching NBA database before import.');
    const col=db.collection('player_development');
    for(const p of pathways) {
      const resolved=resolveDraft(existing.get(p.nbaId)||{},p);
      p.draft_conflict=resolved.conflict;
      p.development_pathway=buildPathway(p,resolved.player);
    }
    await col.createIndex({snapshotId:1,nbaId:1},{unique:true});
    for(let i=0;i<rows.length;i+=250){
      await col.bulkWrite(pathways.slice(i,i+250).map(p=>({replaceOne:{filter:{snapshotId:manifest.snapshot_id,nbaId:p.nbaId},replacement:{...p,snapshotId:manifest.snapshot_id},upsert:true}})),{ordered:true});
    }
    const count=await col.countDocuments({snapshotId:manifest.snapshot_id});
    const eligible=await col.countDocuments({snapshotId:manifest.snapshot_id,qualifying:true});
    if(count!==manifest.master_rows||eligible!==manifest.qualified_rows)throw Error('Database count verification failed');
    await db.collection('development_imports').updateOne({_id:'active'},{$set:{snapshotId:manifest.snapshot_id,manifest,verifiedAt:new Date(),count,eligible}},{upsert:true});
    console.log('Verified database:',db.databaseName,'; profiles:',count,'; qualifying:',eligible);
    console.log('Development snapshot is active. Existing players and season records were not modified.');
  } finally {await close()}
}

if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1])main().catch(e=>{console.error(e.message);process.exitCode=1});
