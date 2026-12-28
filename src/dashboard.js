  // Desktop overview. Only consume the model used by the long page and its detailed change log.
  function dashboardShell() {
    const t = deskText;
    const legend = ['sd','d','f','u','su'].map(l =>
      `<span><i class="heat-${l}"></i>${esc(TXT.stName[l])}</span>`).join('');
    return dkMk('div', null, 'dk-ov', `
      <div class="dash-top dk-card">
        <div id="dkBreadth">
          <div class="dash-label">${esc(DKT.dist)}
            <div id="dashWeights" role="group" aria-label="${esc(DKT.dist)}">
              <button type="button" data-weight="asset">${t('按标的','Assets')}</button>
              <button type="button" data-weight="group">${t('大类等权','Groups')}</button>
            </div>
          </div>
        </div>
        <div id="dashStrength"></div>
        <div id="dashHistory"></div>
      </div>
      <div class="dash-main">
        <div class="dk-card dash-map">
          <div class="dash-head"><h2>${t('资产趋势热力图','Asset trends')}<small id="dashTotal"></small></h2>
            <div class="dash-key">${legend}</div>
          </div>
          <div id="dashTiles"></div>
          <div class="dash-caption"><span>● ${t('状态有变化　 ·　 色块内为趋势度','State changed　 ·　 Trend scores')}</span>
            <a id="cnStrip" href="#s-china" data-dkgo="s-china"></a><button id="dashFocus" type="button" aria-controls="dashTiles"></button>
          </div>
        </div>
        <div class="dk-card dash-side">
          <div class="dash-head"><h2>${t('今日变化','Changes')}<small id="dashCount"></small></h2><span id="dashDates"></span></div>
          <div class="dash-key"><span>○ ${t('前值','Prior')}</span><span>● ${t('现值','Now')}</span>
            <span><i class="heat-f"></i>${t('中性区','Neutral')} ±${LV_U}</span>
          </div>
          <div id="dashChanges"></div>
          <button type="button" id="dashScroll" aria-controls="dashChanges" hidden></button>
        </div>
      </div>
      <div class="dk-r3" id="dk-a-news">
        <details class="dk-card dash-fold" id="dkNewsBox" open>
          <summary><b>${t('市场新闻','Market news')}</b><span id="dashHeadline"></span></summary>
        </details>
        <details class="dk-card dash-fold" id="dkCalBox" open>
          <summary><b>${t('重点日历 · 北京时间','Calendar · BJ')}</b><span id="dashEvent"></span></summary>
        </details>
      </div>
      <details class="dk-card dash-fold dk-views" id="dk-a-views" open>
        <summary id="dashView"></summary>
        <div class="dk-ch"><h3>${esc(DKT.viewsT)}</h3><a class="dk-lnk" href="#s-track" data-dkgo="s-track">${esc(DKT.goTrack)}</a></div>
        <p class="dk-basis">${esc(TXT.viewBasisLong)}</p>
        <div id="dkViews"></div><p class="dk-note">${esc(DKT.viewsNote)}</p>
      </details>
      <div class="dash-footer">
        <div class="dash-meta"><span id="dkDate"></span><span id="dkSnap"></span></div>
        <details class="dk-more"><summary>${t('展开解读与变化明细','Analysis and change details')}</summary>
        <div id="dkMoreBox"></div><div class="dk-today" id="dkTodayBox"></div>
        </details>
      </div>
      <button type="button" id="dashMore" aria-expanded="false"></button>`);
  }

  // Sections below the overview stay folded until asked for.
  function dashboardHidden(el) {
    return !!el && document.documentElement.classList.contains('dk-compact') && !!el.closest('#app>.screen:not(.hero)');
  }

  function dashboardMore(on) {
    document.documentElement.classList.toggle('dk-compact', !on);
    $('dashMore').setAttribute('aria-expanded', String(on));
    $('dashMore').textContent = on ? deskText('收起更多内容 ↑','Show less ↑') :
      deskText('展开更多：中国市场、全部资产、利率、观点验证与回测 ↓','More: China, all assets, rates, track record and backtests ↓');
  }

  // Charts drawn while folded have no width, so redraw them on the way out.
  function dashboardReveal(el) {
    if (!dashboardHidden(el)) return false;
    dashboardMore(true);
    redraw();
    return true;
  }

  function setupDashboard() {
    let more = false;
    try { more = window.localStorage.getItem('gtm-more') === 'on'; } catch (e) { /* storage blocked */ }
    dashboardMore(more);
    $('dashMore').onclick = () => {
      const on = $('dashMore').getAttribute('aria-expanded') !== 'true';
      dashboardMore(on);
      try { window.localStorage.setItem('gtm-more', on ? 'on' : 'off'); } catch (e) { /* storage blocked */ }
      if (on) redraw();
      dkSpy();
    };
    document.querySelector('.dk-crumb').after(dkMk('span','dashAsOf',null,esc(S.asOf+deskText(' 收盘',' close'))));
    $('dkBreadth').appendChild(dkMk('div','dashBreakdown'));
    $('dashWeights').onclick = e => {
      const button = e.target.closest('button');
      if (!button) return;
      dk.groupWeight = button.dataset.weight === 'group';
      dashboardBreadth(cur.M);
    };
    $('dashFocus').onclick = () => {
      dk.highlight = !dk.highlight;
      dashboardHighlight();
    };
    const changes = $('dashChanges');
    changes.onscroll = dashboardScroll;
    changes.addEventListener('toggle', dashboardScroll, true);
    $('dashScroll').onclick = () => {
      const end = changes.scrollTop + changes.clientHeight >= changes.scrollHeight - 2;
      changes.scrollTop = end ? 0 : changes.scrollTop + changes.clientHeight - 36;
    };
    if (window.ResizeObserver) new ResizeObserver(dashboardScroll).observe(changes);
    document.querySelector('.dash-main').onclick = openHeatTile;
  }

  function openHeatTile(e) {
    const button = e.target.closest('button[data-k]');
    if (!button) return;
    dk.lastRow = null;
    dk.homeTrigger = button;
    openDrawer(button.dataset.k);
    $('dclose').focus({preventScroll:true});
  }

  function dashboardBreadth(M) {
    const t = deskText, group = !!dk.groupWeight;
    const values = (group ? [M.EU,M.EF,M.ED] : [M.U,M.F,M.D]).map(series => series[N-1]);
    const total = values.reduce((a,b) => a + b, 0), majority = values.findIndex(v => v > total / 2 + 1e-10);
    const labels = [DKT.up,DKT.flat,DKT.dn];
    $('h1').textContent = !total ? DKT.miss : majority < 0 ? t('市场方向分化','Mixed directions') :
      group ? t(labels[majority]+'占比过半','Over 50% '+labels[majority].toLowerCase()) :
        t('多数标的'+labels[majority],'Most assets '+labels[majority].toLowerCase());
    $('dashWeights').querySelectorAll('button').forEach(b => {
      b.setAttribute('aria-pressed', String(group === (b.dataset.weight === 'group')));
    });
    const colors = ['#f3b62c','#d2dce8','#4381ce'];
    $('dashBreakdown').innerHTML = `<div class="dash-bar">${values.map((v,i) =>
      v > 0 ? `<i style="flex:${v};background:${colors[i]}"></i>` : '').join('')}</div>
      <div class="dash-parts">${values.map((v,i) =>
        `<span><i style="background:${colors[i]}"></i>${esc(labels[i])} <b>${group ? pct(v,false,0) : v}</b></span>`).join('')}</div>`;
  }

  function dashboardLine(line) {
    const valid = line.filter(Number.isFinite);
    if (valid.length < 2) return `<div class="dash-empty">${deskText('可比数据不足','Not enough history')}</div>`;
    const lo = Math.min(...valid), hi = Math.max(...valid);
    const x = i => 4 + i * 292 / (line.length-1);
    const y = v => hi === lo ? 22 : 40 - (v-lo) * 36 / (hi-lo);
    let path = '', area = '', start = null;
    line.forEach((v,i) => {
      if (!Number.isFinite(v)) return;
      const point = x(i)+','+y(v);
      if (start === null) {start = i; path += 'M'+point; area += 'M'+point;}
      else {path += 'L'+point; area += 'L'+point;}
      if (!Number.isFinite(line[i+1])) {
        area += 'L'+x(i)+',42L'+x(start)+',42Z';
        start = null;
      }
    });
    const last = line[line.length-1];
    return `<svg class="dash-plot" viewBox="0 0 300 46" preserveAspectRatio="none" role="img" aria-label="${esc(DKT.strength)}">
      <defs><linearGradient id="strengthFill" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#4588eb" stop-opacity=".22"/><stop offset="1" stop-color="#4588eb" stop-opacity=".02"/></linearGradient></defs>
      <path d="M4 41H296 M4 4H296" stroke="#d9e3f1" stroke-dasharray="3 3"/>
      <path d="${area}" fill="url(#strengthFill)"/>
      <path d="${path}" fill="none" stroke="#2065cb" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
      ${last == null ? '' : `<circle cx="296" cy="${y(last)}" r="3.4" fill="#1554bc"/>`}
      ${line.map((v,i) => `<rect x="${x(i)-146/(line.length-1)}" width="${292/(line.length-1)}" height="46" fill="transparent"><title>${D[N-line.length+i]} · ${v == null ? '—' : v.toFixed(3)}</title></rect>`).join('')}
      </svg><div class="dash-axis"><span>${mmdd(D[N-line.length])}</span><span>${mmdd(D[N-1])}</span></div>`;
  }

  function dashboardHistogram(M) {
    const values = M.T.slice(START).filter(Number.isFinite);
    const lo = Math.floor(Math.min(...values)*10)/10;
    const hi = Math.max(lo+.1,Math.ceil(Math.max(...values)*10)/10);
    const bins = Array(40).fill(0), step = (hi-lo)/bins.length;
    const index = v => Math.min(bins.length-1,Math.floor((v-lo)/step));
    values.forEach(v => bins[index(v)]++);
    const peak = Math.max(...bins), mark = 4 + 292*(M.now-lo)/(hi-lo);
    return `<svg class="dash-plot" viewBox="0 0 300 46" preserveAspectRatio="none" role="img" aria-label="${deskText('强度分布，竖线为本期','Strength distribution, line marks current value')}">
      ${bins.map((v,i) => {
        const h = v*37/peak;
        return `<rect x="${4+i*7.3}" y="${42-h}" width="6.2" height="${h}" rx="1" fill="${i<=index(M.now)?'#4381d9':'#c5d6ea'}" data-count="${v}"><title>${(lo+i*step).toFixed(3)} – ${(lo+(i+1)*step).toFixed(3)} · ${v}${deskText(' 期',' sessions')}</title></rect>`;
      }).join('')}
      <path d="M${mark} 5V42" stroke="#124780" stroke-width="1.6"/><circle cx="${mark}" cy="5" r="3.5" fill="#124780"/>
      </svg><div class="dash-axis"><span>${lo.toFixed(1)}</span>${esc(DKT.strength)}<span>${hi.toFixed(1)}</span></div>`;
  }

  function dashboardStats(M) {
    const t = deskText, line = M.T.slice(Math.max(observationStart(),N-63));
    const delta = M.now == null || M.T[N-2] == null ? null : M.now-M.T[N-2];
    $('dashStrength').innerHTML = `<div class="dash-label">${t('整体趋势强度','Trend strength')}<span>${t('近 '+line.length+' 个交易日',line.length+' sessions')}</span></div>
      <div class="dash-stat"><b>${M.now == null ? '—' : M.now.toFixed(3)}</b><span>${t('较上期','Change')} <span id="dashDelta">${fS(delta)}</span></span></div>${dashboardLine(line)}`;
    const p = M.p;
    const level = p <= 10 ? t('低位','Low') : p >= 90 ? t('高位','High') : p < 30 ? t('偏低','Below median') : p > 70 ? t('偏高','Above median') : t('中段','Mid-range');
    $('dashHistory').innerHTML = p == null ?
      `<div class="dash-label">${t('有效期数','Sessions')}</div><div class="dash-stat"><b id="dashRank">${M.tot}</b></div><div class="dash-empty">${esc(sampleNote(M))}</div>` :
      `<div class="dash-label">${t(DKT.pctl(M.years), M.years+'Y percentile')}<span>${t('历史分布 · '+M.tot+' 期',M.tot+' sessions')}</span></div>
      <div class="dash-stat"><b id="dashRank">${p}%</b><span class="dash-tag">${level}</span></div>${dashboardHistogram(M)}`;
  }

  function dashboardHighlight() {
    const on = !!dk.highlight;
    $('dashTiles').classList.toggle('highlight',on);
    $('dashFocus').setAttribute('aria-pressed',String(on));
    $('dashFocus').textContent = on ? deskText('显示全部','Show all') : deskText('仅突出变化','Highlight changes');
  }

  function dashboardName(a) {
    if (a.cnBond) return esc((LANG==='en'?{cdb:'CDB 0–3Y',corp:'Corp.',convert:'Conv.'}:{cdb:'国开债',local:'地方债'})[a.cnBond]||a.name);
    if (LANG !== 'en') return esc(a.name);
    const short = {
      QQQ:'Nasdaq 100', IWM:'US small', EWY:'Korea', EEM:'EM stocks', '399006.SZ':'ChiNext',
      '^HSCE':'HSCEI', '^HSI':'HSI', '^HSTECH':'HS Tech', KWEB:'China web',
      XLK:'Tech', XLC:'Comms', XLY:'Discr.', XLP:'Staples', XLF:'Finance', XLV:'Health',
      XLI:'Indust.', XLU:'Utilities', XLRE:'Real est.', XLB:'Matls.',
      SHY:'Short UST', IEF:'Mid UST', TLT:'Long UST', LQD:'IG credit', EMB:'EM debt',
      DBB:'Ind. metals', DBA:'Agri.', USDCNH:'CNH'
    };
    return esc(short[a.k] || a.name);
  }

  function heatButton(x,mark,cls,name,inner='') {
    const a=x.a, score=fS(x.s), stale=x.s!=null && !x.x.upd[N-1];
    const label=[a.name,TXT.stName[x.lv] || DKT.miss,score,mark && TXT.todayT,stale && DKT.stale].filter(Boolean).join(' · ');
    return `<button type="button" data-k="${esc(a.k)}" aria-label="${esc(label)}" class="${cls} heat-${x.lv}${mark?' changed':''}">
      <span>${name}</span>${inner}<b>${score}${stale?'*':''}</b></button>`;
  }
  function dashboardTiles(R, events) {
    const t = deskText, changed = new Set(events.list.map(e => e.x.a.k));
    const names = {'股票':t('全球股市','Global'),'A股':t('A股','A-share'),'港股':t('港股','HK'),'中概':t('中概','ADR'),'行业':t('美股行业','Sectors'),
      '债券':t('海外债','Global FI'),'A债':t('A债','CNY FI'),'商品':t('商品','Cmdty'),'外汇':t('外汇','FX')};
    const groups = [...new Set([...GROUPS.map(g => g[0]), ...R.map(x => x.a.g)])];
    $('dashTotal').textContent = R.length;
    const groupHTML = g => {
      const rows = R.filter(x => x.a.g === g);
      if (!rows.length) return '';
      return `<div class="dash-group"><strong>${esc(names[g] || g)}</strong>
        <div style="--cols:${Math.min(rows.length,11)}">${rows.map(x=>heatButton(x,changed.has(x.a.k),'dash-tile',dashboardName(x.a))).join('')}</div></div>`;
    };
    $('dashTiles').innerHTML = groups.map(g => g === 'A股'
      ? '<div class="cn-split">'+chinaGroups.map(groupHTML).join('')+'</div>'
      : chinaGroups.includes(g) ? '' : g==='外汇' && cnReady
        ? '<div class="dash-last">'+groupHTML(g)+'<div id="cnQuick"></div></div>' : groupHTML(g)).join('');
    cnHome();
    $('dashFocus').disabled = !changed.size;
    if (!changed.size) dk.highlight = false;
    dashboardHighlight();
    const missing = R.some(x => x.s == null), stale = R.some(x => x.s != null && !x.x.upd[N-1]);
    document.querySelector('.dash-caption span').textContent = [
      t('● 状态有变化','● State changed'),t('色块内为趋势度','Trend scores'),
      missing && '— '+DKT.miss, stale && '* '+DKT.stale
    ].filter(Boolean).join('　 ·　 ');
  }

  function dashboardScroll() {
    const list = $('dashChanges'), more = $('dashScroll');
    const overflow = list.scrollHeight-list.clientHeight;
    more.hidden = overflow <= (more.hidden ? 1 : more.offsetHeight + 1);
    more.textContent = list.scrollTop >= overflow - 2 ? deskText('回到顶部 ↑','Back to top ↑') : deskText('查看更多 ↓','See more ↓');
  }

  function dashboardChanges(events) {
    const t = deskText, list = events.list, box = $('dashChanges');
    $('dashCount').textContent = events.comp ? list.length : '—';
    $('dashDates').textContent = !events.comp ? '' : (list.some(e => e.pd) ? t('上次可比','Prior') : mmdd(D[N-2]))+' → '+mmdd(D[N-1]);
    const labels = [t('方向反转','Reversals'),t('新出现趋势','New trends'),t('转为中性','Now neutral'),t('强弱变化','Strength changes')];
    const bucket = e => e.kind === 0 ? 0 : e.kind === 2 ? 3 : e.x.dir === 0 ? 2 : 1;
    // One symmetric scale for all rows, including extreme custom windows.
    const limit = Math.max(1.8,...list.map(e => Math.max(Math.abs(e.sP),Math.abs(e.x.s))*1.12));
    const pos = value => (50+50*value/limit).toFixed(3)+'%';
    const main = list.filter(e => !e.edge), edge = list.filter(e => e.edge);
    function row(e, brief) {
      const x = e.x, prior = pos(e.sP), now = pos(x.s);
      const title = (e.pd || D[N-2])+' → '+D[N-1]+' · '+e.from+' → '+e.to+' · '+scoreTxt(e.sP,x.s)+(e.edge?TXT.todayEdge:'');
      return `<button type="button" class="dash-move" data-dir="${x.dir}" data-k="${esc(x.a.k)}" data-change="${esc(title)}" aria-label="${esc(x.a.name+' · '+title)}">
        <span>${dashboardName(x.a)}</span>
        <span class="dash-track" aria-hidden="true">
          <i style="left:${pos(-LV_U)};right:${pos(-LV_U)}"></i>
          <i style="left:${pos(Math.min(e.sP,x.s))};right:${pos(-Math.max(e.sP,x.s))}"></i>
          <i style="left:${prior}"></i><i style="left:${now}"></i>
        </span><b>${fS(x.s)}</b>
        ${brief ? `<small>${esc(e.how)} · ${esc(scoreTxt(e.sP,x.s))}</small>` : ''}
      </button>`;
    }
    const brief = main.length <= 5;
    box.classList.toggle('brief',brief);
    const grouped = labels.map((name,i) => {
      const rows = main.filter(e => bucket(e) === i);
      return rows.length ? `<div class="dash-bucket">${name} · ${rows.length}</div>${rows.map(e => row(e,brief)).join('')}` : '';
    }).join('');
    const folded = edge.length ? `<details class="dash-edge"${box.querySelector('.dash-edge[open]') ? ' open' : ''}><summary>${t('刚过临界线','Barely crossed')} · ${edge.length}<small>${t('变动不足 0.1','moved under 0.1')}</small></summary>${edge.map(e => row(e,false)).join('')}</details>` : '';
    box.innerHTML = list.length ? grouped+folded : `<div class="dash-empty">${esc(events.comp ? TXT.todayNone : TXT.todayNoComp)}</div>`;
    box.scrollTop = 0;
    $('dashScroll').hidden = true;
    dashboardScroll();
  }

  function dashboardView() {
    const latest = VIEWS.slice().reverse(), v = latest.find(row => row.by === 'driven') || latest[0];
    $('dk-a-views').hidden = !v;
    if (!v) return;
    const calls = validCalls(v);
    const summary = [1,-1].map(d => {
      const labels = calls.filter(c => c.d === d).map(c => esc(callName(c)));
      return labels.length ? `<span class="dash-call-${d>0?'up':'down'}">${esc(d>0?TXT.up:TXT.dn)}　${labels.join(deskText('、',', '))}</span>` : '';
    }).join('');
    $('dashView').innerHTML = `<b>${v.by==='me'?esc(DKT.me):'Driven'} ${deskText('观点','views')}</b>
      <span>${esc(v.date.slice(5))}</span>${summary || esc(DKT.none)}
      <small>${v.by==='me' ? deskText('独立观点 · 不随周期切换','Independent of selected window') : esc(TXT.viewBasis)}</small>`;
  }

  function renderDashboard(R,M) {
    $('dkDate').textContent = S.asOf+' '+deskText('收盘','close')+' · '+winLabel(sel);
    $('dkSnap').textContent = VERSION+' · '+deskText('快照 ','Snapshot ')+(S.asOfBJ || '—')+' '+deskText('北京','BJ');
    dashboardBreadth(M);
    dashboardStats(M);
    dashboardTiles(R,dk.events);
    dashboardChanges(dk.events);
    dashboardView();
  }
