"""Derive the bond supplement. Input: local Wind exports; never publish source files."""
from bisect import bisect_right
from datetime import date, datetime
import json
import math
from pathlib import Path
import sys

from china_snapshot import BONDS, RATES, read_series

# First close on the new share basis; shares held per old share.
# https://fundf10.eastmoney.com/fhsp_511220.html and fhsp_511030.html
SPLITS = {('lgfv', '2023-01-16'): 10, ('corp', '2025-03-19'): 0.1}


def compile_bonds(cn, adj, raw, rates, money, checked):
    axis = cn['axis']
    calendar = sorted(adj[BONDS['cgb']])
    if calendar[-1] != axis[-1] or datetime.fromisoformat(checked).date() < date.fromisoformat(axis[-1]):
        raise ValueError('Stale input')

    def align(series):
        ds = sorted(series)
        if ds[-1] != axis[-1]:
            raise ValueError('Incorrect end date')
        out = []
        for day in axis:
            j = bisect_right(ds, day)-1
            if j < 0 or (date.fromisoformat(day)-date.fromisoformat(ds[j])).days > 10:
                raise ValueError('Incomplete history '+day)
            out.append(series[ds[j]])
        return out

    def same_calendar(series):
        if sorted(series) != calendar:
            raise ValueError('Inconsistent mainland sessions')

    for code, rows in money.items():
        same_calendar(rows)
        if not all(0 < x < 20 for x in rows.values()):
            raise ValueError('Invalid funding rate '+code)
    cash = {calendar[0]: 100}
    for prev, day in zip(calendar, calendar[1:]):
        days = (date.fromisoformat(day)-date.fromisoformat(prev)).days
        cash[day] = cash[prev]*(1+money['DR001.IB'][prev]*days/36500)
    shifts = []
    for k, code in enumerate(RATES):
        values = align(rates[code])
        path = [round(100*(v-values[-1]), 5) for v in values]
        if values[-1] != cn['yields'][k] or path[-253:] != cn['shifts'][k]:
            raise ValueError('Yield mismatch '+code)
        shifts.append(path)
    events = {}
    for key, code in BONDS.items():
        p, u = adj[code], raw[code]
        same_calendar(p)
        same_calendar(u)
        # Link each distribution at the preceding mainland NAV. If several
        # local sessions fall between board dates, preserve the daily weights.
        prev = None
        cum, distributions = 0, {}
        for d in calendar:
            if prev is None and p[d] is None and u[d] is None:
                distributions[d] = None
                continue
            if not all(math.isfinite(v) and v > 0 for v in (p[d], u[d])):
                raise ValueError('Bad price '+code+' '+d)
            if prev is not None:
                change = p[d]/p[prev] - u[d]/u[prev]*SPLITS.get((key, d), 1)
                # Both verified share conversions had no distribution that day.
                # Keep adjustment-factor rounding in price, not in distributions.
                if (key, d) in SPLITS and abs(change) < .00005:
                    change = 0
                if not -1e-12 <= change <= .08:
                    raise ValueError('Review share basis '+code+' '+d)
                cum += p[prev]*change
            distributions[d] = cum
            prev = d
        px, dist = align(p), align(distributions)
        base = next(v for v in px if v)
        events[key] = {}
        for i, value in enumerate(px):
            ref = cn['indexed'][key][i]
            if (value is None) != (ref is None) or (value and abs(value/base*100-ref)>1e-8):
                raise ValueError('Return mismatch '+code)
            if i and px[i-1]:
                delta = (dist[i]-dist[i-1])/px[i-1]
                if abs(delta) > 1e-12:
                    events[key][axis[i]] = round(delta, 13)
    dr = align(money['DR007.IB'])
    aligned_cash = align(cash)
    return dict(asOf=axis[-1], checked=checked, boardChecked=cn['checked'],
                cash=[round(100*v/aligned_cash[0], 10) for v in aligned_cash], dist=events, shifts=shifts,
                drEnd=dr[-1], drBp=[round(100*(v-dr[-1]), 6) for v in dr])


if __name__ == '__main__':
    checked, adj, raw, rates, dr = sys.argv[1:]
    funding = {}
    for k, rows in json.loads(Path(dr).read_text()).items():
        funding[k] = {x['date']: x['CLOSE'] for x in rows}
        if len(funding[k]) != len(rows):
            raise ValueError('Duplicate '+k)
    result = compile_bonds(json.loads(Path('data/china.json').read_text()), read_series([adj]),
                           read_series([raw]), read_series([rates]), funding, checked)
    Path('data/cny-bonds.json').write_text(json.dumps(result, separators=(',', ':'))+'\n')
