import { database, close } from './db.js';

// Only explicit undrafted records are changed. A missing draft field is not evidence.
const explicit=v=>/^(undrafted|not drafted)$/i.test(String(v??'').trim());
const positiveInt=v=>Number.isInteger(Number(v))&&Number(v)>0;
const draftFields=['draft_year','draft_round','draft_pick'];
const db=await database();
try{
  if(db.databaseName!=='nba_prediction')throw Error('Expected nba_prediction database.');
  const apply=process.argv.includes('--apply');
  const report=[];
  for(const name of ['players','clean_players']){
    const col=db.collection(name);
    const candidates=await col.find({$or:[{draft_status:/^(undrafted|not drafted)$/i},...draftFields.map(f=>({[f]:/^(undrafted|not drafted)$/i}))]},{projection:{nbaId:1,name:1,draft_status:1,draft_year:1,draft_round:1,draft_pick:1,draft_eligibility_year:1}}).toArray();
    const operations=[];let conflicts=0;
    for(const p of candidates){
      if(['conflicting','drafted'].includes(String(p.draft_status??'').toLowerCase())||positiveInt(p.draft_round)||positiveInt(p.draft_pick)){conflicts++;continue;}
      if(![p.draft_status,...draftFields.map(f=>p[f])].some(explicit))continue;
      const set={draft_status:'undrafted',draft_year:'Undrafted',draft_round:'Undrafted',draft_pick:'Undrafted'};
      if(!p.draft_eligibility_year&&positiveInt(p.draft_year))set.draft_eligibility_year=Number(p.draft_year);
      operations.push({updateOne:{filter:{_id:p._id},update:{$set:set}}});
    }
    let modified=0;
    if(apply&&operations.length){
      const result=await col.bulkWrite(operations,{ordered:true});modified=result.modifiedCount;
    }
    report.push({collection:name,confirmed:operations.length,skippedConflicts:conflicts,modified});
  }
  console.table(report);console.log(apply?'Undrafted normalization complete.':'Preview only; pass --apply to update.');
}finally{await close();}
