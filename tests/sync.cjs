// Verify the actual desktop view, not just the update stamp.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict');
const snap=require('../data/snapshot.json'), cn=require('../data/china.json');
const base=process.argv[2] || require('node:url').pathToFileURL(process.cwd()+'/index.html').href;
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'});
 try {
  const p=await browser.newPage({viewport:{width:1440,height:900},offline:!process.argv[2],reducedMotion:'reduce'});
  const errors=[]; p.on('pageerror',e=>errors.push(e.message));
  const latest=snap.views.at(-1);
  await p.goto(base+'?lang=zh&layout=desk&v=44&asof='+snap.asOf+'#s-track');
  await p.locator('#trackLog .lg').first().waitFor({timeout:12000});
  assert.equal(await p.locator('meta[name=gtm-version]').getAttribute('content'),'v44');
  assert.equal(await p.locator('#s-paper,[data-t="s-paper"],[href="#s-paper"]').count(),0);
  assert.equal(await p.evaluate(()=>'PAPER_LEDGER' in window),false);
  assert.deepEqual(await p.evaluate(()=>JSON.parse(JSON.stringify(window.SNAPSHOT))),snap);
  assert.ok((await p.locator('#dkDate').innerText()).includes(snap.asOf));
  const row=p.locator('#trackLog .lg').first();
  assert.equal(await row.locator('.dt').innerText(),latest.date.slice(5));
  for(const [cls,d] of [['up',1],['dn',-1]])
    assert.equal(await row.locator('.cl.'+cls).count(),latest.calls.filter(c=>c.d===d).length);
  assert.equal(await p.locator('#cnIncome tbody tr').count(),8);
  assert.ok((await p.locator('#cnIncome').innerText()).includes(cn.asOf));
  assert.deepEqual(errors,[]);
  console.log(snap.asOf,await p.locator('#trackHead').innerText(),(await row.innerText()).replace(/\s+/g,' '),'CNY: 8');
 } finally { await browser.close(); }
})().catch(e=>{console.error(e.message.slice(0,300));process.exitCode=1});
