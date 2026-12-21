import React, {useState, useEffect} from 'react';
import {createRoot} from 'react-dom/client';
import '../app.css';
import PlayerDevelopment from './PlayerDevelopment.jsx';
import {formatStat} from './player-display.js';
import './scouting.css';

const api = async (url, signal) => {
  const r = await fetch('/api' + url, {signal});
  if (!r.ok) throw Error('API error ' + r.status);
  return r.json();
};
const val = (r, ...keys) => keys.map(k => r?.[k]).find(v => v != null && v !== '') ?? 'Unknown';
const groups = {
  Traditional: [['gp','GP'],['pts','PTS'],['reb','REB'],['ast','AST'],['stl','STL'],['blk','BLK'],['plus_minus','+/-']],
  Shooting: [['fg_pct','FG%'],['fg3_pct','3P%'],['ft_pct','FT%'],['ts_pct','TS%'],['efg_pct','eFG%']],
  Advanced: [['per','PER'],['usg_pct','USG%'],['off_rating','ORtg'],['def_rating','DRtg'],['bpm','BPM'],['ws','WS']]
};

function PlayerPhoto({id, name}) {
  const [failed, setFailed] = useState(false);
  const initials = name.split(/\s+/).slice(0,2).map(s=>s[0]).join('');
  return failed
    ? <div className="photo-fallback" aria-label={name}>{initials}</div>
    : <img className="headshot" alt={name} src={'https://cdn.nba.com/headshots/nba/latest/260x190/'+id+'.png'} onError={()=>setFailed(true)}/>;
}

function App() {
  const [seasons,S]=useState([]), [season,Y]=useState(''), [q,Q]=useState(''),
    [list,L]=useState([]), [id,I]=useState(''), [detail,D]=useState(null),
    [error,E]=useState(''), [tab,T]=useState('Traditional'), [listLoading, setListLoading]=useState(true),
    [detailLoading,setDetailLoading]=useState(false);
  useEffect(()=>{
    api('/seasons').then(a=>{S(a);Y(a[0]||'');if(!a.length)setListLoading(false)})
      .catch(e=>{E(e.message);setListLoading(false)});
  },[]);
  useEffect(()=>{
    if(!season)return;
    const c=new AbortController();
    setListLoading(true);
    api('/players?season='+encodeURIComponent(season)+'&q='+encodeURIComponent(q),c.signal)
      .then(L).catch(e=>{if(e.name!=='AbortError')E(e.message)})
      .finally(()=>{if(!c.signal.aborted)setListLoading(false)});
    return()=>c.abort();
  },[season,q]);
  useEffect(()=>{
    D(null);setDetailLoading(Boolean(id));if(!id)return;
    const c=new AbortController();
    api('/players/'+id,c.signal).then(D).catch(e=>{if(e.name!=='AbortError')E(e.message)})
      .finally(()=>{if(!c.signal.aborted)setDetailLoading(false)});
    return()=>c.abort();
  },[id]);
  const p=detail?.player, dev=detail?.development, rows=detail?.seasons||[];
  const undrafted=p&&[p.draft_status,p.draft_round,p.draft_pick,p.draft_year].some(v=>String(v).toLowerCase()==='undrafted');
  const roster=p?.roster;
  const status=roster?.status==='inactive'?'Inactive':roster?.status==='retired'?'Retired':['fa','free agent'].includes(roster?.status)?'FA':roster?.team||'Unknown';
  const bio=p?[
    ['Position',p.position||p.pos||dev?.positions_reported?.join(' / ')||'Unknown'],
    ['Height',val(p,'height')],['Weight',p.weight?p.weight+' lbs':'Unknown'],['Status',status],
    ['Draft year',undrafted?'Undrafted':val(p,'draft_year')],['Draft round',undrafted?'Undrafted':val(p,'draft_round')],
    ['Draft pick',undrafted?'Undrafted':val(p,'draft_pick')],['NBA seasons in data',new Set(rows.map(r=>r.season)).size]
  ]:[];
  return <div className="scouting-app">
    <header className="scouting-header">
      <div className="header-inner">
        <div className="brand"><span className="brand-mark" aria-hidden="true">NP</span><div>NBA Prediction<small>Player scouting</small></div></div>
        <span className="workspace-label">Player database</span>
      </div>
    </header>
    <main>
      <section className="intro">
        <h1>Player explorer</h1>
        <p>Find a player and explore their NBA career and development history.</p>
      </section>
      {error&&<div className="error-banner" role="alert">{error}<button type="button" onClick={()=>E('')} aria-label="Dismiss error">×</button></div>}
      <div className="layout">
        <aside className="panel player-browser" aria-label="Player search">
          <div className="panelhead"><h2>Players</h2><span aria-live="polite">{listLoading?'Loading…':list.length+' results'}</span></div>
          <section className="controls">
            <label>NBA season<select value={season} onChange={e=>{Y(e.target.value);I('')}}>{seasons.map(s=><option key={s}>{s}</option>)}</select></label>
            <label>Search player<div className="search-field"><input type="search" value={q} placeholder="Player name" onChange={e=>Q(e.target.value)}/></div></label>
          </section>
          <div className="playerlist" aria-busy={listLoading}>
            {list.map(x=><button key={x.nbaId} type="button" aria-pressed={id===x.nbaId} className={'player '+(id===x.nbaId?'active':'')} onClick={()=>{I(x.nbaId);E('')}}><span>{x.name}</span><span className="row-arrow" aria-hidden="true">›</span></button>)}
            {!listLoading&&!list.length&&<p className="list-empty">No players found.</p>}
          </div>
        </aside>
        <section className="panel profile" aria-busy={detailLoading} aria-label="Player profile">
          {p?<React.Fragment>
            <div className="playerhero">
              <div className="portrait"><PlayerPhoto key={id} id={id} name={p.name}/></div>
              <div className="hero-text">
                <h2>{p.name}</h2>
                <div className="bio-grid">{bio.map(([k,v])=><div className="bio-item" key={k}><span>{k}</span><strong>{v}</strong></div>)}</div>
              </div>
            </div>
            <section className="career-stats" aria-label="Career statistics">
              <div className="section-heading"><h3>Career statistics</h3></div>
              <div className="tabs" aria-label="Statistic category">
                {Object.keys(groups).map(t=><button key={t} type="button" aria-pressed={t===tab} className={t===tab?'active':''} onClick={()=>T(t)}>{t}</button>)}
              </div>
              <div className="tablewrap" tabIndex={0} aria-label="Scrollable statistics table">
                <table><thead><tr><th scope="col">Season</th><th scope="col">Team</th>{groups[tab].map(([k,l])=><th scope="col" key={k}>{l}</th>)}</tr></thead>
                <tbody>{rows.map(r=><tr key={r.season+'|'+r.teamKey}><td>{r.season}</td><td>{val(r,'team_abbreviation','team_abbr','teamKey')}</td>{groups[tab].map(([k])=><td key={k}>{formatStat(val(r,k),k)}</td>)}</tr>)}</tbody></table>
              </div>
              <p className="note">Team splits retained; source statistics are not independently audited. Unknown roster information is not treated as retirement.</p>
            </section>
            <PlayerDevelopment development={dev} pathway={detail?.pathway}/>
          </React.Fragment>:<div className="empty">
            <div className="empty-symbol" aria-hidden="true"><span></span><span></span><span></span></div>
            <h2>{detailLoading?'Loading player…':id?'Player unavailable':'Select a player'}</h2>
            <p>{detailLoading?'Retrieving career history.':id?'Check the connection or choose another player.':'Choose a name from the player list to view their career statistics and development.'}</p>
          </div>}
        </section>
      </div>
    </main>
  </div>;
}
createRoot(document.getElementById('root')).render(<App/>);
