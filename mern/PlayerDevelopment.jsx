import React from 'react';
import './development.css';
import {educationDisplay} from './player-display.js';
const statusLabels={cross_checked:'Sources agree',source_consistent:'NBA records agree',single_source:'One source',conflict_review:'Source discrepancy',review_differing_lists:'Different reported lists',candidate_review:'Needs review',unknown:'Unknown'};
const sourceValue=v=>Array.isArray(v)?v.join(', '):String(v??'Unknown');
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
      {m.kind==='team'&&<div className="development-description">{m.countries?.join(', ')||m.reportedLeagues?.join(', ')||'Country unknown'} · {m.gameEvidence?'Reported games played':'Reported membership'}</div>}
    </div>
  </li>;
}
export default function PlayerDevelopment({development:dev,pathway}) {
  const d=dev||{},p=pathway||{},e=p.education||{};
  const education=educationDisplay(e,d);
  const entries=[
    ['Birth date',d.birth_date,'birth_date'],['Birthplace',d.birthplace_detail||d.birthplace,'birthplace'],['Hometown',d.hometown,'hometown'],
    ['Citizenship',d.citizenships],['Country (NBA records)',d.reported_countries],
    ['High school',e.highSchools,'high_school'],[education.collegeLabel,education.collegeValue,education.collegeField,education.additionalProgram?null:education.programSource,education.reportedCollege],
    ...(education.additionalProgram ? [['Pre-NBA club / academy',education.additionalProgram,null,education.programSource]] : []),['Drafted from',!d.draft_conflict&&d.draft_record?.organization],
    ['First NBA season',p.firstNbaSeason]
  ];
  return <section className="development-profile">
    <h3>Background &amp; development</h3>
    <div className="bio-grid">{entries.map(([k,v,f,source,reported])=>{const status=f&&d.verification?.[f]?.status;return <div className="bio-item" key={k}><span>{k}</span><strong>{show(v)}</strong>{source&&<small className="verification-status"><a href={source} target="_blank" rel="noreferrer">Source</a></small>}{reported&&<small className="verification-status">NBA bio listing</small>}{status&&status!=='unknown'&&statusLabels[status]&&<small className={'verification-status '+status}>{statusLabels[status]}</small>}</div>})}</div>
    {!dev&&<p className="note">Development records have not been imported for this player.</p>}
    <div className="development-heading"><h3>Pre-NBA development pathway</h3>{p.pathwayCategories?.length>0&&<div className="development-categories">{p.pathwayCategories.map(c=><span key={c}>{c}</span>)}</div>}</div>
    {(!p.hasPreNbaEvidence)&&<p className="note">Pre-NBA history is not yet documented. An unknown history does not mean the player skipped college or overseas basketball.</p>}
    {p.milestones?.length>0?<ol className="development-timeline">{p.milestones.map((m,i)=><Milestone key={m.kind+'-'+m.name+'-'+i} item={m}/>)}</ol>:<p className="note">No dated milestones available.</p>}
    {d.draft_status_candidate==='undrafted'&&<p className="note">An archived NBA bio uses an undrafted-like code; confirmation is pending. No draft value was guessed.</p>}
    {d.verification&&<details className="development-details"><summary>Source verification &amp; discrepancies</summary><div className="verification-list">{Object.entries(d.verification).map(([k,v])=><div key={k} className="verification-field"><strong>{k.replaceAll('_',' ')} — {statusLabels[v.status]||v.status}</strong>{v.sources?.length>0&&<ul>{v.sources.map((s,i)=><li key={i}>{s.source.startsWith('https://')?<a href={s.source} target="_blank" rel="noreferrer">Primary source</a>:s.source}: {sourceValue(s.value)}</li>)}</ul>}{v.round_pick_agreement&&<p className="note">{v.round_pick_agreement}</p>}{v.preferred_source&&<p className="note">Displayed date follows <a href={v.preferred_source} target="_blank" rel="noreferrer">primary source</a>; discrepancy retained.</p>}</div>)}</div></details>}
    {d.draft_conflict&&<p className="note">Draft-source discrepancy; existing draft information retained for review.</p>}
    {p.undatedTeams?.length>0&&<details className="development-details"><summary>Undated team records</summary><ul>{p.undatedTeams.map((m,i)=><li key={i}>{m.name} — {m.category}; timing unknown</li>)}</ul></details>}
    {d.team_history?.length>0&&<details className="development-details"><summary>All reported team memberships</summary><ul>{d.team_history.map((t,i)=><li key={i}>{t.team}{t.start||t.end?' ('+(t.start?.slice(0,4)||'unknown')+'–'+(t.end?.slice(0,4)||'unknown')+')':''}</li>)}</ul></details>}
    <p className="note">School dates and pre-NBA statistics are not yet collected for all players. Team membership is not proof of game participation. Sources include NBA records, Wikidata, Basketball Reference-derived datasets, ESPN, RealGM and NCAA rosters. Source agreement does not imply independent original reporting.</p>
  </section>;
}
