// Run from repository root: NODE_PATH=/app/node_modules node tests/verify.cjs
const {chromium} = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const snapshot = JSON.parse(fs.readFileSync('data/snapshot.json'));
const extra = Object.keys(require('../data/china.json').indexed).filter(k=>k!=='eq').length;
const board = fs.readFileSync('index.html', 'utf8');
const url = pathToFileURL(path.resolve('index.html')).href;
const out = 'test-results';
fs.mkdirSync(out, {recursive: true});
const settings = {executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
                  args: ['--disable-dev-shm-usage']};
const errors = [], requests = [], results = [];
let browser;
async function newPage(width, height, lang='zh') {
  const p = await browser.newPage({viewport:{width,height}, locale:lang==='zh'?'zh-CN':'en-US',
    timezoneId:'Asia/Shanghai', offline:true, reducedMotion:'reduce', serviceWorkers:'block'}); await p.addInitScript(()=>{try{localStorage.setItem('gtm-more','on')}catch(e){}});
  p.setDefaultTimeout(5500);
  p.on('pageerror', err => errors.push(err.message.slice(0,150)));
  p.on('request', req => { if (!req.url().startsWith('file:')) requests.push(req.url().slice(0,100)); });
  return p;
}
async function test(width,height,lang,deep) {
  const tag = width+'-'+lang;
  const p = await newPage(width,height,lang);
  const r = {tag};
  async function shot(view) {
    await p.mouse.move(2,2);
    await p.screenshot({path:out+'/'+tag+'-'+view+'.png',animations:'disabled'});
  }
  const click = s => p.locator(s).first().click();
  const toc = '#dkToc a:not(.dk-si):visible';
  async function go(id) {
    await click('#dkToc a[data-t="'+id+'"]');
    await p.waitForFunction(id=>{
      const a = document.querySelector('#dkToc a[data-t="'+id+'"]');
      const y = document.getElementById(id).getBoundingClientRect().top;
      return a.classList.contains('on') && y>=-2 && y<innerHeight;
    },id);
  }
  try {
    await p.goto(url);
    await p.evaluate(()=>document.fonts.ready);
    assert.equal(await p.locator('html').getAttribute('lang'),lang==='zh'?'zh-CN':'en');
    assert.equal(await p.evaluate(()=>document.documentElement.classList.contains('desk')),width>=1100);
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
    assert.equal(await p.evaluate(()=>SNAPSHOT.asOf), snapshot.asOf);
    if (lang==='zh' && deep)
      assert.deepEqual(await p.evaluate(()=>JSON.parse(JSON.stringify(SNAPSHOT))),snapshot);
    await shot('home');
    if (width<1100) {
      await click('.br.cyc[data-k=LQD]');
      await p.locator('#drawer.on').waitFor();
      assert.match(await p.locator('#dbody').innerText(),/LQD/);
      r.drawerOverflow = await p.locator('#drawer').evaluate(d=>d.scrollWidth-d.clientWidth);
      assert.equal(r.drawerOverflow,0);
      await shot('detail');
    } else {
      const ids = await p.locator(toc).evaluateAll(aa=>aa.map(a=>a.dataset.t));
      assert.equal(new Set(ids).size,18);
      assert.equal(await p.locator('#mxBox tr[data-k]').count(),snapshot.assets.length+extra);
      if (deep) {
        for (const id of ids) await go(id);
        r.nav=ids.length;
      }
      await go('s-matrix');
      const bonds = deep?['SHY','IEF','TLT','TIP','HYG','EMB','LQD']:['LQD'];
      for (const k of bonds) {
        await click('#mxBox tr[data-k="'+k+'"]');
        await p.locator('#drawer.on .ba-tab tbody tr').first().waitFor();
        assert.ok((await p.locator('#drawer .dg').first().innerText()).includes(k));
        assert.equal(await p.locator('#drawer .ba-tab tbody tr').count(),6);
        if (k==='LQD' && deep) {
          await shot('detail');
          await click('#deskBondTools>summary');
          for (const mode of ['all','tr','er','rt']) {
            await click('#bondBtns [data-m="'+mode+'"]');
            assert.equal(await p.locator('#bondBtns [aria-pressed=true]').getAttribute('data-m'),mode);
            assert.equal(await p.locator('#bondBox tr[data-k]').count(),8);
          }
          r.modes = 4;
          await click('#bondBtns button');
          await p.evaluate(()=>drawer.scrollTop+=document.querySelector('#deskBondTools').getBoundingClientRect().top-30);
          await shot('advanced');
        }
        await p.keyboard.press('Escape');
        await p.locator('#drawer.on').waitFor({state:'hidden'});
      }
      r.bonds=bonds.length;
      if (deep) {
        await go('dk-a-views');
        const latest=p.locator('.rc-row').first();
        await latest.locator('summary').click();
        assert.ok((await latest.locator('.rc-txt').innerText()).length>20);
        await latest.locator('summary').click();
        await go('s-track');
        const row=p.locator('.lg[data-v]').first();
        await row.hover();
        await p.locator('#tip.on .vt').waitFor();
        assert.ok((await p.locator('#tip.on .vt').innerText()).length>20);
        r.views = await p.locator('.lg[data-v]').count();
        const win = p.locator('#winBtns button[aria-pressed=false]').first();
        const key = await win.count()?await win.getAttribute('data-w'):await p.locator('#winBtns button').first().getAttribute('data-w');
        const btn=p.locator('#winBtns button[data-w="'+key+'"]');
        const state=await btn.getAttribute('aria-pressed');
        await btn.click();
        assert.notEqual(await btn.getAttribute('aria-pressed'),state);
        await btn.click();
        await click('#lang');
        await p.locator(lang==='zh'?'html[lang="en"] #dkToc':'html[lang="zh-CN"] #dkToc').waitFor();
        r.switch=true;
      }
    }
    results.push(r);
    console.log(r);
  } finally {await p.context().close();}
}
async function splitScreen(lang) {
  const p=await newPage(910,900,lang);
  try {
    await p.goto(url+'?layout=desk');
    await p.locator('#dkSnap').waitFor();
    const fits=await p.evaluate(()=>{
      const bar=document.querySelector('#dkBar'), rect=bar.getBoundingClientRect();
      return bar.scrollWidth<=bar.clientWidth && [...bar.querySelectorAll('button:not(#ctrlMore)')].every(b=>{
        const r=b.getBoundingClientRect();
        return r.width>0 && r.top>=rect.top && r.bottom<=rect.bottom && r.right<=innerWidth;
      });
    });
    assert.ok(fits,'split screen toolbar: '+lang);
    await p.screenshot({path:out+'/split-'+lang+'.png'});
    await p.click('#customBtn');
    await p.fill('#winCount','100');
    await p.click('#winApply');
    assert.match(await p.locator('#dkDate').textContent(),/100/);
    console.log('910 desk',lang,'OK');
  } finally {await p.context().close();}
}
async function sandbox() {
  const p = await newPage(1440,852);
  try {
    await p.setContent('<iframe width="1440" height="852" sandbox="allow-scripts"></iframe>');
    await p.locator('iframe').evaluate((el,html)=>el.srcdoc=html,board);
    const f=p.frameLocator('iframe');
    await f.locator('#dkToc').waitFor();
    await f.locator('#customBtn').click();
    await f.locator('#winCount').fill('50');
    await f.locator('#winApply').click();
    assert.equal(await f.locator('#customBtn').getAttribute('aria-pressed'),'true');
    await f.locator('#lang').click();
    await f.locator('html[lang=en] #dkToc').waitFor();
    assert.equal(await f.locator('#mxBox tr[data-k]').count(), snapshot.assets.length+extra);
    console.log('sandbox OK');
  } finally {await p.context().close();}
}
async function handoff() {
  const dir = fs.mkdtempSync(path.join(out,'handoff-'));
  const p = await newPage(1440,852);
  try {
    for (const name of ['index.html','app.js']) fs.copyFileSync('dist/driven/'+name,dir+'/'+name);
    const fixture = structuredClone(snapshot);
    fixture.testOnly = 'external data.js';
    fs.writeFileSync(dir+'/data.js','window.SNAPSHOT='+JSON.stringify(fixture)+';');
    await p.goto(pathToFileURL(path.resolve(dir,'index.html')).href);
    await p.locator('#dkToc').waitFor();
    assert.equal(await p.evaluate(()=>SNAPSHOT.testOnly),fixture.testOnly);
    assert.equal(await p.locator('#mxBox tr[data-k]').count(),fixture.assets.length+extra);
    await p.locator('#mxBox tr[data-k=LQD]').click();
    await p.locator('#drawer.on .ba-tab tbody tr').first().waitFor();
    console.log('UI handoff + replacement data.js OK');
  } finally {await p.context().close(); fs.rmSync(dir,{recursive:true,force:true});}
}
(async()=>{
  browser=await chromium.launch(settings);
  try {
    for (const args of [[1440,852,'zh',true],[1280,672,'en',true],[1100,812,'zh'],
                         [1099,812,'zh'],[390,796,'zh'],[390,796,'en']]) await test(...args);
    await splitScreen('zh'); await splitScreen('en');
    await sandbox();
    await handoff();
    assert.deepEqual(errors,[]);
    assert.deepEqual(requests,[]);
    console.log('No network requests or page errors');
    fs.writeFileSync(out+'/checks.json',JSON.stringify({results,errors,requests},null,2));
  } finally {await browser.close();}
})().catch(err=>{console.error(err.message.slice(0,500),err.stack.split('\n').filter(s=>s.includes('verify.cjs')).slice(0,3));process.exitCode=1;});
