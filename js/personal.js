import {roles, criteria} from './engine.js';
import {defaults, restore, records, summary, toCSV, fromCSV, today} from './storage.js';
import {el, txt, btn, panel, row, grid, heading, field, option, link} from './ui.js';

const value = (name, val='', attrs={}) => el('input',{name,value:val,...attrs});
const select = (key, options, selected) => el('select',{name:key},options.map(([label,val])=>option(label,val,selected)));
const resultOptions = [['勝利','win'],['敗北','loss']];
const noteFields = {good:'良かった点',bad:'悪かった点',cause:'敗因',next:'次回意識すること'};
const submit = label => el('button',{type:'submit',class:'primary'},label);
const sortDate = (a,b) => b.date.localeCompare(a.date);
const numeric = (key,val,max=999) => value(key,val,{type:'number',min:0,max,step:1});
function download(data, name, type) {
  const url=URL.createObjectURL(new Blob([data],{type}));
  const anchor=el('a',{href:url,download:name});
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function fileControl(label, accept, handle, toast) {
  return field(label,el('input',{type:'file',accept,onchange:async event=>{
    const input = event.target;
    const file = input.files[0];
    if (!file) return;
    try {
      if (file.size > 5_000_000) throw Error('5 MB以下のファイルを選択してください。');
      await handle(file,await file.text());
    } catch (error) {
      toast(error instanceof SyntaxError ? 'JSONの形式を確認してください。' : error.message);
    } finally { input.value=''; }
  }}),'field');
}
function editorPicker(ctx, record, key, title) {
  const input=value(key,record[key]||'',{type:'hidden'});
  const button=btn([ctx.portrait(input.value),ctx.name(input.value)],()=>{
    ctx.choose(title,id=>{
      input.value=id;
      button.replaceChildren(ctx.portrait(id),document.createTextNode(ctx.name(id)));
      ctx.modal(record.heading,record.form);
      button.focus();
    },input.value,key==='opponent',()=>{
      ctx.modal(record.heading,record.form);
      button.focus();
    });
  },'chip');
  return el('div',{class:'field'},el('span',{},title),button,input);
}
function editRecord(ctx, original, type) {
  const isNote=type==='notes';
  const record={...original};
  record.heading=(isNote?'振り返り':'試合')+(record.id?'を編集':'を登録');
  const form=el('form',{class:'form',onsubmit:event=>{
    event.preventDefault();
    const data=Object.fromEntries(new FormData(form));
    if (!data.champion && !isNote) { ctx.toast('使用チャンピオンを選択してください。'); return; }
    const entry={...data,id:record.id||crypto.randomUUID()};
    const next=[entry,...ctx.state[type].filter(item=>item.id!==entry.id)];
    ctx.state[type]=isNote ? next : records(next,ctx.riot.champions);
    document.querySelector('#dialog').close();
    ctx.save();
    ctx.toast('保存しました。');
  }});
  record.form=form;
  form.append(field('日付',value('date',record.date||today(),{type:'date',required:true})),
    field('勝敗',select('result',isNote?[['未入力',''],...resultOptions]:resultOptions,record.result)),
    editorPicker(ctx,record,'champion','使用チャンピオン'),editorPicker(ctx,record,'opponent','対面チャンピオン'));
  if (isNote) form.append(...Object.entries(noteFields).map(([key,label])=>field(label,el('textarea',{name:key,maxlength:12000},record[key]||''),'wide')));
  else form.append(field('ロール',select('role',roles.map(role=>[role,role]),record.role||ctx.state.role)),
    field('キル',numeric('kills',record.kills??0)),field('デス',numeric('deaths',record.deaths??0)),field('アシスト',numeric('assists',record.assists??0)),
    field('ランク',value('rank',record.rank||'',{maxlength:100})),field('LP',numeric('lp',record.lp??'',99999)));
  form.append(el('div',{class:'wide'},submit('保存')));
  ctx.modal(record.heading,form);
}
function deleteRecord(ctx,type,id) {
  if (!confirm('この記録を削除しますか？')) return;
  ctx.state[type]=ctx.state[type].filter(item=>item.id!==id);
  ctx.save();
}
function grouped(matches,key,label) {
  const groups=new Map();
  for (const match of matches) {
    const group=match[key];
    if (!groups.has(group)) groups.set(group,[]);
    groups.get(group).push(match);
  }
  return [...groups].sort((a,b)=>b[1].length-a[1].length).map(([group,list])=>{
    const s=summary(list);
    return el('div',{class:'record'},el('div',{class:'row between'},el('strong',{},label(group)),el('span',{class:s.wins>=s.losses?'positive':'negative'},s.rate)),
      el('progress',{max:s.games,value:s.wins,'aria-label':label(group)+'の勝率'}),
      txt(`${s.games}戦 · ${s.wins}勝 ${s.losses}敗 · KDA ${s.kda}`),s.games<5&&el('small',{},'試合数が少ないため参考値'));
  });
}
function lpHistory(matches) {
  const list=matches.filter(m=>m.lp!=='' || m.rank).sort((a,b)=>a.date.localeCompare(b.date));
  if (!list.length) return txt('試合にランクやLPを入力して記録します。');
  const recent=list.slice(-12);
  const maximum=Math.max(100,...recent.map(entry=>Number(entry.lp)));
  return el('div',{class:'stack'},txt('直近12件 · LPは記録時のランク内の値です。ランクが異なる記録はLPだけでは比較できません。'),
    recent.reverse().map(match=>el('div',{class:'record'},
      el('div',{class:'row between'},el('span',{},match.date),el('span',{},match.rank||'ランク未入力'),el('strong',{},match.lp===''?'—':match.lp+' LP')),
      match.lp!=='' && el('progress',{value:match.lp,max:maximum,'aria-label':match.date+'のLP'}))));
}
export function statsView(ctx) {
  const {state}=ctx;
  const totals=summary(state.matches);
  const importMatches=async(file,body)=>{
    const parsed=/\.csv$/i.test(file.name) ? fromCSV(body) : JSON.parse(body);
    const rows=Array.isArray(parsed) ? parsed : parsed?.matches;
    if (!Array.isArray(rows) || !rows.length) throw Error('試合データがありません。');
    const clean=records(rows,ctx.riot.champions);
    if (clean.length!==rows.length) throw Error('不正な行または重複IDがあります。公開済みのCSV列名とチャンピオンIDを確認してください。');
    state.matches=[...new Map([...state.matches,...clean].map(match=>[match.id,match])).values()];
    ctx.save();
    ctx.toast(clean.length+'件を取り込みました。');
  };
  return el('div',{},heading('個人戦績','手動登録した試合から勝率・KDAを集計します。'),ctx.statsTiles(),
    panel('試合記録',row(btn('試合を登録',()=>editRecord(ctx,{},'matches'),'primary'),txt(`${totals.games}戦 · ${totals.wins}勝 ${totals.losses}敗`)),
      !totals.games && txt('試合はまだ登録されていません。'),
      [...state.matches].sort(sortDate).map(match=>el('div',{class:'record'},el('div',{class:'row between'},row(ctx.portrait(match.champion),el('strong',{},ctx.name(match.champion))),el('strong',{class:match.result==='win'?'positive':'negative'},match.result==='win'?'勝利':'敗北')),
        txt(`${match.date} · ${match.role} · ${match.kills}/${match.deaths}/${match.assists}`),row(btn('編集',()=>editRecord(ctx,match,'matches')),btn('削除',()=>deleteRecord(ctx,'matches',match.id),'danger'))))),
    grid(panel('チャンピオン別',totals.games?grouped(state.matches,'champion',ctx.name):txt('記録なし')),panel('ロール別',totals.games?grouped(state.matches,'role',id=>id):txt('記録なし'))),
    panel('ランク・LP履歴',lpHistory(state.matches)),
    panel('インポート・エクスポート',txt('インポート時、同じIDの記録を更新します。CSVの列名とチャンピオンIDはエクスポートを参照してください。'),
      row(btn('JSONを保存',()=>download(JSON.stringify(state.matches,null,2),'pixie-matches.json','application/json')),btn('CSVを保存',()=>download('\uFEFF'+toCSV(state.matches),'pixie-matches.csv','text/csv'))),
      fileControl('試合を読み込む','.json,.csv',importMatches,ctx.toast)));
}

export function notesView(ctx) {
  const list=el('div');
  const search=el('input',{type:'search',placeholder:'チャンピオン名・メモで検索','aria-label':'ノート検索',oninput:update});
  function update() {
    const term=search.value.normalize('NFKC').toLowerCase().trim();
    const matches=[...ctx.state.notes].sort(sortDate).filter(note=>[ctx.name(note.champion),ctx.name(note.opponent),note.champion,note.opponent,note.date,...Object.keys(noteFields).map(key=>note[key])].some(text=>text.normalize('NFKC').toLowerCase().includes(term)));
    list.replaceChildren(...(matches.length?matches.map(note=>el('article',{class:'record'},el('div',{class:'row between'},row(ctx.portrait(note.champion),el('strong',{},ctx.name(note.champion))),el('small',{},note.date)),
      txt('対面 '+ctx.name(note.opponent)+(note.result?' · '+ (note.result==='win'?'勝利':'敗北'):'')),Object.entries(noteFields).map(([key,label])=>note[key]&&el('div',{},el('h3',{},label),txt(note[key],'pre'))),
      row(btn('編集',()=>editRecord(ctx,note,'notes')),btn('削除',()=>deleteRecord(ctx,'notes',note.id),'danger')))):[txt('該当するノートがありません。')]));
  }
  update();
  return el('div',{},heading('振り返りノート','次の試合で試したいことを残します。'),panel(null,row(btn('振り返りを登録',()=>editRecord(ctx,{},'notes'),'primary'),search)),panel('過去のノート',list));
}
export function settingsView(ctx) {
  const {state,strategy,riot}=ctx;
  const checkbox=(label,checked,change)=>field(label,el('input',{type:'checkbox',checked,onchange:event=>change(event.target.checked)}),'check');
  const prefs={draft:'ドラフト',build:'ビルド',matchup:'対面',stats:'戦績',notes:'ノート'};
  const updateRole=(role,show)=>{
    if (!show && state.roles.length===1) { ctx.toast('表示ロールを1つ以上選択してください。'); ctx.save(); return; }
    state.roles=roles.filter(r=>r===role?show:state.roles.includes(r));
    if (!state.roles.includes(state.role)) state.role=state.roles[0];
    ctx.save();
  };
  const personalFields=[['riotId','Riot ID','名前#タグ'],['rank','現在のランク','例：ゴールド IV'],['focus','自分の改善課題','例：フック射線を確認する']];
  return el('div',{},heading('設定','この端末のブラウザに自動保存されます。'),
    grid(panel('サモナープロフィール',el('div',{class:'form'},personalFields.map(([key,label,placeholder])=>field(label,value(key,state.profile[key],{placeholder,maxlength:160,oninput:event=>{state.profile[key]=event.target.value;ctx.save(false);}}),key==='focus'?'wide':''))),
      state.profile.riotId && /^[^#]+#[^#]+$/.test(state.profile.riotId) && link('OP.GGで開く','https://op.gg/ja/lol/summoners/jp/'+state.profile.riotId.split('#').map(encodeURIComponent).join('-'))),
    panel('表示とテーマ',el('h3',{},'ロール'),row(roles.map(role=>checkbox(role,state.roles.includes(role),show=>updateRole(role,show)))),
      el('h3',{},'画面'),row(Object.entries(prefs).map(([key,label])=>checkbox(label,!state.hidden.includes(key),show=>{state.hidden=show?state.hidden.filter(p=>p!==key):[...state.hidden,key];ctx.save();}))),
      field('テーマ',el('select',{onchange:event=>{state.theme=event.target.value;ctx.save();}},option('ゴールド','gold',state.theme),option('ティール','teal',state.theme)),'field'))),
    panel('チャンピオンプール',roles.map(role=>el('section',{class:'record'},el('div',{class:'row between'},el('h3',{},role),btn('追加',()=>ctx.choose(role+'に追加',id=>{
      if (state.pool[role].some(entry=>entry.id===id)) {ctx.toast('登録済みです。');return;}
      state.pool[role].push({id,mastery:0});ctx.save();
    },'',false))),state.pool[role].length?state.pool[role].map(entry=>el('div',{class:'row between record'},row(ctx.portrait(entry.id),el('strong',{},ctx.name(entry.id))),
      row(el('select',{'aria-label':ctx.name(entry.id)+'の熟練度',onchange:event=>{entry.mastery=Number(event.target.value);ctx.save(false);}},
        [0,1,2,3,4,5].map(n=>option(n?'熟練度 '+n:'熟練度 未評価',n,entry.mastery))),btn('削除',()=>{state.pool[role]=state.pool[role].filter(p=>p.id!==entry.id);ctx.save();},'danger')))):txt('未登録')))),
    panel('推奨スコアの配点',el('div',{class:'form'},Object.entries(criteria).map(([key,label])=>field(label,value(key,state.weights[key],{type:'number',min:0,max:100,onchange:event=>{
      const target=event.target;
      state.weights[key]=Math.min(100,Math.max(0,Math.round(Number(target.value)||0)));
      target.value=state.weights[key];ctx.save(false);
    }}))))),
    grid(panel('バックアップ',txt('ブラウザのデータを削除すると記録も消えます。端末を移すときはJSONを保存して復元してください。'),
      btn('バックアップを保存',()=>download(JSON.stringify(state,null,2),'pixie-backup.json','application/json')),
      fileControl('バックアップから復元','.json',(_file,body)=>{
        const next=restore(JSON.parse(body),strategy,riot.champions);
        if (confirm('この端末の保存データをバックアップで上書きしますか？')) {ctx.reset(next);ctx.toast('復元しました。');}
      },ctx.toast),btn('保存データを初期化',()=>{if (confirm('この端末の戦績・ノート・設定をすべて初期化しますか？')) ctx.reset(defaults(strategy));},'danger')),
    panel('アプリ情報',txt('バージョン 1.0.0 · 公式データ '+riot.version),txt('取得 '+new Intl.DateTimeFormat('ja-JP',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Tokyo'}).format(new Date(riot.fetchedAt))+'（日本時間）'),txt('攻略データ '+strategy.patch),
      btn('ホーム画面に追加',ctx.install))));
}
