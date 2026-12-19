// A common profile schema. No education attendance, draft status or pre-NBA
// participation is inferred from missing records.
const list = v => Array.isArray(v) ? [...new Set(v.filter(x=>typeof x==='string'&&x.trim()))] : [];
const year = v => {const m=String(v??'').match(/^([12]\d{3})(?:-|$)/);return m?Number(m[1]):null};
const season = end => end ? `${end-1}-${String(end).slice(-2)}` : null;
const normalize = v => String(v??'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const isNba = t=>list(t.leagues).some(l=>/^(national basketball association|nba)$/i.test(l));
const isNational = t=>/national (?:basketball )?team|national men's basketball|olympic team|national under-?\d+|national basketball squad/i.test(t.team);
function teamType(t) {
  const info=[t.team,...list(t.leagues)].join(' ');
  if(/g[ -]?league|d[ -]?league|development league/i.test(info))return 'G League';
  if(/\bncaa\b|\bnaia\b|\bnjcaa\b|college|university/i.test(info))return 'College team';
  if(list(t.countries).some(c=>!['unitedstates','unitedstatesofamerica','usa','canada'].includes(normalize(c))))return 'International team';
  return 'Team';
}
function draftType(d) {
  if(d?.organization_type==='College/University')return 'College';
  if(d?.organization_type==='High School')return 'High school';
  if(/g[ -]?league|d[ -]?league/i.test(d?.organization||''))return 'G League';
  if(d?.organization_type==='Other Team/Club')return 'Club / team';
  return 'Unknown';
}
export function buildPathway(dev={}, player={}) {
  dev=dev||{};
  const debutEnd=year(dev.first_nba_season_end)||year(player.first_season);
  const debutYear=debutEnd?debutEnd-1:null;
  const explicitUndrafted=[player.draft_status,player.draft_year,player.draft_round,player.draft_pick].some(v=>/^(undrafted|not drafted)$/i.test(String(v??'')));
  const d=dev.draft_conflict||explicitUndrafted?null:dev.draft_record;
  const reportedCollege=list(dev.college_history);
  const highSchool=list(dev.high_school_history);
  const affiliations=list(dev.reported_affiliations);
  // Only dated membership ending by NBA entry is placed on the timeline.
  const teams=(dev.team_history||[]).filter(t=>t.team&&!isNba(t)&&!isNational(t));
  const dated=teams.filter(t=>{
    const s=year(t.start),e=year(t.end);
    return debutYear!=null&&e!=null&&e<=debutYear&&(s==null||s<=e);
  }).map(t=>({
    kind:'team',category:teamType(t),name:t.team,startYear:year(t.start),endYear:year(t.end),
    countries:list(t.countries),reportedLeagues:list(t.leagues),
    source:'Wikidata',evidence:'reported_membership',stats:null
  }));
  for(const t of dev.verified_pre_nba_team_seasons||[]){
    if (!t.team || !debutYear || !t.endYear || t.endYear>debutYear || t.startYear>t.endYear)continue;
    const existing=dated.find(m=>normalize(m.name)===normalize(t.team)&&(m.startYear??m.endYear)<=t.endYear&&m.endYear>=t.startYear);
    if(existing){
      existing.gameEvidence=true;
      existing.gameEvidenceSource=t.source;
      existing.reportedLeagues=[...new Set([...existing.reportedLeagues,t.league].filter(Boolean))];
    }else dated.push({kind:'team',category:'Non-NBA league',name:t.team,startYear:t.startYear,endYear:t.endYear,countries:[],reportedLeagues:[t.league].filter(Boolean),source:t.source,evidence:'reported_game_participation',gameEvidence:true,stats:null});
  }
  const dedup=[...new Map(dated.map(t=>[[normalize(t.name),t.startYear,t.endYear].join('|'),t])).values()];
  dedup.sort((a,b)=>(a.startYear??a.endYear)-(b.startYear??b.endYear)||a.endYear-b.endYear||a.name.localeCompare(b.name));
  const milestones=[...dedup];
  const draftConflict=Boolean(dev.draft_conflict);
  const undrafted=explicitUndrafted;
  if(d&&!undrafted&&year(d.year)!=null)milestones.push({kind:'draft',category:'NBA draft',name:d.team||'NBA draft',startYear:year(d.year),endYear:year(d.year),draftYear:year(d.year),round:d.round,pick:d.pick,draftedFrom:d.organization||null,organizationCategory:draftType(d),source:d.source||'Draft archive',evidence:'draft_archive',stats:null});
  else if(!draftConflict&&!undrafted&&year(player.draft_year)!=null&&Number(player.draft_pick)>0&&Number(player.draft_round)>0)milestones.push({kind:'draft',category:'NBA draft',name:'NBA draft',startYear:year(player.draft_year),endYear:year(player.draft_year),draftYear:year(player.draft_year),round:Number(player.draft_round),pick:Number(player.draft_pick),source:'Existing player record',evidence:'existing_record',stats:null});
  if(debutEnd)milestones.push({kind:'nba',category:'NBA',name:'NBA career begins',startYear:debutYear,endYear:debutYear,season:season(debutEnd),source:'Player master record',evidence:'first_nba_season',stats:null});
  const pathwayCategories=[...new Set([...dedup.map(t=>t.category),...(reportedCollege.length?['College']:[]),...(highSchool.length?['High school']:[]),...(d?.organization? [draftType(d)]:[])])].filter(c=>c!=='Unknown');
  return {
    version:1,
    firstNbaSeason:season(debutEnd),
    pathwayCategories,
    milestones,
    education:{highSchools:highSchool,colleges:reportedCollege,reportedAffiliations:affiliations,chronology:'dates_not_available'},
    undatedTeams:teams.filter(t=>!year(t.start)&&!year(t.end)).map(t=>({name:t.team,category:teamType(t),source:'Wikidata'})),
    preNbaStatsStatus:'not_collected',
    hasPreNbaEvidence:Boolean(dedup.length||reportedCollege.length||highSchool.length||affiliations.length||d?.organization),
    notes:['Team dates are reported membership years, not verified game participation.','Undated school affiliations are not assigned invented dates or order.','Reported leagues may reflect present-day team affiliations, not the historical league.']
  };
}
