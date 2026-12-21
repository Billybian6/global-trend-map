  // Resolve the dated onshore universe before building histories, membership,
  // signal caches or macro cards. Never mutate the producer's SNAPSHOT.
  const cnData = S.china || /* CHINA_JSON */ null;
  const cnKinds = [
    ['cgb5','5年国债','5Y CGB'], ['cgb','10年国债','10Y CGB'], ['cgb30','30年国债','30Y CGB'],
    ['cdb','0–3年国开债','0–3Y CDB'], ['local','5年地方债','5Y local'],
    ['corp','公司债','Corporate'], ['lgfv','城投债','LGFV'], ['convert','可转债','Convertible']
  ];
  const cnReady = (()=>{
    const d=cnData;
    if(!d || d.asOf!==S.asOf || d.axis?.length!==N || !D.every((day,i)=>day===d.axis[i]) ||
      !Array.isArray(d.edb) || d.edb.length!==6 || !d.wsd || !d.indexed || !d.fresh || !Array.isArray(d.shifts) || d.shifts.length!==6 ||
      !Array.isArray(d.yields) || d.yields.length!==6 || !d.yields.every(Number.isFinite) ||
      !d.shifts.every(a=>Array.isArray(a) && a.length===253 && a.every(Number.isFinite) && a[252]===0)) return false;
    const codes=new Set(S.assets.map(a=>a.k));
    return [...cnKinds.map(a=>a[0]),'growth','value','eq'].every(id=>{
      const code=d.wsd[id], prices=d.indexed[id], bond=cnKinds.some(k=>k[0]===id);
      if(!code || codes.has(code) || !Array.isArray(prices) || prices.length!==(id==='eq'?253:N)) return false;
      codes.add(code);
      const start=bond?prices.findIndex(v=>v!=null):0;
      return start>=0 && start<=prices.length-253 && prices.slice(start).every(v=>Number.isFinite(v)&&v>0)
        && (!bond || (d.fresh[id]?.length===N && /^[01]+$/.test(d.fresh[id])));
    });
  })();
  const cnBonds = cnReady ? cnKinds.map(([id,zh,en])=>({
    k:cnData.wsd[id],g:'A债',cnBond:id,name:deskText(zh,en),rep:cnData.wsd[id]+' · ETF'
  })) : [];
  if(cnReady){
    CL={...CL,...Object.fromEntries(cnBonds.map(a=>[a.k,cnData.indexed[a.cnBond]]))};
    S={...S,assets:S.assets.concat(cnBonds)};
  }
  function cnMacro(){
    if(!cnReady) return [];
    const t=deskText, dates=D.slice(-64), src=t('Wind EDB · 中债到期收益率','Wind EDB · ChinaBond yields');
    const series=cnData.shifts.map((a,j)=>a.slice(-dates.length).map(v=>cnData.yields[j]+v/100));
    const specs=[
      ['cn1y',0,'中国 1 年国债','China 1Y CGB'],['cn3y',1,'中国 3 年国债','China 3Y CGB'],
      ['cn5y',2,'中国 5 年国债','China 5Y CGB'],['cn10y',3,'中国 10 年国债','China 10Y CGB'],
      ['cn30y',4,'中国 30 年国债','China 30Y CGB'],['cn10s1s',3,'国债 10 年减 1 年','CGB 10Y − 1Y',0],
      ['cnAAA',5,'3 年 AAA 企业债','China 3Y AAA'],['cnCredit',5,'3 年 AAA 信用利差','3Y AAA spread',1]
    ];
    return specs.map(([id,j,zh,en,base])=>({
      id,name:t(zh,en),grp:'利率',unit:'%',cu:'bp',freq:'d',dec:3,src,
      note:cnData.edb[j]+(base==null?'':' − '+cnData.edb[base]),
      d:dates,v:series[j].map((x,i)=>+(x-(base==null?0:series[base][i])).toFixed(6))
    }));
  }
