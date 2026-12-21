  // CNY and USD books share the attribution and trend engines, never a cash series.
  const cnBook = S.china ? S.china.bonds : /* CNY_JSON */ null;
  let CNY;
  const cnCashName = bt('现金 · DR001','Cash · DR001');
  const cnAdvTitle = () => bt('中债 ETF 趋势对比','CNY ETF trend comparison');
  const cnStateName = (o,s) => o.cn && s==='coupon' ? bt('利率拖累，总收益向上','Up despite rate drag') : BT.states[s][0];
  const cnNoDrivers = e => e.kind==='convert' ?
    bt('可转债含转股权，不用纯债久期解释。','Convertibles include equity options; a straight-bond duration model is not used.') :
    bt('所选窗口数据不足。','Not enough data for this window.');
  const cnTrendNote = () => bt(
    '超额为 ETF 相对 DR001 现金指数的净值趋势。利率按国债代表期限估算，国开债参考 1 年，地方债参考 5 年。公司债和城投债以 3 年 AAA 企业债减同期限国债作利差代理。转债只比较总收益和超额。各列独立标准化，不能相减。',
    'Excess uses the ETF / DR001 index ratio. CGB rate proxies: 1Y for CDB, 5Y for local bonds. Corporate and LGFV spreads use 3Y AAA minus 3Y CGB. Convertibles show total and excess only. Scores are standardized separately; do not subtract them.');
  function cnTrendHeading(rows) {
    const count=k=>rows.filter(r=>r.L[k]?.dir===1).length;
    const n=k=>rows.filter(r=>r.L[k]?.dir!=null).length;
    $('bondHead').textContent=bt('趋势向上：总收益 '+count('tr')+'/'+n('tr')+'，超额 '+count('er')+'/'+n('er')+'，利率驱动 '+count('rt')+'/'+n('rt'),
      'Uptrends: total '+count('tr')+'/'+n('tr')+', excess '+count('er')+'/'+n('er')+', rates '+count('rt')+'/'+n('rt'));
    $('bondSub').textContent=winLabel(sel)+' · '+S.asOf+' · '+bt('人民币现金基准 DR001','CNY benchmark DR001');
  }
  function cnPrep() {
    const b=cnBook, vector=a=>Array.isArray(a)&&a.length===N&&a.every(Number.isFinite);
    if(!cnReady || !b || b.asOf!==S.asOf || b.boardChecked!==cnData.checked || !vector(b.cash) ||
       !b.cash.every(x=>x>0) || !vector(b.drBp) || !Number.isFinite(b.drEnd) ||
       !Array.isArray(b.shifts) || b.shifts.length!==6 ||
       !b.shifts.every((a,j)=>vector(a)&&cnData.shifts[j].every((v,i)=>a[N-253+i]===v)) ||
       !cnBonds.every(a=>b.dist?.[a.cnBond] && Object.entries(b.dist[a.cnBond]).every(([d,v])=>D.includes(d)&&Number.isFinite(v)&&v>0&&v<.08)))return null;
    const windows=[...new Set([5,21,63,126,N-1-ytdBase,252,756])].filter(n=>n>0&&n<N).sort((a,b)=>a-b).concat(0);
    const book={by:{},windows,order:cnBonds.map(a=>a.k),dr:b.drBp.map(x=>b.drEnd+x/100)};
    const y=b.shifts.map((path,j)=>path.map(v=>cnData.yields[j]+v/100));
    const oas={aaa:y[5].map((v,i)=>v-y[1][i])};
    const last={aaa:S.asOf}, raw={};
    const tenor={cgb5:2,cgb:3,cgb30:4,cdb:0,local:2,corp:1,lgfv:1,convert:1};
    for(const {k,cnBond:id,name} of cnBonds){
      const j=tenor[id], T=[1,3,5,10,30][j], yy=y[j], tr=CL[k], cash=b.cash;
      const credit=id==='corp'||id==='lgfv', convert=id==='convert';
      const m={y:[j],T,kind:convert?'convert':credit?'credit':'cgb',oas:credit?'aaa':null};
      raw[k]=b.dist[id];
      last[j]=S.asOf;
      const er=bxRatio(tr,cash), rt=convert?null:bxNav(yy,T), os=credit?bxNavS(oas.aaa,yy,T):null;
      const z={};
      for(const [lens,path] of Object.entries({tr,er,rt,os})){
        if(!path) continue;
        // Require a full history for the ETF even if the benchmark predates it.
        z[lens]=trendHistory({cnBond:id,k},path.map((v,i)=>tr[i]?v:null));
      }
      book.by[k]={cn:id,k,name,m,tr,cash,er,yy,rt,os,oas:credit?oas.aaa:null,z};
    }
    book.e=baCompute({asOf:S.asOf,px:{dates:D,close:CL},bx:{raw,cash:{c:b.cash},y,oas,last}},book).e;
    return book;
  }

  function cnMethod(e) {
    const id=e.cn.cn, tenor=e.cn.m.T;
    const rate=tenor+bt(' 年国债','Y CGB');
    const model=e.kind==='convert' ? cnNoDrivers(e)+bt('3 年国债仅作环境参照。',' 3Y CGB is context only.') :
      bt('以'+rate+'为利率参照，按半年付息平价债估算修正久期，并非基金披露的久期。','Rate proxy: '+rate+'. Duration uses a semiannual par bond, not fund-reported duration.')+
      (e.cn.oas?bt('利差用 3 年 AAA 企业债收益率减 3 年国债，不是持仓利差或 OAS。',' Spread proxy: 3Y AAA corporate yield less 3Y CGB, not portfolio spread or OAS.'):'')+
      bt('按前期收益率（含适用的利差）和实际天数/365 估算计提，利率和利差贡献为负久期乘各自变动。残差含期限错配、费用等；与上方价格和分红是两种拆法。',' Carry uses prior yield including any spread, ACT/365. Rate and spread effects use negative duration times each change. Residual includes mismatch and fees. This is an alternative decomposition.');
    return '<details class="bmeth bv-method"><summary>'+bt('数据与计算说明','Data and definitions')+'</summary><p>'+
      bt('总收益用后复权收盘价。价格贡献按境内交易日不复权涨跌乘前一日累计净值加总，分红贡献为两者之差，含再投资，不等于票息。已剔除城投债和公司债的份额折算影响。','Total return uses adjusted closes. Price links local daily unadjusted returns at previous wealth, corrected for LGFV and corporate share conversions. Distributions are the remainder, including reinvestment, not coupons.')+
      '</p><p>'+bt('现金以 DR001.IB 上一交易日收盘利率按实际天数/365 滚存，不是可交易产品。DR007.IB 是市场资金利率，不是政策利率。区间按主表 21、63、126、252、756 期，休市沿用最近境内收盘；全部从首个有效价算起。','Cash compounds previous DR001.IB closes on ACT/365, not an investable product. DR007.IB is a market rate, not a policy rate. Windows use 21/63/126/252/756 board sessions, carrying the last mainland close. All starts at the first valid quote.')+
      '</p><p>'+model+'</p><p>Wind WSD · '+esc(cnData.wsd[id])+' / DR001.IB / DR007.IB · Wind EDB · '+esc(cnData.edb[e.cn.m.y[0]])+(e.cn.oas?' / '+esc(cnData.edb[5]):'')+
      ' · '+bt('查询（北京时间）：后复权 ','Checked (UTC+8): adjusted ')+esc(cnData.checked)+bt('；不复权及资金利率 ','; unadjusted and funding ')+esc(cnBook.checked)+'</p></details>';
  }

  function cnIncomeRows(start) {
    const cash=cnBook.cash.at(-1)/cnBook.cash[start]-1;
    return CNY.order.map(k=>{
      const e=CNY.e[k], o=baLink(start,N-1,e.R,e.obs);
      return o && {...o,k,name:e.cn.name,cash,gap:o.total-cash};
    }).filter(Boolean);
  }
  function cnIncomeSummary(start,label) {
    const rows=cnIncomeRows(start);
    if(!rows.length)return '';
    const top=rows.reduce((a,b)=>a.total>=b.total?a:b), n=rows.filter(r=>r.gap>0).length;
    return bt((label==='年初至今'?label:'近'+label)+'，'+rows.length+' 只中有 '+n+' 只跑赢现金（DR001 滚存 '+baPct(top.cash)+'）。'+top.name+' ETF 收益最高，为 '+baPct(top.total)+'，其中价格贡献 '+baPct(top.price)+'、分红贡献 '+baPct(top.dist)+'。',
      label+': '+n+' of '+rows.length+' beat DR001 cash ('+baPct(top.cash)+'). '+top.name+' led at '+baPct(top.total)+' (price '+baPct(top.price)+', distributions '+baPct(top.dist)+').');
  }
  function cnIncome(start,label){
    if(!CNY)return '';
    const rows=cnIncomeRows(start);
    const termComparison=cnPair(bt('30年国债','30Y CGB'),bt('5年国债','5Y CGB'),100*(cnData.indexed.cgb30.at(-1)/cnData.indexed.cgb30[start]-cnData.indexed.cgb5.at(-1)/cnData.indexed.cgb5[start]));
    const delta=cnBook.shifts[1][start]-cnBook.shifts[5][start];
    const spread=bt('3 年 AAA 企业债与国债利差','3Y AAA spread')+
      (Math.abs(delta)<.005?bt('持平',' flat'):bt(delta>0?'扩大 ':'收窄 ',delta>0?' widened ':' narrowed ')+Math.abs(delta).toFixed(2)+' bp');
    const scale=Math.max(...rows.map(r=>Math.abs(r.gap)),.0001);
    const heads=bt(['品种','总收益','分红贡献','价格贡献','超额 (百分点)'],['ETF','Return','Dist.','Price','Gap (pp)']);
    const windows=cnKeys.map((key,i)=>baBtn('income',key,cnLabels[i],key===cnKey)).join('');
    return '<article class="cn-panel" id="cnIncome"><div class="cn-bar"><h3>'+bt('中债 ETF 收益来源','CNY bond ETF returns')+'</h3><span>'+D[start]+' → '+S.asOf+'</span></div>'+
      '<div class="bv-options">'+windows+'</div>'+
      '<p>'+cnIncomeSummary(start,label)+'</p><p class="inc-insight">'+termComparison+bt('。同期','; ')+spread+bt('。','.')+'</p><table><thead><tr>'+heads.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+
      rows.map(r=>'<tr data-income="'+r.k+'"><th scope="row"><button type="button">'+esc(r.name)+' ›</button></th>'+
      [r.total,r.dist,r.price].map(v=>'<td>'+baPct(v)+'</td>').join('')+
      '<td class="'+(r.gap>=0?'ahead':'behind')+'"><i><b style="width:'+Math.abs(49*r.gap/scale)+'%"></b></i>'+baNum(r.gap*100)+'</td></tr>').join('')+
      '</tbody></table><p>'+bt('点击品种查看累计贡献、利率环境和趋势对比。分红含再投资，不等于底层票息。','Select an ETF for charts, rates and trend comparisons. Distributions include reinvestment, not coupons.')+'</p></article>';
  }
