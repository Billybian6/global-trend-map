  // Compiled into the board's closure. The two mobile surfaces have independent selections.
  const fedBook = /* FOMC_JSON */ null;
  const bt = (zh, en) => LANG === 'en' ? en : zh;
  const baState = k => ({ k, n:252, cash:false, horizon:0, gap:false, shade:true });
  const drawerState = baState('SHY'), cnDrawerState=baState(''), screenState = baState('TLT');
  const baNames = {
    total:bt('总收益','Total return'), dist:bt('分红贡献','Distributions'), price:bt('价格贡献','Price'),
    cash:bt('现金 · SGOV','Cash · SGOV'), gap:bt('相对现金','Vs cash'),
    fed:bt('联邦基金目标上限','Fed target ceiling'), spread:bt('信用利差','Credit spread')
  };
  const baColors = {total:'#191d27', dist:'#d87918', price:'#376fbe', cash:'#7b8597',
    gap:'#376fbe', yield:'#376fbe', fed:'#b85b28', funding:'#b85b28', spread:'#7b57ac'};
  const baFinite = Number.isFinite;
  const baPts = v => baFinite(v) ? baNum(v * 100) + bt(' 个百分点',' pp') : '—';
  const baRate = v => baFinite(v) ? v.toFixed(2) + '%' : '—';
  const baBp = v => baFinite(v) ? Math.round(v * 100) + ' bp' : '—';
  const baDot = key => '<i class="bv-dot" style="--c:'+baColors[key]+'"></i>';
  const baRow = (label, val, key) => '<div>'+(key ? baDot(key) : '')+esc(label)+'<b>'+esc(val)+'</b></div>';
  const baBtn = (key, value, name, active, off=false) => '<button type="button" class="fbtn" data-bv="'+key+
    '" data-value="'+value+'" aria-pressed="'+active+'"'+(off?' disabled':'')+'>'+esc(name)+'</button>';
  const baCheck = (key, name, checked) => '<label class="bv-check"><input type="checkbox" data-bv="'+key+'"'+
    (checked?' checked':'')+'>'+esc(name)+'</label>';
  const baPhase = {up:bt('加息','Hike'),down:bt('降息','Cut'),flat:bt('维持','Hold'),missing:bt('暂无数据','Unavailable')};
  const baPolicy = D.map(date => {
    if (date > fedBook.through) return null;
    const rows = fedBook.rows;
    let j = rows.length-1;
    while (j >= 0 && rows[j][1] > date) --j;
    if (j < 0) return null;
    const [decision, effective, low, high] = rows[j];
    const delta = j ? (high - rows[j-1][3])*100 : null;
    return {decision, effective, low, high, delta, phase:delta===null?'missing':delta>0?'up':delta<0?'down':'flat'};
  });

  // Draw only valid consecutive observations. SVG paths stretch; text and hit targets do not.
  function baPlot(title, dates, series, fmt, phases, zero, highlight) {
    let lo = zero ? 0 : Infinity, hi = zero ? 0 : -Infinity, valid = false;
    for (const s of series) for (const v of s.values) if (baFinite(v)) {
      lo=Math.min(lo,v); hi=Math.max(hi,v); valid=true;
    }
    if (!valid) return '<p class="m">'+esc(title)+' · '+baPhase.missing+'</p>';
    const range = (hi-lo)||Math.max(0.01, Math.abs(hi)*0.05);
    lo-=range*.06; hi+=range*.06;
    const last = dates.length-1, x = i => (1000*i/last).toFixed(2), y = v => (180*(hi-v)/(hi-lo)).toFixed(2);
    let svg = '', labels = '';
    if (phases) {
      for (let i=0, next; i<=last; i=next) {
        const phase = phases[i];
        next=i+1;
        while (next<=last && phases[next]===phase) next++;
        if (phase!=='flat') svg+='<rect class="bv-'+phase+'" x="'+x(i)+'" width="'+
          Math.max(0, x(Math.min(next,last))-x(i))+'" height="180"/>';
      }
    }
    for (const v of [hi,(hi+lo)/2,lo]) {
      svg+='<path class="bv-grid" d="M0 '+y(v)+'h1000"/>';
      labels+='<span style="top:'+y(v)/1.8+'%">'+fmt(v)+'</span>';
    }
    if (zero) svg+='<path class="bv-base" d="M0 '+y(0)+'h1000"/>';
    let legend = '';
    for (const s of series) {
      let path='', prev=false;
      s.values.forEach((v,i) => {
        if (baFinite(v)) path+=(!prev?'M'+x(i)+' ':s.key==='fed'?'H'+x(i)+'V':'L'+x(i)+' ')+y(v);
        prev=baFinite(v);
      });
      const color=baColors[s.key];
      svg+='<path class="bv-line bv-'+s.key+'" stroke="'+color+'" d="'+path+'"/>';
      legend+='<span>'+baDot(s.key)+esc(s.label)+'</span>';
    }
    // Optional comparison marker. Coordinates share the plot's price scale.
    const marked=highlight>0 && highlight<last && series.every(s=>baFinite(s.values[highlight]));
    if(marked){
      const xx=x(highlight);
      svg+='<path class="bv-base" d="M'+xx+' 0V180"/>';
      for (const s of series) labels+='<i class="cn-pin" style="background:'+baColors[s.key]+';left:'+xx/10+'%;top:'+y(s.values[highlight])/1.8+'%"></i>';
    }
    const middle=marked && highlight/last>.22 && highlight/last<.78 ? highlight : Math.floor(last/2);
    const ticks=[0,middle,last].map((i,j)=>marked && j===1 ?
      '<span class="cn-tick" style="left:'+x(i)/10+'%">'+dates[i]+'</span>':'<span>'+dates[i]+'</span>').join('');
    return '<div class="bv-legend">'+legend+'</div><div class="bv-plot" tabindex="0" role="img" aria-label="'+
      esc(title+bt('，左右键查看每日数据',', use arrow keys for daily values'))+'">'+
      '<svg viewBox="0 0 1000 180" preserveAspectRatio="none" aria-hidden="true">'+svg+'</svg>'+
      '<div class="bv-values">'+labels+'</div><div class="bv-cursor" hidden></div><div class="bv-dates">'+ticks+'</div></div>';
  }

  let bondTip, activeGroup;
  function hideBondTip() {
    if (bondTip) bondTip.hidden=true;
    if (activeGroup) activeGroup.querySelectorAll('.bv-cursor').forEach(c=>c.hidden=true);
    activeGroup=null;
  }
  function baTrack(group, dates, readout) {
    let at=dates.length-1;
    function display(i, x, y, touch) {
      if (activeGroup!==group) hideBondTip();
      activeGroup=group;
      at=Math.max(0,Math.min(dates.length-1,i));
      group.querySelectorAll('.bv-cursor').forEach(c=>{
        c.style.left=(100*at/(dates.length-1))+'%'; c.hidden=false;
      });
      bondTip.innerHTML='<strong>'+dates[at]+'</strong>'+readout(at);
      bondTip.hidden=false;
      const w=bondTip.offsetWidth, h=bondTip.offsetHeight;
      const compact=touch || innerWidth<550;
      const left=compact ? x-w/2 : x+w+24>innerWidth ? x-w-14 : x+14;
      const top=compact ? (y>h+40 ? y-h-32 : y+30) : y-h/2;
      bondTip.style.left=Math.max(6,Math.min(innerWidth-w-6,left))+'px';
      bondTip.style.top=Math.max(6,Math.min(innerHeight-h-6,top))+'px';
    }
    group.querySelectorAll('.bv-plot').forEach(plot=>{
      function inspect(ev) {
        const r=plot.getBoundingClientRect();
        const pos = ev.clientX-r.left;
        const idx = pos<3 ? 0 : pos>=r.width-3 ? dates.length-1 : Math.round(pos/r.width*(dates.length-1));
        display(idx,ev.clientX,ev.clientY,ev.pointerType==='touch');
      }
      plot.onpointerdown=ev=>{ if(ev.pointerType==='touch') plot.setPointerCapture(ev.pointerId); inspect(ev); };
      plot.onpointermove=inspect;
      plot.onpointerleave=ev=>{if(ev.pointerType!=='touch') hideBondTip();};
      plot.onpointercancel=plot.onblur=hideBondTip;
      plot.onkeydown=ev=>{
        const keys={ArrowLeft:at-1,ArrowRight:at+1,Home:0,End:dates.length-1};
        if (!Object.hasOwn(keys,ev.key)) return;
        ev.preventDefault();
        const r=plot.getBoundingClientRect();
        display(keys[ev.key],r.left+r.width/2,r.top+r.height/2,false);
      };
    });
  }

  function baCash(cp, a, b) {
    return cp.slice(a,b+1).map(v=>v>0 && cp[a]>0 ? v/cp[a]-1 : NaN);
  }
  function baSummaryChart(box, e, o, st) {
    const c=baCum(o.a,o.b,e.R,e.obs), dates=D.slice(o.a,o.b+1);
    const cashName=e.cn?cnCashName:baNames.cash;
    c.cash=baCash(e.cn?e.cn.cash:S.bx.cash.c,o.a,o.b);
    const keys=['total','dist','price'];
    const series=(st.cash?keys.concat('cash'):keys).map(key=>({key,label:key==='cash'?cashName:baNames[key],values:c[key]}));
    const title=bt('累计收益拆解','Cumulative return breakdown');
    box.innerHTML='<div class="bv-top"><h4>'+title+'</h4>'+baCheck('cash',bt('对比现金','Show cash'),st.cash)+'</div>'+
      baPlot(title,dates,series,baPct,null,true);
    baTrack(box,dates,i=>keys.map(key=>baRow(baNames[key],baPct(c[key][i]),key)).join('')+
      '<hr>'+baRow(cashName,baPct(c.cash[i]),'cash')+baRow(baNames.gap,baPts(c.total[i]-c.cash[i])));
  }

  function baEnvironment(box,e,st) {
    const o=e.cn || BXD?.by[e.k]; if (!o) { box.hidden=true; return; }
    const local=!!e.cn, start=local?o.tr.findIndex(v=>v>0):0;
    const b=e.Lo, a=Math.max(start,st.horizon?b-st.horizon:start), dates=D.slice(a,b+1);
    if (a>=b) { box.hidden=true; return; }
    const total=baCash(o.tr,a,b), cash=baCash(o.cash,a,b), gap=total.map((v,i)=>v-cash[i]);
    const cashName=local?cnCashName:baNames.cash;
    const policy=local?null:baPolicy.slice(a,b+1);
    const upper=local?CNY.dr.slice(a,b+1):policy.map(p=>p?p.high:null);
    const phases=!st.shade?null:local?dates.map((d,i)=>{
      const j=a+i;
      if(j<21)return 'missing';
      const bp=Math.round((CNY.dr[j]-CNY.dr[j-21])*1e6)/1e4;
      return bp>=10?'up':bp<=-10?'down':'flat';
    }):policy.map(p=>p?p.phase:'missing');
    const phaseLabels=local?bt({up:'上行',down:'下行',flat:'平稳',missing:'历史不足'},
      {up:'Rising',down:'Falling',flat:'Stable',missing:'Short history'}):baPhase;
    const thru=ids=>local?S.asOf:ids.map(id=>BXD.last[id]||'').sort()[0];
    const cut=(values,end)=>values.slice(a,b+1).map((v,i)=>dates[i]<=end?v:null);
    const yEnd=thru(o.m.y), yields=cut(o.yy,yEnd);
    const spEnd=o.oas && thru([o.m.oas]), spreads=o.oas && cut(o.oas,spEnd);
    const tenor=local?o.m.T:o.m.y.map(id=>id.replace(/\D/g,'')).join('/');
    const rateLabel=local?tenor+bt(' 年国债收益率','Y CGB yield'):tenor+bt('年美债','Y UST')+(e.kind==='tips'?bt('实际收益率',' real yield'):bt('收益率',' yield'))+
      (o.m.y.length>1?bt('均值',' avg'):'');
    const spLabel=local?bt('3 年 AAA 企业债 − 国债（代理）','3Y AAA − CGB (proxy)'):
      e.k==='EMB'?bt('新兴市场企业债利差（代理）','EM corporate OAS (proxy)'):baNames.spread+' · OAS';
    const funding=local?'DR007':baNames.fed;
    const series=(key,values,label=baNames[key])=>({key,values,label});
    let h='<div class="bv-top"><h4>'+bt('利率环境与债券表现','Rates and bond returns')+'</h4><div class="bv-options">'+
      [252,756,0].map(n=>baBtn('horizon',n,BAT.win[n],st.horizon===n,n>b-start)).join('')+'</div></div>'+
      '<div class="bv-top bv-controls"><div class="bv-options">'+baBtn('gap',0,bt('累计收益','Returns'),!st.gap)+
      baBtn('gap',1,baNames.gap,st.gap)+'</div>'+baCheck('shade',local?bt('资金利率变化','Funding shifts'):bt('美联储政策阶段','Fed shading'),st.shade)+'</div>';
    if (phases) h+='<div class="bv-phases">'+['up','down','flat','missing'].filter(p=>p!=='missing'||phases.includes(p))
      .map(p=>'<span><i class="bv-'+p+'"></i>'+phaseLabels[p]+'</span>').join('')+'</div>';
    if (!local && (dates.at(-1)>fedBook.through || dates[0]<fedBook.rows[0][1])) h+='<p class="m">'+
      bt('政策数据覆盖 ','Fed coverage: ')+fedBook.rows[0][1]+' – '+fedBook.through+'</p>';
    h+=baPlot(e.k,dates,st.gap?[series('gap',gap)]:[series('total',total,e.k),series('cash',cash,cashName)],
      st.gap?v=>baNum(v*100)+' pp':baPct,phases,true);
    h+=baPlot(rateLabel,dates,[series('yield',yields,rateLabel),series(local?'funding':'fed',upper,funding)],baRate,phases,false);
    if(yEnd && yEnd<dates.at(-1)) h+='<p class="m">'+bt('美债数据截至 ','Yield through ')+yEnd+'</p>';
    if(spreads) {
      h+=baPlot(spLabel,dates,[series('spread',spreads,spLabel)],baBp,phases,false);
      if(spEnd && !local) h+='<p class="m">'+bt('利差数据截至 ','Spread through ')+spEnd+
        (e.k==='EMB'?bt('，企业债利差不代表 EMB 主权债持仓。','; corporate spreads do not reflect EMB’s sovereign holdings.'):'')+'</p>';
    }
    if(local) h+='<p class="bv-foot">'+bt('底色按 DR007 较 21 期前的变化划分，升降至少 10 bp 着色，并非央行加降息。','Shading marks DR007 moves of at least 10 bp over 21 sessions, not policy actions.')+
      (spreads?bt('利差仅作市场参照，不代表基金持仓。',' Spread is a market proxy, not a portfolio measure.'):'')+
      (e.kind==='convert'?cnNoDrivers(e):'')+'</p>';
    else h+='<p class="bv-foot">'+bt('按美联储每次决议的生效日分段，维持利率时留白。','Shading runs from each Fed effective date to the next. Holds are unshaded.')+'</p>';
    box.innerHTML=h;
    baTrack(box,dates,i=>{
      const p=policy?.[i];
      return baRow(e.k,baPct(total[i]),'total')+baRow(cashName,baPct(cash[i]),'cash')+
        baRow(baNames.gap,baPts(gap[i]))+'<hr>'+baRow(rateLabel,baRate(yields[i]),'yield')+
        baRow(funding,baRate(upper[i]),local?'funding':'fed')+(spreads?baRow(baNames.spread,baBp(spreads[i]),'spread'):'')+
        (p?'<hr>'+baRow(p.effective,baPhase[p.phase]+(p.delta?' '+(p.delta>0?'+':'')+p.delta+' bp':'')):'');
    });
  }

  const baWindows=e=>e.cn?CNY.windows:BA_WINS;
  const baWindowName=n=>BAT.win[n] || (n===5?bt('1周','1W'):bt('年初至今','YTD'));
  function baTable(e,n) {
    const headers=bt(['周期','总收益','分红','价格','现金','超额¹'],['Period','Return','Dist.','Price','Cash','Gap¹']);
    return '<section class="ba-card bv-table"><h4>'+bt('各周期收益表现','Returns by period')+'</h4><div class="btw"><table class="ba-tab"><thead><tr>'+
      headers.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+
      baWindows(e).map(q=>{
        const w=e.win[q], o=w.obs;
        if (!o) return '';
        return '<tr'+(q===n?' class="on"':'')+'><td>'+baWindowName(q)+'</td>'+
          [o.total,o.dist,o.price,w.cash].map(v=>'<td>'+baPct(v)+'</td>').join('')+
          '<td>'+baNum(w.diff*100)+'</td></tr>';
      }).join('')+'</tbody></table></div><p class="bv-foot">'+
      bt('¹ 超额 = 总收益 − 现金收益，单位为百分点。','¹ Gap = return minus cash return, in percentage points.')+'</p></section>';
  }
  function baMethod(o) {
    return '<details class="bmeth bv-method"><summary>'+bt('数据与计算说明','Data and definitions')+'</summary><p>'+
      bt('分红贡献包含分红再投资，按复权总收益减去价格贡献计算，不是债券票息。现金用 SGOV 的复权收益表示。差额用未取整数据计算。',
         'Distributions include reinvestment, calculated as total return less price contribution, not coupon income. Cash uses SGOV total return. Differences use unrounded figures.')+
      '</p><p>'+esc(BAT.pchg(o.priceChg,D[o.a],D[o.b]))+'</p><p>'+
      bt('1、3、6 个月及 1、3 年分别取 21、63、126、252、756 个交易日。全部从快照首日算起。行情来自看板快照。政策利率为联邦基金目标区间上限，按生效日绘制，不是月均有效利率。来源：',
      'Windows use 21, 63, 126, 252 and 756 trading days. All starts on the first snapshot date. Market data: board snapshot. Policy uses the effective date of the Fed target ceiling, not the monthly effective rate. Sources: ')+
      '<a target="_blank" rel="noopener" href="'+esc(fedBook.source)+'">'+bt('美联储公开市场操作','Fed open market operations')+'</a> · '+
      '<a target="_blank" rel="noopener" href="'+esc(fedBook.calendar)+'">'+bt('FOMC 实施说明','FOMC implementation notes')+'</a> · '+fedBook.through+'</p></details>';
  }
  function renderPanel(panel,st) {
    hideBondTip();
    const e=CNY?.e[st.k] || BAR?.e[st.k];
    if(!e) {panel.textContent=baPhase.missing;return;}
    if (!e.win[st.n]?.obs) st.n=BA_WINS.find(q=>e.win[q].obs);
    if (st.n==null) {panel.textContent=baPhase.missing;return;}
    const w=e.win[st.n], o=w.obs;
    const gap=Math.abs(w.diff*100).toFixed(2);
    const verdict=!baFinite(w.diff)?bt('现金数据缺失','Cash unavailable'):
      gap==='0.00'?bt('与现金持平','In line with cash'):
      bt((w.diff>0?'跑赢':'跑输')+'现金 '+gap+' 个百分点',gap+' pp '+(w.diff>0?'ahead of':'behind')+' cash');
    const period=st.n?(st.n===N-1-ytdBase && e.cn && !BAT.win[st.n] && st.n!==5?bt('年初至今','YTD'):bt('近','')+baWindowName(st.n)):bt('全区间','All');
    const title=bt(period+'收益 '+baPct(o.total)+'，'+verdict,period+' return '+baPct(o.total)+' · '+verdict);
    const hint=e.cn?bt('已调整份额折算，分红含再投资，不等于票息。现金为 DR001 隔夜滚存。','Share conversions excluded. Distributions include reinvestment, not coupons. Cash compounds DR001 overnight.'):bt('分红包含再投资，不等于底层债券票息。价格贡献按前一日净值加权。现金以 SGOV 为基准。',
      'Distributions include reinvestment, not bond coupons. Price contribution uses prior NAV weights. Cash proxy: SGOV.');
    panel.classList.toggle('cny-panel',!!e.cn);
    panel.innerHTML='<div class="bv-top"><div class="bv-options">'+baWindows(e).map(q=>baBtn('n',q,baWindowName(q),q===st.n,!e.win[q].obs)).join('')+
      '</div><span class="bv-range">'+D[o.a]+' – '+D[o.b]+'</span></div>'+
      '<h3 class="bv-title">'+title+'</h3><div class="bv-metrics">'+
      ['total','dist','price'].map(key=>'<div>'+baDot(key)+baNames[key]+'<b>'+baPct(o[key])+'</b></div>').join('')+'</div>'+
      '<div class="bv-caption">'+(e.cn?bt('同期现金收益（DR001 滚存）','Cash (DR001 accrued) '):bt('同期现金收益（SGOV）','Cash return (SGOV) '))+baPct(w.cash)+
      ' <button type="button" aria-label="'+bt('查看口径','Definitions')+'" class="bv-info" aria-expanded="false">i<span>'+hint+'</span></button></div>'+
      '<section class="ba-card bv-breakdown"></section>'+baTable(e,st.n)+'<section class="ba-card bv-environment"></section>'+
      '<details class="bmeth bv-advanced"><summary>'+bt('高级分析 · 收益驱动与趋势度','Advanced · drivers and trend scores')+'</summary>'+
      baAdvanced(e,w)+'</details>'+(e.cn?cnMethod(e):baMethod(o));
    const summary=panel.querySelector('.bv-breakdown'), env=panel.querySelector('.bv-environment');
    baSummaryChart(summary,e,o,st);
    baEnvironment(env,e,st);
    panel.onclick=ev=>{
      const info=ev.target.closest('.bv-info');
      if (info) {info.setAttribute('aria-expanded',String(info.getAttribute('aria-expanded')!=='true'));return;}
      const b=ev.target.closest('button[data-bv]');
      if(!b) return;
      const {bv,value}=b.dataset;
      st[bv]=bv==='gap'?!!+value:+value;
      hideBondTip();
      if (bv==='n') renderPanel(panel,st); else baEnvironment(env,e,st);
      panel.querySelector('[data-bv="'+bv+'"][data-value="'+value+'"]').focus({preventScroll:true});
    };
    panel.onchange=ev=>{
      const key=ev.target.dataset.bv;
      if (key!=='cash' && key!=='shade') return;
      st[key]=ev.target.checked;
      hideBondTip();
      if(key==='cash') baSummaryChart(summary,e,o,st); else baEnvironment(env,e,st);
      panel.querySelector('[data-bv="'+key+'"]').focus({preventScroll:true});
    };
  }
  function renderBA() {
    const box=$('baBox'); if(!box) return;
    if(!BAR) BAR=baCompute(S);
    if(!BAR && !CNY) return;
    if(!BAR && !CNY.by[screenState.k])screenState.k=CNY.order[0];
    const local=!!CNY?.by[screenState.k], ks=local?CNY.order:BA_ORDER.filter(k=>BAR.e[k]);
    if(!ks.length) return;
    if(!ks.includes(screenState.k)) screenState.k=ks[0];
    const title=k=>(local?CNY.by[k].name:BAT.names[k])+' '+k;
    $('baEyebrow').textContent=BAT.eyebrow;
    $('baHead').textContent=title(screenState.k);
    $('baAdvT').textContent=local?cnAdvTitle():BAT.adv;
    if(CNY && BAR){
      $('baMarket').hidden=false;
      $('baMarket').innerHTML=baBtn('market','TLT',bt('海外债','Global bonds'),!local)+
        baBtn('market',cnData.wsd.cgb,bt('中债','CNY bonds'),local);
    }
    $('baEtf').innerHTML=ks.map(k=>baBtn('k',k,title(k),k===screenState.k)).join('');
    $('baMarket').onclick=$('baEtf').onclick=ev=>{
      const b=ev.target.closest('button[data-bv]');
      if(b){
        if(b.dataset.bv==='market' && !BA_WINS.includes(screenState.n))screenState.n=252;
        screenState.k=b.dataset.value;renderBond(cur.R);
      }
    };
    box.classList.add('ba-panel');
    renderPanel(box,screenState);
  }
  function baSetup() {
    bondTip=document.createElement('div');
    bondTip.className='bv-tooltip';
    bondTip.setAttribute('role','tooltip');
    bondTip.hidden=true;
    document.body.appendChild(bondTip);
    document.addEventListener('scroll',hideBondTip,true);
    document.addEventListener('pointerdown',ev=>{
      if (!ev.target.closest('.bv-plot')) hideBondTip();
      document.querySelectorAll('.bv-info[aria-expanded=true]').forEach(b=>{
        if(!b.contains(ev.target)) b.setAttribute('aria-expanded','false');
      });
    },true);
  }
