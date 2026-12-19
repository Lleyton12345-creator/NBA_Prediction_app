import { readFile } from 'node:fs/promises';
import { database,close } from './db.js';
const manifest=JSON.parse(await readFile(new URL('./.nba-analytics/lineup-possession-manifest.json',import.meta.url),'utf8'));
const db=await database();
try{
  if(db.databaseName!=='nba_prediction')throw Error('Expected nba_prediction database.');
  const collection=db.collection('analytics_data_catalog');
  for(const [id,row] of Object.entries(manifest.seasons)){
    if(!row.tables?.possessions?.clean_rows||!row.tables?.lineup_stats?.clean_rows)throw Error('Incomplete season manifest');
    if(!/^(regular|playoffs)-\d{4}$/.test(id))throw Error('Invalid season key');
    await collection.replaceOne({_id:id},{_id:id,source:manifest.source,...row,storage:'local_parquet_on_model_machine'},{upsert:true});
  }
  console.log('Registered analytics seasons:',Object.keys(manifest.seasons).length);
  console.log('Only audit metadata was stored in Atlas; raw and clean Parquet files stay on the model machine.');
}finally{await close();}
