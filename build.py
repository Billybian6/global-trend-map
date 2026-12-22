"""Build a single-file board and a UI-only handoff; standard library, no network."""
import argparse
import datetime
import hashlib
import json
import os
from pathlib import Path
import re
import tempfile
import zipfile

from paper_sim import verify_hash_chain

ROOT = Path(__file__).resolve().parent
SRC = ROOT / 'src'
DIST = ROOT / 'dist'
CSS = '<link rel="stylesheet" href="style.css">'
DATA = '<script src="data.js"></script>'
APP = '<script src="app.js"></script>'


def require(ok, msg):
    if not ok:
        raise ValueError(msg)


def load_data():
    raw = (ROOT / 'data/snapshot.json').read_text(encoding='utf-8').strip()
    snap = json.loads(raw, parse_constant=lambda x: require(False, '非法数值 '+x))
    dates = snap['px']['dates']
    keys = [a['k'] for a in snap['assets']]
    require(snap['v'] in (3, 4), '不支持的快照结构')
    require(dates and dates == sorted(set(dates)), '交易日为空、重复或乱序')
    for d in dates:
        datetime.date.fromisoformat(d)
    require(dates[-1] == snap['asOf'], '行情末日与快照日期不一致')
    require(keys and len(keys) == len(set(keys)), '资产代码重复或缺失')
    for k in keys:
        require(len(snap['px']['close'][k]) == len(dates), k+' 收盘价未对齐')
    require('__proto__' not in raw, '快照不应包含 __proto__')
    cn = json.loads((ROOT / 'data/china.json').read_text())
    require(cn['axis']==dates and cn['asOf']==dates[-1], '中国市场与主表日期不匹配')
    bonds = cn['fresh']
    require(len(bonds)==8 and len(set(keys+[cn['wsd'][k] for k in bonds]))==len(keys)+8, 'A债数量或代码异常')
    for k,mask in bonds.items():
        prices = cn['indexed'][k]
        require(len(prices)==len(mask)==len(dates) and set(mask)<={'0','1'}, k+' 日历异常')
        start = next(i for i,v in enumerate(prices) if v is not None)
        require(len(prices)-start>=253 and all(v and v>0 for v in prices[start:]), k+' 历史不足或缺失')
        for w in cn['periods'].values():
            change = 100*(prices[-1]/prices[dates.index(w['start'])]-1)
            require(abs(change-w['returns'][k])<1e-6, k+' 区间收益异常')
    print(snap['asOf'], len(keys)+len(bonds), 'assets incl. 8 CNY bond ETFs,', len(dates), 'dates,',
          len(snap.get('views', [])), 'views,', len(snap.get('reviews', [])), 'reviews')
    ledger = (ROOT / 'data/paper_ledger.json').read_text(encoding='utf-8')
    paper = json.loads(ledger, parse_constant=lambda x: require(False, '非法数值 '+x))
    require('__proto__' not in ledger and paper['asOf'] == snap['asOf'], '模拟盘与快照不匹配')
    verify_hash_chain(paper)
    return 'window.PAPER_LEDGER=' + ledger.replace('<', r'\u003c') + ';window.SNAPSHOT=' + raw.replace('<', r'\u003c') + ';'


def render():
    template, css, app = [(SRC / name).read_text(encoding='utf-8')
                          for name in ('index.html', 'style.css', 'app.js')]
    policy = json.loads((ROOT / 'data/fomc.json').read_text(encoding='utf-8'))
    prev = ''
    for decision, effective, low, high in policy['rows']:
        for date in (decision, effective, policy['through']):
            datetime.date.fromisoformat(date)
        require(prev < decision <= effective <= policy['through'] and high > low, 'FOMC 数据错误')
        prev = effective
    require(app.count('/* INSERT_WINDOWS */') == 1, '缺少观察窗口模块入口')
    app = app.replace('/* INSERT_WINDOWS */', (SRC / 'windows.js').read_text(encoding='utf-8'))
    require(app.count('/* INSERT_DASHBOARD */') == 1, '缺少桌面总览模块入口')
    app = app.replace('/* INSERT_DASHBOARD */', (SRC / 'dashboard.js').read_text(encoding='utf-8'))
    require(app.count('/* INSERT_CHINA */') == 1, '缺少中国市场图表入口')
    app = app.replace('/* INSERT_CHINA */', (SRC / 'china.js').read_text(encoding='utf-8'))
    china = (SRC / 'china-data.js').read_text(encoding='utf-8')
    cn = json.loads((ROOT / 'data/china.json').read_text())
    require(app.count('/* INSERT_CHINA_DATA */') == china.count('/* CHINA_JSON */ null') == 1,
            '缺少中国市场模块入口')
    app = app.replace('/* INSERT_CHINA_DATA */', china.replace('/* CHINA_JSON */ null', json.dumps(cn)))
    cny = json.loads((ROOT / 'data/cny-bonds.json').read_text())
    require(cny['asOf']==cn['asOf'] and cny['boardChecked']==cn['checked'], '中债分析版本不匹配')
    require(cny['cash'][0]==100 and all(v>0 for v in cny['cash']), '现金指数异常')
    require(len(cny['shifts'])==6 and all(x[-253:]==y for x,y in zip(cny['shifts'], cn['shifts'])), '中债利率不匹配')
    require(all(len(a)==len(cn['axis']) for a in [cny['cash'],cny['drBp'],*cny['shifts']]), '中债序列未对齐')
    require(cny['dist'].keys()==cn['fresh'].keys() and all(d in cn['axis'] and 0<v<.08
            for ev in cny['dist'].values() for d,v in ev.items()), '中债分红数据异常')
    cny_view = (SRC / 'cny-bonds.js').read_text(encoding='utf-8')
    require(app.count('/* INSERT_CNY_VIEW */') == cny_view.count('/* CNY_JSON */ null') == 1, '缺少中债分析')
    app = app.replace('/* INSERT_CNY_VIEW */', cny_view.replace('/* CNY_JSON */ null', json.dumps(cny, allow_nan=False)))
    panel = (SRC / 'bond-view.js').read_text(encoding='utf-8')
    require(app.count('/* INSERT_BOND_VIEW */') == panel.count('/* FOMC_JSON */ null') == 1,
            '缺少债券模块或政策数据入口')
    app = app.replace('/* INSERT_BOND_VIEW */', panel.replace('/* FOMC_JSON */ null', json.dumps(policy)))
    for token in (CSS, DATA, APP):
        require(template.count(token) == 1, '缺少或重复的入口 '+token)
    require(template.index(DATA) < template.index(APP), 'data.js 应先于 app.js 加载')
    require('</style' not in css.lower() and '</script' not in app.lower(), '无法安全内嵌资源')
    page = template.replace(CSS, '<style>'+css+'</style>')
    require('window.SNAPSHOT=' not in page and 'window.SNAPSHOT=' not in app,
            '回迁文件不应写入快照')
    # The Driven package keeps its own UI version and has no paper dependency.
    insert, mount = '/* INSERT_PAPER */\n', '/* MOUNT_PAPER */\n'
    require(app.count(insert) == app.count(mount) == 1, '缺少模拟盘入口')
    ui_app = app.replace(insert, '').replace(mount, '')
    ui_page = re.sub(r'(<meta name="gtm-version" content=")v[.0-9]+', r'\g<1>v41', page)
    paper_js = (SRC / 'paper.js').read_text(encoding='utf-8')
    paper_css = (SRC / 'paper.css').read_text(encoding='utf-8')
    require('</script' not in paper_js.lower() and '</style' not in paper_css.lower(), '模拟盘无法内嵌')
    app = app.replace(insert, paper_js).replace(mount, '  mountPaper();\n')
    standalone = page.replace('</style>', paper_css+'</style>', 1).replace(
        APP, '<script>'+app+'</script>').replace(DATA, '<script>'+load_data()+'</script>')
    require(not re.search(r'<(?:script|iframe|img|link)\b[^>]*\s(?:src|href)\s*=',
                          standalone, re.I), '发现未内嵌的资源')
    return standalone.encode(), {'index.html': ui_page.encode(), 'app.js': ui_app.encode()}


def save(path, body):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
        tmp.write(body)
    os.replace(tmp.name, path)


def build(check=False):
    board, ui = render()
    target = ROOT / 'index.html'
    handoff = ROOT / 'handoff' / 'driven-ui.zip'
    if check:
        with zipfile.ZipFile(handoff) as z:
            require(sorted(z.namelist()) == sorted(ui) and all(z.read(k) == v for k, v in ui.items()),
                    'Driven UI 包与源文件不一致')
        require(target.read_bytes() == board, 'index.html 过期，请先执行 python3 build.py')
    else:
        for name, body in ui.items():
            save(DIST / 'driven' / name, body)
        with zipfile.ZipFile(DIST / 'driven-ui.zip', 'w') as z:
            for name, body in ui.items():
                z.writestr(zipfile.ZipInfo(name), body, compress_type=zipfile.ZIP_DEFLATED)
        save(handoff, (DIST / 'driven-ui.zip').read_bytes())
        save(target, board)
    print(target.name, len(board), 'bytes', hashlib.sha256(board).hexdigest())


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='check index.html without writing')
    build(parser.parse_args().check)
