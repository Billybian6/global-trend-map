  /* Observation and rule simulation deliberately do not share selection state.
     Keep the legacy gtm-win key intact for v34, not as a v35 default. */
  const PREF = 'gtm-observation-v35', RULE_PREF = 'gtm-rule-windows';
  const months = WINS.filter(w => ['1m','3m','6m','12m'].includes(w.key)).map(w => w.key);
  const defaultMix = months.length ? months : KEYS;
  const initial = KEYS.includes('3m') ? '3m' : KEYS[0];
  const lastDate = D[N - 1];
  const ytdBase = D.findIndex(date => date.slice(0,4) === lastDate.slice(0,4)) - 1;
  function getPref(key) {
    // Chromium may discard file:// storage on reload. Only the offline entry
    // uses the current history entry as a fallback; hosted tabs share storage.
    if (location.protocol === 'file:' && history.state?.[key]) return history.state[key];
    try { return JSON.parse(localStorage.getItem(key)) || {}; } catch (_) { return {}; }
  }
  function setPref(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (_) { /* sandbox */ }
    if (location.protocol === 'file:') {
      try { history.replaceState({...history.state, [key]:value}, ''); } catch (_) { /* sandbox */ }
    }
  }
  function validSet(keys) {
    const result = KEYS.filter(k => Array.isArray(keys) && keys.includes(k));
    return result.length ? result : defaultMix.slice();
  }
  function toggleKey(keys, key) {
    if (keys.length === 1 && keys[0] === key) return keys;
    return KEYS.filter(k => k === key ? !keys.includes(k) : keys.includes(k));
  }
  function customWindow(kind, value) {
    if (kind === 'days') {
      const n = Number(value);
      if (!Number.isInteger(n) || n < 1 || n >= N) return null;
      return {kind, value:n, n, label:n + deskText(' 个交易日', n === 1 ? ' session' : ' sessions')};
    }
    let base;
    if (kind === 'ytd') base = ytdBase;
    else if (kind === 'since' && typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value)
        && value >= D[0] && value <= D[N-2] && Number.isFinite(Date.parse(value))
        && new Date(value).toISOString().slice(0,10) === value) {
      base = D.findIndex(d => d >= value);
    } else return null;
    if (base < 0 || base >= N - 1) return null;
    const label = kind === 'ytd' ? deskText('年初至今','YTD') : deskText('自 ','Since ') + D[base];
    return {kind, value, base, n:N - 1 - base, label};
  }
  const savedObs = getPref(PREF);
  let custom = customWindow(savedObs.kind, savedObs.value);
  let single = KEYS.includes(savedObs.single) || (custom && savedObs.single === 'custom') ? savedObs.single : initial;
  let mix = validSet(savedObs.mix), mixing = savedObs.mixing === true;
  let sel = mixing ? mix : [single];
  let ruleKeys = validSet(getPref(RULE_PREF));
  function isCustom() { return sel[0] === 'custom'; }
  function observationStart() {
    return !isCustom() ? START : Math.max(START, custom.base == null ? custom.n : custom.base + 1);
  }
  function winLabel(keys) {
    if (keys[0] === 'custom') return custom.label;
    const labels = WINS.filter(w => keys.includes(w.key)).map(w => keys.length === 1 ? w.label : wShort(w));
    return (keys.length > 1 ? deskText('等权 · ','Equal · ') : '') + labels.join(deskText('、',', '));
  }
  // Fixed dates expand from the same close for each observation, never a rolling proxy.
  function lookbacks(t) {
    if (!isCustom()) return WINS.filter(w => sel.includes(w.key)).map(w => w.n);
    return [custom.base == null ? custom.n : t - custom.base];
  }
  function windowSeries(x, keys) {
    if (keys[0] === 'custom') {
      return x.lp.map((p,t) => {
        const n = custom.base == null ? custom.n : t - custom.base, start = t - n;
        return t >= START && n > 0 && start >= 0 && x.sd[t] && p != null && x.lp[start] != null
          ? (p - x.lp[start]) / (x.sd[t] * Math.sqrt(n)) : null;
      });
    }
    if (keys.length === 1) return x.z[keys[0]];
    return x.z[keys[0]].map((_, t) => {
      let sum = 0;
      for (const k of keys) {
        if (x.z[k][t] == null) return null;
        sum += x.z[k][t];
      }
      return sum / keys.length;
    });
  }
  function customReturn(x) {
    const a = x.c[N-1-custom.n], b = x.c[N-1];
    return a > 0 && b > 0 ? b / a - 1 : null;
  }
  let selectPreset;
  function renderWinBtns() {
    const controls = $('winBtns'), dialog = $('customDialog');
    document.querySelector('.ctrl .lbl').textContent = deskText('观察','View');
    const chips = WINS.map(w => '<button class="wbtn" type="button" data-w="'+esc(w.key)+'" title="'+esc(w.label+' · '+w.n+deskText(' 个交易日',' sessions'))+'">'+
      '<span class="full-win">'+esc(wShort(w))+'</span><span class="tiny-win">'+esc(wTiny(w))+'</span></button>').join('');
    controls.innerHTML = chips + '<button class="wbtn" type="button" id="customBtn" aria-haspopup="dialog" aria-controls="customDialog"></button>'+
      '<button class="wbtn" type="button" id="mixBtn">'+deskText('复合','Blend')+'</button>';
    const customBtn = $('customBtn'), mixBtn = $('mixBtn');
    function paint() {
      controls.querySelectorAll('[data-w]').forEach(b => b.setAttribute('aria-pressed',sel.includes(b.dataset.w)));
      customBtn.setAttribute('aria-pressed', isCustom());
      customBtn.textContent = (isCustom() ? (custom.kind === 'days' ? custom.n+deskText('日','D') :
        custom.kind === 'since' ? deskText('起始日','Since') : 'YTD') : deskText('自定义','Custom')) + ' ▾';
      customBtn.title = isCustom() ? custom.label : deskText('交易日、年初至今或指定日期','Session count, YTD or start date');
      mixBtn.setAttribute('aria-pressed',mixing);
      mixBtn.title = mixing ? deskText('点击退出复合，恢复单选','Return to single window') : deskText('多选窗口，等权计算','Select multiple windows with equal weights');
      controls.classList.toggle('mixing',mixing);
    }
    function apply() {
      sel = mixing ? mix : [single];
      setPref(PREF, {single, mix, mixing, kind:custom?.kind, value:custom?.value});
      paint();
      refresh();
    }
    selectPreset=key=>{
      if(key==='ytd') custom=customWindow('ytd');
      single=key==='ytd'?'custom':key;
      mixing=false; apply();
    };
    controls.querySelectorAll('[data-w]').forEach(b => b.onclick = () => {
      if (mixing) mix = toggleKey(mix,b.dataset.w);
      else single = b.dataset.w;
      apply();
    });
    mixBtn.onclick = () => { mixing = !mixing; apply(); };
    paint();

    const kind = $('winKind'), count = $('winCount'), date = $('winDate');
    $('customTitle').textContent = deskText('自定义观察周期','Custom window');
    $('winKindLabel').textContent = deskText('计算方式','Period');
    kind.add(new Option(deskText('滚动交易日','Rolling sessions'),'days'));
    kind.add(new Option(deskText('年初至今','Year to date'),'ytd'));
    kind.add(new Option(deskText('自指定日期以来','Since date'),'since'));
    kind.options[1].disabled = ytdBase < 0;
    $('winCountLabel').textContent = deskText('交易日数','Sessions');
    $('winDateLabel').textContent = deskText('起始日期','Start date');
    $('winCancel').textContent = deskText('取消','Cancel');
    $('winApply').textContent = deskText('应用','Apply');
    count.max = N - 1;
    date.min = D[0]; date.max = D[N - 2];
    function preview() {
      const w = customWindow(kind.value, kind.value === 'days' ? count.value : date.value);
      count.disabled = count.parentElement.hidden = kind.value !== 'days';
      date.disabled = date.parentElement.hidden = kind.value !== 'since';
      $('winApply').disabled = !w;
      $('winHint').textContent = kind.value === 'days' ? deskText('按快照交易日滚动，可选 1–','Rolling window: 1–') + (N-1) + deskText(' 日。',' sessions.') :
        kind.value === 'ytd' ? deskText('从上一年最后一个交易日收盘算起。','From the previous year’s final close.') :
        deskText('按当日收盘计算。非交易日顺延至下一个交易日。','Uses that day’s close or the next trading close.');
      $('winPreview').textContent = w ? D[N-1-w.n]+' → '+lastDate+'  ·  '+w.n+deskText(' 个交易日',w.n===1?' session':' sessions') :
        deskText('请选择有效区间','Select a valid period');
      return w;
    }
    customBtn.onclick = () => {
      kind.value = custom?.kind || 'days';
      count.value = custom?.kind === 'days' ? custom.n : 40;
      date.value = custom?.kind === 'since' ? custom.value : D[N-64];
      preview(); dialog.showModal();
      if (!count.disabled) { count.focus(); count.select(); }
    };
    $('winForm').oninput = preview;
    kind.onchange = preview;
    $('winCancel').onclick = () => dialog.close();
    // Also support script-only iframe previews where native form submission is disabled.
    $('winForm').onsubmit = $('winApply').onclick = e => {
      e.preventDefault();
      const w = preview();
      if (!w) return;
      custom = w; single = 'custom'; mixing = false;
      dialog.close(); apply();
    };

    const rules = $('ruleWindows');
    rules.innerHTML = '<strong>'+deskText('回测窗口 · 等权','Signal · equal weight')+'</strong>'+chips;
    function paintRules() {
      rules.querySelectorAll('[data-w]').forEach(b => b.setAttribute('aria-pressed',ruleKeys.includes(b.dataset.w)));
    }
    paintRules();
    rules.querySelectorAll('[data-w]').forEach(b => b.onclick = () => {
      ruleKeys = toggleKey(ruleKeys,b.dataset.w);
      setPref(RULE_PREF,ruleKeys);
      paintRules();
      cur.RB = ruleBacktest(ruleKeys);
      renderRule(cur.RB); renderTrack();
    });
  }
