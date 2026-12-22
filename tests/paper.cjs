// Run from the repository root; optional path points to a downloaded Pages build.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {readFileSync,statSync}=require('node:fs');
const {pathToFileURL}=require('node:url');
const ledger='data/paper_ledger.json', data=require('../'+ledger);
const url=pathToFileURL(process.argv[2]||'index.html').href;
const before=readFileSync(ledger), mtime=statSync(ledger).mtimeMs;
const python=process.env.PYTHON || 'python3';
execFileSync(python,['tests/test_paper.py'],{stdio:'inherit'});
execFileSync(python,['paper_sim.py','--snapshot','data/snapshot.json','--ledger',ledger,'--check'],{stdio:'inherit'});
assert.equal(mtime,statSync(ledger).mtimeMs);
assert.deepEqual(before,readFileSync(ledger));
const errors=[];
const percent=x=>(x>0?'+':'')+(x*100).toFixed(2)+'%';
async function test(br,width,lang) {
  const p=await br.newPage({viewport:{width,height:900},offline:true,reducedMotion:'reduce'});
  p.setDefaultTimeout(8000);
  p.on('pageerror',err=>errors.push(err.message));
  p.on('request',r=>{if(!r.url().startsWith('file:'))errors.push(r.url())});
  await p.goto(url+'?lang='+lang+'#s-paper');
  const box=p.locator('#s-paper');
  await box.waitFor();
  assert.equal(await p.evaluate(()=>SNAPSHOT.asOf),data.asOf);
  assert.deepEqual(await p.evaluate(()=>JSON.parse(JSON.stringify(PAPER_LEDGER))),JSON.parse(JSON.stringify(data)));
  assert.equal(await box.evaluate(s=>s.previousElementSibling.id),'s-rule');
  if(width>=1100){
    assert.equal(await p.locator('#mxBox tr[data-k]').count(),58);
    assert.equal(await p.locator('.dash-tile').count(),56);
    await p.click('#dkToc li[data-t="s-rule"] + li a[data-t="s-paper"]');
  }
  await p.waitForFunction(()=>Math.abs(document.querySelector('#s-paper').getBoundingClientRect().top)<200);
  assert.doesNotMatch(await box.textContent(),/买入|卖出|推荐|操作建议|稳赚|NaN|undefined|Infinity/);
  if(lang==='en')assert.doesNotMatch(await box.textContent(),/[\u4e00-\u9fff]/);
  else assert.match(await box.textContent(),/个人研究，不构成投资建议。/);
  assert.equal(await box.locator('[data-track][aria-pressed=true]').getAttribute('data-track'),'mix_6040_cta');
  assert.equal(await box.locator('#pp-day option').count(),data.live_paper.count);
  assert.ok((await box.locator('.pp-lead').boundingBox()).y<440);
  assert.match(await box.locator('.pp-lead').innerText(),new RegExp(data.asOf));
  assert.equal(await box.locator('.pp-review tbody tr').count(),3);
  assert.equal(await box.locator('.pp-review td:nth-child(3)').allTextContents().then(a=>a.join('')),'———');
  for(const [key,r] of Object.entries(data.live_paper.summary)){
    const btn=box.locator('[data-track="'+key+'"]');
    await btn.click();
    assert.equal(await box.locator('[data-nav="'+key+'"] strong').innerText(),r.nav.toFixed(6));
    const weights=Object.values(r.latest_frozen_weights);
    const long=weights.reduce((a,x)=>a+Math.max(x,0),0),short=weights.reduce((a,x)=>a+Math.max(-x,0),0);
    const risk=await box.locator('.pp-risk strong').allTextContents();
    assert.equal(risk.length,4);
    // Same net weight summed in different orders may round opposite ways at half a bp.
    [long,short,long-short,long+short].forEach((x,j)=>assert.ok(Math.abs(parseFloat(risk[j])-100*x)<.0050001));
    assert.equal(await box.locator('.pp-break tbody tr').count(),key==='bench_6040'?0:16);
    const picks=box.locator('[data-explain]');
    if(await picks.count()) {
      const pick=picks.first(), k=await pick.getAttribute('data-explain');
      await pick.click();
      assert.ok((await box.locator('#pp-driver').innerText()).includes(percent(r.latest_frozen_weights[k])));
    }
    if(lang==='en')assert.doesNotMatch(await box.textContent(),/[\u4e00-\u9fff]/);
    assert.doesNotMatch(await box.textContent(),/NaN|undefined|Infinity/);
    const rows=await box.locator('.pp-weights tbody tr').evaluateAll(rows=>rows.map(tr=>Array.from(tr.cells,c=>c.innerText)));
    assert.equal(rows.length,16);
    for(const [k,h,w] of rows){
      const asset=k.split(' ')[0];
      assert.equal(h,percent(r.latest_held_weights[asset]));
      assert.equal(w,percent(r.latest_frozen_weights[asset]));
    }
  }
  assert.equal(await box.locator('#pp-live-plot polyline').count(),data.live_paper.count>1?4:0);
  await box.locator('[aria-controls=pp-1]').click();
  const dates=data.warmup_replay.cta_clean3.dates;
  assert.deepEqual(await box.locator('#pp-replay-plot polyline').evaluateAll(lines=>lines.map(l=>l.points.length)),Array(4).fill(dates.length));
  const range=box.locator('#pp-replay-plot input');
  await range.press('Home');
  assert.equal(await range.getAttribute('aria-valuetext'),dates[0]);
  await range.press('End');
  assert.equal(await range.getAttribute('aria-valuetext'),data.asOf);
  await box.locator('[aria-controls=pp-2]').click();
  assert.equal(await box.locator('.pp-heat td').count(),32);
  assert.equal(await box.locator('.pp-alert,.pp-ok').count(),4);
  assert.equal(await box.locator('.pp-macro strong').count(),5);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
  if(width>=1100){
    await p.click('#lang');
    await p.locator('html[lang=en] #s-paper').waitFor();
    assert.equal(await box.locator('h2').innerText(),'Paper portfolios');
  }
  console.log(width,lang,'paper positions, replay curves, risk, navigation OK');
  await p.close();
}
async function testJournal(br){
  // Only this browser context receives the fixture, before mount.
  const fixture=JSON.parse(execFileSync(python,['tests/test_paper.py','--journal-fixture'],{maxBuffer:4000000}));
  const p=await br.newPage({offline:true,viewport:{width:390,height:844},reducedMotion:'reduce'});
  p.on('pageerror',e=>errors.push(e.message));
  p.setDefaultTimeout(6000);
  await p.addInitScript(live=>{
    let ledger;
    Object.defineProperty(window,'PAPER_LEDGER',{set(v){ledger={...v,live_paper:live}},get(){return ledger}});
  },fixture);
  await p.goto(url+'?lang=zh#s-paper');
  await p.locator('[data-track=cta_clean3]').click();
  await p.selectOption('#pp-day','0');
  assert.match(await p.innerText('#pp-why'),/增长偏弱/);
  assert.match(await p.innerText('#pp-decision'),/历史投资决策/);
  const rows=()=>p.locator('.pp-review tbody tr').evaluateAll(rr=>rr.map(r=>Array.from(r.cells,c=>c.textContent)));
  const result=await rows();
  [5,20,60].forEach((n,k)=>{
    assert.equal(result[k][1],fixture.records[n+1].date);
    assert.equal(result[k][2],percent(.5*(1.01**n-1)));
    assert.equal(result[k][4],percent(fixture.records[n+1].tracks.cta_clean3.nav/fixture.records[1].tracks.cta_clean3.nav-1));
  });
  await p.click('#pp-forward');
  assert.equal((await rows())[2][2],'—');
  assert.match(await p.innerText('#pp-why'),/增长偏强/);
  for(const action of ['新增多头','加空','减多','减空','反手做多','反手做空','清仓'])
    assert.ok((await p.textContent('#pp-changes')).includes(action),action);
  assert.equal(await p.locator('.pp-parts tbody tr').count(),2); // SGOV + fees
  await p.click('#pp-forward');
  assert.match(await p.innerText('#pp-changes'),/无需调仓/);
  assert.match(await p.innerText('#pp-pnl'),/美股 .*50.00 bp/);
  await p.click('#pp-back');
  assert.equal(await p.inputValue('#pp-day'),'1');
  await p.click('#pp-latest');
  assert.equal(await p.inputValue('#pp-day'),'61');
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),390);
  console.log('62-entry offline journal: dates, frozen signals, changes, attribution and 5/20/60 sessions OK');
  await p.close();
}
(async()=>{
  const br=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'});
  try {
    await test(br,1440,'zh');
    await test(br,390,'en');
    await test(br,375,'zh');
    await testJournal(br);
    assert.deepEqual(errors,[]);
  } finally {await br.close()}
})().catch(e=>{console.error(e.stack.slice(0,600));process.exitCode=1});
