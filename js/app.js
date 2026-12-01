import {roles, criteria, rankPicks, analyze, traitNames, duoFit, searchChampions, matchupGuide} from './engine.js';
import {defaults, restore, storageKey, summary} from './storage.js';
import {el, txt, btn, link, panel, row, grid, heading, field, option, image, stripMarkup} from './ui.js';
import {statsView, notesView, settingsView} from './personal.js';

const $ = selector => document.querySelector(selector);
const main = $('#main');
$('.skip').addEventListener('click',event=>{event.preventDefault();main.focus();main.scrollIntoView();});
const dialog = $('#dialog');
const dd = 'https://ddragon.leagueoflegends.com';
const nav = {home:['ホーム','⌂'],draft:['ドラフト','◈'],build:['ビルド','◫'],matchup:['対面','⚔'],stats:['戦績','▥'],notes:['ノート','▤'],settings:['設定','⚙']};
let riot, strategy, state, saveTimer, installPrompt, cancelPicker;
const current = () => Object.hasOwn(nav, location.hash.slice(1)) ? location.hash.slice(1) : 'home';
const visible = page => !state.hidden.includes(page);
const name = id => riot.champions[id]?.name || '未選択';
const portrait = (id, cls) => id && riot.champions[id] ? image(`${dd}/cdn/${riot.version}/img/champion/${riot.champions[id].image.full}`,cls) : el('span',{class:cls || 'portrait','aria-hidden':'true'},'+');
const chip = (id, action) => btn([portrait(id),name(id)],action,'chip');

function toast(message) {
  $('#toast').textContent = message;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => $('#toast').textContent = '', 3500);
}
function save(render = true) {
  try { localStorage.setItem(storageKey, JSON.stringify(state)); }
  catch { toast('このブラウザには保存できません。設定からバックアップを保存してください。'); }
  if (render) draw();
}
function modal(title, content) {
  $('#dialog-title').textContent = title;
  $('#dialog-body').replaceChildren(content);
  if (!dialog.open) dialog.showModal();
}
function dismiss(event) {
  if (cancelPicker) {
    event.preventDefault();
    const returnToEditor = cancelPicker;
    cancelPicker = null;
    returnToEditor();
  } else if (event.type === 'click') dialog.close();
}
$('#close-dialog').addEventListener('click', dismiss);
dialog.addEventListener('cancel', dismiss);
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  installPrompt = event;
  if (state && current() === 'settings') draw();
});
function install() {
  if (!installPrompt) return modal('ホーム画面に追加', txt('iPhoneのSafariでは共有メニューから「ホーム画面に追加」を選びます。AndroidのChromeではメニューから「ホーム画面に追加」または「アプリをインストール」を選びます。'));
  installPrompt.prompt();
  installPrompt = null;
}

function choose(title, onPick, selected = '', clearable = true, onCancel = null) {
  const search = el('input',{type:'search',placeholder:'例：オーン / Ornn / ノーチ','aria-label':'チャンピオン検索'});
  const count = el('p',{class:'muted','aria-live':'polite'});
  const results = el('div',{class:'champ-grid'});
  const pick = id => {
    cancelPicker = null;
    if (!onCancel) dialog.close();
    onPick(id);
  };
  cancelPicker = onCancel;
  function update() {
    const found = searchChampions(riot.champions,strategy.aliases,search.value);
    count.textContent = found.length ? found.length + '体' : '該当するチャンピオンがいません。';
    results.replaceChildren(...found.map(c => btn([portrait(c.id),c.name],() => pick(c.id),selected === c.id ? 'selected' : '')));
  }
  search.addEventListener('input',update);
  modal(title,el('div',{},search,selected && clearable && btn('選択を解除',() => pick('')),count,results));
  update();
  search.focus();
}

function roleBar() {
  return el('div',{class:'rolebar','aria-label':'ロール'},state.roles.map(role => el('button',{type:'button',class:state.role===role?'selected':'','aria-pressed':String(state.role===role),onclick:() => {
    state.role = role;
    save();
  }},role)));
}
function statsTiles() {
  const s = summary(state.matches);
  return el('div',{class:'grid tiles'},[['ランク',state.profile.rank || state.matches.filter(m=>m.rank).sort((a,b)=>b.date.localeCompare(a.date))[0]?.rank || '未登録'],['勝率',s.rate],['試合数',s.games],['KDA',s.kda]].map(([label,value]) =>
    el('section',{class:'panel stat'},el('small',{},label),el('strong',{},value))));
}
function home() {
  return el('div',{},
    el('section',{class:'hero'},el('div',{},el('p',{class:'kicker'},'PERSONAL STRATEGY TOOL'),el('h1',{},'PIXIE DRAFT LAB'),
      txt('自分のプールで、ドラフトを組み立てる。'),visible('draft') && link('ドラフトを開始','#draft','button primary'))),
    statsTiles(),
    grid(panel('サモナー',txt(state.profile.riotId ? state.profile.riotId + ' · JP' : 'Riot ID 未登録 · JP'),txt('メインロール  JG / SUP'),link('プロフィールを編集','#settings')),
      panel('得意なプレイと改善課題',txt('SUPでは主導権を取り、ロームとエンゲージで試合を動かす。'),txt('フック系SUPに対する立ち位置と、エンチャンターでの生存を意識。'),state.profile.focus && txt(state.profile.focus,'pre'))),
    panel('チャンピオンプール',roleBar(),row(state.pool[state.role].length ? state.pool[state.role].map(({id}) => chip(id,() => openGuide(id,'build'))) : txt('このロールは未登録です。'),link('プールを編集','#settings'))),
    panel('使い慣れたチャンピオン',row(state.pool[state.role].filter(p=>p.mastery>=4).map(({id})=>chip(id,()=>openGuide(id,'build'))),!state.pool[state.role].some(p=>p.mastery>=4)&&txt('設定で熟練度を4以上にするとここに表示されます。'))),
    el('div',{class:'grid shortcuts'},Object.entries(nav).filter(([page]) => !['home','settings'].includes(page) && visible(page)).map(([page,[label,icon]]) => link(icon + '  ' + label,'#'+page))));
}
function openGuide(id,page) {
  if (!visible(page)) { toast('設定でこの画面を表示できます。'); return; }
  state.guide[state.role] = id;
  save(current() === page);
  if (current() !== page) location.hash = page;
}
function comp(title, slots) {
  const a = analyze(slots,strategy.traits);
  return panel(title,txt(`特性収録 ${a.known.length} / 選択 ${a.selected.length}体 · 定性的な推定`),
    a.known.length ? el('ul',{class:'metric-list'},Object.entries(traitNames).map(([key,label])=>el('li',{},label,el('strong',{},a.counts[key]+'体')))) : txt('特性が収録されたチャンピオンを選ぶと表示します。'),
    txt(duoFit(slots,strategy.traits)),row(a.selected.map(([role,id])=>el('span',{class:'tag'},role+' '+name(id)))));
}
function setSlot(side, role, next) {
  if (next && ['ally','enemy'].some(team => roles.some(r => (team !== side || r !== role) && state[team][r] === next))) {
    toast('そのチャンピオンは別の枠に選択済みです。');
    return;
  }
  state[side][role] = next;
  if (side === 'ally' && role === state.role) state.guide[role] = next;
  save();
}
function draft() {
  const ranked = rankPicks({pool:state.pool[state.role],ally:state.ally,enemy:state.enemy,role:state.role,weights:state.weights,strategy});
  const totalWeight = Object.values(state.weights).reduce((a,b)=>a+b,0);
  function picks(side,title) {
    return panel(title,el('div',{class:'slots'},roles.map(role => {
      const id = state[side][role];
      return el('button',{type:'button',class:'slot '+(role===state.role?'selected':''),'aria-label':title+' '+role+' '+name(id),onclick:() => choose(title+' '+role, next => setSlot(side,role,next),id)},portrait(id),el('span',{},role),id && el('span',{},name(id)));
    })));
  }
  return el('div',{},heading('ドラフト','敵味方のピックを入れて、プールから使うチャンピオンを選びます。'),roleBar(),
    grid(picks('ally','味方チーム'),picks('enemy','敵チーム')),
    panel('推奨ピック',txt('独自の推奨スコアです。勝率や勝利確率を示す数値とは異なります。'),
      !ranked.length && row(txt('利用できるプール候補がありません。'),link('プールを編集','#settings')),
      ranked.map((pick,index) => el('article',{class:'record'},el('div',{class:'row between'},row(portrait(pick.id),el('strong',{},(index+1)+'  '+name(pick.id)),pick.blind&&el('span',{class:'tag'},'ブラインド候補')),
        el('span',{class:'score'},pick.score??'—')),
        pick.used < totalWeight && txt('情報不足 · 評価に使用した配点 '+pick.used+' / '+totalWeight),
        el('ul',{class:'compact'},pick.parts.filter(part=>part.weight).map(part=>el('li',{},criteria[part.criterion]+' · '+part.reason+'（'+(part.value>=.5?'+':'−')+Math.abs((part.value-.5)*part.weight).toFixed(1)+'）'))),
        row(visible('build')&&btn('ビルド',()=>openGuide(pick.id,'build')),visible('matchup')&&btn('対面攻略',()=>openGuide(pick.id,'matchup')))))),
    grid(comp('味方の構成',state.ally),comp('敵の構成',state.enemy)));
}
function guideSelection() {
  const id = state.guide[state.role] || state.ally[state.role] || state.pool[state.role][0]?.id || '';
  const opponent = state.enemy[state.role];
  return {id,opponent, match:matchupGuide(strategy,state.role,id,opponent), section:panel(null,roleBar(),row(
    btn([portrait(id),'自分 · '+name(id)],()=>choose('使用チャンピオン',next=>{state.guide[state.role]=next;save();},id,false),'chip'),
    btn([portrait(opponent),'対面 · '+name(opponent)],()=>choose('対面チャンピオン',next=>setSlot('enemy',state.role,next),opponent),'chip')))};
}
function attribution(opponent, match) {
  return txt((riot.version !== strategy.patch ? '公式データと攻略のパッチが異なります · ' : '')+(opponent ? (match ? '対面別の編集案' : '対面未検証') : '対面未選択')+' · 攻略パッチ '+strategy.patch+' · 更新 '+strategy.updated+' · 信頼度 '+strategy.confidence,'muted');
}
function iconButton(label,img,desc) {
  return btn([img,label],()=>modal(label,txt(desc,'pre')),'chip');
}
function item(id) {
  const data = riot.items[id];
  return data ? iconButton(data.name,image(`${dd}/cdn/${riot.version}/img/item/${data.image.full}`),stripMarkup(data.description)) : txt('アイテム未収録');
}
function rune(id) {
  const data = riot.runes.flatMap(path=>path.slots.flatMap(slot=>slot.runes)).find(r=>r.id===id);
  return data ? iconButton(data.name,image(`${dd}/cdn/img/${data.icon}`),stripMarkup(data.longDesc)) : txt('ルーン未収録');
}
function shard(id) {
  const shards = {
    haste:['スキルヘイスト','StatModsCDRScalingIcon','スキル回転を重視する候補。'],
    adaptive:['アダプティブフォース','StatModsAdaptiveForceIcon','攻撃力または魔力を得る候補。'],
    scalingHealth:['伸びゆく体力','StatModsHealthScalingIcon','レベルに応じた体力を重視する候補。'],
    speed:['攻撃速度','StatModsAttackSpeedIcon','通常攻撃のテンポを重視する候補。'],
    health:['体力','StatModsHealthPlusIcon','序盤の体力を重視する候補。']
  };
  const [label,asset,description] = shards[id];
  return iconButton(label,image(`${dd}/cdn/img/perk-images/StatMods/${asset}.png`),description);
}
function spell(id) {
  const data = riot.spells[id];
  return data ? iconButton(data.name,image(`${dd}/cdn/${riot.version}/img/spell/${data.image.full}`),data.description) : null;
}
function skills(id,order) {
  const status = el('div',{class:'row'},txt(order || '取得順未収録'));
  if (!id) return status;
  const url = `${dd}/cdn/${riot.version}/data/ja_JP/champion/${id}.json`;
  fetch(url).then(res=>{if (!res.ok) throw Error(); return res.json();}).then(({data})=>{
    status.append(...data[id].spells.map((s,i)=>iconButton('QWER'[i]+' '+s.name,image(`${dd}/cdn/${riot.version}/img/spell/${s.image.full}`),stripMarkup(s.description))));
  }).catch(()=>status.append(txt('スキル画像を取得できませんでした。')));
  return status;
}
function build() {
  const {id,opponent,match,section}=guideSelection();
  const t = strategy.traits[id] || [];
  const template = state.role==='SUP' && strategy.supportSkill[id] ? (id==='Xerath'?'SUPmage':t.includes('tank')||t.includes('engage')&&id==='Rakan'?'SUPtank':'SUPheal') : '';
  const base = (state.role==='TOP' && strategy.builds[id]) || strategy.builds[template];
  const data = {...base,...match};
  return el('div',{},heading('ルーン・ビルド','画像をタップすると公式データの説明を確認できます。'),section,
    !base ? panel('ビルド未収録',txt('このチャンピオンとロールのビルドは未収録です。')) : [
      panel('攻略データ',attribution(opponent,match),link('根拠・公式チャンピオン情報',strategy.source),txt(match?.adjust || 'ベース案を表示しています。')),
      grid(panel('ルーン',el('h3',{},'メイン'),row(data.runes.slice(0,4).map(rune)),el('h3',{},'サブ'),row(data.runes.slice(4).map(rune)),
        el('h3',{},'ステータスシャード（候補）'),row((data.shards || ['haste','adaptive','scalingHealth']).map(shard)),el('h3',{},'サモナースペル'),row(data.spells.map(spell))),
      panel('アイテム',[['初期','start'],['初回リコール','recall'],['コア','core'],['ブーツ候補','boots']].map(([label,key])=>el('section',{class:'record'},el('h3',{},label),row(data[key].map(item)))),
        el('h3',{},'状況別・代替候補'),Object.entries(base.options).map(([key,reason])=>el('div',{class:'record'},item(key),txt(reason)))))],
    panel('スキル取得順',skills(id,base?.skill || strategy.supportSkill[id])));
}
function matchup() {
  const {id,opponent,match,section}=guideSelection();
  const key=id+':'+opponent;
  return el('div',{},heading('対面攻略','レベルごとの注意点と自分用の対面メモ。'),section,
    panel(match ? ['不利','互角','有利'][match.rating+1] : '未検証',attribution(opponent,match),match&&txt('重要スキル · '+match.skill),match&&link('根拠・公式チャンピオン情報',strategy.source)),
    match && grid(panel('レベル別の注意点',match.levels.map((value,index)=>el('div',{class:'record'},el('h3',{},['レベル1','レベル2','レベル3','レベル6以降'][index]),txt(value)))),
      panel('立ち回り',[['トレード','trade'],['ウェーブ管理','wave'],['オールイン条件','allin'],['ガンク対応','gank'],['集団戦','team']].map(([label,key])=>el('div',{class:'record'},el('h3',{},label),txt(match[key]))))),
    id && opponent && panel('自分用の対面メモ',field('入力内容は自動保存されます。',el('textarea',{maxlength:12000,placeholder:'次回確認したいこと',oninput:event=>{state.matchupNotes[key]=event.target.value;save(false);}},state.matchupNotes[key]||''),'field')));
}
function draw() {
  const page = visible(current()) ? current() : 'home';
  const ctx = {state,riot,strategy,choose,save,toast,modal,name,portrait,install,statsTiles,reset:next=>{state=next;save();}};
  document.body.dataset.theme = state.theme;
  $('#breadcrumb').textContent = nav[page][0];
  $('#nav').replaceChildren(...Object.entries(nav).filter(([key])=>visible(key)).map(([key,[label,icon]])=>
    el('a',{href:'#'+key,'aria-current':key===page?'page':null},el('span',{class:'nav-icon','aria-hidden':'true'},icon),label)));
  main.replaceChildren(({home,draft,build,matchup,stats:()=>statsView(ctx),notes:()=>notesView(ctx),settings:()=>settingsView(ctx)})[page]());
}
async function init() {
  const json = async path => {
    const res=await fetch(new URL(path,import.meta.url));
    if (!res.ok) throw Error('データを取得できませんでした。');
    return res.json();
  };
  [riot,strategy]=await Promise.all([json('../data/riot.json'),json('../data/strategy.json')]);
  state=defaults(strategy);
  try {
    const stored=localStorage.getItem(storageKey);
    if (stored) state=restore(JSON.parse(stored),strategy,riot.champions);
  } catch { toast('保存データを読み込めませんでした。設定からバックアップを復元できます。'); }
  for (const selector of ['#patch','#top-patch']) $(selector).textContent='パッチ '+riot.version;
  window.addEventListener('hashchange',()=>{draw();window.scrollTo(0,0);main.focus({preventScroll:true});});
  draw();
}
init().catch(() => main.replaceChildren(panel('データを読み込めません',txt('通信を確認してから再読み込みしてください。'),btn('再読み込み',()=>location.reload(),'primary'))));
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(()=>{});
