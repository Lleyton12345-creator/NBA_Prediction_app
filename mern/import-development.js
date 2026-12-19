import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';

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
  const draft=development?.draft_record;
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
  if (!process.argv.includes('--apply')) {console.log('Dry run only. Use --apply to import.');return}
  const {database,close}=await import('./db.js');
  try {
    const db=await database();
    if(db.databaseName !== 'nba_prediction') throw Error('Unexpected database name; refusing to write: '+db.databaseName);
    const known=new Set((await db.collection('players').distinct('nbaId')).map(String));
    const missing=rows.filter(p=>!known.has(p.nbaId));
    if(missing.length)throw Error('Database master does not contain '+missing.length+' snapshot player IDs. Seed the matching NBA database before import.');
    const col=db.collection('player_development');
    await col.createIndex({snapshotId:1,nbaId:1},{unique:true});
    for(let i=0;i<rows.length;i+=250){
      await col.bulkWrite(rows.slice(i,i+250).map(p=>({replaceOne:{filter:{snapshotId:manifest.snapshot_id,nbaId:p.nbaId},replacement:{...p,snapshotId:manifest.snapshot_id},upsert:true}})),{ordered:true});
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
