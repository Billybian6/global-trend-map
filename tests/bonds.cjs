const {chromium} = require('playwright-core');
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const data = require('../data/snapshot.json');
const url = pathToFileURL(process.cwd()+'/index.html').href;
const errors = [];
const amount = s=>parseFloat(s.replace('−','-'));
function near(s,x) {
  assert.ok(Math.abs(amount(s)-100*x)<=.005001, s+' != '+x);
}
async function inspect(br,width,lang) {
  const p=await br.newPage({viewport:{width,height:940},offline:true,hasTouch:width<500,
    reducedMotion:'reduce',locale:lang,serviceWorkers:'block'});
  p.setDefaultTimeout(4500);
  p.on('pageerror',e=>errors.push(e.message.slice(0,80)));
  p.on('request',r=>{if(!r.url().startsWith('file:'))errors.push('network')});
  await p.goto(url+'?lang='+lang+'#bond-SHY');
  const d=p.locator('#drawer'), tip=p.locator('.bv-tooltip');
  const click=s=>d.locator(s).click();
  const plot=d.locator('.bv-breakdown .bv-plot');
  await plot.waitFor();
  assert.doesNotMatch(await d.innerText(),/估算层|可观测层|observed layer/i);
  const r=await plot.boundingBox();
  if(width<500) {
    const cdp=await p.context().newCDPSession(p);
    for(const [type,f] of [['touchStart',.25],['touchMove',.7],['touchMove',.999],['touchEnd',0]]) {
      await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:f?[{x:r.x+r.width*f,y:r.y+60}]:[]});
      if(f){
        await tip.waitFor();
        if(f<.9) assert.notEqual(await tip.locator('strong').innerText(),data.asOf);
      }
    }
  } else await plot.hover({position:{x:r.width-1,y:65}});
  await tip.waitFor();
  assert.equal(await tip.locator('strong').innerText(),data.asOf);
  const px=data.px.close.SHY, raw=data.bx.raw.SHY, cash=data.bx.cash.c, end=px.length-1, start=end-252;
  let price=0;
  for(let i=start+1;i<=end;i++)price+=px[i-1]/px[start]*(raw[i]/raw[i-1]-1);
  const total=px[end]/px[start]-1,sg=cash[end]/cash[start]-1;
  const values=await tip.locator('b').allTextContents();
  assert.equal(values.length,5);
  [total,total-price,price,sg,total-sg].forEach((v,i)=>near(values[i],v));
  await click('[data-bv=cash]');
  assert.equal(await plot.locator('.bv-cash').count(),1);
  await click('[data-bv=n][data-value="0"]');
  await plot.press('Home');
  assert.equal(await tip.locator('strong').innerText(),data.px.dates[0]);
  await plot.press('ArrowRight');
  assert.equal(await tip.locator('strong').innerText(),data.px.dates[1]);
  const env=d.locator('.bv-environment'), top=env.locator('.bv-plot').first();
  assert.ok(await top.locator('.bv-up').count()>0 && await top.locator('.bv-down').count()>0);
  await click('[data-bv=gap][data-value="1"]');
  assert.equal(await top.locator('.bv-gap').count(),1);
  await click('[data-bv=horizon][data-value="252"]');
  await top.scrollIntoViewIfNeeded();
        await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  await top.press('End');
  assert.equal(await env.locator('.bv-cursor:visible').count(),2);
  assert.match(await tip.innerText(),/4.25%/);
  assert.match(await tip.innerText(),/2026-12-10/);
  await click('[data-bv=shade]');
  assert.equal(await env.locator('rect').count(),0);
  await click('.bv-advanced > summary');
  assert.ok(await d.locator('.bv-advanced .ba-wf').count()>0);
  await click('.ba-history summary');
  await d.locator('#bchD svg').waitFor();
  assert.equal(await d.evaluate(el=>el.scrollWidth-el.clientWidth),0);
  await p.keyboard.press('Escape');
  if (width>1000) {
    for(const key of ['SHY','IEF','TLT','TIP','LQD','HYG','EMB']) {
      await p.locator('#mxBox tr[data-k="'+key+'"]').click();
      const rows=await d.locator('.ba-tab tbody tr').evaluateAll(rs=>rs.map(r=>Array.from(r.cells,c=>c.textContent)));
      assert.equal(rows.length,6);
      const px=data.px.close[key], raw=data.bx.raw[key], cash=data.bx.cash.c, b=px.length-1;
      for(const [i,n] of [21,63,126,252,756,b].entries()){
        const a=b-n;
        let price=0;
        for(let t=a+1;t<=b;t++) price+=px[t-1]/px[a]*(raw[t]/raw[t-1]-1);
        const total=px[b]/px[a]-1, sg=cash[b]/cash[a]-1;
        [total,total-price,price,sg,total-sg].forEach((v,j)=>near(rows[i][j+1],v));
      }
      if(['HYG','LQD','EMB'].includes(key)) {
        assert.equal(await env.locator('.bv-plot').count(),3);
        await top.scrollIntoViewIfNeeded();
        await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
        await top.press('End');
        assert.equal(await env.locator('.bv-cursor:visible').count(),3);
        assert.equal((await tip.locator('b').allTextContents())[5],'—');
      }
      await p.keyboard.press('Escape');
    }
  } else {
    await p.locator('#baEtf [data-value=LQD]').click();
    assert.match(await p.locator('#baHead').innerText(),/LQD/);
  }
  console.log(width,lang,'OK');
  await p.close();
}
(async()=>{
  const br=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'});
  try {
    await inspect(br,1440,'zh');
    await inspect(br,390,'en');
    assert.deepEqual(errors,[]);
  } finally {await br.close()}
})().catch(e=>{console.error(e.stack.slice(0,450));process.exitCode=1});
