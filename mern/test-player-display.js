import assert from 'node:assert/strict';
import {readSnapshot} from './import-development.js';
import {buildPathway} from './development-pathway.js';
import {educationDisplay,formatStat} from './player-display.js';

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
