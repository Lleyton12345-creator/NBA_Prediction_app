import React from 'react';
import './development.css';
const show=v=>Array.isArray(v)?(v.filter(Boolean).join(', ')||'Unknown'):(v||'Unknown');
function range(m) {
  if(m.kind==='nba')return m.season;
  if(m.startYear&&m.endYear&&m.startYear!==m.endYear)return m.startYear+'–'+m.endYear;
  return m.startYear|| (m.endYear?'By '+m.endYear:'Dates unknown');
}
function Milestone({item:m}) {
  return <li className="development-step">
    <span className="development-date">{range(m)}</span>
    <div className="development-step-info">
      <span className="development-category">{m.category}</span>
      <strong>{m.name}</strong>
      {m.kind==='draft'&&<div className="development-description">Round {m.round} · Pick {m.pick}{m.draftedFrom? ' · Drafted from '+m.draftedFrom:''}</div>}
      {m.kind==='team'&&<div className="development-description">{m.countries?.join(', ')||'Country unknown'} · Reported membership</div>}
    </div>
  </li>;
}
export default function PlayerDevelopment({development:dev,pathway}) {
  const d=dev||{},p=pathway||{},e=p.education||{};
  const entries=[
    ['Birth date',d.birth_date],['Birthplace',d.birthplace],['Hometown',d.hometown],
    ['Citizenship',d.citizenships],['Country (NBA records)',d.reported_countries],
    ['High school',e.highSchools],['College',e.colleges],
    ['Reported affiliation',e.reportedAffiliations],['Drafted from',!d.draft_conflict&&d.draft_record?.organization],
    ['First NBA season',p.firstNbaSeason]
  ];
  return <section className="development-profile">
    <h3>Background &amp; development</h3>
    <div className="bio-grid">{entries.map(([k,v])=><div className="bio-item" key={k}><span>{k}</span><strong>{show(v)}</strong></div>)}</div>
    {!dev&&<p className="note">Development records have not been imported for this player.</p>}
    <div className="development-heading"><h3>Pre-NBA development pathway</h3>{p.pathwayCategories?.length>0&&<div className="development-categories">{p.pathwayCategories.map(c=><span key={c}>{c}</span>)}</div>}</div>
    {(!p.hasPreNbaEvidence)&&<p className="note">Pre-NBA history is not yet documented. An unknown history does not mean the player skipped college or overseas basketball.</p>}
    {p.milestones?.length>0?<ol className="development-timeline">{p.milestones.map((m,i)=><Milestone key={m.kind+'-'+m.name+'-'+i} item={m}/>)}</ol>:<p className="note">No dated milestones available.</p>}
    {d.draft_conflict&&<p className="note">Draft-source discrepancy; existing draft information retained for review.</p>}
    {p.undatedTeams?.length>0&&<details className="development-details"><summary>Undated team records</summary><ul>{p.undatedTeams.map((m,i)=><li key={i}>{m.name} — {m.category}; timing unknown</li>)}</ul></details>}
    {d.team_history?.length>0&&<details className="development-details"><summary>All reported team memberships</summary><ul>{d.team_history.map((t,i)=><li key={i}>{t.team}{t.start||t.end?' ('+(t.start?.slice(0,4)||'unknown')+'–'+(t.end?.slice(0,4)||'unknown')+')':''}</li>)}</ul></details>}
    <p className="note">School dates and pre-NBA statistics are not yet collected for all players. Team membership is not proof of game participation. Sources: NBA player records, Wikidata, SportsDataverse draft archive.</p>
  </section>;
}
