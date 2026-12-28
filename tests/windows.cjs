// NODE_PATH=/app/node_modules node tests/windows.cjs [path to a board with external data.js]
const {chromium} = require('playwright-core');
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const path = require('node:path');
const fs = require('node:fs');
const source = process.argv[2] || 'index.html';
const url = pathToFileURL(path.resolve(source)).href;
fs.mkdirSync('test-results',{recursive:true});
const errors=[];

// Independent price-to-score check, not using the application’s rolling SD or cached scores.
function score(prices, inv, periods, offset=0) {
  const p=prices.slice(0,prices.length-offset).map(x=>inv?1/x:x);
  const ret=p.slice(-252).map((v,i)=>Math.log(v/p.at(i-253)));
  const mean=ret.reduce((a,b)=>a+b)/252;
  const sd=Math.sqrt(ret.reduce((sum,x)=>sum+(x-mean)**2,0)/251);
  return periods.reduce((s,n)=>s+Math.log(p.at(-1)/p.at(-1-n))/sd/Math.sqrt(n),0)/periods.length;
}
async function test(browser,width,lang,full) {
  const p=await browser.newPage({viewport:{width,height:820},locale:lang,offline:true,reducedMotion:'reduce'}); await p.addInitScript(()=>{try{localStorage.setItem('gtm-more','on')}catch(e){}});
  p.setDefaultTimeout(5000);
  p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(()=>localStorage.setItem('gtm-win','1m,3m,6m,12m'));
  await p.goto(url);
  const equations=p.locator('#rules .rule').first().locator('.trend-equations');
  assert.equal(await equations.locator('math[aria-label]').count(),2);
  assert.equal(await equations.locator('msqrt').textContent(),'n');
  assert.equal(await equations.locator('munderover').textContent(),'∑i=1k');
  assert.ok(await equations.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'formula overflow');
  const desktop=width>=1100;
  const {assets,px}=await p.evaluate(()=>({assets:SNAPSHOT.assets,px:SNAPSHOT.px}));
  const globalAssets=assets.slice();
  const cn=require('../data/china.json');
  if (cn.asOf===px.dates.at(-1)) {
    for (const id of ['growth','value',...Object.keys(cn.fresh)]) {
      const k=cn.wsd[id];
      assets.push({k}); if(cn.fresh[id]) globalAssets.push({k}); px.close[k]=cn.indexed[id];
    }
  }
  const d=px.dates,L=d.length-1;
  const selected=box=>p.locator('#'+box+' [data-w][aria-pressed=true]').evaluateAll(a=>a.map(b=>b.dataset.w));
  const curves=()=>p.evaluate(()=>[ruleSub.textContent,...Array.from(document.querySelectorAll('#ruleChart path,#longChart path'),v=>v.getAttribute('d'))]);
  const choose=k=>p.click('#winBtns [data-w="'+k+'"]');
  const months=['1m','3m','6m','12m'];
  const initial=await curves();
  assert.ok(initial.length>2);
  assert.deepEqual(await selected('winBtns'),['3m']);
  assert.deepEqual(await selected('ruleWindows'),months);
  const check=async(periods)=>{
    const rows=await p.locator(desktop?'#mxBox tr[data-k]':'.br.cyc[data-k]').evaluateAll(els=>els.map(r=>[r.dataset.k,r.querySelector('.c-s,.v').textContent,r.querySelectorAll('.c-w,.cw').length]));
    assert.equal(rows.length,assets.length);
    if (desktop) {
      const map = await p.locator('.dash-tile,#cnQuick .cn-tile').evaluateAll(els => Object.fromEntries(els.map(b=>[b.dataset.k,b.querySelector('b').textContent])));
      for (const [k,value] of rows) assert.equal(map[k].replace('*',''),value);
    }
    for(const [k,value,cells] of rows) {
      assert.equal(cells,5);
      if (periods.some(n=>px.close[k].at(-1-n)==null)) {
        assert.match(value,/—|缺数据|不足|No data|n.a/i);continue;
      }
      const expected=score(px.close[k],assets.find(a=>a.k===k).inv,periods);
      const actual=Number(value.replace('−','-'));
      assert.ok(Math.abs(actual-expected)<0.005001,k+' '+periods+' '+value+' vs '+expected);
    }
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth &&
      [...document.querySelectorAll('#winBtns button')].every(b=>b.getBoundingClientRect().left>=0 && b.getBoundingClientRect().right<=innerWidth)));
    assert.deepEqual(errors,[]);
  };
  const custom=async(kind,value)=>{
    await p.click('#customBtn');
    await p.selectOption('#winKind',kind);
    if (kind!=='ytd') await p.fill(kind==='days'?'#winCount':'#winDate',String(value));
    await p.click('#winApply');
    assert.equal(await p.locator('#customBtn').getAttribute('aria-pressed'),'true');
  };
  await check([63]);
  await choose('1w'); await check([5]);
  await p.click('#mixBtn');
  assert.deepEqual(await selected('winBtns'),months);
  await check([21,63,126,252]);
  await choose('1m'); await check([63,126,252]);
  await p.click('#mixBtn'); await check([5]);
  await custom('days',40); await check([40]);
  await p.reload(); await check([40]);
  await p.click('#customBtn');
  for(const bad of ['0','2.5',String(L+1),'']) {
    await p.fill('#winCount',bad);
    assert.ok(await p.isDisabled('#winApply'));
  }
  await p.keyboard.press('Escape');
  await check([40]);
  if(full) {
    for(const n of [1,L,756]) {await custom('days',n); await check([n]);}
    await custom('ytd');
    await check([L-d.findLastIndex(t=>t.slice(0,4)<d[L].slice(0,4))]);
    // Non-trading day: the first available close on or after the date is the base.
    const start=d.findLastIndex((t,i)=>i<L-7 && new Date(t+'T00:00:00Z').getUTCDay()===1);
    const sunday=new Date(Date.parse(d[start])-86400000).toISOString().slice(0,10);
    await custom('since',sunday); await check([L-start]);
    assert.ok((await p.textContent('#winPreview')).includes(d[start]));
    if(desktop){
      assert.equal(Number(await p.textContent('#dashRank')),L-start);
      assert.equal(await p.locator('#dashHistory svg').count(),0);
      const meanAbs=offset=>globalAssets.reduce((sum,a)=>sum+Math.abs(score(px.close[a.k],a.inv,[L-start-offset],offset)),0)/globalAssets.length;
      const change=Number((await p.textContent('#dashDelta')).replace('−','-'));
      assert.ok(Math.abs(change-(meanAbs(0)-meanAbs(1)))<.005001);
      await p.click('#dkToc [data-t="s-matrix"]');
      await p.screenshot({path:'test-results/matrix-'+width+'.png'});
      await p.click('#mxBox tr[data-k="SHY"]');
      await p.locator('#drawer.on .bv-advanced summary').first().click();
      assert.ok((await p.textContent('#drawer .bv-advanced')).includes(d[start]));
      await p.keyboard.press('Escape');
    }
    assert.ok(JSON.stringify(await curves())===JSON.stringify(initial),'observation must not affect strategy');
    await p.click('#ruleWindows [data-w="1m"]');
    assert.notEqual((await curves())[0],initial[0]);
    await check([L-start]);
    await p.reload();
    assert.deepEqual(await selected('ruleWindows'),['3m','6m','12m']);
    await check([L-start]);
    await custom('since',d[L-1]); await check([1]);
    await choose('1m'); await check([21]);
    await p.click('#mixBtn');
    assert.deepEqual(await selected('winBtns'),['3m','6m','12m']);
    for(const k of ['3m','6m','12m']) await choose(k);
    assert.deepEqual(await selected('winBtns'),['12m']);
    await check([252]);
  }
  await p.click('#customBtn');
  await p.screenshot({path:'test-results/custom-'+width+'-'+lang+'.png'});
  await p.context().close();
  console.log(width,lang,assets.length,'assets OK');
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--disable-dev-shm-usage']});
  try {
    for(const args of [[1100,'zh-CN',true],[390,'en-US',true],[320,'zh-CN'],[1440,'en-US']])await test(browser,...args);
    assert.deepEqual(errors,[]);
  }finally{await browser.close();}
})().catch(e=>{console.error(errors,e.stack.slice(0,550));process.exitCode=1;});
