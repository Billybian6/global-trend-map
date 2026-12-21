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
  function cnCurve(prior,now) {
    const t=deskText, a=prior.slice(0,5), b=now.slice(0,5);
    const lo=Math.floor(Math.min(...a,...b)*5)/5, hi=Math.ceil(Math.max(...a,...b)*5)/5;
    const x=i=>47+i*83, y=v=>130-107*(v-lo)/(hi-lo||1);
    const line=(values,color,dash)=>`<polyline points="${values.map((v,i)=>x(i)+','+y(v)).join(' ')}" stroke="${color}" stroke-dasharray="${dash}" stroke-width="2.5" fill="none"/>
      ${values.map((v,i)=>`<circle cx="${x(i)}" cy="${y(v)}" r="4" stroke="white" fill="${color}"><title>${cnTerms[i]}Y · ${v.toFixed(4)}%</title></circle>`).join('')}`;
    return `<svg viewBox="0 0 414 165" role="img" aria-label="${t('国债收益率曲线，期限等距','CGB yields, categorical tenors')}">
      ${[lo,(hi+lo)/2,hi].map(v=>`<path d="M38 ${y(v)}h359" stroke="#d8e3ef"/><text x="0" y="${y(v)+4}">${v.toFixed(1)}%</text>`).join('')}
      ${line(a,'#8496af','5 4')}${line(b,'#1861b7','none')}
      ${b.map((v,i)=>`<text x="${x(i)}" y="154" text-anchor="middle">${cnTerms[i]}${t('年','Y')}</text>
        <text class="cn-point" x="${x(i)}" y="${y(v)+(v<a[i]?17:-10)}" text-anchor="middle">${v.toFixed(2)}%</text>`).join('')}
      </svg>`;
  }
  function renderChina(key) {
    const t=deskText, body=$('cnBody'), strip=$('cnStrip'), mobile=$('cnMobile'), controls=$('cnWindows');
    const title=t('A股、港股与中债','China markets');
    $('cnTitle').textContent=title;
    $('s-china').dataset.name=title;
    mobile.textContent=title+t(' · 股债对比与收益归因 →',' · Returns and attribution →');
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
    const heading=t('中债','CNY bonds');
    const need=['large','small','growth','value','eq','cgb','cdb'];
    const expected=cnKey==='ytd' ? ytdBase : N-1-WINS.find(w=>w.key===cnKey)?.n;
    const valid=cnData?.asOf===S.asOf && idx===expected && idx>=0 && idx<N-1 &&
      Array.isArray(cnData.edb) && cnData.wsd && typeof cnData.checked==='string' &&
      [cnData.yields,p.bp].every(v=>Array.isArray(v)&&v.length===6&&v.every(Number.isFinite)) &&
      need.every(k=>Number.isFinite(p.returns?.[k]));
    if (!valid) {
      const unavailable=t('中债与风格数据未对齐本期，暂不比较。','No matching rates and style snapshot for this date.');
      controls.innerHTML='';
      if(strip) strip.textContent=heading+' · '+unavailable;
      body.textContent=unavailable;
      return;
    }
    controls.setAttribute('aria-label',t('中国市场区间','China period'));
    if(!controls.childElementCount) controls.innerHTML=cnKeys.map((k,i)=>
      `<button type="button" data-cn="${k}">${cnLabels[i]}</button>`).join('');
    for(const btn of controls.children) btn.setAttribute('aria-pressed',btn.dataset.cn===cnKey);
    controls.onclick=e=>{if(e.target.dataset.cn)renderChina(e.target.dataset.cn)};
    const r=p.returns, bp=p.bp, end=cnData.yields, prior=end.map((v,i)=>v-bp[i]/100);
    const at=k=>{const a=CL[k];return a?.[idx]>0 && a[N-1]>0 ? (a[N-1]/a[idx]-1)*100 : null};
    const hsi=at('^HSI'), tech=at('^HSTECH'), hsc=at('^HSCE');
    const spread=(end[5]-end[1])*100, widening=bp[5]-bp[1], steep=bp[3]-bp[0];
    const leader=cnPair(t('沪深300 ETF','CSI 300 ETF'),t('10年国债 ETF','10Y CGB ETF'),r.eq-r.cgb);
    const slope=t('10年与1年利差','10Y–1Y spread');
    const delta=(d)=>t(d>=0?'走阔 ':'收窄 ',d>=0?' widened ':' narrowed ')+Math.abs(d).toFixed(2)+' bp';
    if(strip) strip.innerHTML=`<strong>${heading} · ${label}</strong><span>${t('10年国债','10Y CGB')} <b>${end[3].toFixed(2)}%</b>　${cnBP(bp[3])}</span>
      <span class="cn-extra">${t('30年','30Y')} ${cnBP(bp[4])}</span><span>${t('国开债 ETF','CDB ETF')} ${cnFmt(r.cdb)}</span><b>${t('股债对比与归因','Compare')} →</b>`;
    const sizeNote=r.large<0 && r.small<0 ? t('大小盘都下跌，','Both size indices fell. ') : '';
    const hkNote=tech<0 && hsi<0 && hsc<0 ? t('三大指数均下跌，','All three fell. ') : '';
    const creditNote=bp[5]>0 && bp[1]<0 ? t('同期限国债收益率下降，企业债收益率反而上升。','Corporate yields rose as 3Y CGB yields fell.') : '';
    const card=(name,head,note)=>`<article><h3>${name}</h3><strong>${head}</strong><p>${note}</p></article>`;
    const metric=(name,value)=>`<div><span>${name}</span><b>${cnFmt(value)}</b></div>`;
    const section=(name,content)=>`<div class="cn-panel"><h3>${name}</h3>${content}</div>`;
    const age=(Date.parse(S.asOf)-Date.parse(p.start))/86400000/365;
    const attr=cnTerms.map((n,i)=>cnAttribution(n,end[i],bp[i],age));
    const heads=t(['品种','期末收益率','区间变化','票息','资本利得','其中：久期','估算总收益'],
      ['Bond','End yield','Change','Coupon','Price','Of which: duration','Est. total']);
    const methodOpen=body.querySelector('details')?.open;
    const independent=!(sel.length===1 && (sel[0]===cnKey || (isCustom() && custom.kind==='ytd' && cnKey==='ytd')));
    body.innerHTML=`<p class="cn-sub">${p.start} → ${S.asOf}　·　${t('量化解读，非 Driven 原文','Quantitative review, not Driven commentary')}
      ${independent?t(' · 本区独立显示 '+label+'，不折算复合或自定义收益',' · Separate '+label+' period; no blended or custom returns'):''}</p>
      <div class="cn-cards">
      ${card(t('A股','A-shares'),sizeNote+cnPair(t('大盘','Large caps'),t('小盘','Small caps'),r.large-r.small),
        cnPair(t('300成长','Growth'),t('300价值','Value'),r.growth-r.value)+t('。','.'))}
      ${card(t('港股','Hong Kong'),t('恒生指数 ','HSI ')+cnFmt(hsi),
        hkNote+(tech!=null&&hsi!=null?cnPair(t('恒生科技','Tech'),t('恒指','HSI'),tech-hsi):'—')+t('；恒生国企 ','; HSCEI ')+cnFmt(hsc)+t('。','.'))}
      ${card(heading,t('10年国债收益率'+(bp[3]<0?'下行':'上行')+' '+Math.abs(bp[3]).toFixed(2)+' bp','10Y CGB yield '+cnBP(bp[3])),slope+delta(steep)+t('，3年 AAA 企业债利差','; 3Y AAA spread')+delta(widening)+t('。','. ')+creditNote)}
      ${card(t('股债相对强弱','Stocks vs bonds'),leader,t('沪深300 ETF ','CSI 300 ETF ')+cnFmt(r.eq)+t('，10年国债 ETF ','; 10Y CGB ETF ')+cnFmt(r.cgb)+t('。','.'))}
      </div>
      <div class="cn-grid">
        ${section(t('指数与债券 ETF · 区间涨跌','Indices & bond ETFs · returns'),
          `<div class="cn-pairs">${metric(t('沪深300','CSI 300'),r.large)}${metric(t('中证1000','CSI 1000'),r.small)}
          ${metric(t('300成长','300 Growth'),r.growth)}${metric(t('300价值','300 Value'),r.value)}
          ${metric(t('恒生指数','HSI'),hsi)}${metric(t('恒生科技','HS Tech'),tech)}
          ${metric(t('0–3年国开债 ETF','0–3Y CDB ETF'),r.cdb)}${metric(t('10年国债 ETF','10Y CGB ETF'),r.cgb)}</div>`)}
        ${section(t('国债收益率曲线','CGB yield curve'),
          `<div class="cn-legend">${t('┄ 期初　','┄ Start　')}<b>${t('━ 期末','━ End')}</b></div>${cnCurve(prior,end)}`)}
      </div>
      <div class="cn-attr"><h3>${t('中债收益归因 · 平价债模型估算','Bond attribution · par bond estimates')}</h3>
      <p>${t('票息 + 资本利得 = 估算总收益。久期贡献已计入资本利得，不重复相加。','Coupon + price = estimated return. Duration is included in price, not added again.')}</p></div>
      <table class="cn-table"><thead><tr>${heads.map(h=>'<th>'+h+'</th>').join('')}</tr></thead>
      <tbody>${attr.map((a,i)=>`<tr><th scope="row">${i===5?names[i]:t('国债 ','CGB ')+names[i]}</th>
      ${[end[i].toFixed(4)+'%',cnBP(bp[i]),...a.map(v=>cnFmt(v,'%',3))].map((v,j)=>`<td data-label="${heads[j+1]}">${v}</td>`).join('')}</tr>`).join('')}</tbody></table>
      <p class="cn-sub">${t('3年 AAA 企业债相对同期限国债利差 ','3Y AAA corporate spread to CGBs ')}${spread.toFixed(2)} bp · ${t('国开债以 ETF 复权收益观察，不推算其票息。','CDB exposure uses ETF returns, without inferred coupons.')}
      ${age>=1?t('1年模拟债到期后持有现金，余期不计息。','The matured 1Y bond is held in cash without interest.'):''}</p>
      <details class="cn-method" ${methodOpen?'open':''}><summary>${t('数据来源、区间与估算假设','Sources, periods & assumptions')}</summary>
      <p>${t('Wind WSD 后复权收盘价：沪深300 ETF 510300、10年国债 ETF 511260、国开债 ETF 159650。大小盘用沪深300和中证1000；成长、价值用沪深300风格指数。港股用 Driven 快照。指数不含分红，各按本币计算。','Wind WSD adjusted closes: CSI 300 ETF 510300, 10Y CGB ETF 511260, CDB ETF 159650. Size: CSI 300 vs CSI 1000. Style: CSI 300 growth vs value. Hong Kong: Driven snapshot. Local price indices exclude dividends.')}</p>
      <p>${t('Wind EDB：国债 1、3、5、10、30 年及 3 年 AAA 企业债到期收益率（按表序）','Wind EDB: CGB 1/3/5/10/30Y and 3Y AAA corporate yields in table order')} · ${esc(cnData.edb.join(', '))} · WSD ${esc(Object.values(cnData.wsd).join(', '))} · ${t('查询','Checked')} ${esc(cnData.checked)}</p>
      <p>${t('本区跟随单选标准周期或年初至今；复合和其他自定义改用独立区间，默认3个月。按主表交易日取两端收盘，差值先计算再取整。原48项评分、大类等权和回测不加入中债；大类等权仍合并中国股票。','Follows single presets and YTD. Blend and other custom periods use an independent window, initially 3M. Uses board closing dates, rounded after differencing. China bonds are outside the 48 scores and backtests; China equities retain a single group weight.')}</p>
      <p>${t('假设期初按面值买入，年付息，票面利率等于期初收益率，按实际天数/365计息，不再投资。用期末同期限收益率折现剩余现金流，扣应计利息后得到净价变动。久期项为剩余现金流在期初利率处的价格一阶变化，其余含凸性和计息差。不含曲线滚降、违约和费用，不是指数或 ETF 实际归因。','Annual par coupons at the opening yield, ACT/365, no reinvestment. Discount remaining flows at the closing constant-tenor yield and deduct accrued interest. Duration is the first-order price change at the opening yield; residual includes convexity and accrual effects. Excludes roll-down, default and fees. Not realized index or ETF attribution.')}</p></details>`;
  }
