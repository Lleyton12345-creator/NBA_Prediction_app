import assert from 'node:assert/strict';
import {readSnapshot} from './import-development.js';
import {buildPathway} from './development-pathway.js';
import {educationDisplay,formatStat,formatSeasonTeam} from './player-display.js';

const {rows}=readSnapshot();
const results=rows.map(p=>({p,result:educationDisplay(buildPathway(p).education,p)}));
const lookup=id=>results.find(x=>x.p.nbaId===id).result;
assert.equal(lookup('2544').collegeValue,'N/A'); // LeBron
assert.equal(lookup('977').collegeValue,'N/A'); // Kobe
assert.equal(lookup('1627748').collegeValue,'N/A'); // Thon
assert.equal(lookup('1641708').collegeValue,'Overtime Elite');
assert.equal(lookup('1641709').collegeValue,'Overtime Elite');
assert.equal(lookup('1629029').collegeValue,'Real Madrid');
assert.equal(lookup('1641705').collegeValue,'Metropolitans 92 (France)');
assert.equal(lookup('203545').collegeValue,'Azovmash Mariupol (Ukraine)');
assert(lookup('203545').programSource.startsWith('https://'));
assert.deepEqual(lookup('1627732').collegeValue,['Louisiana State']);
assert.deepEqual(educationDisplay({highSchools:['Some High School']}).collegeValue,[]);
assert.deepEqual(educationDisplay({}, {first_nba_season_end:2020,team_history:[{team:'Later Club',start:'2021',end:'2022',countries:['France']}]}).collegeValue,[]);
assert.equal(formatStat(9.548387,'pts'),'9.5');
const qualified=results.filter(x=>x.p.qualifying);
console.log('Evaluated',results.length,'profiles;',qualified.length,'qualifying.');
console.log('Unresolved qualifying:',qualified.filter(x=>Array.isArray(x.result.collegeValue)&&!x.result.collegeValue.length).length);

assert.equal(formatSeasonTeam({teamKey:'1610612764',season:'2026-27'}),'Washington Wizards');
assert.equal(formatSeasonTeam({team_id:1610612754,season:'2025-26'}),'Indiana Pacers');
assert.equal(formatSeasonTeam({team_abbr:'LAL',season:'2024-25'}),'Los Angeles Lakers');
assert.equal(formatSeasonTeam({teamKey:'1610612751',season:'2010-11'}),'New Jersey Nets');
assert.equal(formatSeasonTeam({teamKey:'1610612766',season:'2010-11'}),'Charlotte Bobcats');
assert.equal(formatSeasonTeam({team_id:'0',teamKey:'unknown'}),'N/A');
assert.equal(formatSeasonTeam({teamKey:'123456'}),'N/A');
assert.equal(formatSeasonTeam({team_abbr:'TOT',team_count:2,player_last_team_id:1610612745}),'Houston Rockets (last team; combined stats)');
assert.equal(formatSeasonTeam({team_name:'Boston Celtics'}),'Boston Celtics');
assert.equal(formatSeasonTeam({}),'N/A');
const allFranchiseNames=Array.from({length:30},(_,i)=>formatSeasonTeam({teamKey:String(1610612737+i),season:'2026-27'}));
assert.equal(new Set(allFranchiseNames).size,30);
assert(allFranchiseNames.every(name=>name!=='N/A' && !/^[0-9]+$/.test(name)));
console.log('All 30 NBA team IDs resolve to distinct names; missing/combined team tests passed.');
