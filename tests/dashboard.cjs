// NODE_PATH=/app/node_modules node tests/dashboard.cjs [offline HTML or extracted handoff] [optional baseline JSON]
const { chromium } = require('playwright-core');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const url = pathToFileURL(path.resolve(process.argv[2] || 'index.html')).href;
const baseline = process.argv[3] && JSON.parse(fs.readFileSync(process.argv[3]));
const errors = [];

async function check(browser,width,height,lang) {
  const page = await browser.newPage({viewport:{width,height},offline:true,locale:lang,reducedMotion:'reduce'});
  page.setDefaultTimeout(6000);
  page.on('pageerror',e => errors.push(e.message));
  try {
    await page.goto(url+'?layout=desk');
    await page.evaluate(()=>document.fonts.ready);
    const first = await page.textContent('#dashView');
    const count = await page.evaluate(()=>SNAPSHOT.assets.length)+Object.keys(require('../data/china.json').fresh).length;
    // News then views are open; everything below the overview starts folded.
    assert.equal(await page.locator('.dash-fold[open]').count(),await page.locator('.dash-fold:not([hidden])').count());
    assert.ok(await page.evaluate(()=>!!(document.getElementById('dk-a-news').compareDocumentPosition(document.getElementById('dk-a-views'))&Node.DOCUMENT_POSITION_FOLLOWING)));
    assert.ok((await page.textContent('#dk-a-views .dk-basis')).includes('48'));
    for (const id of ['s-china','s-matrix','s-track','s-rule']) assert.ok(await page.locator('#'+id).isHidden(),id+' folded');
    assert.equal(await page.locator('#winBtns [data-w][aria-pressed=true]').getAttribute('data-w'),'3m');
    for (const key of ['3m','1w','6m','12m','1m']) {
      await page.click('#winBtns [data-w="'+key+'"]');
      await page.mouse.move(0,0);
      const state = await page.evaluate(() => {
        const all = s=>Array.from(document.querySelectorAll(s));
        const codes = s=>all(s).map(b=>b.dataset.k).sort();
        return {
          tiles:all('.dash-tile').map(b=>[b.dataset.k,b.querySelector('b').textContent,b.classList[1],getComputedStyle(b).backgroundColor]),
          matrix:Object.fromEntries(all('#mxBox tr[data-k]').map(r=>[r.dataset.k,r.querySelector('.c-s').textContent])),
          marks:codes('.dash-tile.changed'),moves:codes('.dash-move'),detail:codes('#today .tn'),
          total:+dashCount.textContent,rank:dashRank.textContent,now:dashStrength.querySelector('b').textContent,
          counts:all('.dash-parts b').map(b=>+b.textContent),
          hist:all('#dashHistory [data-count]').reduce((n,b)=>n+Number(b.dataset.count),0),
          right:document.documentElement.scrollWidth,bottom:dashTiles.getBoundingClientRect().bottom,
          overflow:all('.dash-tile,.dash-move,.dash-top>div,.dash-group>div').filter(b=>b.scrollWidth>b.clientWidth+1).map(b=>b.innerText)
        };
      });
      assert.equal(state.right,width);
      assert.ok(state.bottom<=height,'all tiles in first screen at '+width);
      assert.deepEqual(state.overflow,[]);
      assert.equal(state.tiles.length,count);
      assert.equal(new Set(state.tiles.map(r=>r[0])).size,count);
      assert.deepEqual(state.marks,state.moves);
      assert.deepEqual(state.marks,state.detail);
      assert.equal(state.total,state.marks.length);
      const edge = await page.evaluate(()=>({
        folded:Array.from(document.querySelectorAll('.dash-edge .dash-move')).map(b=>b.dataset.k).sort(),
        flagged:Array.from(document.querySelectorAll('#today .tv.edge .tn')).map(b=>b.dataset.k).sort(),
        open:document.querySelectorAll('.dash-edge[open]').length
      }));
      assert.deepEqual(edge.folded,edge.flagged);
      assert.equal(edge.open,0);
      assert.equal(state.counts.reduce((s,n)=>s+n,0),count);
      const base = baseline?.[key];
      if (base) {
        assert.deepEqual(state.marks,base.c.map(e=>e.k).sort());
        assert.equal(state.rank,base.p+'%');
        assert.equal(state.now,base.t.at(-1).toFixed(3));
        assert.equal(state.hist,base.dist.length);
        assert.deepEqual(state.counts,[1,0,-1].map(d=>base.r.filter(x=>x.d===d).length));
      }
      for (const [k,val,level,bg] of state.tiles) {
        assert.equal(val,state.matrix[k]);
        assert.notEqual(bg,'rgba(0, 0, 0, 0)');
        if (base) {
          const x = base.r.find(x=>x.k===k);
          assert.equal(level,'heat-'+x.lv);
          assert.ok(Math.abs(Number(val.replace('−','-'))-x.s)<.005001);
        }
      }
      assert.equal(await page.textContent('#dashView'),first);
      if (key==='1w' && await page.isVisible('#dashScroll')) {
        await page.click('#dashScroll');
        assert.ok(await page.locator('#dashChanges').evaluate(b=>b.scrollTop>0));
      }
      if (key==='1m'||key==='3m') await page.screenshot({path:`test-results/home-${width}-${lang}-${key}.png`});
    }
    await page.click('[data-weight=group]');
    const weights = await page.locator('.dash-parts b').allTextContents();
    assert.ok(weights.every(s=>s.endsWith('%')));
    if (baseline) assert.deepEqual(weights,baseline['1m'].g.map(v=>Math.round(v*100)+'%'));
    if (await page.locator('.dash-edge').count()) {
      await page.click('.dash-edge>summary');
      await page.evaluate(()=>window.dispatchEvent(new Event('resize')));
      await page.waitForTimeout(350);
      assert.equal(await page.locator('.dash-edge[open]').count(),1,'stays open across redraws');
      await page.click('.dash-edge>summary');
    }
    await page.click('#dashFocus');
    assert.ok(await page.locator('.dash-tile:not(.changed)').first().evaluate(b=>Number(getComputedStyle(b).opacity)<1));
    await page.click('#dashFocus');
    // In stacked layouts scrolling dismisses tooltips. Finish scrolling before moving the pointer.
    const move = page.locator('.dash-move').first();
    await page.mouse.move(0,0);
    await move.scrollIntoViewIfNeeded();
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
    await move.hover();
    await page.locator('#tip.on').waitFor();
    assert.equal(await page.locator('.dash-tile.linked.changed').count(),1);
    await page.locator('.dash-move').first().click();
    await page.locator('#drawer.on .dchart').waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.dash-move:focus').count(),1);
    await page.click('.dash-tile[data-k=SPY]');
    assert.equal(await page.locator('#drawer.on .dtab').first().locator('tr:first-child th').count(),6);
    await page.keyboard.press('Escape');
    await page.click('.dash-tile[data-k=SHY]');
    await page.locator('#drawer.on .ba-tab').first().waitFor();
    await page.keyboard.press('Escape');
    await page.click('#dashView');
    assert.ok(await page.locator('#dkViews .rc-row').count()>1);
    await page.click('#dashView');
    for (const id of ['dkCalBox','dkNewsBox']) {
      if (!await page.isVisible('#'+id)) continue;
      assert.ok(await page.locator('#'+id+' .screen').isVisible());
      await page.click('#'+id+'>summary');
      assert.ok(await page.locator('#'+id+' .screen').isHidden());
      await page.click('#'+id+'>summary');
    }
    await page.click('.dk-more>summary');
    assert.ok(await page.isVisible('#today'));
    // Contents links unfold on demand; the button choice survives a reload.
    if (await page.locator('#dkToc a[data-t=s-track]').isVisible()) {
      await page.click('#dkToc a[data-t=s-track]');
      await page.locator('#s-track').waitFor();
      await page.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));
    }
    if (await page.getAttribute('#dashMore','aria-expanded')!=='true') await page.click('#dashMore');
    assert.ok(await page.locator('#s-rule').isVisible());
    await page.click('#dashMore');
    assert.ok(await page.locator('#s-rule').isHidden());
    await page.click('#dashMore');
    await page.reload();
    assert.ok(await page.locator('#s-rule').isVisible());
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
    await page.evaluate(()=>localStorage.setItem('gtm-more','off'));
    await page.goto(url+'?layout=desk#s-track');
    await page.reload();
    assert.ok(await page.locator('#s-track').isVisible(),'deep link unfolds');
    assert.deepEqual(errors,[]);
    console.log(width,lang,5*count,'tile values and states, comparisons, interactions OK');
  } finally {await page.close()}
}
(async()=>{
  fs.mkdirSync('test-results',{recursive:true});
  const b=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--disable-dev-shm-usage']});
  try {
    for (const args of [[1440,900,'zh-CN'],[1100,768,'zh-CN'],[1280,720,'en-US'],[910,900,'zh-CN']]) await check(b,...args);
  } finally {await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
