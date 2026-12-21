// NODE_PATH=/app/node_modules node tests/china.cjs [path to page]
const {chromium}=require('playwright-core');
const {pathToFileURL}=require('node:url');
const path=require('node:path'), fs=require('node:fs'),assert=require('node:assert/strict');
const cn=require('../data/china.json');
const url=pathToFileURL(path.resolve(process.argv[2]||'index.html')).href;
const terms=[1,3,5,10,30,3];
const numeric=s=>parseFloat(s.replace('−','-'));
function near(a,b,tol){assert.ok(Math.abs(a-b)<tol,a+' != '+b)}
function verifyRow(cells,i,s){
  const [y,delta,coupon,price,duration,total]=cells.map(numeric);
  near(y,cn.yields[i],.00005);
  near(delta,s.bp[i],.005);
  const age=(Date.parse(cn.asOf)-Date.parse(s.start))/86400000/365;
  const c=(y-s.bp[i]/100)/100, n=terms[i], remaining=Math.max(0,n-Math.floor(age));
  const pv=rate=>remaining ? ((1-(1+rate)**(-remaining))*c/rate+(1+rate)**(-remaining))*(1+rate)**(age%1) : 1;
  const expected=(pv(y/100)-1+Math.min(n,Math.floor(age))*c)*100;
  const eps=1e-6, dur=(pv(c+eps)-pv(c-eps))/(2*eps)*s.bp[i]/100;
  near(total,expected,.00051);
  near(duration,dur,.00051);
  near(coupon,c*Math.min(n,age)*100,.00051);
  near(price+coupon,total,.0011);
}
(async()=>{
  const b=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'});
  const errors=[];
  fs.mkdirSync('test-results',{recursive:true});
  try {
    for(const [width,lang] of [[1440,'zh'],[1100,'en'],[390,'zh'],[320,'en']]){
      const p=await b.newPage({viewport:{width,height:900},offline:true,reducedMotion:'reduce'});
      p.setDefaultTimeout(5000);
      p.on('pageerror',e=>errors.push(e.message));
      await p.goto(url+'?lang='+lang+'#s-china');
      await p.waitForFunction(()=>document.querySelector('#cnTitle').getBoundingClientRect().top<180);
      if(width>=1100)await p.locator('#dkToc a.on[data-t=s-china]').waitFor();
      assert.deepEqual(await p.locator('#cols .col:nth-child(2) h3').evaluateAll(rows=>rows.map(r=>r.querySelector('span').textContent)),
        lang==='zh'?['A股','港股','中概','A股风格']:['A-shares','Hong Kong','China ADRs','Style']);
      assert.equal(await p.locator('#cnWindows [aria-pressed=true]').getAttribute('data-cn'),'3m');
      await p.screenshot({path:'test-results/cn-'+width+'.png'});
      const n=cn.axis.indexOf(cn.periods['3m'].start), eq=cn.indexed.eq.slice(n-cn.axis.length), bonds=cn.indexed.cgb.slice(n);
      const leads=bonds.map((v,i)=>100*(v/bonds[0]-eq[i]/eq[0]));
      const peak=Math.max(...leads);
      assert.ok((await p.locator('#cnCompare .cn-lead').innerText()).includes((peak-leads.at(-1)).toFixed(2)));
      const pins=await p.locator('#cnCompare .cn-pin').evaluateAll(els=>els.map(el=>parseFloat(el.style.left)));
      assert.equal(pins.length,2);
      for(const pos of pins)near(pos,100*leads.indexOf(peak)/(leads.length-1),.001);
      await p.click('.cn-details summary');
      assert.equal(await p.locator('#cnTrends [data-k]').count(),19);
      assert.equal(await p.locator('#cnBody .bv-plot').count(),3);
      const view=(type,i)=>p.click('[data-view="'+type+'"][data-i="'+i+'"]');
      for(const [key,s] of Object.entries(cn.periods)){
        await p.click('[data-cn="'+key+'"]');
        const state=await p.evaluate(()=>({
          dates:document.querySelector('.cn-sub').innerText,
          rows:[...document.querySelectorAll('.cn-table tbody tr')].map(r=>[...r.cells].slice(1).map(c=>c.textContent)),
          cards:document.querySelector('.cn-grid').innerText,
          right:document.documentElement.scrollWidth,
          over:[...document.querySelectorAll('#s-china article,.cn-panel,.cn-table td,#cnWindows')].filter(e=>e.scrollWidth>e.clientWidth+1).length,
        }));
        assert.equal(state.right,width);
        assert.equal(state.over,0);
        assert.ok(state.dates.includes(s.start+' → '+cn.asOf));
        assert.equal(state.rows.length,6);
        state.rows.forEach((cells,i)=>verifyRow(cells,i,s));
        const r=s.returns;
        for(const diff of [r.large-r.small,r.growth-r.value,r.cgb-r.eq,s.bp[5]-s.bp[1]])assert.ok(state.cards.includes(Math.abs(diff).toFixed(2)));
      }
      for(const [kind,n] of [['pair',9],['rates',3],['term',6]]){
        for(let i=0;i<n;i++){
          await view(kind,i);
          const section=p.locator('article:has([data-view="'+kind+'"])');
          assert.equal(await section.locator('[aria-pressed=true]').getAttribute('data-i'),String(i));
          const chart=section.locator('.bv-plot');
          await chart.press('End');
          const label=await p.locator('.bv-tooltip strong').innerText();
          if(kind==='rates'&&i===0)assert.match(label,/30/);
          else assert.equal(label,cn.asOf);
          if(kind==='term'){
            const values=(await p.locator('.bv-tooltip b').allTextContents()).map(numeric);
            const row=(await p.locator('.cn-table tbody tr').nth(i).locator('td').allTextContents()).map(numeric);
            assert.deepEqual(values,[row[5],row[2],row[3],row[4]]);
          }
          assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
        }
      }
      await p.click('#cnTrends [data-k="^HSI"]');
      await p.locator('#drawer.on .dchart svg').waitFor();
      await p.keyboard.press('Escape');

      for(const id of ['growth','value',...Object.keys(cn.fresh)]){
        const source=width>=1100?(cn.fresh[id]?'#dashTiles':'#cnQuick'):'#cnHand';
        const target=' [data-k="'+cn.wsd[id]+'"]';
        const value=await p.locator(source+target+' b').innerText();
        assert.equal(await p.locator('#cnTrends'+target+' b').innerText(),value);
        await p.click(source+target);
        await p.locator('#drawer.on .dchart svg').waitFor();
        assert.ok((await p.locator('#dbody > .dlv').innerText()).includes(value.replace('*','')));
        await p.keyboard.press('Escape');
      }
      await p.click('#winBtns [data-w="1m"]');
      assert.equal(await p.locator('[data-cn="1m"]').getAttribute('aria-pressed'),'true');
      await p.click('#mixBtn');
      assert.match(await p.locator('.cn-sub').first().innerText(),/本区独立|Separate/);
      await p.click(width>=1100?'#cnStrip':'#cnMobile');
      await p.waitForFunction(()=>document.querySelector('#cnTitle').getBoundingClientRect().top<180);
      if(width>=1100){
        assert.deepEqual(await p.locator('.cn-split .dash-group').evaluateAll(els=>els.map(e=>e.querySelectorAll('button').length)),[6,3,1]);
        await p.click('#dashWeights [data-weight=group]');
        await p.locator('[data-dm=g]').evaluate(e=>e.click());
        assert.equal(await p.locator('#dist .dr').count(),7);
        await p.click('.dash-tile[data-k="000300.SS"]');
        assert.match(await p.locator('#dbody .dg').first().innerText(),/A股|A-shares/);
        await p.keyboard.press('Escape');
      }
      console.log(width,lang,'groups, navigation, 6 windows, 36 model rows OK');
      await p.close();
    }
    assert.deepEqual(errors,[]);
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
