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
    const liveCards = keys.map((key,i)=>{
      const r=live.summary[key];
      return '<button type="button" data-track="'+key+'" aria-pressed="'+(i===0)+'">'+label(i)+
        '<strong>'+r.nav.toFixed(6)+'</strong><small>'+t('累计 ','Return ')+sign(r.cum_return)+' · '+
        t('回撤 ','DD ')+pct(r.cur_dd)+'</small></button>';
    }).join('');
    const liveHTML = note(t('启动 ','Launch ')+esc(live.launch_date)+' · '+live.count+t(' 个记录日（含首日）',' observations incl. launch')+
      t(' ｜ 点选净值卡查看仓位。',' · Select a NAV card for weights.'))+
      '<div class="pp-cards">'+liveCards+'</div><div id="pp-holdings"></div>'+
      (live.count>1?'<div id="pp-live-plot"></div>':note(t('首日只冻结信号，尚无持仓收益。','Launch: targets frozen, no position returns yet.')));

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

    function holdings(i) {
      const r=live.summary[keys[i]], held=r.latest_held_weights, target=r.latest_frozen_weights;
      const total=w=>ledger.universe.reduce((a,k)=>a+w[k],0);
      const rows=ledger.universe.slice().sort((a,b)=>Math.abs(target[b])-Math.abs(target[a])).map(k=>[
        esc(k)+t(' · '+esc(ledger.asset_labels[k]),''),sign(held[k]),sign(target[k])]);
      const headers=[t('资产','Asset'),t('收盘实持','Held'),t('冻结目标','Target')];
      const cash=w=>pct(1-total(w));
      $('pp-holdings').innerHTML=note(about[i])+'<h3>'+t('收盘实持与冻结目标权重','Closing positions and frozen targets')+'</h3>'+
        note(t('目标于下一交易日 T+1 收盘成交，正值偏多，负值偏空。','Targets execute at the next close (T+1). Positive is long, negative is short.'))+
        '<div class="pp-pair">'+table(headers,rows.slice(0,8),'pp-weights')+table(headers,rows.slice(8),'pp-weights')+'</div>'+
        '<div class="pp-cash">'+(i===1?t('SGOV 现金占比','SGOV cash'):t('SGOV 计息权重（1 − 净敞口）','SGOV weight (1 − net exposure)'))+
        ' · '+t('实持 ','Held ')+cash(held)+' → '+t('目标 ','Target ')+cash(target)+'</div>';
    }
    holdings(0);
    const buttons = section.querySelectorAll('[data-track]');
    buttons.forEach((b,i)=>b.onclick=()=>{
      buttons.forEach(el=>el.setAttribute('aria-pressed',el===b));
      holdings(i);
    });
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
    if(live.count>1) plot($('pp-live-plot'),live.records.map(r=>r.date),keys.map(k=>live.records.map(r=>r.tracks[k].nav)));
    if(location.hash==='#s-paper') requestAnimationFrame(()=>DESK?dkGo('s-paper'):section.scrollIntoView({behavior:'instant'}));
  }
