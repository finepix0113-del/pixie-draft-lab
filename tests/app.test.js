import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {analyze,rankPicks,searchChampions} from '../js/engine.js';
import {defaults,restore,records,toCSV,fromCSV,summary} from '../js/storage.js';

const riot=JSON.parse(readFileSync(new URL('../data/riot.json',import.meta.url)));
const strategy=JSON.parse(readFileSync(new URL('../data/strategy.json',import.meta.url)));
const {champions}=riot;
const sample={id:'a',date:'2026-12-01',champion:'Ornn',opponent:'Darius',role:'TOP',result:'win',kills:2,deaths:1,assists:8,rank:'ゴールド, "IV"',lp:0};

test('日本語・英語・略称で検索',()=>{
  for (const term of ['オーン','おーん','ＯＲＮＮ']) assert.equal(searchChampions(champions,strategy.aliases,term)[0].id,'Ornn');
  assert.equal(searchChampions(champions,strategy.aliases,'ノーチ')[0].id,'Nautilus');
  assert.equal(searchChampions(champions,strategy.aliases,"Kai’Sa")[0].id,'Kaisa');
});
test('空のセレクトと収録範囲を扱う',()=>{
  const state=defaults(strategy);
  assert.equal(analyze(state.ally,strategy.traits).known.length,0);
  assert.equal(analyze({TOP:'Ornn',MID:'Annie'},strategy.traits).known.length,1);
  assert.deepEqual(state.pool.JG,[]);
});
test('未確定・対面・配点・選択済みの推奨順位',()=>{
  const state=defaults(strategy);
  const settings={...state,role:'TOP',pool:state.pool.TOP,strategy};
  const initial=rankPicks(settings);
  assert.equal(initial[0].id,'Ornn');
  assert.equal(initial[0].score,90);
  assert.equal(initial[0].used,5);
  assert.equal(initial[0].blind,true);
  settings.enemy.TOP='Darius';
  assert.equal(rankPicks(settings).find(p=>p.id==='Ornn').used,55);
  settings.weights={matchup:35};
  assert.equal(rankPicks(settings).find(p=>p.id==='Ornn').score,15);
  settings.ally.MID='Ornn';
  assert(!rankPicks(settings).some(p=>p.id==='Ornn'));
});
test('旧スキーマ移行と未対応版の拒否',()=>{
  const data=restore({schema:0,pool:{TOP:['Ornn','Ornn','bogus']},matches:[sample],matchupNotes:{'Ornn:Darius':'メモ','x:y':'無効'}},strategy,champions);
  assert.equal(data.schema,1);
  assert.deepEqual(data.pool.TOP,[{id:'Ornn',mastery:0}]);
  assert.deepEqual(data.matchupNotes,{'Ornn:Darius':'メモ'});
  assert.deepEqual(restore(JSON.parse(JSON.stringify(data)),strategy,champions),data);
  assert.throws(()=>restore({schema:999},strategy,champions));
});
test('CSV引用符、ゼロLP、KDA、式のエスケープ',()=>{
  assert.deepEqual(records(fromCSV('\uFEFF'+toCSV([sample])),champions),[sample]);
  assert.deepEqual(summary([sample]),{games:1,wins:1,losses:0,rate:'100.0%',kda:'10.00'});
  assert.match(toCSV([{...sample,rank:'=1+1'}]),/"'=1\+1"/);
  assert.throws(()=>fromCSV('date,champion,role,result\n"broken'));
});
test('攻略データのIDと選べるルーン構成',()=>{
  const locations=new Map(riot.runes.flatMap(path=>path.slots.flatMap((slot,index)=>slot.runes.map(r=>[r.id,[path.id,index]]))));
  for (const build of [...Object.values(strategy.builds),...Object.values(strategy.matchups)]) {
    for (const id of ['start','recall','core','boots'].flatMap(key=>build[key]||[]).concat(Object.keys(build.options||{}))) {
      assert.ok(riot.items[id]?.maps[11],String(id));
    }
    if (!build.runes) continue;
    const [a,b,c,d,e,f]=build.runes.map(id=>locations.get(id));
    assert.deepEqual([a[1],b[1],c[1],d[1]],[0,1,2,3]);
    assert.ok(b[0]===a[0]&&c[0]===a[0]&&d[0]===a[0]&&e[0]===f[0]&&e[0]!==a[0]&&e[1]!==0&&f[1]!==0&&e[1]!==f[1]);
  }
  for (const id of [...Object.keys(strategy.traits),...Object.values(strategy.pool).flat(),...Object.keys(strategy.matchups).flatMap(key=>key.split(':'))]) assert.ok(champions[id],id);
});
