import assert from 'node:assert/strict';
import {readSnapshot,resolveDraft} from './import-development.js';
import {buildPathway} from './development-pathway.js';
const {manifest,rows}=readSnapshot();
const byName=n=>rows.find(p=>p.name===n);
const w=buildPathway(byName('Victor Wembanyama'));
assert(w.milestones.some(m=>m.name==='Nanterre 92'));
assert(w.milestones.some(m=>m.name.includes('ASVEL')));
assert(w.milestones.some(m=>m.name.includes('Metropolitans')));
assert.equal(w.firstNbaSeason,'2023-24');
assert.equal(byName('Stephen Curry').birth_date,'1988-03-14');
assert(buildPathway(byName('Stephen Curry')).milestones.some(m=>m.name.includes('Davidson')));
assert(buildPathway(byName('Jalen Green')).pathwayCategories.includes('G League'));
assert.equal(buildPathway(byName('Kobe Bryant')).firstNbaSeason,'1996-97');
assert(!buildPathway({},{}).hasPreNbaEvidence);
const original={draft_year:'Undrafted',draft_round:'Undrafted',draft_pick:'Undrafted'};
assert.equal(resolveDraft(original,byName('Victor Wembanyama')).conflict,true);
assert(!buildPathway(byName('Victor Wembanyama'),original).milestones.some(m=>m.kind==='draft'));
assert(!buildPathway({first_nba_season_end:2020,team_history:[{team:'Future team',start:'2021',end:'2022'}]}).milestones.some(m=>m.kind==='team'));
for(const p of rows) {
 const path=buildPathway(p);
 assert(Array.isArray(path.milestones));
 assert(path.milestones.every(m=>m.name&&m.source));
 assert(path.milestones.filter(m=>m.kind==='team').every(m=>m.endYear<=Number(p.first_nba_season_end)-1));
}
console.log('All '+manifest.master_rows+' development pathways validated; '+manifest.qualified_rows+' qualifying players.');
if(manifest.cross_source_audit){
  const qualified=rows.filter(p=>p.qualifying);
  for(const p of qualified){
    assert(p.birth_date&&p.birthplace);
    assert(p.verification?.birth_date?.sources?.length);
    assert(p.verification?.birthplace?.sources?.length);
    assert(p.verification?.draft);
    if(p.draft_source_conflict)assert.equal(resolveDraft({},p).conflict,true);
    if(p.draft_status_candidate==='undrafted'&&!p.draft_record&&!p.draft_source_conflict)
      assert.notEqual(resolveDraft({},p).player.draft_status,'undrafted');
  }
  const aj=byName('AJ Green');
  assert.equal(resolveDraft({},aj).player.draft_pick,'Undrafted');
  assert.equal(resolveDraft({draft_pick:12,draft_round:1},aj).conflict,true);
  assert.equal(aj.hometown,'Cedar Falls, Iowa');
  console.log('Source verification and draft conflict safeguards passed.');
}
