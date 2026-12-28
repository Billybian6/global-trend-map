const fs=require('fs'),assert=require('assert/strict'),{chromium}=require('playwright-core');
const cn=JSON.parse(fs.readFileSync('data/china.json')),b=JSON.parse(fs.readFileSync('data/cny-bonds.json')),html=fs.readFileSync('index.html','utf8');
(async()=>{const br=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'});
try{
const p=await br.newPage({offline:true,viewport:{width:1440,height:900}});
const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.setContent(html.replace('  refresh(); renderLong();','  refresh(); window.qa={CNY,cur,baTrendViews};renderLong();'));
const result=await p.evaluate(()=>qa.cur.cnyRows.map(row=>{const id=row.o.cn,e=qa.CNY.e[row.o.k];return {id,win:e.win,trend:qa.baTrendViews(e),s:row.L.tr.s,ref:qa.cur.R.find(x=>x.a.cnBond===id).s}}));
assert.equal(result.length,8);
const near=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<1e-8,a+' vs '+b);
let count=0;
for(const {id,win,trend,s,ref} of result){
 near(s,ref);
 for(const t of [trend.A,trend.B].filter(Boolean)){near(t.S,ref);near(t.S,Object.values(t.parts).reduce((a,b)=>a+b,0))}
 if(id==='convert'){assert.equal(trend.B,null);continue}
 const j={cgb5:2,cgb:3,cgb30:4,cdb:0,local:2,corp:1,lgfv:1}[id],T=[1,3,5,10,30][j],p=cn.indexed[id],d=cn.axis;
 const y=(k,i)=>cn.yields[k]+b.shifts[k][i]/100,sp=i=>j===1?y(5,i)-y(1,i):0;
 for(const w of Object.values(win)){
 const m=w.mod;assert.ok(m&&m.a===w.obs.a&&m.b===w.obs.b);
 let rate=0,spread=0,carry=0;
 for(let i=m.a;i<m.b;i++){
   const weight=p[i]/p[m.a],v=y(j,i)/100,dt=(Date.parse(d[i+1])-Date.parse(d[i]))/86400000;
   let dur=0;for(let h=1;h<=2*T;h++)dur+=h/2*(v/2+(h===2*T?1:0))/(1+v/2)**(h+1);
   carry+=weight*(v+sp(i)/100)*dt/365;
   spread-=weight*dur*(sp(i+1)-sp(i))/100;
   rate-=weight*dur*(y(j,i+1)-y(j,i))/100;
 }
 near(rate,m.rate);near(carry,m.carry);near(spread,m.spread);near(carry+rate+spread+m.resid,w.obs.total);count++;
 }
}
console.log('Trend vs heatmap and components:',result.length,'; model periods checked via discounted cash flows:',count);
await p.setContent(html.replace('  var S = window.SNAPSHOT;', '  var S={...window.SNAPSHOT,bx:null};'));
await p.click('#dashMore');
await p.click('#cnIncome [data-income="511010.SH"] button',{timeout:4000});
assert.equal(await p.locator('#drawer .ba-tab tbody tr').count(),8);
await p.setContent(html.replace('  var S = window.SNAPSHOT;', '  var S={...window.SNAPSHOT,china:'+JSON.stringify({...cn,bonds:{...b,asOf:'2000-01-01'}})+'};'));
assert.equal(await p.locator('#cnIncome').count(),0);assert.equal(await p.locator('#dashTiles [data-k="511010.SH"]').count(),1);assert.deepEqual(errs,[]);
console.log('Missing USD book and stale CNY detail guard OK');
}finally{await br.close()}})().catch(e=>{console.error(e.stack.slice(0,520));process.exitCode=1});
