// Reconcile the displayed figures independently from the attribution engine.
// Pass a Pages URL for a live check; otherwise run offline.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict');
const c=require('../data/china.json'),b=require('../data/cny-bonds.json');
const live=process.argv[2],base=live||'file://'+process.cwd()+'/index.html';
const last=c.axis.length-1, ytd=last-c.axis.indexOf(c.periods.ytd.start);
const windows=[5,21,63,126,ytd,252,756,0],errors=[];
function reference(id,n) {
  const p=c.indexed[id], j=n?last-n:p.findIndex(x=>x>0);
  const total=p[last]/p[j]-1,cash=b.cash[last]/b.cash[j]-1;
  let dist=0;
  for(const [d,v] of Object.entries(b.dist[id])){
    const i=c.axis.indexOf(d);
    if(i>j)dist+=v*p[i-1]/p[j];
  }
  return [total,dist,total-dist,cash,total-cash];
}
const near=(s,v)=>assert.ok(Math.abs(parseFloat(s.replace('−','-'))-100*v)<=.005001,s+' vs '+v*100);
async function verify(br,width,lang) {
  const p=await br.newPage({offline:!live,viewport:{width,height:920},reducedMotion:'reduce',hasTouch:width<500});
  p.on('pageerror',e=>errors.push(e.message));
  p.setDefaultTimeout(live?15000:5000);
  await p.goto(base+'?lang='+lang+'&v=44#cnIncome');
  assert.equal(await p.locator('meta[name=gtm-version]').getAttribute('content'),'v44');
  const box=p.locator('#cnIncome'),d=p.locator('#drawer'),env=d.locator('.bv-environment');
  await box.waitFor();
  assert.equal(await box.locator('tbody tr').count(),8);
  for(const key of ['1w','1m','6m','12m','ytd','3m']){
    await box.locator('[data-value="'+key+'"]').click();
    const n=last-c.axis.indexOf(c.periods[key].start);
    assert.ok((await box.innerText()).includes(c.periods[key].start));
    for(const id of Object.keys(b.dist)){
      const row=await box.locator('[data-income="'+c.wsd[id]+'"] td').allTextContents();
      const ref=reference(id,n);
      [0,1,2,4].forEach((j,i)=>near(row[i],ref[j]));
    }
  }
  for(const id of Object.keys(b.dist)){
    const k=c.wsd[id];
    await box.locator('[data-income="'+k+'"] button').click();
    await d.locator('.bv-title').waitFor();
    assert.equal(await d.locator('[data-bv=n][aria-pressed=true]').getAttribute('data-value'),'63');
    assert.doesNotMatch(await d.textContent(),/SGOV|美联储|Fed target|UST yield|undefined|NaN|TIP /);
    const rows=await d.locator('.ba-tab tbody tr').evaluateAll(rs=>rs.map(r=>[...r.cells].slice(1).map(x=>x.textContent)));
    assert.equal(rows.length,windows.length);
    windows.forEach((n,i)=>reference(id,n).forEach((v,j)=>near(rows[i][j],v)));
    for(const n of (live?[252,0]:windows)) {
      await d.locator('[data-bv=n][data-value="'+n+'"]').click();
      const metrics=await d.locator('.bv-metrics b').allTextContents();
      metrics.forEach((s,i)=>near(s,reference(id,n)[i]));
      if(!n)assert.ok((await d.locator('.bv-range').innerText()).startsWith(c.axis[c.indexed[id].findIndex(x=>x>0)]));
    }
    await d.locator('.bv-advanced > summary').click();
    assert.equal(await d.locator('.bv-advanced .ba-wf').count(),id==='convert'?1:3);
    const nplots=['corp','lgfv'].includes(id)?3:2;
    assert.equal(await env.locator('.bv-plot').count(),nplots);
    assert.equal(await env.locator('.bv-funding').count(),1);
    if(id==='corp'){
      await env.locator('[data-bv=gap][data-value="1"]').click();
      await env.locator('[data-bv=horizon][data-value="252"]').click();
      assert.equal(await env.locator('.bv-gap').count(),1);
      const plot=env.locator('.bv-plot').last();
      await plot.scrollIntoViewIfNeeded();
      await p.waitForTimeout(120);
      await plot.press('End');
      assert.equal(await env.locator('.bv-cursor:visible').count(),3);
      const tip=await p.locator('.bv-tooltip').innerText();
      assert.ok(tip.includes('DR007')&&tip.includes(b.drEnd.toFixed(2)+'%')&&tip.includes(Math.round(100*(c.yields[5]-c.yields[1]))+' bp'));
      await env.locator('[data-bv=shade]').click();
      assert.equal(await env.locator('rect').count(),0);
    }
    await d.locator('.ba-history summary').click();
    await d.locator('#bchD svg').waitFor();
    if(width>1100 && id==='convert'){
      await d.locator('#deskBondTools > summary').click();
      for(const mode of ['rt','er','tr','all']){
        await d.locator('[data-m="'+mode+'"]').click();
        assert.equal(await d.locator('#bondBox tr[data-k]').count(),8);
        assert.equal(await d.locator('#bondBox tr[data-k="SHY"]').count(),0);
      }
    }
    assert.equal(await d.evaluate(e=>e.scrollWidth-e.clientWidth),0);
    await p.keyboard.press('Escape');
  }
  if(width<500){
    await p.click('#baMarket [data-value="511260.SH"]');
    assert.equal(await p.locator('#baEtf button').count(),8);
    await p.click('#baEtf [data-value="511030.SH"]');
    assert.match(await p.locator('#baBox').innerText(),/DR001/);
    assert.equal(await p.locator('#bondBox tr[data-k="511030.SH"]').count(),1);
    await p.click('#baMarket [data-value="TLT"]');
    assert.match(await p.locator('#baBox').innerText(),/SGOV/);
    assert.equal(await p.locator('#bondBox tr[data-k="511030.SH"]').count(),0);
  }
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
  await p.goto(base+'?lang='+lang+'&v=44#bond-511090.SH');
  await d.locator('.bv-title').waitFor();
  assert.match(await d.locator('.dg').first().innerText(),/511090/);
  console.log(width,lang,'8 ETFs × 8 periods, 6 overview windows, charts and peer comparison OK');
  await p.close();
}
(async()=>{
 const br=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'});
 try{await verify(br,1440,'zh');await verify(br,390,'en');assert.deepEqual(errors,[])}
 finally{await br.close()}
})().catch(e=>{console.error(e.stack.slice(0,620));process.exitCode=1});
