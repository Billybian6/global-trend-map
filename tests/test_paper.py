"""Offline accounting fixtures only. Never write to the published ledger."""
import copy
import json
import sys
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import build
import paper_sim as engine


def row(**positions):
    return {k: positions.get(k, 0.0) for k in engine.MACRO_16}


def event(day, weights, spy=100, cash=100):
    prices = dict.fromkeys(engine.MACRO_16, 100.0)
    base = row(SPY=.6, IEF=.4)
    adjustment = {k: weights[k] - .7 * base[k] - .3 * weights[k] for k in weights}
    decision = dict(signals=dict(momentum=weights, skew=row(), quad=row()), long_only=weights,
                    adjustments=dict(cta_clean3=row(), mix_6040_cta=adjustment, etf_lo_carry=row()))
    return dict(decision=decision, asOf=f'2025-04-{day:02d}', px_last=dict(prices, SPY=spy), cash_last=cash,
                basis=dict(date=f'2025-04-{day-1:02d}', px=prices, cash_px=100),
                macro_state={}, staff_hq={}, pillars={},
                tracks={k: dict(latest_target_weights=base if k=='bench_6040' else weights) for k in engine.TRACKS})


class Paper(unittest.TestCase):
    def setUp(self):
        self.order = row(SPY=.5, **{'^HSI': -.2})
        self.first = engine.update_live_ledger(None, event(1, self.order))
        self.second = engine.update_live_ledger(self.first, event(2, row(), spy=150, cash=101))

    def test_close_and_cost(self):
        third = engine.update_live_ledger(self.second, event(3, row(), spy=110))
        engine.verify_hash_chain(third)
        self.assertEqual(third['live_paper']['records'][:2], self.second['live_paper']['records'])
        for key in engine.TRACKS[:-1]:
            a,b,c = [v['tracks'][key] for v in third['live_paper']['records']]
            self.assertEqual(a['held_weights'], row())
            self.assertEqual(b['held_weights'], self.order)
            self.assertEqual(c['held_weights'], row())
            self.assertEqual(b['tc'], .0002)  # .5 × 2bp + .2 × 5bp
            self.assertEqual(b['nav'], 1.0098)  # only SGOV less costs
            self.assertEqual(c['daily_ret'], .0498)  # 110/100 not 110/150
            self.assertEqual(c['nav'], round(1.0098*1.0498,6))
        excess = {k:[0, (.5 if k=='SPY' else 0)-.01, .1 if k=='SPY' else 0] for k in row()}
        replay = engine._simulate_track([self.order,row(),row()], excess, [0,.01,0], ['a','b','c'], 1)
        self.assertEqual(replay['nav'], [b['nav'], c['nav']])

    def test_no_overwrite(self):
        current = self.second
        for _ in range(3):
            current = engine.update_live_ledger(current, event(2, self.order, spy=999))
            self.assertEqual(current['live_paper'], self.second['live_paper'])
        for day in (1,4):
            with self.assertRaises(ValueError):
                engine.update_live_ledger(current, event(day,row()))

    def test_reject_damage(self):
        for which in ('date','version','hash','prev_hash','truncated','summary','reset'):
            ledger = copy.deepcopy(self.second)
            live = ledger['live_paper']
            if which == 'date': ledger['asOf']='2025-04-03'
            if which == 'version': ledger['spec_id']='other'
            if which == 'hash': live['records'][0]['cash_px']=1
            if which == 'prev_hash': live['records'][1]['prev_hash']='GENESIS'
            if which == 'truncated': live['records'].pop()
            if which == 'summary': live['summary']['cta_clean3']['days']=99
            if which == 'reset': live['records']=[]
            with self.subTest(which=which), self.assertRaises(ValueError):
                engine.update_live_ledger(ledger, event(3,row()))

    def test_frozen_evidence(self):
        changed = event(2, row())
        changed["macro_state"] = {"growth_z": 1}
        again = engine.update_live_ledger(self.second, changed)
        self.assertEqual(again["live_paper"]["records"][-1]["decision"]["macro"], {})
        bad = event(3, row())
        bad["decision"]["signals"]["quad"]["IEF"] = .05
        with self.assertRaisesRegex(ValueError, "Decision mismatch"):
            engine.verify_hash_chain(engine.update_live_ledger(again, bad))
        published = json.loads((ROOT/'data/paper_ledger.json').read_text())
        published["launch_decision"]["macro"]["growth_z"] = 999
        with self.assertRaisesRegex(ValueError, "Invalid launch decision"):
            engine.verify_hash_chain(published)

    def test_release(self):
        ledger = json.loads((ROOT/'data/paper_ledger.json').read_text())
        engine.verify_hash_chain(ledger)
        for r in ledger['live_paper']['records']:
            self.assertEqual(len(r['hash']),64)
            w = r['tracks']['etf_lo_carry']['frozen_signal_weights']
            self.assertGreaterEqual(min(w.values()),0)
            self.assertLessEqual(sum(w.values()),1+1e-10)
        with zipfile.ZipFile(ROOT/'handoff/driven-ui.zip') as z:
            self.assertEqual(sorted(z.namelist()),['app.js','index.html'])
            for name in z.namelist():
                for token in (b'PAPER_LEDGER', b'live_paper', b's-paper', b'warmup_replay'):
                    self.assertNotIn(token,z.read(name))
        original = Path.read_text
        def stale(path, *args, **kwargs):
            if path.name=='paper_ledger.json':
                return json.dumps(dict(ledger, asOf='2000-01-01'))
            return original(path,*args,**kwargs)
        with patch.object(Path,'read_text',stale), self.assertRaisesRegex(ValueError,'模拟盘与快照'):
            build.render()


def journal_fixture():
    """In-memory data only. Exercise the real ledger, never the production file."""
    from datetime import date, timedelta
    log = None
    previous = None
    for n in range(62):
        first = row(SPY=.5, HYG=-.1, IEF=.2, FXY=-.1, TLT=.2, EWJ=-.2)
        second = row(SPY=-.1, HYG=-.25, IEF=.1, FXY=-.05, VGK=.1, EWJ=.2)
        sim = event(1, first if n==0 else second,
                    spy=150 if n==1 else 101, cash=101 if n==1 else 100)
        sim["asOf"] = (date(2025,1,1)+timedelta(days=n)).isoformat()
        sim["basis"]["date"] = previous
        sim["macro_state"] = dict(growth_z=-1 if n==0 else 1, rates_shock_z=0)
        previous = sim["asOf"]
        log = engine.update_live_ledger(log, sim)
    engine.verify_hash_chain(log)
    return log["live_paper"]


if __name__ == '__main__':
    if sys.argv[1:] == ["--journal-fixture"]:
        print(json.dumps(journal_fixture()))
    else:
        unittest.main()
