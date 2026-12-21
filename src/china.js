  // Independent, date-locked supplement. Never add yields or ETF proxies to the 48 trend scores.
  const cnData = S.china || /* CHINA_JSON */ null;
  const cnTerms = [1,3,5,10,30,3];
  const cnLabels = LANG === 'en' ? ['1W','1M','3M','6M','12M','YTD'] : ['1周','1个月','3个月','6个月','12个月','年初至今'];
  const cnKeys = ['1w','1m','3m','6m','12m','ytd'];
  let cnKey = '3m', cnObservation;
  const cnFmt = (n,unit='%',p=2) => !Number.isFinite(n) ? '—' :
    (Math.abs(n)<.5*10**-p ? (0).toFixed(p) : (n>0?'+':'−')+Math.abs(n).toFixed(p))+unit;
  const cnBP = n=>cnFmt(n,' bp');
  const cnPP = n=>cnFmt(n,deskText(' 个百分点',' pp'));
  function cnPair(a,b,d) {
    if (!Number.isFinite(d)) return '—';
    if (Math.abs(d)<.005) return deskText(a+'与'+b+'基本持平',a+' and '+b+' were nearly even');
    if (d<0) [a,b]=[b,a];
    const diff=cnPP(Math.abs(d)).slice(1);
    return deskText(a+'跑赢'+b+' '+diff,a+' beat '+b+' by '+diff);
  }
  function cnAttribution(years, end, change, age) {
    // Synthetic par bond. Annual coupons, actual/365; payments are held in cash.
    // Reprice only the remaining flows. Duration is part of the clean price return.
    const y=end/100, dy=change/10000, c=y-dy;
    if (age>=years) return [c*years*100,0,0,c*years*100];
    let dirty=0, duration=0;
    for(let i=Math.floor(age)+1;i<=years;i++){
      const amount=c+(i===years?1:0), t=i-age;
      dirty+=amount/(1+y)**t;
      duration+=t*amount/(1+c)**(t+1);
    }
    const price=100*(dirty-1-c*(age%1)), carry=c*age*100;
    return [carry,price,-duration*dy*100,carry+price];
  }
  // Use the very same history, scores, tooltips and drawers as the global map.
  // Keep these securities outside A, the universe for breadth, calls and backtests.
  const cnSupplement = [
    ['growth','300成长','300 Growth','A股风格','Style'],
    ['value','300价值','300 Value','A股风格','Style'],
    ['cgb','10年国债','10Y CGB','中债','CNY bonds'],
    ['cdb','国开债','CDB','中债','CNY bonds']
  ];
  const cnHistories = (()=>{
    const d=cnData;
    if(d?.asOf!==S.asOf || d.axis?.length!==N || !D.every((day,i)=>day===d.axis[i]) ||
      !d.wsd || !d.indexed || !Array.isArray(d.shifts) || d.shifts.length!==6 ||
      cnSupplement.some(([id])=>!d.wsd[id] || hasOwn(KIDX,d.wsd[id])) ||
      !d.shifts.every(a=>Array.isArray(a) && a.length===253 && a.every(Number.isFinite) && a[252]===0) ||
      !['growth','value','cdb','cgb','eq'].every(k=>Array.isArray(d.indexed[k]) && d.indexed[k].length===(k==='eq'?253:N) &&
        d.indexed[k].every(v=>Number.isFinite(v)&&v>0))) return [];
    return cnSupplement.map(([id,zh,en,group,groupEn])=>{
      const bond=id==='cgb'||id==='cdb';
      const name=deskText(zh,en), ticker=d.wsd[id];
      return trendHistory({k:ticker,supplement:id,g:deskText(group,groupEn),
        name:name+(bond?' ETF':''),
        rep:ticker+' · '+(bond?deskText(id==='cdb'?'0–3年国开债 ETF 后复权':'10年国债 ETF 后复权',
          id==='cdb'?'0–3Y CDB ETF, adjusted':'10Y CGB ETF, adjusted'):deskText('价格指数','Price index'))},d.indexed[id]);
    });
  })();
  const cnExtraGroups=[...new Set(cnHistories.map(x=>x.a.g))];
  const cnMatrixGroups=GROUPS.concat(cnExtraGroups.map(g=>[g,g]));
  const cnState={pair:0,rates:0,term:3};
  function cnHome() {
    const t=deskText, rows=cur.supplement;
    const add=(i,group)=>`<div class="cn-quick-group"><strong>${group}</strong>${rows.slice(i,i+2).map(x=>
      heatButton(x,false,'cn-tile',dashboardName(x.a))).join('')}</div>`;
    const html=rows.length?add(0,t('风格','Style'))+add(2,t('中债','CNY')):'';
    $('cnHand').innerHTML=html;
    $('cnHand').onclick=openHeatTile;
    $('cnMobile').textContent=t('A股、港股与中债 · 股债对比 →','China markets · Compare →');
    if($('cnQuick')) {
      $('cnQuick').innerHTML=html;
      $('cnQuick').hidden=!html;
      $('cnStrip').textContent=t('股债对比与归因 →','China charts →');
    }
    const note=t('风格与中债为补充观察，不计入全球统计','Style and CNY bonds are outside global totals');
    if($('cnQuick')) $('cnQuick').title=note;
    if($('dashTotal')) $('dashTotal').textContent=cur.R.length+(rows.length?t(' + 4 补充',' + 4 extra'):'');
  }
  function cnTabs(type,labels) {
    return '<div class="cn-tabs">'+labels.map((s,i)=>`<button class="fbtn" type="button" data-view="${type}" data-i="${i}" aria-pressed="${cnState[type]===i}">${s}</button>`).join('')+'</div>';
  }
  function cnTrendMap() {
    const t=deskText;
    const row=(name,rows)=>`<div class="cn-row" style="--count:${rows.length}"><strong>${name}</strong>${rows.map(x=>
      heatButton(x,false,'cn-tile',dashboardName(x.a))).join('')}</div>`;
    const group=g=>cur.R.filter(x=>x.a.g===g);
    const a=group('A股'),hk=group('港股');
    return `<div class="cn-bar"><h3>${t('中国资产趋势度','China trends')}</h3><span>${esc(winLabel(sel))} · ${t('点色块看详情','Tap for detail')}</span></div>
      <div class="cn-map">${row(t('A股','A-shares'),a.slice(0,3))}${row('',a.slice(3))}
      ${row(t('港股','HK'),hk)}
      ${row(t('风格','Style'),cur.supplement.slice(0,2))}
      ${row(t('中债','CNY'),cur.supplement.slice(2))}</div>
      <div class="cn-key">${['sd','d','f','u','su'].map(l=>`<span><i class="heat-${l}"></i>${esc(TXT.stName[l])}</span>`).join('')}</div>`;
  }
  function cnPlot(el,title,dates,series,fmt,zero=true,extra=()=> '',highlight) {
    el.innerHTML=baPlot(title,dates,series,fmt,null,zero,highlight);
    baTrack(el,dates,i=>series.map(s=>baRow(s.label,fmt(s.values[i]),s.key)).join('')+extra(i));
  }
  function cnMetrics(items) {
    return '<div class="bv-metrics">'+items.map(([label,value,key])=>baRow(label,value,key)).join('')+'</div>';
  }
  function cnComparison(el,idx) {
    const t=deskText, dates=D.slice(idx), paths=cnData.indexed;
    const tabs=t(['股债','大小盘','成长价值','港股','国债与国开债'],['Stocks / bonds','Size','Style','HK','CGB / CDB']);
    const [first,second,one,two]=[
      [paths.eq,paths.cgb,t('沪深300 ETF','CSI 300 ETF'),t('10年国债 ETF','10Y CGB ETF')],
      [CL['000300.SS'],CL['000852.SS'],t('沪深300','CSI 300'),t('中证1000','CSI 1000')],
      [paths.growth,paths.value,t('300成长','Growth'),t('300价值','Value')],
      [CL['^HSI'],CL['^HSTECH'],t('恒生指数','HSI'),t('恒生科技','HS Tech')],
      [paths.cgb,paths.cdb,t('10年国债 ETF','10Y CGB ETF'),t('0–3年国开债 ETF','0–3Y CDB ETF')]
    ][cnState.pair];
    const path=a=>{const v=a?.slice(-dates.length)||Array(dates.length).fill(null);return v.map(x=>x>0&&v[0]>0?(x/v[0]-1)*100:null)};
    const left=path(first),right=path(second),a=left.at(-1),b=right.at(-1);
    // Tell the reader how the lead changed, not just who finished ahead.
    const gap=a==null||b==null?null:a-b, diff=t('期末差距','End gap');
    const winner=gap>0?one:two, loser=gap>0?two:one;
    const leads=left.map((v,i)=>v==null||right[i]==null?0:(v-right[i])*Math.sign(gap));
    const peak=Math.max(...leads), trough=Math.min(...leads);
    let story=cnPair(one,two,gap), highlight;
    if(Math.abs(gap)>=.005) {
      const date=i=>t(+dates[i].slice(5,7)+'月'+ +dates[i].slice(8)+'日',dates[i]);
      if(-trough>Math.max(.01,peak-Math.abs(gap))) {
        highlight=leads.indexOf(trough);
        story=t(winner+' 在'+date(highlight)+'落后 '+(-trough).toFixed(2)+' 个百分点，期末反超',
          winner+' trailed by '+(-trough).toFixed(2)+' pp on '+date(highlight)+' but finished ahead');
      } else if(peak-Math.abs(gap)>=.01) {
        highlight=leads.indexOf(peak);
        story=t(winner+' 仍领先，差距较'+date(highlight)+'收窄 '+(peak-Math.abs(gap)).toFixed(2)+' 个百分点',
          winner+' led, but its lead shrank by '+(peak-Math.abs(gap)).toFixed(2)+' pp since '+date(highlight));
      } else if(a<0&&b<0) {
        story=t(winner+' 比'+loser+'少跌 '+Math.abs(gap).toFixed(2)+' 个百分点',story);
      }
    }
    const title=t('累计涨跌幅','Cumulative returns');
    el.innerHTML=`<div class="cn-bar"><h3>${title}</h3>${cnTabs('pair',tabs)}</div>
      <div class="cn-lead">${story}</div>
      ${cnMetrics([[one,cnFmt(a),'price'],[two,cnFmt(b),'dist'],[diff,a==null||b==null?'—':Math.abs(a-b).toFixed(2)+' pp']])}
      <div class="cn-chart"></div>`;
    cnPlot(el.lastElementChild,title,dates,[{key:'price',label:one,values:left},{key:'dist',label:two,values:right}],
      v=>cnFmt(v),true,i=>left[i]!=null&&right[i]!=null?'<hr>'+baRow(t('前者 − 后者','First − second'),cnPP(left[i]-right[i])):'',highlight);
  }
  function cnRates(el,ctx) {
    const t=deskText,{prior,end,bp,names,dates,ys}=ctx;
    const tab=cnState.rates, title=t('中债收益率','CNY yields');
    const tabs=t(['曲线','期限走势','信用利差'],['Curve','History','Credit']);
    const delta=d=>Math.abs(d)<.005?t('持平',' flat'):t(d>0?'走阔 ':'收窄 ',d>0?' widened ':' narrowed ')+Math.abs(d).toFixed(2)+' bp';
    const change=tab===2?bp[5]-bp[1]:bp[3]-bp[0];
    const credit=ys[5].map((v,i)=>(v-ys[1][i])*100);
    const head=tab===2?t('3年 AAA 企业债利差','3Y AAA spread'):t('10年与1年国债利差','10Y–1Y spread');
    const spread=tab===2?credit.at(-1):(end[3]-end[0])*100;
    el.innerHTML=`<div class="cn-bar"><h3>${title}</h3>${cnTabs('rates',tabs)}</div>
      <div class="cn-lead">${head}${delta(change)}${t('，至 ',' to ')}${spread.toFixed(2)} bp</div><div class="cn-chart"></div>`;
    const plot=el.lastElementChild;
    if(tab===0) {
      plot.innerHTML=`<div class="bv-legend"><span>${baDot('cash')}${t('期初','Start')} · ${dates[0]}</span>
        <span>${baDot('price')}${t('期末','End')} · ${S.asOf}</span></div>${cnCurve(prior,end)}`;
      baTrack(plot,names.slice(0,5),i=>baRow(dates[0],prior[i].toFixed(4)+'%','cash')+
        baRow(S.asOf,end[i].toFixed(4)+'%','price')+baRow(t('变化','Change'),cnBP(bp[i])));
    } else if(tab===1) cnPlot(plot,title,dates,[0,3,4].map((j,i)=>({key:['total','price','dist'][i],label:names[j],values:ys[j]})),v=>v.toFixed(2)+'%',false);
    else cnPlot(plot,title,dates,[{key:'spread',label:t('3年 AAA 企业债 − 3年国债','3Y AAA corporate − 3Y CGB'),values:credit}],v=>v.toFixed(1)+' bp',false);
    el.insertAdjacentHTML('beforeend',`<p class="cn-foot">${t('10年国债','10Y CGB')} <b>${end[3].toFixed(4)}%</b> (${cnBP(bp[3])})　·　${t('3年 AAA 利差','3Y AAA spread')} <b>${credit.at(-1).toFixed(2)} bp</b> (${cnBP(bp[5]-bp[1])})</p>`);
  }
  function cnBond(el,ctx) {
    const t=deskText, {dates,prior,ys,names,attr}=ctx;
    const j=cnState.term;
    const values=dates.map((d,i)=>cnAttribution(cnTerms[j],ys[j][i],(ys[j][i]-prior[j])*100,(Date.parse(d)-Date.parse(dates[0]))/86400000/365));
    const items=[[3,t('估算总收益','Est. return'),'total'],[0,t('票息','Coupon'),'dist'],[1,t('资本利得','Price'),'price']];
    const title=t('中债收益归因','Bond attribution');
    el.innerHTML=`<div class="cn-bar"><h3>${title}</h3>${cnTabs('term',names.slice(0,5).concat(t('3年AAA','AAA 3Y')))}</div>
      ${cnMetrics(items.map(([k,label,color])=>[label,cnFmt(attr[j][k], '%',3),color]))}
      <div class="cn-chart"></div>
      <p class="cn-foot">${t('平价债模型估算 · 资本利得含久期贡献 ','Par model · Price includes duration ')}<b>${cnFmt(attr[j][2], '%',3)}</b></p>`;
    cnPlot(el.querySelector('.cn-chart'),title,dates,items.map(([k,label,key])=>({key,label,values:values.map(v=>v[k])})),v=>cnFmt(v,'%',3),
      true,i=>baRow(t('其中：久期','Of which: duration'),cnFmt(values[i][2],'%',3)));
  }

  function cnCurve(prior,end) {
    const t=deskText,a=prior.slice(0,5),b=end.slice(0,5);
    const lo=Math.min(...a,...b),hi=Math.max(...a,...b);
    const y=v=>85-70*(v-lo)/(hi-lo||1);
    const line=(values,key)=>`<polyline points="${values.map((v,i)=>25*i+','+y(v)).join(' ')}" vector-effect="non-scaling-stroke" stroke="${baColors[key]}" stroke-dasharray="${key==='cash'?'5 4':'none'}" stroke-width="2.5" fill="none"/>`;
    return `<div class="bv-plot cn-curve" tabindex="0" role="img" aria-label="${t('国债曲线，左右键查看各期限','CGB curve; use arrows for tenor data')}">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      ${[15,50,85].map(v=>`<path class="bv-grid" d="M0 ${v}h100"/>`).join('')}
      ${line(a,'cash')}${line(b,'price')}</svg>
      ${b.map((v,i)=>`<i style="left:${i*25}%;top:${y(a[i])}%;background:${baColors.cash}"></i>
        <i style="left:${i*25}%;top:${y(v)}%;background:${baColors.price}"><b class="${v<a[i]?'below':''}">${v.toFixed(2)}%</b></i>
        <span style="left:${i*25}%">${cnTerms[i]}${t('年','Y')}</span>`).join('')}<div class="bv-cursor" hidden></div></div>`;
  }
  function renderChina(key) {
    const t=deskText, body=$('cnBody'), controls=$('cnWindows');
    const title=t('A股、港股与中债','China markets');
    $('cnTitle').textContent=title;
    $('s-china').dataset.name=title;
    if(!DESK) cnHome();
    const sig=winLabel(sel);
    if (key) cnKey=key;
    else if (cnObservation!==sig) {
      cnKey=sel.length===1 && cnKeys.includes(sel[0]) ? sel[0] :
        isCustom() && custom.kind==='ytd' ? 'ytd' : '3m';
    }
    cnObservation=sig;
    const p=cnData?.periods?.[cnKey], idx=D.indexOf(p?.start);
    const names=t(['1年','3年','5年','10年','30年','3年企业债 AAA'],['1Y','3Y','5Y','10Y','30Y','AAA corp. 3Y']);
    const label=cnLabels[cnKeys.indexOf(cnKey)];
    const need=['large','small','growth','value','eq','cgb','cdb'];
    const expected=cnKey==='ytd' ? ytdBase : N-1-WINS.find(w=>w.key===cnKey)?.n;
    const valid=cnHistories.length===4 && p && N-idx<=253 && cnData?.asOf===S.asOf && idx===expected && idx>=0 && idx<N-1 &&
      Array.isArray(cnData.edb) && cnData.wsd && typeof cnData.checked==='string' &&
      [cnData.yields,p.bp].every(v=>Array.isArray(v)&&v.length===6&&v.every(Number.isFinite)) &&
      need.every(k=>Number.isFinite(p.returns?.[k]));
    if (!valid) {
      const unavailable=t('中债与风格数据未对齐本期，暂不比较。','No matching rates and style snapshot for this date.');
      controls.innerHTML='';

      body.textContent=unavailable;
      return;
    }
    controls.setAttribute('aria-label',t('中国市场区间','China period'));
    if(!controls.childElementCount) controls.innerHTML=cnKeys.map((k,i)=>
      `<button class="fbtn" type="button" data-cn="${k}">${cnLabels[i]}</button>`).join('');
    for(const btn of controls.children) btn.setAttribute('aria-pressed',btn.dataset.cn===cnKey);
    controls.onclick=e=>{const k=e.target.dataset.cn;
      if(!k)return;
      if(mixing || (isCustom() && custom.kind!=='ytd'))renderChina(k);
      else selectPreset(k);};
    const r=p.returns, bp=p.bp, end=cnData.yields, prior=end.map((v,i)=>v-bp[i]/100);
    const at=k=>{const a=CL[k];return a?.[idx]>0 && a[N-1]>0 ? (a[N-1]/a[idx]-1)*100 : null};
    const hsi=at('^HSI'), tech=at('^HSTECH'), hsc=at('^HSCE');
    const age=(Date.parse(S.asOf)-Date.parse(p.start))/86400000/365;
    const attr=cnTerms.map((n,i)=>cnAttribution(n,end[i],bp[i],age));
    const heads=t(['品种','期末收益率','区间变化','票息','资本利得','其中：久期','估算总收益'],
      ['Bond','End yield','Change','Coupon','Price','Of which: duration','Est. total']);

    const methodOpen=body.querySelector('.cn-method')?.open, detailOpen=body.querySelector('.cn-details')?.open;
    const independent=mixing || (isCustom() && custom.kind!=='ytd');
    const dates=D.slice(idx), ys=cnData.shifts.map((a,j)=>a.slice(-dates.length).map(v=>end[j]+v/100));
    const ctx={prior,end,bp,names,dates,ys,attr};
    const eqDown=r.large<0 && hsi<0, eqUp=r.large>0 && hsi>0;
    const equities=hsi==null?t('恒指区间数据不足','HSI unavailable'):eqDown?t('沪深300和恒指下跌','CSI 300 and HSI fell'):eqUp?t('沪深300和恒指上涨','CSI 300 and HSI rose'):t('沪深300与恒指分化','CSI 300 and HSI diverged');
    const bondMove=r.cgb>=0?t('10年国债 ETF 上涨','10Y CGB ETF gained'):t('10年国债 ETF 下跌','10Y CGB ETF fell');
    const headline='<span>'+equities+t('，','; ')+'</span>'+'<span>'+bondMove+' '+Math.abs(r.cgb).toFixed(2)+'%</span>';
    const size=cnPair(t('大盘','Large caps'),t('小盘','Small caps'),r.large-r.small);
    const style=cnPair(t('300成长','Growth'),t('300价值','Value'),r.growth-r.value);
    const hk=tech==null||hsi==null?'—':cnPair(t('恒生科技','HS Tech'),t('恒指','HSI'),tech-hsi);
    const spread=(end[5]-end[1])*100;
    hideBondTip();
    body.innerHTML=`<h2 class="h2">${headline}</h2>
      <p class="cn-sub">${p.start} → ${S.asOf}　·　${t('量化解读，非 Driven 原文','Quantitative review, not Driven commentary')}
      ${independent?t(' · 本区独立显示 '+label+' 收益，趋势度跟随顶部',' · Separate '+label+' returns; trend scores follow toolbar'):''}</p>
      <div class="cn-grid">
        <article class="cn-panel" id="cnCompare"></article>
        <article class="cn-panel" id="cnTrends">${cnTrendMap()}</article>
        <div class="cn-cards">
          <div><b>${t('A股','A-shares')}</b><span>${size}${t('，', '; ')}${style}${t('。','.')}</span></div>
          <div><b>${t('港股','HK')}</b><span>${hk}${t('，恒生国企指数 ','; HSCEI ')}${cnFmt(hsc)}${t('。','.')}</span></div>
        </div>
        <article class="cn-panel" id="cnYields"></article>
        <article class="cn-panel" id="cnAttribution"></article>
      </div>
      <details class="cn-details" ${detailOpen?'open':''}><summary>${t('各期限收益归因明细 · 平价债模型估算','Attribution by tenor · par bond estimates')}</summary>
      <p>${t('票息 + 资本利得 = 估算总收益。久期贡献已计入资本利得，不重复相加。','Coupon + price = estimated return. Duration is included in price, not added again.')}</p>
      <table class="cn-table"><thead><tr>${heads.map(h=>'<th>'+h+'</th>').join('')}</tr></thead>
      <tbody>${attr.map((a,i)=>`<tr><th scope="row">${i===5?names[i]:t('国债 ','CGB ')+names[i]}</th>
      ${[end[i].toFixed(4)+'%',cnBP(bp[i]),...a.map(v=>cnFmt(v,'%',3))].map((v,j)=>`<td data-label="${heads[j+1]}">${v}</td>`).join('')}</tr>`).join('')}</tbody></table>
      <p class="cn-sub">${t('3年 AAA 企业债相对同期限国债利差 ','3Y AAA corporate spread to CGBs ')}${spread.toFixed(2)} bp · ${t('国开债以 ETF 复权收益观察，不推算其票息。','CDB exposure uses ETF returns, without inferred coupons.')}
      ${age>=1?t('1年模拟债到期后持有现金，余期不计息。','The matured 1Y bond is held in cash without interest.'):''}</p>
      </details>
      <details class="cn-method" ${methodOpen?'open':''}><summary>${t('数据来源、区间与估算假设','Sources, periods & assumptions')}</summary>
      <p>${t('Wind WSD 后复权收盘价：沪深300 ETF 510300、10年国债 ETF 511260、国开债 ETF 159650。大小盘用沪深300和中证1000；成长、价值用沪深300风格指数。A股宽基和港股走势图用 Driven 快照。指数不含分红，各按本币计算。','Wind WSD adjusted closes: CSI 300 ETF 510300, 10Y CGB ETF 511260, CDB ETF 159650. Size: CSI 300 vs CSI 1000. Style: CSI 300 growth vs value. Broad A-share and HK charts: Driven snapshot. Local price indices exclude dividends.')}</p>
      <p>${t('Wind EDB：国债 1、3、5、10、30 年及 3 年 AAA 企业债到期收益率（按表序）','Wind EDB: CGB 1/3/5/10/30Y and 3Y AAA corporate yields in table order')} · ${esc(cnData.edb.join(', '))} · WSD ${esc(Object.values(cnData.wsd).join(', '))} · ${t('查询','Checked')} ${esc(cnData.checked)}</p>
      <p>${t('本区跟随单选标准周期或年初至今；复合和其他自定义改用独立区间，默认3个月。按主表交易日取两端收盘，差值先计算再取整。风格和中债色块使用同一趋势公式，以主表日期当日或之前最近收盘计算，补充四项不参与全球统计、今日变化或回测；大类等权仍合并中国股票。','Follows single presets and YTD. Blend and other custom periods use an independent window, initially 3M. Uses board closing dates, rounded after differencing. Four supplemental trends use the same formula on the most recent close at or before each board date, outside global totals, changes and backtests; China equities retain a single group weight.')}</p>
      <p>${t('假设期初按面值买入，年付息，票面利率等于期初收益率，按实际天数/365计息，不再投资。用期末同期限收益率折现剩余现金流，扣应计利息后得到净价变动。久期项为剩余现金流在期初利率处的价格一阶变化，其余含凸性和计息差。不含曲线滚降、违约和费用，不是指数或 ETF 实际归因。','Annual par coupons at the opening yield, ACT/365, no reinvestment. Discount remaining flows at the closing constant-tenor yield and deduct accrued interest. Duration is the first-order price change at the opening yield; residual includes convexity and accrual effects. Excludes roll-down, default and fees. Not realized index or ETF attribution.')}</p></details>`;

    $('cnTrends').onclick=openHeatTile;
    const views={pair:()=>cnComparison($('cnCompare'),idx),rates:()=>cnRates($('cnYields'),ctx),term:()=>cnBond($('cnAttribution'),ctx)};
    Object.values(views).forEach(draw=>draw());
    body.onclick=e=>{
      const btn=e.target.closest('[data-view]');
      if(!btn)return;
      const {view,i}=btn.dataset;
      hideBondTip();
      cnState[view]=Number(i);
      views[view]();
      body.querySelector(`[data-view="${view}"][data-i="${i}"]`).focus({preventScroll:true});
    };
  }
