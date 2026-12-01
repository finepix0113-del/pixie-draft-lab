const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {readFile}=require('node:fs/promises');
const {createServer}=require('node:http');
const {extname,resolve,sep}=require('node:path');

const root=resolve(__dirname,'..');
const basePath='/pixie-draft-lab/';
const types={'.html':'text/html','.js':'text/javascript','.json':'application/json','.css':'text/css','.jpg':'image/jpeg','.png':'image/png'};
const server=createServer(async (request,response)=>{
  const path=new URL(request.url,'http://localhost').pathname;
  const file=resolve(root,path.slice(basePath.length)||'index.html');
  if (!path.startsWith(basePath) || !file.startsWith(root+sep)) {response.writeHead(404).end();return;}
  try {
    const data=await readFile(file);
    response.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream'}).end(data);
  } catch {
    response.writeHead(404).end();
  }
});

async function run() {
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const url='http://localhost:'+server.address().port+basePath;
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_BIN||undefined});
  const context=await browser.newContext({acceptDownloads:true});
  const page=await context.newPage();
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',message=>{if(message.type()==='error'&&/Content Security Policy|Uncaught/.test(message.text())) errors.push(message.text());});
  const nav=slug=>page.locator('nav a[href="#'+slug+'"]').click();
  const button=(name,scope=page)=>scope.getByRole('button',{name,exact:true});
  const dialog=page.getByRole('dialog');
  const selectChampion=async(term,label)=>{
    await page.getByRole('searchbox',{name:'チャンピオン検索'}).fill(term);
    await button(label,dialog).click();
  };
  const chooseFile=async(label,data,name='backup.json')=>page.getByLabel(label).setInputFiles({
    name,mimeType:name.endsWith('.csv')?'text/csv':'application/json',buffer:Buffer.from(typeof data==='string'?data:JSON.stringify(data))
  });
  const confirm=async action=>{
    page.once('dialog',prompt=>prompt.accept());
    await action();
  };
  try {
    await page.goto(url,{waitUntil:'domcontentloaded'});
    await page.getByRole('heading',{name:'PIXIE DRAFT LAB'}).waitFor();
    for (const width of [360,390,768,1280]) {
      await page.setViewportSize({width,height:850});
      for (const slug of ['home','draft','build','matchup','stats','notes','settings']) {
        await nav(slug);
        await page.waitForFunction(slug=>location.hash==='#'+slug&&document.querySelector('nav a[aria-current="page"]').hash==='#'+slug,slug);
        const layout=await page.evaluate(()=>{
          const box=document.querySelector('nav a[aria-current="page"]').getBoundingClientRect();
          return {page:document.documentElement.scrollWidth,viewport:innerWidth,width:box.width,height:box.height};
        });
        assert(layout.page<=layout.viewport,`横スクロール: ${width}px ${slug} ${JSON.stringify(layout)}`);
        assert(layout.width>=44&&layout.height>=44,`ナビゲーションが44px未満: ${width}px ${slug}`);
      }
    }
    await nav('draft');
    await button('TOP').click();
    await button('敵チーム TOP 未選択').click();
    await selectChampion('darius','ダリウス');
    await page.getByText('収録対面で不利',{exact:false}).first().waitFor();
    await button('味方チーム MID 未選択').click();
    await selectChampion('あーり','アーリ');
    await page.getByText('特性収録 1 / 選択 1体 · 定性的な推定',{exact:true}).first().waitFor();
    await button('敵チーム TOP ダリウス').click();
    await button('選択を解除',dialog).click();
    await button('敵チーム TOP 未選択').waitFor();
    await button('敵チーム TOP 未選択').click();
    await selectChampion('darius','ダリウス');
    await button('対面攻略',page.locator('article.record').filter({hasText:'オーン'})).click();
    await page.getByRole('heading',{name:'不利',exact:true}).waitFor();
    await page.getByRole('textbox',{name:'入力内容は自動保存されます。'}).fill('検証メモ <img src=x onerror=alert(1)>');
    await page.reload();
    await button('自分 · オーン').waitFor();
    assert.match(await page.getByRole('textbox',{name:'入力内容は自動保存されます。'}).inputValue(),/検証メモ/);
    await button('対面 · ダリウス').click();
    await selectChampion('アニー','アニー');
    await page.getByRole('heading',{name:'未検証',exact:true}).waitFor();
    await nav('build');
    await button('不死者の握撃').click();
    await dialog.getByRole('heading',{name:'不死者の握撃'}).waitFor();
    await button('閉じる',dialog).click();
    await nav('settings');
    await button('追加',page.locator('section.record').filter({hasText:'JG'})).click();
    await selectChampion('lee','リー・シン');
    await page.getByRole('combobox',{name:'リー・シンの熟練度'}).selectOption('4');
    await page.reload();
    assert.equal(await page.getByRole('combobox',{name:'リー・シンの熟練度'}).inputValue(),'4');
    await nav('stats');
    await button('試合を登録').click();
    await button('未選択',dialog).first().click();
    await button('閉じる',dialog).click();
    await dialog.getByRole('heading',{name:'試合を登録'}).waitFor();
    await button('未選択',dialog).first().click();
    await selectChampion('オーン','オーン');
    await page.getByLabel('キル',{exact:true}).fill('2');
    await page.getByLabel('デス',{exact:true}).fill('1');
    await page.getByLabel('アシスト',{exact:true}).fill('8');
    await page.getByLabel('LP',{exact:true}).fill('0');
    await button('保存',dialog).click();
    await page.getByText('10.00',{exact:true}).waitFor();
    await chooseFile('試合を読み込む','date,champion,role,result,kills,deaths,assists\n2026-12-01,Ornn,TOP,loss,1,2,3','data.csv');
    await page.getByText('2戦 · 1勝 1敗',{exact:true}).waitFor();
    await nav('notes');
    await button('振り返りを登録').click();
    await page.getByLabel('良かった点').fill('<script>window.injected = true</script>');
    await page.getByLabel('次回意識すること').fill('視界');
    await button('保存',dialog).click();
    await page.getByRole('searchbox',{name:'ノート検索'}).fill('視界');
    await page.getByText('<script>window.injected = true</script>',{exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>window.injected),undefined);
    await nav('settings');
    const pending=page.waitForEvent('download');
    await button('バックアップを保存').click();
    const backup=await readFile(await (await pending).path(),'utf8');
    await confirm(()=>button('保存データを初期化').click());
    assert.equal(await page.getByRole('combobox',{name:'リー・シンの熟練度'}).count(),0);
    await confirm(()=>chooseFile('バックアップから復元',backup));
    await page.getByRole('combobox',{name:'リー・シンの熟練度'}).waitFor();
    await page.evaluate(()=>navigator.serviceWorker.ready);
    await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
    const manifest=await (await page.request.get(url+'manifest.json')).json();
    for(const icon of manifest.icons) assert.equal((await page.request.get(new URL(icon.src,url).href)).status(),200);
    const fallbackContext=await browser.newContext({serviceWorkers:'block'});
    const fallback=await fallbackContext.newPage();
    try {
      await fallback.route('https://ddragon.leagueoflegends.com/**',route=>route.abort());
      await fallback.goto(url);
      await fallback.getByRole('heading',{name:'PIXIE DRAFT LAB'}).waitFor();
      await fallback.locator('button.chip span.portrait').first().waitFor();
      await fallback.route('**/data/riot.json',route=>route.abort());
      await fallback.reload();
      await fallback.getByRole('heading',{name:'データを読み込めません'}).waitFor();
    } finally {
      await fallbackContext.close();
    }
    await context.setOffline(true);
    await page.reload();
    await page.getByRole('heading',{name:'設定',exact:true}).waitFor();
    await nav('draft');
    await page.getByRole('heading',{name:'推奨ピック'}).waitFor();
    assert.deepEqual(errors,[]);
    console.log('Chromium: 7画面 × 4幅、入力・編集ダイアログ・検索・保存/復元・CSV・XSS・PWAオフライン確認済み');
  } finally {
    await browser.close();
  }
}
run().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>server.close());
