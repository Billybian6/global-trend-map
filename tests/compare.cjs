// Optional local check against saved production screenshots. Exclude Driven toolbar.
const fs = require('node:fs');
const path = require('node:path');
const {PNG} = require(path.join(path.dirname(require.resolve('playwright-core')), 'lib/utilsBundle.js'));
const ref = process.argv[2];
const output = 'test-results';
const rows = [];
for (const name of fs.readdirSync(output).filter(n=>n.endsWith('.png'))) {
  const file=path.join(ref,name);
  if(!fs.existsSync(file)) continue;
  const before = PNG.sync.read(fs.readFileSync(file));
  const after = PNG.sync.read(fs.readFileSync(path.join(output,name)));
  const offset=before.height-after.height;
  if (before.width!==after.width || offset!==48) throw new Error(name+' dimensions changed');
  let delta=0, strong=0, x0=after.width,y0=after.height,x1=0,y1=0;
  for(let i=0;i<after.width*after.height;++i) {
    const j=4*i, k=j+offset*after.width*4;
    const diff=Math.max(...[0,1,2].map(c=>Math.abs(before.data[k+c]-after.data[j+c])));
    if(!diff)continue;
    ++delta;
    if(diff>12)++strong;
    const x=i%after.width,y=Math.floor(i/after.width);
    x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);
  }
  rows.push({name,delta,strong,area:delta?[x0,y0,x1,y1]:null});
}
console.table(rows);
fs.writeFileSync(output+'/pixels.json',JSON.stringify(rows,null,2));
