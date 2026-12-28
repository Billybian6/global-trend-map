// Independent daily, cross-sectional and portfolio checks. No test hooks in the release.
const {chromium}=require('playwright-core'),fs=require('node:fs'),assert=require('node:assert/strict');
const snap=require('../data/snapshot.json'),cn=require('../data/china.json');
const N=cn.axis.length, start=252, windows=[5,21,63,126,252];
const universe=snap.assets.map(a=>({k:a.k,p:snap.px.close[a.k].map(x=>a.inv?1/x:x)}))
  .concat(Object.keys(cn.fresh).map(id=>({k:cn.wsd[id],p:cn.indexed[id],cn:true})));
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const near=(x,y,e=1e-8)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<e,x+' vs '+y);
assert.deepEqual(cn.axis,snap.px.dates);
const ref=Array.from({length:N},(_,i)=>i<start?[]:universe.filter(a=>a.p[i-start]>0).map(a=>{
  const p=a.p.slice(i-start,i+1), r=p.slice(1).map((v,j)=>Math.log(v/p[j])), avg=mean(r);
  const sd=Math.sqrt(r.reduce((s,x)=>s+(x-avg)**2,0)/251);
  const scores=windows.map(w=>Math.log(p.at(-1)/p.at(-1-w))/sd/Math.sqrt(w));
  return {a,sd,scores,s:mean(scores.slice(1))};
}));
function expected(scope,i){return ref[i].filter(x=>scope==='all'||!!x.a.cn===(scope==='cn'))}
function backtest(scope,h){
  const nav=[1,1,1], points=[];
  for(let i=start;i+h<N;i+=h){
    const ranked=expected(scope,i).sort((a,b)=>b.s-a.s);
    const books=[ranked, ranked.filter(x=>Math.abs(x.s)>=.5),ranked.slice(0,3).concat(ranked.slice(-3))];
    books.forEach((book,b)=>{
      if(!book.length)return;
      const w=book.reduce((s,x)=>s+1/x.sd,0);
      nav[b]*=1+book.reduce((s,x,j)=>s+(x.a.p[i+h]/x.a.p[i]-1)/x.sd*
        (b===0?1:b===1?Math.sign(x.s):j<3?1:-1),0)/w;
    });
    points.push(nav.map(v=>v-1));
  }
  return points;
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'});
 const errors=[];
 try {
  const p=await browser.newPage({locale:'zh-CN',viewport:{width:1440,height:900},offline:true,reducedMotion:'reduce'});
  p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(4500);
  const html=fs.readFileSync('index.html','utf8');
  await p.setContent(html.replace('  refresh(); renderLong();','  window.qa={A,cur,KEYS}; refresh(); renderLong();'));
  await p.click('#dashMore');
  assert.deepEqual(errors,[]);
  const series=await p.evaluate(()=>qa.A.map(x=>[x.a.k,qa.KEYS.map(key=>x.z[key])]));
  assert.equal(series.length,universe.length);
  for(const [k,z] of series)for(let i=start;i<N;i++){
    const row=ref[i].find(r=>r.a.k===k);
    z.forEach((a,j)=>row?near(a[i],row.scores[j]):assert.equal(a[i],null));
  }
  for(const [j,key] of ['1w','1m','3m','6m','12m'].entries()){
    await p.click('#winBtns [data-w="'+key+'"]');
    const T=await p.evaluate(()=>qa.cur.M.T);
    for(let i=start;i<N;i++)near(T[i],mean(ref[i].map(x=>Math.abs(x.scores[j]))));
    console.log(key,T.at(-1).toFixed(3),await p.textContent('#dashRank'),await p.locator('.dash-parts b').allTextContents());
  }
  await p.click('#winBtns [data-w="3m"]');
  for(const scope of ['cn','base','all']){
    await p.click('#climScope [data-o="'+scope+'"]');
    const r=expected(scope,N-1);
    near(Number(await p.textContent('#dist .sbig b')),mean(r.map(x=>Math.abs(x.scores[2]))),.00501);
    await p.click('#ruleScope [data-o="'+scope+'"]');
    for(const h of [5,21]){
      await p.click('#ruleBtns [data-hold="'+h+'"]');
      const lines=await p.evaluate(h=>qa.cur.chartRB.cv[h].lines.map(x=>x.pts),h);
      const points=backtest(scope,h);
      lines.forEach((l,b)=>{
        assert.equal(l.length,points.length+1);
        points.forEach((row,i)=>near(l[i+1][1],row[b]));
      });
      console.log(scope,h,points.length,'rebalances',points.at(-1).map(x=>x.toFixed(5)));
    }
  }
  assert.equal(await p.locator('.dash-group:has-text("A债") .dash-tile').count(),8);
  for(const [selector,rows] of [['#qFilters [data-g="A债"]','#quad .qdot:not(.dim)'],['#heatTabs [data-h="A债"]','#heat .rl'],['#tblGroups [data-o="A债"]','#tblBox tbody tr']]){
    await p.click(selector);
    assert.equal(await p.locator(rows).count(),8);
  }
  assert.equal(await p.locator('#quadList [data-k]').count(),8);
  const cards=await p.locator('#macGrid [data-mac^=cn]').evaluateAll(els=>els.map(e=>[e.querySelector('.mv').innerText,e.querySelector('.mch').innerText,e.querySelector('polyline').points.length]));
  assert.equal(cards.length,8);
  cards.forEach(([v,change,n],i)=>{
    const [a,b]=[[0],[1],[2],[3],[4],[3,0],[5],[5,1]][i];
    near(parseFloat(v),cn.yields[a]-(cn.yields[b]||0),.000501);
    near(Number(change.replace('−','-').match(/([+-]?\d+)bp/)[1]),cn.periods['1m'].bp[a]-(cn.periods['1m'].bp[b]||0),.5001);
    assert.equal(n,64);
  });
  await p.setContent(html.replace('  var S = window.SNAPSHOT;', "  var S = {...window.SNAPSHOT,china:{asOf:'2000-01-01'}};"));
  assert.equal(await p.locator('.dash-tile').count(),snap.assets.length);
  assert.equal(await p.locator('[data-mac^=cn]').count(),0);
  assert.deepEqual(errors,[]);
  console.log('Daily scores, three universes, charts, rates, stale supplement OK');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
