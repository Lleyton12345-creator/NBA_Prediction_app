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

export function educationDisplay(education = {}, development = {}) {
  const colleges = (education.colleges || []).filter(isKnown);
  const overtimeElite = [
    ...colleges,
    ...(education.reportedAffiliations || []),
    development.draft_conflict ? null : development.draft_record?.organization,
    ...(development.team_history || []).flatMap(t => [t.team, ...(t.leagues || [])]),
  ].some(isOvertimeElite);
  const actualColleges = colleges.filter(v => !isOvertimeElite(v));
  const useProgram = overtimeElite && !actualColleges.length;
  return {
    collegeLabel: useProgram ? 'College / pre-NBA program' : 'College',
    collegeValue: useProgram ? 'Overtime Elite' : actualColleges,
    collegeField: useProgram ? null : 'college',
    // OTE is already shown in the education card, so do not repeat that card.
    showAffiliation: !useProgram,
  };
}
