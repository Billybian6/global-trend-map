  // Standalone only. Register the item before dkBuild, mount after it orders the screens.
  const paperLabel = deskText('策略模拟盘', 'Paper portfolios');
  const paperGroup = DKT.groups.find(([, items]) => items.some(([, id]) => id === 's-rule'))[1];
  paperGroup.splice(1 + paperGroup.findIndex(([, id]) => id === 's-rule'), 0, [paperLabel, 's-paper']);

  function mountPaper() {
    const t = deskText, ledger = window.PAPER_LEDGER;
    const {live_paper: live, warmup_replay: replay, macro_state: macro, staff_hq: hq} = ledger;
    const keys = ['cta_clean3','etf_lo_carry','mix_6040_cta','bench_6040'];
    const names = [t('三支柱 CTA','Three-pillar CTA'), t('纯多 ETF','Long-only ETF'),
      t('60/40 + CTA','60/40 + CTA'), t('60/40 基准','60/40 benchmark')];
    const colors = ['#2359ab','#007c72','#b75a0d','#697284'];
    const pct = x => (100*x).toFixed(2)+'%';
    const sign = x => (x > 0 ? '+' : '') + pct(x);
    const label = i => '<i class="pp-dot" style="background:'+colors[i]+'"></i>'+names[i];
    const section = dkMk('section','s-paper','screen');
    section.dataset.screen = '';
    section.dataset.name = paperLabel;
    $('s-rule').after(section);
    const tabs = [t('样本外模拟盘','Out of sample'),t('历史回放预热','Historical replay'),t('参谋部监控','Risk monitor')];
    const panel = (i, html) => '<div id="pp-'+i+'" class="pp-panel"'+(i?' hidden':'')+'>'+html+'</div>';
    const table = (head, rows, cls='pp-metrics') => '<div class="pp-scroll"><table class="'+cls+'"><thead><tr>'+
      head.map(h=>'<th scope="col">'+h+'</th>').join('')+'</tr></thead><tbody>'+
      rows.map(([name,...values])=>'<tr><th scope="row">'+name+'</th>'+values.map((v,j)=>'<td data-col="'+head[j+1]+'">'+v+'</td>').join('')+'</tr>').join('')+
      '</tbody></table></div>';
    const note = x => '<p class="pp-note">'+x+'</p>';
    const about = [
      t('宏观动量、风险中性负偏度截面、增长 × 利率四象限各占 1/3。目标年化波动 10%，权重缓冲带 3 个百分点。','Equal parts momentum, risk-neutral negative skew and growth × rates. Target volatility 10%; 3 pp buffer.'),
      t('纯多头，仓位上限 1 倍。利率 Carry 滤网调节债券权重，剩余资金按 SGOV 计息。','Long only, capped at 1×. Curve carry filters bond exposure. Residual cash earns SGOV.'),
      t('70% 股债基准 + 30% 三支柱 CTA 信号，组合独立应用缓冲带。','70% benchmark + 30% CTA signal, with a separate portfolio buffer.'),
      t('60% 美股 SPY + 40% 中期美债 IEF。','60% SPY equity + 40% IEF Treasuries.')
    ];
    const info = (name,value) => '<div><span>'+name+'</span><strong>'+value+'</strong></div>';
    const records=live.records, last=records.length-1, assets=ledger.universe;
    const asset=k=>t(esc(ledger.asset_labels[k]||k),esc(k));
    const sum=w=>assets.reduce((a,k)=>a+w[k],0);
    const headline=x=>'<h3>'+x+'</h3>';
    const detail=(title,html)=>'<details><summary>'+title+'</summary>'+html+'</details>';
    const bySize=w=>assets.slice().sort((a,b)=>Math.abs(w[b])-Math.abs(w[a]));
    const plus=(x,n=2)=>(x>0?'+':'')+x.toFixed(n);
    const pp=x=>plus(x*100,Math.abs(x)<.00005 && x!==0?4:2)+t(' 个百分点',' pp');
    const prior=t('上一记录日','Previous entry'), next=t('下一记录日','Next entry');
    const liveHTML=`
      <div class="pp-tools">
        <div class="pp-switch">${keys.map((k,i)=>`<button type="button" data-track="${k}">${label(i)}</button>`).join('')}</div>
        <div class="pp-dates">
          <label for="pp-day">${t('决策日记','Decision log')}</label>
          <button id="pp-back" aria-label="${prior}">‹</button>
          <select id="pp-day">${records.map((r,j)=>`<option value="${j}">${esc(r.date)}</option>`).reverse().join('')}</select>
          <button id="pp-forward" aria-label="${next}">›</button>
          <button id="pp-latest">${t('最新','Latest')}</button>
        </div>
      </div>
      <div id="pp-decision"></div>
      <div id="pp-why"></div>
      <div id="pp-changes"></div>
      <div id="pp-nav"></div>
      <div id="pp-live-plot"></div>
      <div id="pp-pnl"></div>
      <div id="pp-follow"></div>
      <div id="pp-holdings"></div>
      <div id="pp-audit"></div>`;

    const dates = replay.cta_clean3.dates;
    const replayHTML = note(esc(dates[0])+' — '+esc(dates.at(-1))+' · '+dates.length+
      t(' 个交易日 ｜ 滚动历史模拟，不计入样本外。',' sessions · Rolling simulation, excluded from out-of-sample results.'))+
      '<div id="pp-replay-plot"></div>'+
      table([t('策略','Portfolio'),t('累计收益','Return'),t('年化收益','CAGR'),t('超额波动','Excess vol'),t('超额夏普','Excess Sharpe'),t('最大回撤','Max DD')],
        keys.map((k,i)=>{
          const m=replay[k].metrics;
          return [label(i),sign(m.cum_return),sign(m.cagr),pct(m.ann_vol),m.ex_sharpe.toFixed(2),pct(m.max_dd)];
        }))+note(t('曲线为含现金的费后净值。超额指标相对 SGOV，按 252 日年化。','Net NAV includes cash and costs. Excess metrics use SGOV and 252 sessions per year.'));

    function matrix(key,title) {
      const cols=['P1_Mom','P2a_SkewXS','P3b_MacroQuad','60_40'];
      const labels=[t('动量','Mom'),t('负偏度','Skew'),t('四象限','Macro'),'60/40'];
      return table([title,...labels], cols.map((a,i)=>[labels[i],...cols.map(b=>{
        const v=hq[key][a][b];
        return '<span style="background:rgba('+(v<0?'207,115,26':'47,115,191')+','+(0.05+0.33*Math.abs(v))+')">'+(Math.abs(v)<.005?'0.00':v.toFixed(2))+'</span>';
      })]),'pp-heat');
    }
    const rate = (x,scale=1) => x==null?'—':(x*scale).toFixed(scale===1?2:1)+(scale===1?'%':' bp');
    const quadrant = (macro.growth_z>=0?t('增长偏强','Stronger growth'):t('增长偏弱','Weaker growth'))+' · '+
      (macro.rates_shock_z>=0?t('利率上行','rising rates'):t('利率回落','falling rates'));
    const monitorHTML = '<h3>'+quadrant+'</h3><div class="pp-macro">'+
      info(t('增长 Z','Growth Z'),macro.growth_z.toFixed(2))+info(t('利率冲击 Z','Rates shock Z'),macro.rates_shock_z.toFixed(2))+
      info('DGS2',rate(macro.dgs2))+info('DGS10',rate(macro.dgs10))+info('10Y − 2Y',rate(macro.slope_10_2,100))+'</div>'+
      '<h3>'+t('历史回放 · 回撤预警','Replay · Drawdown alerts')+'</h3>'+
      table([t('策略','Portfolio'),t('当前回撤','Drawdown'),t('63 日波动','63d vol'),t('全期波动','Full vol'),t('回撤 / 波动','DD / vol'),'0.8×'],
        keys.map((k,i)=>{
          const m=replay[k].metrics;
          return [label(i),pct(m.cur_dd),pct(m.vol_63d),pct(m.ann_vol),(Math.abs(m.cur_dd)/Math.max(m.ann_vol,.05)).toFixed(2)+'×',
            m.dd_alert_08x?'<b class="pp-alert">● '+t('警戒','Alert')+'</b>':'<b class="pp-ok">● '+t('正常','Clear')+'</b>'];
        }))+note(t('预警比率 = 当前回撤绝对值 ÷ 全期年化超额波动（分母最低 5%）。63 日波动单列，不参与预警。','Alert ratio = absolute drawdown / full annualized excess volatility (5% floor). 63d volatility is shown separately.'))+
      '<h3>'+t('三支柱与基准 · 超额收益相关性','Pillars and benchmark · Excess return correlations')+'</h3>'+
      '<div class="pp-pair">'+matrix('corr_63d',t('近 63 日','Last 63'))+matrix('corr_full',t('全回放','Full'))+'</div>';
    section.innerHTML = '<div class="wrap"><div class="pp-heading"><h2>'+paperLabel+'</h2><span>V2 · '+esc(ledger.asOf)+'</span></div>'+
      '<div class="pp-tabs">'+tabs.map((x,i)=>'<button type="button" aria-pressed="'+(i===0)+'" aria-controls="pp-'+i+'">'+x+'</button>').join('')+
      '</div>'+panel(0,liveHTML)+panel(1,replayHTML)+panel(2,monitorHTML)+
      note(t('来源：Driven 收盘快照。单边成本：美股 ETF 2 bp，中港指数 5 bp。指数为模拟代理。个人研究，不构成投资建议。','Driven closing snapshot. One-way cost: US ETFs 2 bp, mainland and HK indices 5 bp. Indices are proxies. Personal research, not investment advice.'))+'</div>';

    function action(a,b) {
      if(!a) return b>0?t('新增多头','Open long'):t('新增空头','Open short');
      if(!b) return t('清仓','Close');
      if(a*b<0) return b>0?t('反手做多','Flip long'):t('反手做空','Flip short');
      if(b>0) return b>a?t('加多','Add long'):t('减多','Trim long');
      return b<a?t('加空','Add short'):t('减空','Trim short');
    }

    function decision(i,j,w,changes) {
      const sorted=bySize(w), longs=sorted.filter(k=>w[k]>0), shorts=sorted.filter(k=>w[k]<0);
      const long=longs.reduce((a,k)=>a+w[k],0), short=shorts.reduce((a,k)=>a-w[k],0);
      const max=Math.abs(w[sorted[0]])||1;
      const top=list=>list.slice(0,2).map(asset).join(t('、',' and '));
      const status=j!==last?t('已归档','Archived'):!j?t('等待首次建仓','Awaiting first fill'):changes.length?t('待调仓','Rebalance pending'):t('维持仓位','Hold positions');
      let text=[];
      if(j && !changes.length) text.push(t('目标不变','No change'));
      if(j && changes.length) {
        const c=changes[0];
        text.push(t(`主要调整：${asset(c.k)}${action(c.a,c.b)}${c.b?'至 '+sign(c.b):''}`,`Largest shift: ${action(c.a,c.b)} · ${asset(c.k)} to ${sign(c.b)}`));
      }
      if(i===3) text.push(t('按 60% 美股、40% 中期美债配置','Allocate 60% to SPY and 40% to IEF'));
      else {
        if(i===2 && !j) text.push(t('以美股和中期美债为底仓','Anchor the portfolio in SPY and IEF'));
        else if(longs.length) text.push(t('主要做多'+top(longs),'Top longs: '+top(longs)));
        if(shorts.length) text.push(t('主要做空'+top(shorts),'top shorts: '+top(shorts)));
        if(i===1 || (!longs.length && !shorts.length)) text.push(t('现金占比 ','cash ')+pct(1-sum(w)));
      }
      const side=(list,positive)=>`
        <div class="pp-side ${positive?'pp-long':'pp-short'}">
          <b>${positive?t('核心多头 · 目标权重','Long targets'):t('核心空头 · 目标权重','Short targets')}</b>
          ${list.slice(0,4).map(k=>`<button type="button" data-explain="${esc(k)}" aria-controls="pp-driver"><span>${asset(k)}</span><i><i style="width:${100*Math.abs(w[k])/max}%"></i></i><strong>${sign(w[k])}</strong></button>`).join('')}
        </div>`;
      const fill=records[j+1];
      const when=fill?(changes.length||!j?t('已模拟成交 · ','Filled · '):t('仓位未变 · ','Unchanged · '))+esc(fill.date):
        !j || changes.length?t('下一交易日收盘模拟成交','Simulated fill at next close'):t('无需调仓','No trade needed');
      $('pp-decision').innerHTML=`
        <div class="pp-brief">
          <div class="pp-lead">
            <div><strong>${j===last?t('今日投资决策','Today’s decision'):t('历史投资决策','Past decision')}</strong>
              <span>${names[i]} · ${esc(records[j].date)}</span>
              <em>${status}</em></div>
            <p aria-live="polite">${text.join(t('，','; '))+t('。','.')}</p>
          </div>
          <div class="pp-body ${shorts.length?'':'pp-only'}">
            ${side(longs,true)}${shorts.length?side(shorts,false):''}
            <div class="pp-risk">
              <b>${t('目标敞口','Target exposure')}</b>
              <div>${info(t('多头','Long'),pct(long))}${info(t('空头绝对值','Short (abs.)'),pct(Math.abs(short)))}
                ${info(t('净敞口','Net'),pct(sum(w)))}${info(t('总敞口','Gross'),pct(long+short))}</div>
            </div>
          </div>
          <div class="pp-foot"><span>${when}</span><span>${t('点选资产看下方仓位来源','Select a target for its breakdown below')}</span></div>
        </div>`;
    }

    // Keep signal contributions separate from realized return attribution.
    function explainAsset(i,d,w,k) {
      const parts=[];
      if(i===2 || i===3) {
        const base=({SPY:.60,IEF:.40}[k]||0)*(i===2 ? .7 : 1);
        if(base) parts.push([t('股债底仓','Core'),base]);
      }
      let agreement='';
      if(i===0 || i===2) {
        const labels=[t('动量','Momentum'),t('负偏度','Skew'),t('宏观四象限','Macro')];
        const signals=['momentum','skew','quad'].map(p=>d.signals[p][k]*(i===2 ? .30 : 1));
        const votes=signals.filter(v=>v*w[k]>0).length;
        if(votes===3) agreement=w[k]>0?t('三个信号都偏多','All three signals lean long'):t('三个信号都偏空','All three signals lean short');
        else if(signals.some(v=>v>0)&&signals.some(v=>v<0)) agreement=t('多空信号相互抵消了一部分','Opposing signals partly offset');
        signals.forEach((v,n)=>parts.push([labels[n],v]));
      }
      if(i===1) parts.push([t('趋势配置','Trend weight'),d.long_only[k]]);
      if(i!==3) parts.push([i===1?t('缓冲及限仓','Band & cap'):t('缓冲调整','Band'),d.adjustments[keys[i]][k]]);
      $('pp-driver').innerHTML=`<div><b>${asset(k)} · ${t('目标 ','Target ')}${sign(w[k])}</b>
        ${agreement?`<span>${agreement}</span>`:''}</div>
        <div>${parts.map(([name,v])=>`<span>${name} <b>${sign(v)}</b></span>`).join('')}</div>`;
      section.querySelectorAll('[data-explain]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.explain===k));
    }


    function rationale(i,d,w) {
      const m=d.macro, mix=i===2, scale=mix ? .3 : 1;
      const env=(m.growth_z<0?t('增长偏弱','Soft growth'):t('增长偏强','Firm growth'))+' '+plus(m.growth_z)+' Z · '+(m.rates_shock_z<0?t('利率冲击偏低','Low rates shock'):t('利率冲击偏高','High rates shock'))+' '+plus(m.rates_shock_z)+' Z';
      const basis=t('为什么这样配？','What drove the decision?');
      const head=[t('资产','Asset')], cols=[];
      const lines=[];
      function factor(name,reason,weights) {
        const ranked=assets.filter(k=>weights[k]).sort((a,b)=>weights[b]-weights[a]);
        const pick=[ranked[0],ranked.at(-1)].filter((k,j)=>j?weights[k]<0:weights[k]>0);
        const impact=pick.map(k=>asset(k)+' '+sign(weights[k])).join('  /  ');
        lines.push(`<div><b>${name}</b><span>${reason}</span><strong>${impact}</strong></div>`);
        head.push(name);
        cols.push(k=>sign(weights[k]));
      }
      if(i===3 || mix) {
        const base=Object.fromEntries(assets.map(k=>[k,({SPY:.6,IEF:.4}[k]||0)*(mix ? .7 : 1)]));
        lines.push(`<div><b>${t('股债底仓','Core')}</b><span>${mix?t('70% 配置在 60/40 基准，其余 30% 引入 CTA 信号。','70% in the benchmark, 30% in CTA signals.'):t('固定股债比例，不根据市场信号择时。','Fixed allocation, no timing signal.')}</span>
          <strong>SPY ${pct(base.SPY)}  /  IEF ${pct(base.IEF)}</strong></div>`);
        head.push(t('底仓','Core'));cols.push(k=>sign(base[k]));
      }
      if(i===0 || mix) {
        const scaled=name=>Object.fromEntries(assets.map(k=>[k,d.signals[name][k]*scale]));
        factor(t('动量','Momentum'),t('比较 3、6、12 个月趋势，以及各资产相对自身历史的强弱。','Compares 3/6/12-month trends and strength vs own history.'),scaled('momentum'));
        factor(t('负偏度','Skew'),t('按 63、126 日收益偏度排名，偏度较低的一侧偏多。','Ranks 63/126-day return skewness, favoring lower skew.'),scaled('skew'));
        factor(t('宏观四象限','Macro'),env,scaled('quad'));
      }
      if(i===1) {
        head.push(t('趋势分','Trend'));cols.push(k=>d.trend[k]==null?'—':plus(d.trend[k]));
        factor(t('趋势选配','Trend tilt'),t('按风险分配底仓，再依据多周期趋势强弱调整；只做多。','Risk weights tilted by multi-horizon trends; long only.'),d.long_only);
        lines.push(`<div><b>${t('债券过滤','Bond filter')}</b><span>${t('10年 − 2年利差 ','10Y − 2Y ')}${rate(m.slope_10_2,100)} · ${t('2年利率 63 日变化 ','63d Δ2Y ')}${rate(d.dy2,100)}</span><strong>IEF / TLT / LQD × ${d.bond_gate.toFixed(3)}</strong></div>`);
      }
      if(i!==3) {
        head.push(i===1?t('缓冲及限仓','Band & cap'):t('缓冲调整','Band'));
        cols.push(k=>sign(d.adjustments[keys[i]][k]));
      }
      const explanation=i===1?t('趋势分不是仓位。债券系数作用于平滑前的信号，之后应用 2 个百分点缓冲带和仓位上限。','Trend scores are not weights. The bond filter precedes smoothing, the 2 pp band and the cap.'):
        t('每项列出对目标仓位影响最大的多空方向。三支柱经波动调整后，','Each pillar shows its largest long and short contributions after risk scaling. ')+
        (mix?t('按 30% 计入组合，再对整体应用 2 个百分点缓冲带。','CTA enters at 30%, then a 2 pp portfolio band applies.'):t('组合应用 3 个百分点缓冲带。','A 3 pp portfolio band applies.'));
      const breakdown=table([...head,t('目标','Target')],bySize(w).map(k=>[asset(k),...cols.map(f=>f(k)),sign(w[k])]),'pp-break');
      $('pp-why').innerHTML=headline(basis)+
        '<div id="pp-driver" aria-live="polite"></div><div class="pp-factors">'+lines.join('')+'</div>'+
        (i===3?'':detail(t('展开逐项仓位贡献','Show weight contributions'),note(explanation+t(' 分项先加总再取整，可能有尾差。',' Components may differ by rounding.'))+breakdown))+
        (i===0||mix?note(t('增长信号来自工业金属相对黄金、高收益债相对美债的走势；利率信号来自美债收益率变化。两者均相对历史标准化，不是经济预测。','Growth uses metals vs gold and high yield vs Treasuries. Rates use changes in US yields. Both are standardized market signals, not forecasts.')):'');
    }


    function rebalance(j,changes) {
      let html=headline(j===last?t('今日调仓变化','Today’s changes'):t('当日调仓变化','Changes at this close'));
      if(!j) html+=note(t('首次建仓计划，暂无上一日目标可比。收盘实持仍为 100% SGOV。','Initial plan; no prior target. The account still held 100% SGOV at this close.'));
      else if(!changes.length) html+=note(t('与上一交易日目标一致，无需调仓。','Targets unchanged from the previous session.'));
      else {
        const rows=changes.map(({k,a,b})=>[asset(k),action(a,b),sign(a),sign(b),pp(b-a)]);
        const heads=[t('资产','Asset'),t('动作','Action'),esc(records[j-1].date),esc(records[j].date),t('权重变化','Δ weight')];
        html+=table(heads,rows.slice(0,4),'pp-deltas');
        if(rows.length>4) html+=detail(t('其余调仓','Other changes')+' · '+(rows.length-4),table(heads,rows.slice(4),'pp-deltas'));
        html+=note(t('对比两次冻结目标，按变化幅度排序。负仓位越负，空头越大。','Frozen targets in order of absolute change. More negative means a larger short.'));
      }
      $('pp-changes').innerHTML=html;
    }

    function performance(i,j) {
      const cards=keys.map((key,n)=>{
        const r=records[j].tracks[key];
        const peak=records.slice(0,j+1).reduce((v,s)=>Math.max(v,s.tracks[key].nav),1);
        return `<button type="button" data-nav="${key}" aria-pressed="${i===n}">${label(n)}
          <strong>${r.nav.toFixed(6)}</strong><small>${t('累计 ','Return ')}${sign(r.nav-1)} · ${t('回撤 ','DD ')}${pct(r.nav/peak-1)}</small></button>`;
      });
      $('pp-nav').innerHTML=headline(t('样本外净值','Out-of-sample NAV')+' · '+esc(records[j].date))+
        '<div class="pp-cards">'+cards.join('')+'</div>'+
        note(t('启动 ','Launch ')+esc(live.launch_date)+' · '+(j+1)+t(' 个记录日（含首日）',' entries incl. launch'));
      if(j) plot($('pp-live-plot'),records.slice(0,j+1).map(r=>r.date),keys.map(k=>records.slice(0,j+1).map(r=>r.tracks[k].nav)));
      else $('pp-live-plot').replaceChildren();
    }

    // Attribute the interval using yesterday's *held* book, not today's fill.
    function attribution(i,j) {
      const title=headline(t('当日收益归因','Daily attribution')+' · '+names[i]);
      if(!j) return title+note(t('首日仅记录决策，尚无持仓收益。','Launch day: no position returns yet.'));
      const r=records[j], key=keys[i], held=records[j-1].tracks[key].held_weights, tr=r.tracks[key];
      const parts=assets.filter(k=>held[k]).map(k=>[asset(k),held[k],r.px[k]/r.basis.px[k]-1]);
      parts.push(['SGOV',1-sum(held),r.cash_px/r.basis.cash_px-1]);
      const contribution=([,w,ret])=>w*ret;
      parts.sort((a,b)=>contribution(b)-contribution(a));
      const bp=x=>plus(x*1e4)+' bp';
      const best=parts[0], worst=parts.at(-1);
      const pick=row=>row[0]+' '+bp(contribution(row));
      const rows=parts.map(([k,w,ret])=>[k,sign(w),sign(ret),bp(w*ret)]);
      rows.push([t('成交费用','Costs'),'—','—',bp(-tr.tc)]);
      const relative=tr.daily_ret-r.tracks.bench_6040.daily_ret;
      return title+'<div class="pp-strip">'+
        info(t('费后收益','Net return'),bp(tr.daily_ret))+
        info(t('最大贡献','Top gain'),contribution(best)>0?pick(best):'—')+
        info(t('最大拖累','Top loss'),contribution(worst)<0?pick(worst):'—')+
        info(t('成交费用','Costs'),bp(-tr.tc))+
        (i!==3?info(t('相对 60/40','vs 60/40'),bp(relative)):'')+'</div>'+
        detail(t('查看全部贡献','See all contributions'),note(t('按上日实持计算，加上 SGOV 计息，扣除本日成交费用。1 bp = 0.01 个百分点，分项取整可能有尾差。','Prior close positions plus SGOV interest less closing costs. 1 bp = 0.01 pp. Rounding differences possible.'))+
          table([t('资产','Asset'),t('上日实持','Prior held'),t('涨跌幅','Return'),t('贡献','Impact')],rows,'pp-parts'));
    }

    // Follow the frozen decision independently of later trades. Simulate a
    // static basket of units, compounding each asset on its own adjusted basis.
    function follow(i,j) {
      const start=j+1, fill=records[start], key=keys[i];
      const values=Object.fromEntries([...assets,'SGOV'].map(k=>[k,1]));
      const basket=w=>assets.reduce((v,k)=>v+w[k]*(values[k]-1),(1-sum(w))*(values.SGOV-1));
      let cursor=start;
      const rows=[5,20,60].map(n=>{
        const end=start+n;
        const period=n+t(' 个交易日',' sessions');
        if(end>last) return [period,t('待观察','Pending'),'—','—','—'];
        while(cursor<end) {
          const r=records[++cursor];
          for(const k of assets) values[k]*=r.px[k]/r.basis.px[k];
          values.SGOV*=r.cash_px/r.basis.cash_px;
        }
        const frozen=basket(records[j].tracks[key].frozen_signal_weights);
        const ref=basket(records[j].tracks.bench_6040.frozen_signal_weights);
        const path=records[end].tracks[key].nav/fill.tracks[key].nav-1;
        return [period,esc(records[end].date),sign(frozen),pp(frozen-ref),sign(path)];
      });
      return headline(t('决策复盘','Decision review')+' · '+names[i])+
        note((fill?t('模拟成交日 ','Execution close ')+esc(fill.date):t('等待下一交易日收盘','Awaiting the next close'))+
          t('。从成交收盘后起算，未满窗口不展示收益。','. Windows start after that close. No partial returns.'))+
        table([t('持有期','Horizon'),t('截至','Through'),t('原决策持有','Untraded'),t('较静态 60/40','vs static 60/40'),t('模拟盘','Paper NAV')],rows,'pp-review')+
        note(t('原决策持有：假设按目标建仓后不再交易，含 SGOV，不计费用。模拟盘：按后续实际模拟调仓净值计算，含后续费用。两者均不含起点成交费。','Untraded: hold initial units including SGOV without costs. Paper NAV follows subsequent rebalances net of costs. Both exclude the initial fill fee.'));
    }

    function holdings(i,r) {
      const {held_weights:held,frozen_signal_weights:target}=r.tracks[keys[i]];
      const rows=bySize(target).map(k=>[
        esc(k)+t(' · '+esc(ledger.asset_labels[k]),''),sign(held[k]),sign(target[k])]);
      const headers=[t('资产','Asset'),t('收盘实持','Held'),t('冻结目标','Target')];
      const cash=w=>pct(1-sum(w));
      $('pp-holdings').innerHTML=headline(t('收盘实持与冻结目标权重','Closing positions and frozen targets')+' · '+names[i])+
        note(about[i]+t(' 正值做多，负值做空。',' Positive is long, negative is short.'))+
        '<div class="pp-pair">'+table(headers,rows.slice(0,8),'pp-weights')+table(headers,rows.slice(8),'pp-weights')+'</div>'+
        '<div class="pp-cash">'+(i===1?t('SGOV 现金占比','SGOV cash'):t('SGOV 计息权重（1 − 净敞口）','SGOV weight (1 − net exposure)'))+
        ' · '+t('实持 ','Held ')+cash(held)+' → '+t('目标 ','Target ')+cash(target)+'</div>';
    }

    const buttons=section.querySelectorAll('[data-track]');
    let active=2, day=last;
    function renderDay(i,j) {
      active=i;day=j;
      const r=records[j], d=r.decision||ledger.launch_decision;
      const w=r.tracks[keys[i]].frozen_signal_weights;
      const prev=j?records[j-1].tracks[keys[i]].frozen_signal_weights:null;
      const changes=prev?assets.map(k=>({k,a:prev[k],b:w[k]})).filter(c=>c.a!==c.b)
        .sort((x,y)=>Math.abs(y.b-y.a)-Math.abs(x.b-x.a)):[];
      buttons.forEach((el,n)=>el.setAttribute('aria-pressed',i===n));
      $('pp-day').value=j;$('pp-back').disabled=!j;
      $('pp-forward').disabled=$('pp-latest').disabled=j===last;
      decision(i,j,w,changes);
      rationale(i,d,w);
      const picks=Array.from(section.querySelectorAll('[data-explain]'));
      const showAsset=k=>explainAsset(i,d,w,k);
      if(picks.length) showAsset((picks.find(b=>w[b.dataset.explain]<0)||picks[0]).dataset.explain);
      else $('pp-driver').hidden=true;
      picks.forEach(b=>b.onclick=()=>{
        showAsset(b.dataset.explain);
        $('pp-driver').scrollIntoView({block:'nearest'});
      });
      rebalance(j,changes);
      performance(i,j);
      $('pp-pnl').innerHTML=attribution(i,j);
      $('pp-follow').innerHTML=follow(i,j);
      holdings(i,r);
      const m=d.macro;
      $('pp-audit').innerHTML=detail(t('当日环境与记录校验','Market context & record proof'),
        note(t('增长 Z ','Growth Z ')+plus(m.growth_z)+' · '+t('利率冲击 Z ','Rates shock Z ')+plus(m.rates_shock_z)+
          ' · DGS2 '+rate(m.dgs2)+' · DGS10 '+rate(m.dgs10))+
        note(t('原始记录','Record')+' · SHA-256 '+esc(r.hash))+
        (r.decision?'':note(t('首日依据由当日快照复算，与原冻结目标逐项核对后单独封存。','Launch inputs reproduced from the original snapshot, matched to all frozen weights and sealed separately.'))));
    }
    buttons.forEach((b,i)=>b.onclick=()=>renderDay(i,day));
    $('pp-nav').onclick=e=>{
      const b=e.target.closest('[data-nav]');
      if(b) {renderDay(keys.indexOf(b.dataset.nav),day);$('pp-decision').scrollIntoView({block:'start'});}
    };
    $('pp-day').onchange=e=>renderDay(active,+e.target.value);
    $('pp-back').onclick=()=>renderDay(active,day-1);
    $('pp-forward').onclick=()=>renderDay(active,day+1);
    $('pp-latest').onclick=()=>renderDay(active,last);
    renderDay(active,day);

    const switches=section.querySelectorAll('.pp-tabs button');
    switches.forEach(b=>b.onclick=()=>switches.forEach(el=>{
      el.setAttribute('aria-pressed',el===b);
      $(el.getAttribute('aria-controls')).hidden=el!==b;
    }));

    function plot(box, axis, series) {
      let lo=1, hi=1;
      series.forEach(line=>line.forEach(v=>{lo=Math.min(lo,v);hi=Math.max(hi,v);}));
      const pad=Math.max(.0001,(hi-lo)*.08);
      lo-=pad; hi+=pad;
      const x=i=>1000*i/(axis.length-1), y=v=>240*(hi-v)/(hi-lo);
      const grid=[hi,(hi+lo)/2,lo];
      box.innerHTML='<div class="pp-values"></div><div class="pp-chart"><div>'+
        grid.map(v=>'<span>'+v.toFixed(hi-lo<.01?5:2)+'</span>').join('')+
        '</div><svg viewBox="0 0 1000 240" preserveAspectRatio="none" aria-hidden="true">'+
        grid.map(v=>'<path stroke="#dce3ee" d="M0 '+y(v)+'H1000"/>').join('')+
        series.map((line,j)=>'<polyline fill="none" stroke="'+colors[j]+'" stroke-width="2" vector-effect="non-scaling-stroke" '+
          (j===3?'stroke-dasharray="5 3" ':'')+'points="'+line.map((v,i)=>x(i).toFixed(2)+','+y(v).toFixed(2)).join(' ')+'"/>').join('')+
        '<line y2="240" stroke="#687384" stroke-dasharray="3 3"/></svg></div>'+
        '<input type="range" aria-label="'+t('净值日期','NAV date')+'" min="0" max="'+(axis.length-1)+'" value="'+(axis.length-1)+'">';
      const svg=box.querySelector('svg'), slider=box.querySelector('input');
      function show(i) {
        slider.value=i;
        slider.setAttribute('aria-valuetext',axis[i]);
        const cursor=svg.querySelector('line');
        cursor.setAttribute('x1',x(i));cursor.setAttribute('x2',x(i));
        box.querySelector('.pp-values').innerHTML='<b>'+esc(axis[i])+'</b>'+series.map((line,j)=>
          '<span>'+label(j)+' <b>'+line[i].toFixed(4)+'</b></span>').join('');
      }
      slider.oninput=()=>show(+slider.value);
      svg.onpointermove=svg.onpointerdown=e=>{
        const r=svg.getBoundingClientRect();
        show(Math.round(Math.min(1,Math.max(0,(e.clientX-r.left)/r.width))*(axis.length-1)));
      };
      show(axis.length-1);
    }
    plot($('pp-replay-plot'),dates,keys.map(k=>replay[k].nav));
    if(location.hash==='#s-paper') requestAnimationFrame(()=>DESK?dkGo('s-paper'):section.scrollIntoView({behavior:'instant'}));
  }
