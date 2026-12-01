import {roles, defaultWeights} from './engine.js';

export const storageKey = 'pixie-draft-lab';
export const csvFields = ['id','date','champion','opponent','role','result','kills','deaths','assists','rank','lp'];
const sections = ['draft','build','matchup','stats','notes'];
const string = value => typeof value === 'string' ? value.slice(0, 12000) : '';
const integer = (value, max) => {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 && parsed <= max ? parsed : 0;
};
const list = value => Array.isArray(value) ? value.slice(0, 10000) : [];
const id = value => string(value) || crypto.randomUUID();
function isoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(string(value))) return '';
  const parsed = new Date(value+'T00:00:00Z');
  return Number.isFinite(+parsed) && parsed.toISOString().slice(0,10) === value ? value : '';
}
export const today = () => new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Tokyo'}).format(new Date());

export function defaults(strategy) {
  const slots = () => Object.fromEntries(roles.map(role => [role,'']));
  return {schema:1, profile:{riotId:'',rank:'',focus:''}, role:'SUP', theme:'gold', roles:[...roles], hidden:[], weights:{...defaultWeights},
    pool:Object.fromEntries(roles.map(role => [role, strategy.pool[role].map(id => ({id, mastery:0}))])),
    ally:slots(), enemy:slots(), guide:slots(), matches:[], notes:[], matchupNotes:{}};
}

export function records(input, champions) {
  const champ = value => typeof value === 'string' && Object.hasOwn(champions, value) ? value : '';
  return [...new Map(list(input).filter(row => row && typeof row === 'object' && champ(row.champion) && roles.includes(row.role) && ['win','loss'].includes(row.result) && isoDate(row.date)).map(row => {
    const record = {id:id(row.id), date:row.date, champion:champ(row.champion), opponent:champ(row.opponent), role:row.role, result:row.result,
      kills:integer(row.kills,999), deaths:integer(row.deaths,999), assists:integer(row.assists,999), rank:string(row.rank),
      lp:row.lp === '' || row.lp == null ? '' : integer(row.lp,99999)};
    return [record.id, record];
  })).values()];
}

export function restore(raw, strategy, champions) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || ![0,1].includes(raw.schema)) throw Error('対応していないバックアップ形式です。');
  const initial = defaults(strategy);
  const champ = value => typeof value === 'string' && Object.hasOwn(champions, value) ? value : '';
  const rolePrefs = roles.filter(role => list(raw.roles ?? initial.roles).includes(role));
  const clean = {...initial, role:rolePrefs.includes(raw.role) ? raw.role : (rolePrefs[0] || 'SUP'), roles:rolePrefs.length ? rolePrefs : initial.roles,
    profile:Object.fromEntries(Object.keys(initial.profile).map(key => [key,string(raw.profile?.[key])])),
    theme:raw.theme === 'teal' ? 'teal' : 'gold',
    hidden:sections.filter(key => list(raw.hidden).includes(key)),
    weights:Object.fromEntries(Object.entries(defaultWeights).map(([key, value]) => [key,raw.weights?.[key] == null ? value : integer(raw.weights[key],100)])),
    matches:records(raw.matches, champions)};
  for (const role of roles) {
    clean.ally[role] = champ(raw.ally?.[role]);
    clean.enemy[role] = champ(raw.enemy?.[role]);
    clean.guide[role] = champ(raw.guide?.[role]);
    clean.pool[role] = [...new Map(list(raw.pool?.[role] ?? initial.pool[role]).map(row => {
      const entry = typeof row === 'string' ? {id:row} : row;
      return [champ(entry?.id), {id:champ(entry?.id), mastery:integer(entry?.mastery,5)}];
    }).filter(([key]) => key)).values()];
  }
  clean.notes = list(raw.notes).filter(row => row && typeof row === 'object').map(row => ({
    id:id(row.id), date:isoDate(row.date) || today(), champion:champ(row.champion), opponent:champ(row.opponent),
    result:['win','loss'].includes(row.result) ? row.result : '',
    ...Object.fromEntries(['good','bad','cause','next'].map(key => [key,string(row[key])]))
  }));
  clean.matchupNotes = Object.fromEntries(Object.entries(raw.matchupNotes ?? {}).filter(([key]) => {
    const pair = key.split(':');
    return pair.length === 2 && pair.every(champ);
  }).map(([key,value]) => [key,string(value)]));
  return clean;
}

export function toCSV(rows) {
  return [csvFields.join(','), ...rows.map(row => csvFields.map(key => {
    const value = String(row[key] ?? '');
    const safe = /^[\t\r\n]|^\s*[=+\-@]/.test(value) ? "'" + value : value;
    return '"' + safe.replaceAll('"','""') + '"';
  }).join(','))].join('\r\n');
}

export function fromCSV(input) {
  const rows = [];
  let row = [], value = '', quoted = false, closed = false;
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (quoted) {
      if (c !== '"') value += c;
      else if (input[i + 1] === '"') { value += '"'; i++; }
      else { quoted = false; closed = true; }
    } else if (c === ',' || c === '\n' || c === '\r') {
      row.push(value);
      value = '';
      closed = false;
      if (c !== ',') {
        rows.push(row);
        row = [];
        if (c === '\r' && input[i + 1] === '\n') i++;
      }
    } else if (!closed && c === '"' && !value) quoted = true;
    else if (closed || c === '"') throw Error('CSVの引用符が不正です。');
    else value += c;
  }
  if (quoted) throw Error('CSVの引用符が閉じていません。');
  if (row.length || value || closed) rows.push([...row,value]);
  const header = rows.shift()?.map(key => key.replace(/^\uFEFF/, ''));
  if (!header || new Set(header).size !== header.length || !['date','champion','role','result'].every(key => header.includes(key))) throw Error('CSVの列名が一致しません。');
  return rows.filter(values => values.some(Boolean)).map(values => {
    if (values.length !== header.length) throw Error('CSVの列数が一致しません。');
    return Object.fromEntries(header.map((key,i) => [key,values[i]]));
  });
}

export function summary(matches) {
  const wins = matches.filter(row => row.result === 'win').length;
  const kills = matches.reduce((sum,row) => sum + row.kills + row.assists,0);
  const deaths = matches.reduce((sum,row) => sum + row.deaths,0);
  return {games:matches.length, wins, losses:matches.length-wins,
    rate:matches.length ? (100*wins/matches.length).toFixed(1)+'%' : '—',
    kda:matches.length ? (deaths ? (kills/deaths).toFixed(2) : kills + '（0デス）') : '—'};
}
