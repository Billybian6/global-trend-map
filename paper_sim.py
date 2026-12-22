"""OpenClaw Daily Paper-Trading Engine (Pure Python 3 Standard Library, No Network).

Reads `data/snapshot.json` (already synced daily from Driven by OpenClaw),
computes three frozen V2 strategy tracks with strict T+1 close execution,
maintains an idempotent, append-only, SHA-256 hash-chained live paper ledger
(`data/paper_ledger.json`), and outputs dashboard-ready metrics (including
Tianhao-style Staff HQ risk/correlation/drawdown monitors).

Frozen Tracks (no parameter tuning after launch):
1. `cta_clean3`: Equal-weight 3-pillar long/short CTA (10% target vol, 3% buffer)
     - 1/3 P1 Macro Multi-Horizon Momentum (63/126/252d TS + Risk-Neutral XS + Self-Z)
     - 1/3 P2a Macro Negative Skewness Cross-Section (63/126d, risk-neutral)
     - 1/3 P3b 4-Quadrant Growth x Rates Macro (DBB/GLD, HYG/IEF x dDGS2, dDGS10)
2. `etf_lo_carry`: Practical Long-Only ETF + Bond Curve Carry Gate + Cash (SGOV, <=1x)
3. `mix_6040_cta`: 70% classic 60/40 (SPY/IEF) + 30% `cta_clean3` (diversification tracker)

Usage:
    python3 paper_sim.py --snapshot data/snapshot.json --ledger data/paper_ledger.json
    python3 paper_sim.py --snapshot data/snapshot.json --ledger data/paper_ledger.json --check
"""
from __future__ import annotations

import argparse
from datetime import date
import hashlib
import json
import math
import os
import tempfile
from pathlib import Path
from typing import Dict, List, Optional, Tuple


SCHEMA_VERSION = 2
SPEC_ID = "gtm-v2-clean3-frozen-20261222"

MACRO_GROUPS: Dict[str, List[str]] = {
    "Equity": ["SPY", "VGK", "EWJ", "000300.SS", "^HSI"],
    "Bond": ["IEF", "TLT", "LQD", "HYG"],
    "Commodity": ["GLD", "DBO", "DBB", "DBA"],
    "FX": ["UUP", "FXY", "FXE"],
}
MACRO_16: List[str] = [c for cols in MACRO_GROUPS.values() for c in cols]
CN_HK_KEYS = {"000300.SS", "^HSI"}
ASSET_LABELS: Dict[str, str] = {
    "SPY": "美股", "VGK": "欧洲", "EWJ": "日本", "000300.SS": "沪深300", "^HSI": "恒指",
    "IEF": "美债中端", "TLT": "美债长端", "LQD": "投资级债", "HYG": "高收益债",
    "GLD": "黄金", "DBO": "原油", "DBB": "工业金属", "DBA": "农产品",
    "UUP": "美元", "FXY": "日元", "FXE": "欧元",
}

TARGET_VOL = 0.10
VOL_CAP = 3.0
TRACKS = ("cta_clean3", "etf_lo_carry", "mix_6040_cta", "bench_6040")
COST = {c: (5e-4 if c in CN_HK_KEYS else 2e-4) for c in MACRO_16}
CTA_BUFFER = 0.03
LO_BUFFER = 0.02
SQRT252 = math.sqrt(252.0)


def _isfinite(x: Optional[float]) -> bool:
    return x is not None and isinstance(x, (int, float)) and math.isfinite(x)


def _mean(xs: List[float]) -> float:
    return sum(xs) / len(xs) if xs else math.nan


def _std_sample(xs: List[float]) -> float:
    n = len(xs)
    if n < 2:
        return math.nan
    m = sum(xs) / n
    var = sum((x - m) ** 2 for x in xs) / (n - 1)
    return math.sqrt(var) if var > 0 else 0.0


def _skew_sample(xs: List[float]) -> float:
    n = len(xs)
    if n < 3:
        return math.nan
    m = sum(xs) / n
    s2 = sum((x - m) ** 2 for x in xs) / (n - 1)
    if s2 <= 1e-24:
        return math.nan
    sd = math.sqrt(s2)
    m3 = sum(((x - m) / sd) ** 3 for x in xs)
    return (n / ((n - 1) * (n - 2))) * m3


def _ffill(arr: List[Optional[float]]) -> List[Optional[float]]:
    out: List[Optional[float]] = []
    last = None
    for v in arr:
        if _isfinite(v):
            last = float(v)
        out.append(last)
    return out


def _ewm_std(arr: List[Optional[float]], halflife: float, min_periods: int) -> List[Optional[float]]:
    """Causal exponential weighted sample std matching pandas ewm(halflife=h).std()."""
    alpha = 1.0 - math.exp(-math.log(2.0) / halflife)
    decay = 1.0 - alpha
    out: List[Optional[float]] = []
    w_sum = 0.0
    w2_sum = 0.0
    mean = 0.0
    var_num = 0.0
    count = 0
    for x in arr:
        if _isfinite(x):
            count += 1
            if count == 1:
                mean = float(x)
                w_sum = 1.0
                w2_sum = 1.0
                var_num = 0.0
            else:
                w_sum = decay * w_sum + 1.0
                w2_sum = (decay ** 2) * w2_sum + 1.0
                delta = float(x) - mean
                mean = mean + delta / w_sum
                delta2 = float(x) - mean
                var_num = decay * var_num + delta * delta2
        if count >= min_periods and w_sum * w_sum > w2_sum:
            bias_corr = (w_sum * w_sum - w2_sum) / w_sum
            v = var_num / bias_corr if bias_corr > 0 else 0.0
            out.append(math.sqrt(max(v, 0.0)))
        else:
            out.append(None)
    return out


def _ewm_mean_series(arr: List[float], halflife: float) -> List[float]:
    alpha = 1.0 - math.exp(-math.log(2.0) / halflife)
    out: List[float] = []
    m = None
    for x in arr:
        if not math.isfinite(x):
            out.append(0.0 if m is None else m)
            continue
        m = x if m is None else (1.0 - alpha) * m + alpha * x
        out.append(m)
    return out


def _ewm_mean_matrix(mat: List[Dict[str, float]], cols: List[str], halflife: float) -> List[Dict[str, float]]:
    alpha = 1.0 - math.exp(-math.log(2.0) / halflife)
    cur = {c: 0.0 for c in cols}
    started = False
    out: List[Dict[str, float]] = []
    for row in mat:
        if not started:
            cur = {c: float(row.get(c, 0.0)) for c in cols}
            started = True
        else:
            for c in cols:
                cur[c] = (1.0 - alpha) * cur[c] + alpha * float(row.get(c, 0.0))
        out.append(dict(cur))
    return out


def _rolling_stat(arr: List[Optional[float]], win: int, min_p: int, fn) -> List[Optional[float]]:
    out: List[Optional[float]] = []
    n = len(arr)
    for t in range(n):
        lo = max(0, t - win + 1)
        vals = [float(x) for x in arr[lo:t + 1] if _isfinite(x)]
        if len(vals) >= min_p:
            v = fn(vals)
            out.append(v if _isfinite(v) else None)
        else:
            out.append(None)
    return out


def _rolling_z(arr: List[Optional[float]], win: int = 252, min_p: int = 126, clip: float = 2.5) -> List[Optional[float]]:
    out: List[Optional[float]] = []
    for t in range(len(arr)):
        x = arr[t]
        if not _isfinite(x):
            out.append(None)
            continue
        lo = max(0, t - win + 1)
        vals = [float(v) for v in arr[lo:t + 1] if _isfinite(v)]
        if len(vals) < min_p:
            out.append(None)
            continue
        mu = _mean(vals)
        sd = _std_sample(vals)
        if not _isfinite(sd) or sd <= 1e-12:
            out.append(None)
            continue
        z = max(-clip, min(clip, (float(x) - mu) / sd))
        out.append(z)
    return out


def _pct_ranks(vals: Dict[str, float]) -> Dict[str, float]:
    """Average-tie percentile ranks in (0, 1] matching pandas rank(pct=True)."""
    n = len(vals)
    if n == 0:
        return {}
    items = sorted(vals.items(), key=lambda kv: kv[1])
    out: Dict[str, float] = {}
    i = 0
    while i < n:
        j = i
        while j + 1 < n and items[j + 1][1] == items[i][1]:
            j += 1
        avg_rk = 0.5 * (i + j) + 1.0
        pct = avg_rk / n
        for k in range(i, j + 1):
            out[items[k][0]] = pct
        i = j + 1
    return out


def _group_equal_risk_row(sig: Dict[str, Optional[float]], vol: Dict[str, Optional[float]]) -> Dict[str, float]:
    out = {c: 0.0 for c in MACRO_16}
    active_groups = []
    for g, cols in MACRO_GROUPS.items():
        valid_c = [c for c in cols if _isfinite(sig.get(c)) and _isfinite(vol.get(c)) and vol[c] > 0]
        if valid_c:
            active_groups.append((g, valid_c))
    if not active_groups:
        return out
    ng = len(active_groups)
    for _, valid_c in active_groups:
        nc = len(valid_c)
        for c in valid_c:
            out[c] = float(sig[c]) / (float(vol[c]) * nc * ng)
    return out


def _xs_risk_neutral_row(
    factor: Dict[str, Optional[float]],
    vol: Dict[str, Optional[float]],
    min_assets: int = 8,
) -> Dict[str, float]:
    out = {c: 0.0 for c in MACRO_16}
    valid = {c: float(factor[c]) for c in MACRO_16 if _isfinite(factor.get(c)) and _isfinite(vol.get(c)) and vol[c] > 0}
    if len(valid) < min_assets:
        return out
    rk = _pct_ranks(valid)
    raw = {c: 2.0 * rk[c] - 1.0 for c in valid}
    mu = _mean(list(raw.values()))
    sc = {c: raw[c] - mu for c in valid}
    pos_sum = sum(v for v in sc.values() if v > 0)
    neg_sum = sum(-v for v in sc.values() if v < 0)
    if pos_sum <= 1e-12 or neg_sum <= 1e-12:
        return out
    w_raw = {}
    for c, v in sc.items():
        rw = (0.5 * v / pos_sum) if v > 0 else (-0.5 * (-v) / neg_sum)
        w_raw[c] = rw / float(vol[c])
    gross = sum(abs(v) for v in w_raw.values())
    if gross <= 1e-12:
        return out
    for c, v in w_raw.items():
        out[c] = v / gross
    return out


def _norm_gross_row(row: Dict[str, float]) -> Dict[str, float]:
    g = sum(abs(v) for v in row.values())
    if g <= 1e-12:
        return {c: 0.0 for c in row}
    return {c: v / g for c, v in row.items()}


def _vol_scale_signals(
    w_list: List[Dict[str, float]],
    ex_ret: Dict[str, List[float]],
    n_days: int,
    lag: int = 1,
    target_vol: float = TARGET_VOL,
    vol_cap: float = VOL_CAP,
    scale_log: Optional[List[float]] = None,
) -> List[Dict[str, float]]:
    shift_n = lag + 1
    unscaled_r: List[Optional[float]] = []
    for t in range(n_days):
        if t < shift_n:
            unscaled_r.append(0.0)
        else:
            w = w_list[t - shift_n]
            r = sum(w[c] * ex_ret[c][t] for c in MACRO_16)
            unscaled_r.append(r)

    v_short = _ewm_std(unscaled_r, halflife=21.0, min_periods=20)
    v_long = _rolling_stat(unscaled_r, win=252, min_p=60, fn=_std_sample)
    scales: List[float] = []
    exp_vals: List[float] = []
    for t in range(n_days):
        if _isfinite(unscaled_r[t]):
            exp_vals.append(float(unscaled_r[t]))
        vs = v_short[t] * SQRT252 if _isfinite(v_short[t]) else None
        vl = v_long[t] * SQRT252 if _isfinite(v_long[t]) else None
        if vs is not None and vl is not None:
            rv = max(vs, vl)
        elif len(exp_vals) >= 20:
            rv = _std_sample(exp_vals) * SQRT252
        else:
            rv = target_vol
        rv = max(0.02, rv) if _isfinite(rv) else target_vol
        sc = max(0.1, min(vol_cap, target_vol / rv))
        scales.append(sc)
    scales_sm = _ewm_mean_series(scales, halflife=5.0)
    if scale_log is not None:
        scale_log.extend(scales_sm)
    return [{c: w_list[t][c] * scales_sm[t] for c in MACRO_16} for t in range(n_days)]


def _apply_buffer(w_list: List[Dict[str, float]], buffer: float) -> List[Dict[str, float]]:
    if buffer <= 0:
        return [dict(r) for r in w_list]
    cur = {c: 0.0 for c in MACRO_16}
    out: List[Dict[str, float]] = []
    for row in w_list:
        for c in MACRO_16:
            tgt = row.get(c, 0.0)
            if abs(tgt - cur[c]) >= buffer or (tgt == 0.0 and cur[c] != 0.0):
                cur[c] = tgt
        out.append(dict(cur))
    return out


def _trade(old, new):
    changes = {c: abs(new[c] - old[c]) for c in MACRO_16}
    return 0.5 * sum(changes.values()), sum(changes[c] * COST[c] for c in MACRO_16)


def _simulate_track(
    w_sched: List[Dict[str, float]],
    ex_ret: Dict[str, List[float]],
    cash_ret: List[float],
    dates: List[str],
    start_idx: int,
    lag: int = 1,
) -> Dict[str, object]:
    n = len(dates)

    nav = 1.0
    ex_nav = 1.0
    peak = 1.0
    prev_w = {c: 0.0 for c in MACRO_16}

    out_dates: List[str] = []
    nav_series: List[float] = []
    tot_rets: List[float] = []
    ex_rets: List[float] = []
    turnovers: List[float] = []
    tc_drags: List[float] = []
    gross_exps: List[float] = []
    net_exps: List[float] = []
    max_dd = 0.0

    for t in range(start_idx, n):
        # Earn on opening holdings. Execute the last frozen signal at this close.
        w = w_sched[t - lag] if t >= lag else {c: 0.0 for c in MACRO_16}
        to, tc = _trade(prev_w, w)
        gross_ex = sum(prev_w[c] * ex_ret[c][t] for c in MACRO_16)
        net_ex = gross_ex - tc
        tot_r = cash_ret[t] + net_ex

        nav *= (1.0 + tot_r)
        ex_nav *= (1.0 + net_ex)
        if nav > peak:
            peak = nav
        dd = nav / peak - 1.0
        if dd < max_dd:
            max_dd = dd

        out_dates.append(dates[t])
        nav_series.append(round(nav, 6))
        tot_rets.append(tot_r)
        ex_rets.append(net_ex)
        turnovers.append(to)
        tc_drags.append(tc)
        gross_exps.append(sum(abs(v) for v in w.values()))
        net_exps.append(sum(w.values()))
        prev_w = w

    n_eval = len(tot_rets)
    yrs = n_eval / 252.0 if n_eval > 0 else 1.0
    cagr = (nav ** (1.0 / yrs) - 1.0) if yrs > 0 else 0.0
    vol = _std_sample(ex_rets) * SQRT252 if n_eval >= 2 else 0.0
    ex_sh = (_mean(ex_rets) / _std_sample(ex_rets) * SQRT252) if (n_eval >= 2 and _std_sample(ex_rets) > 0) else 0.0
    tot_sd = _std_sample(tot_rets) if n_eval >= 2 else 0.0
    tot_sh = (_mean(tot_rets) / tot_sd * SQRT252) if tot_sd > 0 else 0.0
    mdd_vol = abs(max_dd) / vol if vol > 0 else 0.0
    cur_dd = nav / peak - 1.0

    # Trailing 63d realized vol
    vol_63 = _std_sample(ex_rets[-63:]) * SQRT252 if n_eval >= 20 else vol

    return {
        "dates": out_dates,
        "nav": nav_series,
        "ex_rets": ex_rets,
        "metrics": {
            "start": out_dates[0] if out_dates else None,
            "end": out_dates[-1] if out_dates else None,
            "days": n_eval,
            "cum_return": round(nav - 1.0, 6),
            "cagr": round(cagr, 6),
            "ann_vol": round(vol, 6),
            "vol_63d": round(vol_63, 6),
            "ex_sharpe": round(ex_sh, 4),
            "tot_sharpe": round(tot_sh, 4),
            "max_dd": round(max_dd, 6),
            "cur_dd": round(cur_dd, 6),
            "mdd_vol_ratio": round(mdd_vol, 4),
            "dd_alert_08x": bool(abs(cur_dd) >= 0.8 * max(vol, 0.05)),
            "avg_gross": round(_mean(gross_exps), 4) if gross_exps else 0.0,
            "avg_net": round(_mean(net_exps), 4) if net_exps else 0.0,
            "ann_turnover": round(_mean(turnovers) * 252.0, 4) if turnovers else 0.0,
            "ann_cost_drag": round(_mean(tc_drags) * 252.0, 6) if tc_drags else 0.0,
        },
        "latest_target_weights": {c: round(w_sched[-1][c], 6) for c in MACRO_16},
    }


def _corr(xs: List[float], ys: List[float]) -> float:
    n = min(len(xs), len(ys))
    if n < 20:
        return 0.0
    a, b = xs[-n:], ys[-n:]
    ma, mb = _mean(a), _mean(b)
    sa, sb = _std_sample(a), _std_sample(b)
    if sa <= 1e-12 or sb <= 1e-12:
        return 0.0
    cov = sum((a[i] - ma) * (b[i] - mb) for i in range(n)) / (n - 1)
    return cov / (sa * sb)


def compute_signals_from_snapshot(snap: dict) -> Dict[str, object]:
    dates: List[str] = snap["px"]["dates"]
    close_map: Dict[str, List[Optional[float]]] = snap["px"]["close"]
    n = len(dates)
    if n < 300:
        raise ValueError(f"Need at least 300 trading days in snapshot, got {n}")

    for c in MACRO_16:
        if c not in close_map:
            raise ValueError(f"Missing required asset in snapshot.px.close: {c}")

    if dates != sorted(set(dates)) or dates[-1] != snap["asOf"] or any(
            date.fromisoformat(d).isoformat() != d for d in dates):
        raise ValueError("Invalid snapshot date axis")
    cash = snap["bx"]["cash"]
    if cash["k"] != "SGOV":
        raise ValueError("Expected SGOV")
    for key, values in {**{c: close_map[c] for c in MACRO_16}, "SGOV": cash["c"]}.items():
        if len(values) != n or not all(_isfinite(v) and v > 0 for v in values[-2:]):
            raise ValueError("Invalid settlement prices: " + key)
    for key in ("DGS2", "DGS10"):
        values = snap["bx"]["y"][key]
        if len(values) != n or not any(_isfinite(v) for v in values):
            raise ValueError("Invalid yield series: " + key)

    # Forward-fill prices & yields causally
    px: Dict[str, List[Optional[float]]] = {c: _ffill(close_map[c]) for c in MACRO_16}
    cash_px = _ffill(snap["bx"]["cash"]["c"])
    y2 = _ffill(snap["bx"]["y"]["DGS2"])
    y10 = _ffill(snap["bx"]["y"]["DGS10"])

    # Returns & log returns
    ret: Dict[str, List[float]] = {c: [0.0] * n for c in MACRO_16}
    log_ret: Dict[str, List[Optional[float]]] = {c: [None] * n for c in MACRO_16}
    cash_ret: List[float] = [0.0] * n
    for t in range(1, n):
        if _isfinite(cash_px[t]) and _isfinite(cash_px[t - 1]) and cash_px[t - 1] > 0:
            cash_ret[t] = cash_px[t] / cash_px[t - 1] - 1.0
        for c in MACRO_16:
            p0, p1 = px[c][t - 1], px[c][t]
            if _isfinite(p0) and _isfinite(p1) and p0 > 0 and p1 > 0:
                ret[c][t] = p1 / p0 - 1.0
                log_ret[c][t] = math.log(p1 / p0)

    ex_ret: Dict[str, List[float]] = {
        c: [ret[c][t] - cash_ret[t] for t in range(n)] for c in MACRO_16
    }

    # Volatilities, Trend Scores T(63, 126, 252), Skewness (63, 126)
    sd252: Dict[str, List[Optional[float]]] = {}
    vol_ann: Dict[str, List[Optional[float]]] = {}
    trend: Dict[int, Dict[str, List[Optional[float]]]] = {63: {}, 126: {}, 252: {}}
    skew63: Dict[str, List[Optional[float]]] = {}
    skew126: Dict[str, List[Optional[float]]] = {}
    self_z63: Dict[str, List[Optional[float]]] = {}

    for c in MACRO_16:
        s252 = _rolling_stat(log_ret[c], win=252, min_p=200, fn=_std_sample)
        ew21 = _ewm_std(log_ret[c], halflife=15.0, min_periods=15)
        sd252[c] = s252
        va: List[Optional[float]] = []
        for t in range(n):
            if _isfinite(s252[t]) and _isfinite(ew21[t]):
                va.append(max(0.025, max(s252[t], ew21[t]) * SQRT252))
            elif _isfinite(s252[t]):
                va.append(max(0.025, s252[t] * SQRT252))
            else:
                va.append(None)
        vol_ann[c] = va

        for win in (63, 126, 252):
            arr: List[Optional[float]] = [None] * n
            sq = math.sqrt(float(win))
            for t in range(win, n):
                p0, p1, s = px[c][t - win], px[c][t], s252[t]
                if _isfinite(p0) and _isfinite(p1) and p0 > 0 and p1 > 0 and _isfinite(s) and s > 1e-12:
                    arr[t] = math.log(p1 / p0) / (s * sq)
            trend[win][c] = arr

        skew63[c] = _rolling_stat(log_ret[c], win=63, min_p=45, fn=_skew_sample)
        skew126[c] = _rolling_stat(log_ret[c], win=126, min_p=90, fn=_skew_sample)
        self_z63[c] = _rolling_z(trend[63][c], win=252, min_p=126, clip=2.5)

    # Pillar 3b Macro Quadrant Factors: G (DBB/GLD + HYG/IEF 63d) & R (dDGS2 + dDGS10 63d)
    d_cu_au: List[Optional[float]] = [None] * n
    d_hy_tr: List[Optional[float]] = [None] * n
    d_y2: List[Optional[float]] = [None] * n
    d_y10: List[Optional[float]] = [None] * n
    for t in range(63, n):
        if _isfinite(px["DBB"][t]) and _isfinite(px["GLD"][t]) and _isfinite(px["DBB"][t - 63]) and _isfinite(px["GLD"][t - 63]):
            d_cu_au[t] = math.log(px["DBB"][t] / px["GLD"][t]) - math.log(px["DBB"][t - 63] / px["GLD"][t - 63])
        if _isfinite(px["HYG"][t]) and _isfinite(px["IEF"][t]) and _isfinite(px["HYG"][t - 63]) and _isfinite(px["IEF"][t - 63]):
            d_hy_tr[t] = math.log(px["HYG"][t] / px["IEF"][t]) - math.log(px["HYG"][t - 63] / px["IEF"][t - 63])
        if _isfinite(y2[t]) and _isfinite(y2[t - 63]):
            d_y2[t] = y2[t] - y2[t - 63]
        if _isfinite(y10[t]) and _isfinite(y10[t - 63]):
            d_y10[t] = y10[t] - y10[t - 63]

    z_cu = _rolling_z(d_cu_au, win=252, min_p=126, clip=2.5)
    z_hy = _rolling_z(d_hy_tr, win=252, min_p=126, clip=2.5)
    z_y2 = _rolling_z(d_y2, win=252, min_p=126, clip=2.5)
    z_y10 = _rolling_z(d_y10, win=252, min_p=126, clip=2.5)

    # Build daily raw unsmoothed weight matrices for each sub-strategy
    p1a_raw, p1b_raw, p1c_ts_raw, p1c_xs_raw = [], [], [], []
    p2a_raw, p3b_raw, lo_raw, b6040_raw = [], [], [], []

    for t in range(n):
        vol_t = {c: vol_ann[c][t] for c in MACRO_16}

        # P1a TSMOM MedSlow (63/126/252) & P1b XSMOM MedSlow
        sig_ts_t: Dict[str, Optional[float]] = {}
        t_ms_t: Dict[str, Optional[float]] = {}
        for c in MACRO_16:
            t63, t126, t252 = trend[63][c][t], trend[126][c][t], trend[252][c][t]
            if _isfinite(t63) and _isfinite(t126) and _isfinite(t252):
                sig_ts_t[c] = (math.tanh(t63 / 1.5) + math.tanh(t126 / 1.5) + math.tanh(t252 / 1.5)) / 3.0
                t_ms_t[c] = (t63 + t126 + t252) / 3.0
            else:
                sig_ts_t[c] = None
                t_ms_t[c] = None

        p1a_raw.append(_group_equal_risk_row(sig_ts_t, vol_t))
        p1b_raw.append(_xs_risk_neutral_row(t_ms_t, vol_t, min_assets=8))

        # P1c Self-Relative Z (50% TS + 50% XS)
        sz_t = {c: self_z63[c][t] for c in MACRO_16}
        sz_tanh = {c: (math.tanh(sz_t[c] / 1.5) if _isfinite(sz_t[c]) else None) for c in MACRO_16}
        p1c_ts_raw.append(_group_equal_risk_row(sz_tanh, vol_t))
        p1c_xs_raw.append(_xs_risk_neutral_row(sz_t, vol_t, min_assets=8))

        # P2a Negative Skewness Cross-Section
        neg_sk_t: Dict[str, Optional[float]] = {}
        for c in MACRO_16:
            s63, s126 = skew63[c][t], skew126[c][t]
            neg_sk_t[c] = (-0.5 * (s63 + s126)) if (_isfinite(s63) and _isfinite(s126)) else None
        p2a_raw.append(_xs_risk_neutral_row(neg_sk_t, vol_t, min_assets=8))

        # P3b 4-Quadrant Growth x Rates Macro
        fG = 0.5 * (z_cu[t] or 0.0) + 0.5 * (z_hy[t] or 0.0)
        fR = 0.5 * (z_y2[t] or 0.0) + 0.5 * (z_y10[t] or 0.0)
        q_sig_t: Dict[str, Optional[float]] = {}
        has_macro = (z_cu[t] is not None or z_hy[t] is not None) and (z_y2[t] is not None or z_y10[t] is not None)
        for c in MACRO_16:
            if not has_macro:
                q_sig_t[c] = None
                continue
            if c in ("SPY", "VGK", "EWJ", "000300.SS", "^HSI"):
                raw_q = 0.7 * fG - 0.3 * fR
            elif c in ("IEF", "TLT", "LQD"):
                raw_q = -0.3 * fG - 0.7 * fR
            elif c == "HYG":
                raw_q = 0.6 * fG - 0.4 * fR
            elif c in ("DBO", "DBB", "DBA"):
                raw_q = 0.6 * fG + 0.4 * fR
            elif c == "GLD":
                raw_q = -0.5 * fR
            elif c == "UUP":
                raw_q = 0.8 * fR - 0.2 * fG
            else:  # FXY, FXE
                raw_q = -0.8 * fR + 0.2 * fG
            q_sig_t[c] = math.tanh(raw_q / 1.2)
        p3b_raw.append(_group_equal_risk_row(q_sig_t, vol_t))

        # Track B: Long-Only ETF + Curve Carry Gate + Cash (SGOV)
        base_rp = _group_equal_risk_row({c: 1.0 for c in MACRO_16}, vol_t)
        rp_sum = sum(base_rp.values())
        if rp_sum > 1e-12:
            base_rp = {c: v / rp_sum for c, v in base_rp.items()}
        valid_tms = {c: t_ms_t[c] for c in MACRO_16 if _isfinite(t_ms_t[c])}
        rk_t = _pct_ranks(valid_tms) if valid_tms else {}

        # Curve Carry Gate using DGS10 - DGS2 & dDGS2_63d (available directly in snapshot.json!)
        slope_10_2 = (y10[t] - y2[t]) if (_isfinite(y10[t]) and _isfinite(y2[t])) else 0.5
        dy2_v = d_y2[t] if _isfinite(d_y2[t]) else 0.0
        curve_ok = max(0.0, min(1.0, (slope_10_2 + 0.35) / 0.70))
        hike_ok = max(0.0, min(1.0, 1.0 - max(0.0, min(1.0, dy2_v / 0.75))))
        bond_gate = max(0.0, min(1.0, 0.5 * curve_ok + 0.5 * hike_ok))

        lo_t = {c: 0.0 for c in MACRO_16}
        for c in MACRO_16:
            if c in valid_tms:
                tilt = (0.5 + rk_t[c]) * max(0.0, min(1.0, (valid_tms[c] + 0.25) / 1.25))
                if c in ("IEF", "TLT", "LQD"):
                    tilt *= bond_gate
                lo_t[c] = base_rp[c] * tilt
        lo_sum = sum(lo_t.values())
        if lo_sum > 1.0:
            lo_t = {c: v / lo_sum for c, v in lo_t.items()}
        lo_raw.append(lo_t)

        # Classic 60/40 reference
        b6040 = {c: 0.0 for c in MACRO_16}
        b6040["SPY"] = 0.60
        b6040["IEF"] = 0.40
        b6040_raw.append(b6040)

    # EMA smoothing (halflife=5d)
    p1a_sm = _ewm_mean_matrix(p1a_raw, MACRO_16, 5.0)
    p1b_sm = _ewm_mean_matrix(p1b_raw, MACRO_16, 5.0)
    p1c_ts_sm = [_norm_gross_row(r) for r in _ewm_mean_matrix(p1c_ts_raw, MACRO_16, 5.0)]
    p1c_xs_sm = [_norm_gross_row(r) for r in _ewm_mean_matrix(p1c_xs_raw, MACRO_16, 5.0)]
    p1c_sm = [{c: 0.5 * p1c_ts_sm[t][c] + 0.5 * p1c_xs_sm[t][c] for c in MACRO_16} for t in range(n)]
    p2a_sm = _ewm_mean_matrix(p2a_raw, MACRO_16, 5.0)
    p3b_sm = _ewm_mean_matrix(p3b_raw, MACRO_16, 5.0)
    lo_sm = _ewm_mean_matrix(lo_raw, MACRO_16, 5.0)
    for t in range(n):
        s = sum(lo_sm[t].values())
        if s > 1.0:
            lo_sm[t] = {c: v / s for c, v in lo_sm[t].items()}

    # Ex-ante Vol Scaling per Sub-Strategy (10% target vol)
    p1a_sc = _vol_scale_signals(p1a_sm, ex_ret, n, lag=1, target_vol=TARGET_VOL)
    p1b_sc = _vol_scale_signals(p1b_sm, ex_ret, n, lag=1, target_vol=TARGET_VOL)
    p1c_sc = _vol_scale_signals(p1c_sm, ex_ret, n, lag=1, target_vol=TARGET_VOL)

    p1_raw = [
        {c: 0.45 * p1a_sc[t][c] + 0.35 * p1b_sc[t][c] + 0.20 * p1c_sc[t][c] for c in MACRO_16}
        for t in range(n)
    ]
    p1_sc = _vol_scale_signals(p1_raw, ex_ret, n, lag=1, target_vol=TARGET_VOL)
    p2a_sc = _vol_scale_signals(p2a_sm, ex_ret, n, lag=1, target_vol=TARGET_VOL)
    p3b_sc = _vol_scale_signals(p3b_sm, ex_ret, n, lag=1, target_vol=TARGET_VOL)

    # Track A: Frozen Clean-3 Equal-Weight Brigade (1/3 P1 + 1/3 P2a + 1/3 P3b), vol-targeted to 10%
    cta_raw = [
        {c: (p1_sc[t][c] + p2a_sc[t][c] + p3b_sc[t][c]) / 3.0 for c in MACRO_16}
        for t in range(n)
    ]
    cta_scale = []
    cta_sc = _vol_scale_signals(cta_raw, ex_ret, n, lag=1, target_vol=TARGET_VOL, scale_log=cta_scale)
    cta_buf = _apply_buffer(cta_sc, buffer=CTA_BUFFER)

    # Track B: Long-Only ETF + Curve Carry + Cash
    lo_buf = _apply_buffer(lo_sm, buffer=LO_BUFFER)
    # Independent no-trade bands can leave aggregate exposure above 1.
    for i, row in enumerate(lo_buf):
        if sum(row.values()) > 1:
            lo_buf[i] = _norm_gross_row(row)

    # Track C: 70% 60/40 + 30% CTA Clean3
    mix_raw = [
        {c: 0.70 * b6040_raw[t][c] + 0.30 * cta_sc[t][c] for c in MACRO_16}
        for t in range(n)
    ]
    mix_buf = _apply_buffer(mix_raw, buffer=0.02)

    # Evaluation warmup start index: after 252 (trend) + 126 (self-z) = 378 trading days
    start_idx = min(380, max(260, n - 252))

    sim_p1 = _simulate_track(_apply_buffer(p1_sc, CTA_BUFFER), ex_ret, cash_ret, dates, start_idx)
    sim_p2a = _simulate_track(_apply_buffer(p2a_sc, CTA_BUFFER), ex_ret, cash_ret, dates, start_idx)
    sim_p3b = _simulate_track(_apply_buffer(p3b_sc, CTA_BUFFER), ex_ret, cash_ret, dates, start_idx)
    sim_cta = _simulate_track(cta_buf, ex_ret, cash_ret, dates, start_idx)
    sim_lo = _simulate_track(lo_buf, ex_ret, cash_ret, dates, start_idx)
    sim_mix = _simulate_track(mix_buf, ex_ret, cash_ret, dates, start_idx)
    sim_6040 = _simulate_track(b6040_raw, ex_ret, cash_ret, dates, start_idx)

    rounded = sim_lo["latest_target_weights"]
    excess = round(sum(rounded.values()) - 1, 6)
    if excess > 0:
        largest = max(rounded, key=rounded.get)
        rounded[largest] = round(rounded[largest] - excess, 6)

    # Staff HQ (参谋部) rolling correlation matrix across the 3 pillars + 60/40
    pillars = {
        "P1_Mom": sim_p1["ex_rets"],
        "P2a_SkewXS": sim_p2a["ex_rets"],
        "P3b_MacroQuad": sim_p3b["ex_rets"],
        "60_40": sim_6040["ex_rets"],
    }
    keys_p = list(pillars.keys())
    corr_full = {
        a: {b: round(_corr(pillars[a], pillars[b]), 3) for b in keys_p} for a in keys_p
    }
    corr_63d = {
        a: {b: round(_corr(pillars[a][-63:], pillars[b][-63:]), 3) for b in keys_p} for a in keys_p
    }

    # Latest macro quadrant readout for dashboard display
    latest_fG = round(0.5 * (z_cu[-1] or 0.0) + 0.5 * (z_hy[-1] or 0.0), 3)
    latest_fR = round(0.5 * (z_y2[-1] or 0.0) + 0.5 * (z_y10[-1] or 0.0), 3)

    # Observe the actual pipeline before each portfolio's independent buffer.
    # The standalone pillar backtests have their own buffers and cannot be added.
    signals = {
        name: {c: round(mat[-1][c] * cta_scale[-1] / 3, 10) for c in MACRO_16}
        for name, mat in (("momentum", p1_sc), ("skew", p2a_sc), ("quad", p3b_sc))
    }
    pre = {"cta_clean3": cta_sc, "mix_6040_cta": mix_raw, "etf_lo_carry": lo_sm}
    post = {"cta_clean3": cta_buf, "mix_6040_cta": mix_buf, "etf_lo_carry": lo_buf}
    adjustments = {k: {c: round(post[k][-1][c] - pre[k][-1][c], 10)
                       for c in MACRO_16} for k in pre}
    decision = {
        "signals": signals, "adjustments": adjustments,
        "long_only": {c: round(lo_sm[-1][c], 10) for c in MACRO_16},
        "trend": {c: round(v, 4) if v is not None else None for c, v in t_ms_t.items()},
        "bond_gate": round(bond_gate, 6),
        "dy2": round(d_y2[-1], 4) if _isfinite(d_y2[-1]) else None,
    }
    return {
        "decision": decision,
        "asOf": snap["asOf"],
        "dates": dates,
        "px_last": {c: round(float(px[c][-1]), 6) for c in MACRO_16},
        "cash_last": round(float(cash_px[-1]), 6),
        # Adjusted prices may rebase across snapshots. Keep both sides of the
        # current return in the record; never rewrite a previous close.
        "basis": {"date": dates[-2], "px": {c: round(px[c][-2], 6) for c in MACRO_16},
                  "cash_px": round(cash_px[-2], 6)},
        "macro_state": {
            "growth_z": latest_fG,
            "rates_shock_z": latest_fR,
            "dgs2": round(float(y2[-1]), 3) if _isfinite(y2[-1]) else None,
            "dgs10": round(float(y10[-1]), 3) if _isfinite(y10[-1]) else None,
            "slope_10_2": round(float(y10[-1] - y2[-1]), 3) if (_isfinite(y10[-1]) and _isfinite(y2[-1])) else None,
        },
        "tracks": {
            "cta_clean3": {k: v for k, v in sim_cta.items() if k != "ex_rets"},
            "etf_lo_carry": {k: v for k, v in sim_lo.items() if k != "ex_rets"},
            "mix_6040_cta": {k: v for k, v in sim_mix.items() if k != "ex_rets"},
            "bench_6040": {k: v for k, v in sim_6040.items() if k != "ex_rets"},
        },
        "pillars": {
            "P1_Mom": {"metrics": sim_p1["metrics"], "latest_target_weights": sim_p1["latest_target_weights"]},
            "P2a_SkewXS": {"metrics": sim_p2a["metrics"], "latest_target_weights": sim_p2a["latest_target_weights"]},
            "P3b_MacroQuad": {"metrics": sim_p3b["metrics"], "latest_target_weights": sim_p3b["latest_target_weights"]},
        },
        "staff_hq": {
            "corr_full": corr_full,
            "corr_63d": corr_63d,
        },
    }


def _sha256_entry(prev_hash: str, payload: dict) -> str:
    canonical = json.dumps(payload, sort_keys=True, ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256((prev_hash + "|" + canonical).encode("utf-8")).hexdigest()


def update_live_ledger(existing: Optional[dict], sim: dict) -> dict:
    """Append-only, idempotent T+1 live paper ledger updater with SHA-256 hash chain."""
    as_of = sim["asOf"]
    px_today = sim["px_last"]
    cash_today = sim["cash_last"]
    records = []
    if existing is not None:
        verify_hash_chain(existing)
        records = list(existing["live_paper"]["records"])
        last = records[-1]["date"]
        if as_of < last or (as_of != last and sim["basis"]["date"] != last):
            raise ValueError("Stale or non-consecutive snapshot: " + as_of)

    # Idempotency: if asOf already recorded, preserve live_paper untouched and only refresh warmup_replay
    existing_dates = {r["date"] for r in records}
    if as_of not in existing_dates:
        if not records:
            # Launch day (Day 0): NAV = 1.0, freeze today's signal weights for T+1 close execution
            entry_core = {
                "date": as_of,
                "px": px_today,
                "cash_px": cash_today,
                "tracks": {
                    tk: {
                        "nav": 1.0,
                        "daily_ret": 0.0,
                        "daily_ex_ret": 0.0,
                        "tc": 0.0,
                        "turnover": 0.0,
                        "held_weights": {c: 0.0 for c in MACRO_16},
                        "frozen_signal_weights": sim["tracks"][tk]["latest_target_weights"],
                    }
                    for tk in TRACKS
                },
            }
            prev_hash = "GENESIS"
        else:
            prev = records[-1]
            basis = sim["basis"]
            r_cash = cash_today / basis["cash_px"] - 1.0
            r_assets = {c: px_today[c] / basis["px"][c] - 1.0 for c in MACRO_16}
            tracks_today = {}
            for tk in TRACKS:
                prev_tk = prev["tracks"][tk]
                prev_held = prev_tk["held_weights"]
                exec_w = prev_tk["frozen_signal_weights"]
                to, tc = _trade(prev_held, exec_w)
                gross_ex = sum(prev_held[c] * (r_assets[c] - r_cash) for c in MACRO_16)
                net_ex = gross_ex - tc
                tot_r = r_cash + net_ex
                nav = prev_tk["nav"] * (1.0 + tot_r)
                tracks_today[tk] = {
                    "nav": round(nav, 6),
                    "daily_ret": round(tot_r, 6),
                    "daily_ex_ret": round(net_ex, 6),
                    "tc": round(tc, 6),
                    "turnover": round(to, 6),
                    "held_weights": exec_w,
                    "frozen_signal_weights": sim["tracks"][tk]["latest_target_weights"],
                }
            entry_core = {
                "date": as_of,
                "px": px_today,
                "cash_px": cash_today,
                "basis": basis,
                "tracks": tracks_today,
            }
            prev_hash = prev["hash"]

        entry_core["decision"] = {**sim["decision"], "macro": sim["macro_state"]}
        entry = dict(entry_core)
        entry["prev_hash"] = prev_hash
        entry["hash"] = _sha256_entry(prev_hash, entry_core)
        records.append(entry)

    return {
        **({"launch_decision": existing["launch_decision"]} if existing and "launch_decision" in existing else {}),
        "schema_version": SCHEMA_VERSION,
        "spec_id": SPEC_ID,
        "asOf": as_of,
        "universe": MACRO_16,
        "asset_labels": ASSET_LABELS,
        "macro_state": sim["macro_state"],
        "staff_hq": sim["staff_hq"],
        "pillars": sim["pillars"],
        "warmup_replay": sim["tracks"],
        "live_paper": {
            "launch_date": records[0]["date"],
            "count": len(records),
            "summary": _summary(records),
            "records": records,
        },
    }


def _summary(records):
    # Compact live summary for UI
    live_summary = {}
    for tk in TRACKS:
        navs = [r["tracks"][tk]["nav"] for r in records]
        peak = max(navs) if navs else 1.0
        live_summary[tk] = {
            "launch_date": records[0]["date"],
            "as_of": records[-1]["date"],
            "days": len(records),
            "nav": navs[-1],
            "cum_return": round(navs[-1] - 1.0, 6),
            "cur_dd": round(navs[-1] / peak - 1.0, 6),
            "latest_frozen_weights": records[-1]["tracks"][tk]["frozen_signal_weights"],
            "latest_held_weights": records[-1]["tracks"][tk]["held_weights"],
        }

    return live_summary


# v42 already published the launch record without model inputs. Its addendum
# is pinned against that exact hash, never regenerated on same-day refreshes.
LAUNCH_HASH = "c915b7c8885c16af6efd2781515cbcf2f82f31be8301a97af2763e392dd6510c"
LAUNCH_PROOF = "483c7d51a2c90e839387bb0be4e9efafdb2e8a408fae479942df9b0a863718f3"


def _verify_decision(r, d):
    if not d:
        raise ValueError("Missing decision: " + r["date"])
    for c in MACRO_16:
        cta = sum(d["signals"][p][c] for p in ("momentum", "skew", "quad"))
        base = {"SPY": .6, "IEF": .4}.get(c, 0)
        parts = {"cta_clean3": cta, "mix_6040_cta": .7 * base + .3 * cta,
                 "etf_lo_carry": d["long_only"][c], "bench_6040": base}
        for k, raw in parts.items():
            expected = raw + (0 if k == "bench_6040" else d["adjustments"][k][c])
            frozen = r["tracks"][k]["frozen_signal_weights"][c]
            # LO may reduce its largest rounded weight to enforce the cap.
            tol = 8.51e-6 if k == "etf_lo_carry" else 5.01e-7
            if not math.isclose(expected, frozen, abs_tol=tol):
                raise ValueError(f"Decision mismatch: {r['date']} {k} {c}")


def verify_hash_chain(ledger: dict) -> None:
    if not ledger or ledger.get("spec_id") != SPEC_ID or ledger.get("schema_version") != SCHEMA_VERSION:
        raise ValueError("Incompatible ledger; refusing to reset")
    live = ledger["live_paper"]
    recs = live["records"]
    if (not recs or len(recs) != live["count"] or recs[0]["date"] != live["launch_date"]
            or recs[-1]["date"] != ledger["asOf"]):
        raise ValueError("Invalid ledger boundaries")
    last = None
    prev_h = "GENESIS"
    for r in recs:
        if date.fromisoformat(r["date"]).isoformat() != r["date"] or (last and (
                r["date"] <= last or r["basis"]["date"] != last)):
            raise ValueError("Invalid ledger date sequence")
        last = r["date"]
        if r.get("prev_hash") != prev_h:
            raise ValueError(f"Hash chain broken at {r.get('date')}: prev_hash mismatch")
        core = {k: v for k, v in r.items() if k not in ("prev_hash", "hash")}
        expected = _sha256_entry(prev_h, core)
        if r.get("hash") != expected:
            raise ValueError(f"Hash mismatch at {r.get('date')}: expected {expected}, got {r.get('hash')}")
        if expected == LAUNCH_HASH:
            addendum = ledger.get("launch_decision")
            if _sha256_entry(expected, addendum) != LAUNCH_PROOF:
                raise ValueError("Invalid launch decision")
            _verify_decision(r, addendum)
        else:
            _verify_decision(r, r.get("decision"))
        prev_h = expected
    if live["summary"] != _summary(recs):
        raise ValueError("Summary inconsistent with records")


def _atomic_write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile("w", encoding="utf-8", dir=path.parent, delete=False) as tmp:
        tmp.write(text)
    os.replace(tmp.name, path)


def main() -> None:
    parser = argparse.ArgumentParser(description="OpenClaw Daily Paper-Trading Engine")
    parser.add_argument("--snapshot", required=True, help="Path to data/snapshot.json")
    parser.add_argument("--ledger", required=True, help="Path to data/paper_ledger.json")
    parser.add_argument("--check", action="store_true", help="Verify hash chain & freshness without writing")
    args = parser.parse_args()

    snap_path = Path(args.snapshot)
    ledger_path = Path(args.ledger)

    snap = json.loads(snap_path.read_text(encoding="utf-8"))
    existing = json.loads(ledger_path.read_text(encoding="utf-8")) if ledger_path.exists() else None
    if ledger_path.exists():
        verify_hash_chain(existing)

    sim = compute_signals_from_snapshot(snap)
    updated = update_live_ledger(existing, sim)
    verify_hash_chain(updated)

    if args.check:
        if not existing or existing.get("asOf") != snap["asOf"]:
            raise SystemExit(f"FAIL: ledger outdated ({existing.get('asOf') if existing else None} != {snap['asOf']})")
        if updated != existing:
            raise SystemExit("FAIL: replay or metadata differs from snapshot")
        print(f"PAPER CHECK PASS | asOf={updated['asOf']} | live_days={updated['live_paper']['count']}")
        return

    if updated != existing:
        _atomic_write(ledger_path, json.dumps(updated, allow_nan=False, ensure_ascii=False, separators=(",", ":")))
    cta_m = updated["warmup_replay"]["cta_clean3"]["metrics"]
    lo_m = updated["warmup_replay"]["etf_lo_carry"]["metrics"]
    mix_m = updated["warmup_replay"]["mix_6040_cta"]["metrics"]
    print(
        f"PAPER SIM PASS | asOf={updated['asOf']} | live_days={updated['live_paper']['count']} | "
        f"replay_cta(ExSh={cta_m['ex_sharpe']:.2f},TotSh={cta_m['tot_sharpe']:.2f},MDD={cta_m['max_dd']*100:.1f}%) | "
        f"replay_lo(ExSh={lo_m['ex_sharpe']:.2f},MDD={lo_m['max_dd']*100:.1f}%) | "
        f"replay_mix(ExSh={mix_m['ex_sharpe']:.2f},TotSh={mix_m['tot_sharpe']:.2f})"
    )


if __name__ == "__main__":
    main()
