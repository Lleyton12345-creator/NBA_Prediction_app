// Presentation only: preserve full precision and original units in MongoDB.
const percentages = new Set(['fg_pct', 'fg3_pct', 'ft_pct', 'ts_pct', 'efg_pct', 'usg_pct']);

export function formatStat(value, key) {
  if (value == null || (typeof value !== 'number' && typeof value !== 'string') || String(value).trim() === '') return 'Unknown';
  const n = Number(value);
  if (!Number.isFinite(n)) return typeof value === 'string' ? value : 'Unknown';
  if (key === 'gp') return String(n);
  // Source percentage fields are fractions (e.g. 0.465 = 46.5%).
  const scaled = percentages.has(key) ? n * 100 : n;
  const rounded = scaled.toFixed(1);
  return (rounded === '-0.0' ? '0.0' : rounded) + (percentages.has(key) ? '%' : '');
}

const isKnown = value => typeof value === 'string' && value.trim() && !/^(unknown|n\/?a|none|null|[-—]+)$/i.test(value.trim());
const isOvertimeElite = value => typeof value === 'string' && /\bovertime\s+elite\b/i.test(value);
const isIgnite = value => typeof value === 'string' && /\bignite\b/i.test(value) && /g[ -]?league|^ignite/i.test(value);
const clean = value => String(value || '').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/\([^)]*\)/g,'').replace(/[^a-z0-9]/g,'');
const sameOrganization = (a,b) => {
  const x=clean(a),y=clean(b);
  return x.length>=4 && y.length>=4 && (x===y || x.includes(y) || y.includes(x));
};
const year = value => Number(String(value ?? '').match(/^[12]\d{3}/)?.[0]) || null;
const domestic = value => /^(united states(?: of america)?|usa|us|canada)$/i.test(value);
const programName = value => isOvertimeElite(value) ? 'Overtime Elite' : isIgnite(value) ? 'NBA G League Ignite' : value;
const notCollege = value => isOvertimeElite(value) || isIgnite(value);
// Explicitly checked international club records where the imported history
// was incomplete or the NBA's affiliation field did not give the last club.
const checkedClubs = {
  '101212':['Trouville (Uruguay)','https://www.emol.com/noticias/deportes/2005/09/12/195180/nba-hawks-confirman-fichaje-de-uruguayo-que-jugo-en-chile.html'],
  '1626245':['Flamengo (Brazil)','https://www.nba.com/bulls/news/bulls-sign-cristiano-felicio'],
  '1627851':['Unicaja Málaga (Spain)','https://www.nba.com/knicks/knicks-sign-mindaugas-kuzminskas'],
  '1628464':['Brose Bamberg (Germany)','https://www.euroleaguebasketball.com/en/news/daniel-theis-returns-to-the-euroleague-with-as-monaco'],
  '1628467':['Bayern Munich (Germany)','https://www.nba.com/mavs/mavs-re-sign-forward-maxi-kleber'],
  '1629741':['Fenerbahçe (Türkiye)','https://www.nba.com/news/grizzlies-sign-marko-guduric-multi-year-contract'],
  '203545':['Azovmash Mariupol (Ukraine)','https://admin.euroleague.net/news/i/67k8dwl7qtme3uhl/panathinaikos-tabs-big-man-raduljica'],
  '204014':['CAI Zaragoza (Spain)','https://www.nba.com/pacers/news/pacers-announce-three-player-signings'],
};
// Recognizable college names already listed in the NBA bio affiliation data.
// These are displayed as reported, not as independently verified college records.
const reportedCollegeNames = new Set(['clemson','washington state','morehead state','bradley','maryland','gonzaga','alabama','houston','michigan state','vanderbilt','auburn','utah','arizona','miami','creighton','mississippi']);

const directSchool = (affiliations, schools, development, entryYear) => {
  // The NBA-listed pre-entry institution matches a documented high school;
  // a high school record by itself does not establish a direct-to-NBA path.
  const birthYear=year(development.birth_date);
  return entryYear && birthYear && entryYear-birthYear<=20 && entryYear-birthYear>=16 &&
    affiliations.some(a=>schools.some(s=>sameOrganization(a,s)));
};

export function educationDisplay(education = {}, development = {}) {
  const colleges=(education.colleges || []).filter(isKnown);
  const schools=(education.highSchools || []).filter(isKnown);
  const affiliations=(education.reportedAffiliations || []).filter(isKnown);
  const teams=development.team_history || [];
  const draft=development.draft_conflict ? null : development.draft_record;
  const draftOrganization=isKnown(draft?.organization) ? draft.organization : null;
  const entryYear=year(development.first_nba_season_end) ? year(development.first_nba_season_end)-1 : year(draft?.year);
  const internationalTeams=teams.filter(t=>isKnown(t.team) &&
    (t.countries||[]).some(c=>!domestic(c)) &&
    !(t.leagues||[]).some(l=>/^(nba|national basketball association)$/i.test(l)) &&
    !/national (?:basketball )?team|national men's basketball|olympic team|national under-?\d+|national basketball squad/i.test(t.team));
  // Only use dated pre-entry memberships; an undated club requires the NBA
  // reported affiliation as corroboration and is still a reported program.
  const dated=internationalTeams.filter(t=>entryYear && year(t.start) &&
    year(t.start)<=entryYear && (!year(t.end)||year(t.end)<=entryYear))
    .sort((a,b)=>(year(b.end)||entryYear)-(year(a.end)||entryYear) || year(b.start)-year(a.start));
  const latest=dated[0];
  const matchesLatest=latest && affiliations.find(a=>sameOrganization(a,latest.team));
  const matchedAffiliation=affiliations.find(a=>internationalTeams.some(t=>sameOrganization(a,t.team)&&!year(t.start)&&!year(t.end)));
  const knownProgram=[...colleges,...affiliations,draftOrganization,...teams.flatMap(t=>[t.team,...(t.leagues||[])])].find(notCollege);
  const actualColleges=colleges.filter(v=>!notCollege(v));
  if (draft?.organization_type==='College/University' && draftOrganization &&
      !actualColleges.some(v=>sameOrganization(v,draftOrganization))) actualColleges.push(draftOrganization);
  const checkedClub=checkedClubs[String(development.nbaId)];
  let program = checkedClub?.[0] || (knownProgram ? programName(knownProgram) : null);
  if (!program && draft?.organization_type!=='High School') {
    // Prefer a corroborated near-entry team over a draft-listed organization
    // when they differ (for example, a club a prospect signed with but did not play for).
    if (matchesLatest) program=matchesLatest;
    else if (draft?.organization_type==='Other Team/Club' && draftOrganization) program=programName(draftOrganization);
    else if (latest) program=latest.team;
    else if (matchedAffiliation) program=matchedAffiliation;
  }
  const highSchoolDirect=!actualColleges.length && !program && !development.draft_conflict &&
    (draft?.organization_type==='High School' || directSchool(affiliations,schools,development,entryYear));
  if(actualColleges.length) return {
    collegeLabel:'College',collegeValue:actualColleges,collegeField:'college',
    additionalProgram:program,programSource:checkedClub?.[1]
  };
  if(program) return {collegeLabel:'College / pre-NBA program',collegeValue:program,collegeField:null,additionalProgram:null,programSource:checkedClub?.[1]};
  const reportedCollege=!highSchoolDirect && affiliations.find(a=>reportedCollegeNames.has(a.trim().toLowerCase()));
  if(reportedCollege) return {collegeLabel:'College',collegeValue:reportedCollege,collegeField:null,additionalProgram:null,reportedCollege:true};
  return {collegeLabel:'College',collegeValue:highSchoolDirect?'N/A':[],collegeField:highSchoolDirect?null:'college',additionalProgram:null};
}

// The source dataset's 30 NBA franchise IDs (same ordering as clean-data.js).
const nbaFranchises = [
  ['ATL','Atlanta Hawks'],['BOS','Boston Celtics'],['CLE','Cleveland Cavaliers'],
  ['NOP','New Orleans Pelicans'],['CHI','Chicago Bulls'],['DAL','Dallas Mavericks'],
  ['DEN','Denver Nuggets'],['GSW','Golden State Warriors'],['HOU','Houston Rockets'],
  ['LAC','Los Angeles Clippers'],['LAL','Los Angeles Lakers'],['MIA','Miami Heat'],
  ['MIL','Milwaukee Bucks'],['MIN','Minnesota Timberwolves'],['BKN','Brooklyn Nets'],
  ['NYK','New York Knicks'],['ORL','Orlando Magic'],['IND','Indiana Pacers'],
  ['PHI','Philadelphia 76ers'],['PHX','Phoenix Suns'],['POR','Portland Trail Blazers'],
  ['SAC','Sacramento Kings'],['SAS','San Antonio Spurs'],['OKC','Oklahoma City Thunder'],
  ['TOR','Toronto Raptors'],['UTA','Utah Jazz'],['MEM','Memphis Grizzlies'],
  ['WAS','Washington Wizards'],['DET','Detroit Pistons'],['CHA','Charlotte Hornets']
];
const teamAbbrAliases={BRK:'BKN',NJN:'BKN',NOH:'NOP',NOK:'NOP',CHO:'CHA',CHH:'CHA',SEA:'OKC',VAN:'MEM',PHO:'PHX',GS:'GSW',SA:'SAS',UTAH:'UTA',NY:'NYK',NO:'NOP',WSH:'WAS','L.A.C.':'LAC'};

function resolveTeam(value, season) {
  if(value==null) return null;
  const raw=String(value).trim(), upper=raw.toUpperCase();
  const alias=teamAbbrAliases[upper] || upper;
  let index=/^\d+$/.test(raw) ? Number(raw)-1610612737 :
    nbaFranchises.findIndex(([abbr,name])=>abbr===alias||name.toUpperCase()===upper);
  // Preserve explicit historical names and common source aliases.
  const historical={'NEW JERSEY NETS':'New Jersey Nets','SEATTLE SUPERSONICS':'Seattle SuperSonics',
    'NEW ORLEANS HORNETS':'New Orleans Hornets','NEW ORLEANS/OKLAHOMA CITY HORNETS':'New Orleans/Oklahoma City Hornets',
    'CHARLOTTE BOBCATS':'Charlotte Bobcats','VANCOUVER GRIZZLIES':'Vancouver Grizzlies','LA CLIPPERS':'Los Angeles Clippers'};
  if(historical[upper]) return historical[upper];
  if(!nbaFranchises[index]) return null;
  const start=Number(String(season??'').match(/^\d{4}/)?.[0]);
  if(index===14 && start<2012) return 'New Jersey Nets';
  if(index===3 && start<2013) return start===2005||start===2006?'New Orleans/Oklahoma City Hornets':'New Orleans Hornets';
  if(index===29 && start>=2004 && start<2014) return 'Charlotte Bobcats';
  if(index===23 && start<2008) return 'Seattle SuperSonics';
  if(index===26 && start<2001) return 'Vancouver Grizzlies';
  return nbaFranchises[index][1];
}

export function formatSeasonTeam(row = {}) {
  const resolve=value=>resolveTeam(value,row.season);
  // For combined multi-team totals, the source records the last team separately.
  // Do not attribute the whole combined season to that one franchise.
  const combined=Number(row.team_count)>1;
  const last=resolve(row.player_last_team_id);
  const team=[row.team_id,row.teamKey,row.team_name,row.team_abbreviation,row.team_abbr].map(resolve).find(Boolean);
  if(combined) return last ? last+' (last team; combined stats)' : team ? team+' (combined stats)' : 'N/A';
  return team || last || 'N/A';
}
