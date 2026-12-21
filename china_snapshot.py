"""Build the China supplement from local Wind CLI JSON exports, not raw histories for publication."""
import datetime as dt
from bisect import bisect_right
import json
import math
from pathlib import Path
import sys

RATES = ['M0048266','M0048268','M0048269','M0048271','M0048274','M1005929']
BONDS = {'cgb5':'511010.SH','cgb':'511260.SH','cgb30':'511090.SH','cdb':'159650.SZ',
         'local':'511060.SH','corp':'511030.SH','lgfv':'511220.SH','convert':'511380.SH'}
PRICES = {'large':'000300.SH','small':'000852.SH','growth':'000918.CSI','value':'000919.CSI',
          **BONDS,'eq':'510300.SH'}


def read_series(files):
    data = {}
    for path in files:
        for code, rows in json.loads(Path(path).read_text()).items():
            if code not in RATES + list(PRICES.values()):
                continue
            values = {row['date']:row.get('CLOSE',row.get('value')) for row in rows}
            if len(values) != len(rows) or code in data:
                raise ValueError('Duplicate '+code)
            data[code] = values
    return data


def compile_windows(data, snap, checked):
    data = data.copy()
    dates = snap['px']['dates']
    end = dates[-1]
    if end != snap['asOf'] or dt.datetime.fromisoformat(checked).date().isoformat() < end:
        raise ValueError('Inconsistent dates')
    def get(code, date):
        x = data[code][date]
        if not isinstance(x, (float,int)) or not math.isfinite(x) or not 0 < x < (15 if code in RATES else 1e6):
            raise ValueError(f'Check {code} {date}')
        return x
    periods = {}
    for key,n in [('1w',5),('1m',21),('3m',63),('6m',126),('12m',252),('ytd',None)]:
        start = dates[-1-n] if n else max(d for d in dates if d[:4]<end[:4])
        # Common close only. Do not silently pad missing yield / ETF dates.
        for date in [start,end]:
            for k in ['000300','000852']:
                if abs(get(k+'.SH',date)-snap['px']['close'][k+'.SS'][dates.index(date)]) > .011:
                    raise ValueError(f'Conflicting prices {k} {date}')
        periods[key] = dict(start=start,
            returns={k:round((get(c,end)/get(c,start)-1)*100,6) for k,c in PRICES.items()},
            bp=[round((get(c,end)-get(c,start))*100,4) for c in RATES])
    # Publish derived indices and yield changes, not the raw Wind exports.
    # Use the last mainland close on or before each board date (also captures
    # mainland sessions when the US is closed). Never carry the endpoints above.
    def aligned(code, axis):
        available = sorted(data[code])
        values = []
        for d in axis:
            i = bisect_right(available, d) - 1
            if i < 0 or (dt.date.fromisoformat(d)-dt.date.fromisoformat(available[i])).days > 10:
                raise ValueError(f'Missing history {code} {d}')
            values.append(get(code, available[i]))
        return values
    # All ETF exports use WSD PriceAdj=B. Leading nulls are pre-listing,
    # never a zero return. Reject holes after the first valid quotation.
    for code in BONDS.values():
        series = data[code]
        if set(series) != set(data['000300.SH']):
            raise ValueError('Inconsistent onshore calendar '+code)
        first = min(d for d,v in series.items() if v is not None)
        data[code] = {d:get(code,d) for d in series if d>=first}
    indexed = {}
    fresh = {}
    for key in ['growth','value',*BONDS,'eq']:
        code = PRICES[key]
        axis = dates if key!='eq' else dates[-253:]
        first = min(data[code])
        start = next((i for i,d in enumerate(axis) if d>=first), len(axis))
        if (start and key not in BONDS) or len(axis)-start<253:
            raise ValueError('Insufficient history '+code)
        values = aligned(code, axis[start:])
        indexed[key] = [None]*start + [round(100*x/values[0], 9) for x in values]
        if key in BONDS:
            # A flat onshore close is still a session. A holiday carry isn't.
            obs = sorted(data[code])
            pos = [bisect_right(obs,d) for d in axis]
            fresh[key] = ''.join('1' if n and (not i or n!=pos[i-1]) else '0'
                                 for i,n in enumerate(pos))
    shifts = [[round(100*(v-get(code,end)), 5) for v in aligned(code,dates[-253:])]
              for code in RATES]
    return dict(asOf=end,checked=checked,edb=RATES,wsd=PRICES,
                axis=dates, fresh=fresh, indexed=indexed, shifts=shifts,
                yields=[get(c,end) for c in RATES],periods=periods)


if __name__ == '__main__':
    result = compile_windows(read_series(sys.argv[2:]),json.loads(Path('data/snapshot.json').read_text()),sys.argv[1])
    Path('data/china.json').write_text(json.dumps(result,indent=2)+'\n')
