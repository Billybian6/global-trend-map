/* 全球趋势地图：页面脚本（读第三、四版快照，v: 3 或 4；第四版多一个可以缺的 ext）。
   只读 window.SNAPSHOT（每日自动化写进 data.js），不取任何外部数据；趋势度按访客选中的窗口在浏览器里现算。
   页面上的文字只来自下面 TXT 里的文案、快照数据、表头和图例。

   快照结构：
   { v: 3, asOf, asOfBJ, updateFailed?,
     windows: [{key:'1m',label:'1 个月',n:21}, {key:'3m',label:'3 个月',n:63}, {key:'6m',label:'6 个月',n:126}, {key:'12m',label:'12 个月',n:252}],
     assets: [{k, name, g, rep, inv?}]，g 是 股票/中国/行业/债券/商品/外汇；inv 为 1 时按价格的倒数算（美元兑离岸人民币取倒数，涨代表人民币走强）,
     px: { dates: [...美股交易日], close: { k: [...收盘价，和 dates 等长；港股、A股休市日沿用前收；缺数据为 null] } }，最近 1008 个交易日,
     views: [{date, by, text, calls: [{k, d} 或 {g, d}]}]，Driven 每天的观点，按日期从早到晚，只追加不改；by 是 driven 或 me；
       k 是单个资产，g 是整组（股票/中国/行业/债券/商品/外汇）；d 是 1（看涨）或 -1（看跌）,
     reviews: [{date, text}]，每周回看,
     opinion: {date, text} | null（旧字段，没有 views 时才用）, updates: [...] }
   观点打分：从写观点那天的收盘价算起，5 个和 21 个交易日后，看涨的涨了、看跌的跌了算对；整组按组里各类资产的平均涨跌算。

   趋势度：某个窗口的对数涨跌 ÷（过去 252 个交易日的日波动 × √窗口天数），也就是"走出了几个标准差"；选中的窗口取平均。
   1.25 以上强势向上，0.5 到 1.25 向上，−0.5 到 0.5 没有方向，−1.25 到 −0.5 向下，−1.25 以下强势向下。

   LONGBT：“拉长到 20 年”那一屏的静态数据（万得，提前算好），build.py 生成页面时填进来，不在快照里，也不每天更新；没有时那一屏不出现。
   { asOf, start, n0, nAll, fullYear, lines: {'5'|'21': {d: [...换仓日], hold, dir, rank: [...净值，从 1 起]}},
     stats: {'5'|'21': {hold|dir|rank: {cum, ann, vol, sharpe, mdd}}}, yearly: {'5'|'21': {hold|dir|rank: {'2007': 当年收益, ...}}} }

   ext（第四版快照 v: 4 加的，Driven 用自己的数据补；每一块都可以缺，缺了对应的屏不出现，格式不对的条目跳过。
   解析和这几屏的代码也写在这个文件里，因为 Driven 只收 index.html、app.js 两个文件）：
   { asOf: 这次 ext 的数据日期（页面不读，给 Driven 自己核对）；
     macro: [{id, name, short?, grp, unit, dec, cu?, freq: 'd'|'w'|'m'|'q', key?, src, note?, d: [...日期], v: [...数值]}]
       宏观和市场指标。d、v 等长、从早到晚；月度、季度数据的日期写那一期的第一天；grp 是分组标签，每组最多显示 8 条；
       cu 是变化的写法：bp、pt（个百分点）、%（涨跌幅）、空字符串（同单位相减）；key 为 1 的放首屏，最多 6 个，按数组顺序；
     m: { defs: [{id, name, short?, sec: 估值|期权|资金|盈利|其他, unit, dec, inv?, lb?, src, asOf, note?}],
          by: { 资产代码: { 指标 id: {v, p?, h?: [最低, 25% 分位, 中位数, 75% 分位, 最高], d?} } } }
       各资产的指标。p 是 v 在自己 lb 那段历史里的分位（0 到 100），inv 为 1 表示数越大越便宜（股息率、到期收益率）；
       "估值"一屏用 sec 为估值的全部指标；页面另外认得这几个 id：期权 iv（30 天平值隐含波动）、pcr（看跌/看涨持仓比），
       资金 f5、f21、f63（过去 5、21、63 个交易日净申购占期初规模，%）；所有指标都进体检表和资产详情，每类最多显示 7 项；
     news: { date, head, items: [{k 或 g, text, src: [{t, pub, d, u}]}] }  最近一个交易日的"发生了什么"；
     cal: { src, items: [{d, t?, name, reg, imp: 1|2|3, ks?: [...资产代码], gs?: [...组], prev?, cons?, act?}] }  北京时间的事件日历 } */
(function () {
  'use strict';
  var S = window.SNAPSHOT;
  if (!S || !S.px || !S.assets || !S.windows || !S.windows.length) return;
  var $ = function (id) { return document.getElementById(id); };
  var MINUS = '−', NS = 'http://www.w3.org/2000/svg';
  var LANG = (function () { var l = ''; try { var q = /[?&]lang=(en|zh)/.exec(String((window.location && window.location.search) || '')); if (q) l = q[1]; } catch (e) { /* ignore */ }
    if (!l) { try { l = window.localStorage.getItem('gtm-lang') || ''; } catch (e) { /* 存不了就算了 */ } }
    if (l !== 'en' && l !== 'zh') { var nl = ''; try { nl = String((window.navigator && (window.navigator.language || window.navigator.userLanguage)) || ''); } catch (e) { /* ignore */ } l = nl && !/^zh/i.test(nl) ? 'en' : 'zh'; }
    return l; })();
  var EN = {"、":", "," 个月":" months","整组":" group","周日":"Sun","周一":"Mon","周二":"Tue","周三":"Wed","周四":"Thu","周五":"Fri","周六":"Sat","1 个月":"1 month","4 周":"4 weeks","比上月":"vs last month","比上季":"vs last quarter","1 周":"1 week","过去一周":"Past week","过去一个月":"Past month","3 个月":"3 months","过去 3 个月":"Past 3 months","近 ":"past "," 年":" years","最高":" high","最低":" low","历史最高":"record high","历史最低":"record low","% 分位":"% percentile"," 个百分点":" pp","没变过":" unchanged","比 ":"vs ","至少 ":"at least "," 期":" period(s)","连续第 ":"for ","美元":"Dollar: ","向上为主 ":"Mostly up ","向下为主 ":"Mostly down ","多数没有方向":"Mostly no direction","偏强":"Firm","偏弱":"Soft","分化":"Mixed","趋势度最高的是":"Highest trend strength: ","，":", ","；最低的是":"; lowest: ","。":". ","向上":" up","向下":" down","没有方向":" directionless","A股、港股整体":"China A-shares and Hong Kong are overall","A股整体":"China A-shares are overall","，港股整体":", Hong Kong is overall","股强债弱。":"Stocks strong, bonds weak. ","股弱债强。":"Stocks weak, bonds strong. ","股票、债券一起向上。":"Stocks and bonds are both up. ","股票、债券一起向下。":"Stocks and bonds are both down. ","人民币对美元":"Against the dollar, the renminbi is ","走强":"strengthening","走弱":"weakening","A股里小盘和成长强于大盘。":"Among A-shares, small caps and growth lead large caps. ","A股里大盘强于小盘和成长。":"Among A-shares, large caps lead small caps and growth. ","美股里":"In US stocks, ","防守行业强于进攻行业":"defensives are outperforming cyclicals","进攻行业强于防守行业":"cyclicals are outperforming defensives","：":": ","黄金、白银都在":"Gold and silver are both ","美国小盘强于大盘。":"US small caps lead large caps. ","美国大盘强于小盘。":"US large caps lead small caps. ","美股强于欧洲、日本和新兴市场。":"US stocks lead Europe, Japan and emerging markets. ","欧洲、日本和新兴市场强于美股。":"Europe, Japan and emerging markets lead US stocks. "," 类</span></div>":" assets</span></div>","<span class=\"ts\">｜":"<span class=\"ts\"> | "," · 对比 ":" · vs ","：数据不够":": not enough data","长短期都在向上，过去 ":" is up over both the short and long term; the clearest rise is over the past ","涨势最明确。":". ","长期向下，过去 ":" is down over the long term; the clearest rebound is over the past ","反弹最明确。":". ","o0":" has risen most clearly over the past ","涨势最明确，但 ":", but ","还没走出方向。":" has no direction yet. ","长短期都在向下，过去 ":" is down over both the short and long term; the clearest fall is over the past ","跌势最明确。":". ","长期向上，但过去 ":" is up over the long term, but the clearest turn lower is over the past ","掉头最明显。":". ","o1":" has fallen most clearly over the past ","跌势最明确，":", but ","看还没有方向。":" has no direction yet. ","只看 ":"Looking at ","，趋势度最高的是":" alone, trend strength is highest for ","，最低的是":" and lowest for ","趋势象限":"Trend quadrant"," 等":" and more","现在持续最久的是":"Longest-running state: ","过去 4 周变化最大的是":"Biggest move over the past 4 weeks: ","，趋势度从 ":", trend strength from "," 升到 ":" up to "," 降到 ":" down to ","，还在":", still ","，从":", from ","变成":" to "," 到 ":" to ","每月的趋势度":" monthly trend strength","现在":"Now","o2":"Up","o3":"Neutral","o4":"Down","o5":"Up"," 类":" assets","o6":"Neutral","o7":"Down"," 类</small></span>":" assets</small></span>","<p class=\"tp-e\">暂无数据</p>":"<p class=\"tp-e\">No data</p>"," 年的 ":" years: ","现在是 ":"Now ","。近 ":". Over the past "," 年最高是 ":" years the high was on "," 的 ":": ","，最低是 ":", the low was on ","。数越高，越多资产在走明确的方向；方向分布在下面单独看。":". The higher the number, the more assets are moving in a clear direction; the direction mix is shown separately below.","整体趋势度":"Overall trend strength","最高 ":"High ","最低 ":"Low ","现在 ":"Now ","向上 ":"Up ","向下 ":"Down ","</div><div>整体趋势度 <b class=\"num\">":"</div><div>Overall trend strength <b class=\"num\">","按大类等权：向上 ":"Equal-weighted by group: up "," · 中性 ":" · neutral "," · 向下 ":" · down "," · 没有方向 ":" · no direction ","每周":"weekly","每月":"monthly","三种做法的累计收益":"Cumulative return of the three approaches"," 条等待到期，最早还差 ":" awaiting maturity; the earliest in "," 个交易日":" trading day(s)","全部发布于 ":"All published on ","发布于 ":"Published "," 至 ":" to ","独立判断 ":"Independent calls: "," 条；逐日记录共 ":"; the daily log has "," 条，其中 ":" entries, of which "," 条是维持原判，没有重复计算。":" are unchanged calls and are not counted again.","逐日记录 ":"Daily log: "," 条，同一个判断连续几天写，每天各算一次。":" entries; a call repeated over several days counts once per day.","一周后命中":"Hits after 1 week","尚未到期":"Not yet matured","到期 ":"Matured "," 条，命中 ":", hits "," 条 · 命中率 ":" · hit rate ","还没有到期的判断":"No calls have matured yet","一周后跑赢平均":"Beat average after 1 week","跑赢率 ":"Beat rate ","一个月后命中":"Hits after 1 month"," 条，命中率 ":", hit rate ","，跑赢平均 ":", beat average "," 条":" calls","样本":"Sample","独立判断":"Independent calls","逐日记录":"Daily log"," 天有观点 · ":" days with views · "," · Driven 写的回看</small></p>":" · Review written by Driven</small></p>"," 次</span>":" times</span>","</span><span class=\"ok\">对 ":"</span><span class=\"ok\">Right ","我":"Me","<span class=\"m\">没有明确的看涨看跌</span>":"<span class=\"m\">No explicit bullish or bearish call</span>","整组：</b>":" group: </b>","\" fill=\"none\" stroke=\"#121418\" stroke-width=\"1.4\" stroke-linejoin=\"round\"/></svg><div class=\"m\">过去一年的价格</div>":"\" fill=\"none\" stroke=\"#121418\" stroke-width=\"1.4\" stroke-linejoin=\"round\"/></svg><div class=\"m\">Price over the past year</div>","（":" (","）":")","</td><td class=\"m\">趋势度</td><td class=\"num\">":"</td><td class=\"m\">Trend strength</td><td class=\"num\">","离一年高点 ":"From 1-year high ","半年直线度 ":"Half-year straightness ","</div><div class=\"m\">向上 ":"</div><div class=\"m\">Up ","绿涨红跌":"Green up / red down","红涨绿跌":"Red up / green down"};
  var DL = {"股票":"Equities","中国":"China","行业":"US sectors","美股行业":"US sectors","债券":"Bonds","商品":"Commodities","外汇":"FX","估值":"Valuation","期权":"Options","资金":"Flows","盈利":"Earnings","其他":"Other","价格":"Price","利率":"Rates","美国经济":"US economy","风险偏好":"Risk appetite","美":"US","中":"CN","欧":"EU","日":"JP","英":"UK","港":"HK","上证50指数（不含分红）":"SSE 50 index (excl. dividends)","沪深300指数（不含分红）":"CSI 300 index (excl. dividends)","中证500指数（不含分红）":"CSI 500 index (excl. dividends)","中证1000指数（不含分红）":"CSI 1000 index (excl. dividends)","创业板指数（不含分红）":"ChiNext index (excl. dividends)","科创50指数（不含分红）":"STAR 50 index (excl. dividends)","恒生指数（不含分红）":"Hang Seng index (excl. dividends)","恒生中国企业指数（不含分红）":"Hang Seng China Enterprises index (excl. dividends)","恒生科技指数（不含分红）":"Hang Seng Tech index (excl. dividends)","美元兑离岸人民币，取倒数，涨是人民币走强":"USD/offshore CNH, inverted; up means a stronger renminbi","美股":"US stocks","纳指100":"Nasdaq-100","美国小盘":"US small caps","欧洲":"Europe","日本":"Japan","印度":"India","韩国":"South Korea","台股":"Taiwan","新兴市场":"Emerging markets","巴西":"Brazil","上证50":"SSE 50","沪深300":"CSI 300","中证500":"CSI 500","中证1000":"CSI 1000","创业板指":"ChiNext","科创50":"STAR 50","恒生指数":"Hang Seng","恒生国企":"HS China Enterprises","恒生科技":"HS Tech","中概互联":"China internet","科技":"Technology","通信":"Communication","可选消费":"Consumer discretionary","必需消费":"Consumer staples","金融":"Financials","医疗":"Healthcare","工业":"Industrials","能源":"Energy","材料":"Materials","公用事业":"Utilities","地产":"Real estate","美债短端":"Short Treasuries","美债中端":"Intermediate Treasuries","美债长端":"Long Treasuries","通胀保值":"TIPS","投资级债":"Investment-grade credit","高收益债":"High yield","新兴市场债":"EM bonds","黄金":"Gold","白银":"Silver","原油":"Crude oil","天然气":"Natural gas","工业金属":"Industrial metals","农产品":"Agriculture","美元":"US dollar","欧元":"Euro","日元":"Yen","人民币":"Renminbi"};
  var MACEN = {"us10y":["US 10-year Treasury yield","10Y UST",null,"US Treasury yield curve (Driven)","Treasury yield, in %."],"us2y":["US 2-year Treasury yield","2Y UST",null,"US Treasury yield curve (Driven)","Treasury yield, in %."],"us30y":["US 30-year Treasury yield","30Y UST",null,"US Treasury yield curve (Driven)","Treasury yield, in %."],"us2s10s":["US 10-year minus 2-year yield","10Y–2Y",null,"US Treasury yield curve (Driven)","10-year yield minus 2-year yield, in %; negative means inverted."],"ffr":["Effective federal funds rate","Fed funds rate",null,"Federal Reserve (Driven)","Monthly effective federal funds rate; dated the first day of the month."],"cpi":["US CPI, year over year","CPI YoY",null,"US Bureau of Labor Statistics (Driven)","Computed from the CPI index: this month’s index ÷ same month last year − 1; dated the first day of the month."],"unrate":["US unemployment rate","Unemployment",null,"US Bureau of Labor Statistics (Driven)","Monthly; dated the first day of the month."],"nfp":["US nonfarm payroll change","Payrolls","×10k","US Bureau of Labor Statistics (Driven)","Computed as the difference between two consecutive months of total nonfarm employment, converted from thousands to units of 10,000; dated the first day of the month."],"claims":["US initial jobless claims","Jobless claims","×10k","US Department of Labor (Driven)","Weekly; converted to units of 10,000."],"gdp":["US real GDP, QoQ annualized","GDP QoQ",null,"US Bureau of Economic Analysis (Driven)","Computed from the level of real GDP: (this quarter ÷ last quarter)^4 − 1; dated the first day of the quarter."],"vix":["VIX volatility index","VIX",null,"Cboe VIX index (Driven)","Index level."],"dxy":["US dollar index","Dollar index",null,"FX quote DXUSD (Driven)","Dollar index, closing price."],"btc":["Bitcoin","Bitcoin","USD","Crypto daily data BTCUSD (Driven)","Daily close (including weekends)."],"eth":["Ethereum","Ethereum","USD","Crypto daily data ETHUSD (Driven)","Daily close (including weekends)."],"gold":["London spot gold","Gold","USD","FX quote XAUUSD (Driven)","Spot gold, USD per ounce, closing price."]};
  var DEFEN = {"aum":["Fund size","Size","×$100M","ETF basic data (Driven)","Assets under management as published by the fund, in units of $100 million."],"er":["Expense ratio","Expense ratio",null,"ETF basic data (Driven)","Annual expense ratio."],"hc":["Number of holdings","Holdings","securities","ETF basic data (Driven)","Number of securities held by the fund."],"dy":["Dividend yield (trailing 12 months)","Dividend yield",null,"Dividend records ÷ closing price (Driven)","Dividends that went ex over the past 12 months ÷ the latest close; for bond funds this is the distribution rate, not the yield to maturity. Assets without dividends are not shown."],"iv":["Implied volatility (30-day)","Implied vol",null,"US options chain (Driven)","For the expiry closest to 30 days, the average of the implied volatilities of the call and the put struck closest to the spot price, annualized and written as a percentage number; only contracts with a quote and implied volatility from today or the last few days are used."],"pcr":["Put/call open-interest ratio (30-day expiry)","Put/call",null,"US options chain (Driven)","Only the expiry closest to 30 days (not all expiries within 60 days): put open interest ÷ call open interest."],"skew":["Skew (95% put − 105% call)","Skew",null,"US options chain (Driven)","For the expiry closest to 30 days: implied volatility of the put struck at about 95% of spot minus that of the call struck at about 105%, in points."]};
  var STAT = {"债券的收益来源":"Where bond returns come from","高级分析：三种收益口径的趋势度（各自标准化，不能相减）":"Advanced: trend strength under three return definitions (each standardized separately; do not subtract)","全球趋势地图":"Global Trend Map","当前状态":"Current state","今日变化":"What changed today","分屏":"Sections","窗口和颜色":"Window and colors","窗口":"Window","红涨绿跌":"Red up / green down","资产详情":"Asset details","关闭":"Close","更多设置":"More settings","现在的市场":"The market now","股票和中国":"Equities and China","美股行业、债券、商品、外汇":"US sectors, bonds, commodities, FX","发生了什么":"What happened","趋势象限":"Trend quadrant","谁在一路向上，谁在掉头":"Who is rising throughout, who is turning","过去三年":"Past three years","每类资产每月的趋势度":"Monthly trend strength of each asset","整体趋势度":"Overall trend strength","利率和宏观":"Rates and macro","估值":"Valuation","期权和资金":"Options and flows","体检表":"Checkup table","接下来两周":"Next two weeks","Driven 怎么看":"Driven’s view","观点准不准":"How accurate are the views","上周回看":"Last week’s review","最近的观点":"Recent views","规则回测":"Rule backtest","拉长到 20 年":"Stretched to 20 years","怎么算的":"How it is computed","更新记录":"Update log","主要数据":"Key data","债券的三种趋势":"Three trend lenses for bonds"};
  var MONEN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function Tn(s, id) { if (LANG !== 'en') return s; if (id && Object.prototype.hasOwnProperty.call(EN, id)) return EN[id]; if (Object.prototype.hasOwnProperty.call(EN, s)) return EN[s]; return Object.prototype.hasOwnProperty.call(DL, s) ? DL[s] : s; }
  function wShort(w) { return LANG === 'en' ? w.label.replace(/\s*months?$/, 'M') : w.label.replace(/\s/g, ''); }
  function wTiny(w) { if (w.key === "1w") return wShort(w); return LANG === 'en' ? w.label.replace(/\s*months?$/, 'M') : w.label.replace(/\s*个月$/, '月'); }
  function heatDate(i) { var ym = D[i].slice(0, 7); if (LANG === 'en') return MONEN[+ym.slice(5) - 1] + ' ' + ym.slice(0, 4) + (i === N - 1 ? ' (to ' + D[i] + ')' : ' month-end'); return ym.replace('-', ' 年 ') + ' 月' + (i === N - 1 ? '（到 ' + D[i] + '）' : '底'); }
  function trUpdate(u) {
    var m, nm = function (x) { return Object.prototype.hasOwnProperty.call(DL, x) ? DL[x] : x; };
    if ((m = /^(\d{4}-\d{2}-\d{2})：(.{1,6})缺数据，沿用前一个收盘价。$/.exec(u))) return m[1] + ': ' + nm(m[2]) + ' has no new data; the previous close is carried over.';
    if ((m = /^(\d{4}-\d{2}-\d{2})：(.{1,30})没取到，沿用 (\d{4}-\d{2}-\d{2}) 的数。$/.exec(u))) return m[1] + ': ' + nm(m[2]) + ' could not be fetched; the figures from ' + m[3] + ' are carried over.';
    if ((m = /^(\d{4}-\d{2}-\d{2})：(.{1,30})没取到，沿用上一版的数。$/.exec(u))) return m[1] + ': ' + nm(m[2]) + ' could not be fetched; the previous version’s figures are carried over.';
    if ((m = /^(\d{4}-\d{2}-\d{2})：(.{1,30})连续 5 个交易日取不到，已删除。$/.exec(u))) return m[1] + ': ' + nm(m[2]) + ' could not be fetched for 5 trading days in a row and was removed.';
    if ((m = /^(\d{4}-\d{2}-\d{2})：.*没通过自查.*已去掉。$/.exec(u))) return m[1] + ': an item failed its self-check and was removed.';
    return u; }
  function localize() {
    if (LANG !== 'en') return;
    var WL = { '1m': '1 month', '3m': '3 months', '6m': '6 months', '12m': '12 months' };
    S.windows.forEach(function (w) { if (WL[w.key]) w.label = WL[w.key]; });
    S.assets.forEach(function (a) { if (DL[a.name]) a.name = DL[a.name]; if (DL[a.rep]) a.rep = DL[a.rep]; });
    var E = S.ext || null;
    if (E) {
      (E.macro || []).forEach(function (m) { var t = MACEN[m.id]; if (t) { m.name = t[0]; m.short = t[1]; if (t[2] != null) m.unit = t[2]; m.src = t[3]; m.note = t[4]; } });
      ((E.m && E.m.defs) || []).forEach(function (d) { var t = DEFEN[d.id]; if (t) { d.name = t[0]; d.short = t[1]; if (t[2] != null) d.unit = t[2]; d.src = t[3]; d.note = t[4]; } });
      if (E.news) { var nn = (S.i18n && S.i18n.news && S.i18n.news[E.news.date]) || null; if (nn) { E.news.head = nn.head; (E.news.items || []).forEach(function (it, ix) { if (nn.items[ix]) it.text = nn.items[ix]; }); } }
      if (E.cal) { E.cal.src = 'Economic and earnings calendars (Driven); times are Beijing time'; (E.cal.items || []).forEach(function (it) { it.name = trCal(it.name); ['prev', 'cons', 'act'].forEach(function (f) { if (it[f]) it[f] = String(it[f]).replace(/ 千$/, 'K').replace(/ 百万$/, 'M').replace(/ 十亿$/, 'B'); }); }); }
    }
    var I = S.i18n || {};
    (S.views || []).forEach(function (v) { var t = I.views && I.views[v.date + '|' + v.by]; if (t) v.text = t; });
    (S.reviews || []).forEach(function (r) { var t = I.reviews && I.reviews[r.date]; if (t) r.text = t; });
    S.updates = (S.updates || []).map(trUpdate);
    try { document.documentElement.lang = 'en'; document.title = 'Global Trend Map'; } catch (e) { /* ignore */ }
    try {
      var els = document.querySelectorAll('*');
      for (var i = 0; i < els.length; i++) {
        var el = els[i], cn = el.childNodes;
        for (var j = 0; j < cn.length; j++) { var nd = cn[j]; if (nd.nodeType === 3) { var tt = nd.nodeValue.trim(); if (tt && Object.prototype.hasOwnProperty.call(STAT, tt)) nd.nodeValue = nd.nodeValue.replace(tt, STAT[tt]); } }
        ['aria-label', 'data-name', 'title'].forEach(function (at) { var av = el.getAttribute && el.getAttribute(at); if (av && Object.prototype.hasOwnProperty.call(STAT, av)) el.setAttribute(at, STAT[av]); });
      }
    } catch (e) { /* ignore */ }
  }
  var CALREG = { '美国': 'US', '中国': 'China', '欧元区': 'Eurozone', '日本': 'Japan', '英国': 'UK', '香港': 'Hong Kong', '德国': 'Germany', '法国': 'France' };
  var CALEV = { '美联储利率决议': 'Fed interest rate decision', '美联储 FOMC 声明': 'FOMC statement', '美联储经济预测': 'FOMC economic projections', '美联储主席记者会': 'Fed chair press conference', '非农就业': 'Nonfarm payrolls', '失业率': 'Unemployment rate', 'CPI 同比': 'CPI YoY', 'CPI 环比': 'CPI MoM', '核心 CPI 同比': 'Core CPI YoY', '核心 CPI 环比': 'Core CPI MoM', '核心 PCE 同比': 'Core PCE YoY',
    '首次申领失业金': 'Initial jobless claims', '零售销售环比': 'Retail sales MoM', 'ISM 制造业 PMI': 'ISM manufacturing PMI', 'ISM 服务业 PMI': 'ISM services PMI', 'GDP 环比折年率': 'GDP QoQ annualized', '成屋销售': 'Existing home sales', '新屋开工': 'Housing starts', '密歇根消费者信心': 'Michigan consumer sentiment', '谘商会消费者信心': 'Conference Board consumer confidence', 'ADP 就业': 'ADP employment',
    '欧洲央行利率决议': 'ECB interest rate decision', '存款便利利率': 'Deposit facility rate', '欧洲央行记者会': 'ECB press conference', '日本央行利率决议': 'BoJ interest rate decision', '日本短观大型制造业指数': 'Tankan large manufacturers index', '官方制造业 PMI': 'Official manufacturing PMI', '出口同比': 'Exports YoY', '进口同比': 'Imports YoY', '贸易差额': 'Trade balance', '工业增加值同比': 'Industrial production YoY', '社会消费品零售同比': 'Retail sales YoY', '1 年期 LPR': '1-year LPR' };
  var CALRPT = { '一季报': 'Q1', '二季报': 'Q2', '三季报': 'Q3', '四季报': 'Q4', '年报': 'annual', '半年报': 'H1' };
  function trCal(n) {
    var m = /^美国 .*（([A-Z0-9.\-]+)）(.*?)，美东(盘后|盘前)公布$/.exec(n);
    if (m) return 'US ' + m[1] + ' ' + (CALRPT[m[2]] ? CALRPT[m[2]] + ' ' : '') + 'earnings, ' + (m[3] === '盘后' ? 'after US close' : 'before US open');
    m = /^(美国|中国|欧元区|日本|英国|香港|德国|法国)(?: (\d+) 月| (\d+) 季度| (\d+\/\d+) 当周)? (.+)$/.exec(n);
    if (!m) return n;
    var per = m[2] ? ' ' + MONEN[+m[2] - 1] : m[3] ? ' Q' + m[3] : m[4] ? ' wk of ' + m[4] : '';
    return CALREG[m[1]] + per + ' ' + (Object.prototype.hasOwnProperty.call(CALEV, m[5]) ? CALEV[m[5]] : m[5]);
  }
  localize();
  // Display markets are distinct, but historical China calls and group weighting for China equities stay intact.
  const chinaGroups = ['A股','港股','中概'];
  Object.assign(DL,{'A股':'A-shares','港股':'Hong Kong','中概':'China ADRs'});
  S = {...S, assets:S.assets.map(a => {
    if (a.g !== '中国') return a;
    const g = /\.(SS|SZ)$/.test(a.k) ? 'A股' : /^(\^|.*\.HK$)/.test(a.k) ? '港股' : '中概';
    return {...a,g,baseGroup:a.g};
  })};
  function inGroup(a,g){return a.g === g || a.baseGroup === g;}

  function setupLang() {
    var b = $('lang'); if (!b) return;
    b.textContent = LANG === 'en' ? '中文' : 'EN'; b.setAttribute('aria-label', LANG === 'en' ? 'Switch to Chinese' : 'Switch to English');
    b.addEventListener('click', function () {
      var n = LANG === 'en' ? 'zh' : 'en'; try { window.localStorage.setItem('gtm-lang', n); } catch (e) { /* ignore */ }
      try { var u = new URL(window.location.href); u.searchParams.set('lang', n); window.location.href = u.toString(); } catch (e) { window.location.reload(); } });
  }

  var LONGBT = {"asOf":"2026-11-30","src":"Wind","start":"2007-01-04","n0":31,"nAll":48,"fullYear":2020,"lines":{"5":{"d":["2007-01-04","2007-01-11","2007-01-19","2007-01-26","2007-02-02","2007-02-09","2007-02-16","2007-02-26","2007-03-05","2007-03-12","2007-03-19","2007-03-26","2007-04-02","2007-04-10","2007-04-17","2007-04-24","2007-05-01","2007-05-08","2007-05-15","2007-05-22","2007-05-30","2007-06-06","2007-06-13","2007-06-20","2007-06-27","2007-07-05","2007-07-12","2007-07-19","2007-07-26","2007-08-02","2007-08-09","2007-08-16","2007-08-23","2007-08-30","2007-09-07","2007-09-14","2007-09-21","2007-09-28","2007-10-05","2007-10-12","2007-10-19","2007-10-26","2007-11-02","2007-11-09","2007-11-16","2007-11-26","2007-12-03","2007-12-10","2007-12-17","2007-12-24","2008-01-02","2008-01-09","2008-01-16","2008-01-24","2008-01-31","2008-02-07","2008-02-14","2008-02-22","2008-02-29","2008-03-07","2008-03-14","2008-03-24","2008-03-31","2008-04-07","2008-04-14","2008-04-21","2008-04-28","2008-05-05","2008-05-12","2008-05-19","2008-05-27","2008-06-03","2008-06-10","2008-06-17","2008-06-24","2008-07-01","2008-07-09","2008-07-16","2008-07-23","2008-07-30","2008-08-06","2008-08-13","2008-08-20","2008-08-27","2008-09-04","2008-09-11","2008-09-18","2008-09-25","2008-10-02","2008-10-09","2008-10-16","2008-10-23","2008-10-30","2008-11-06","2008-11-13","2008-11-20","2008-11-28","2008-12-05","2008-12-12","2008-12-19","2008-12-29","2009-01-06","2009-01-13","2009-01-21","2009-01-28","2009-02-04","2009-02-11","2009-02-19","2009-02-26","2009-03-05","2009-03-12","2009-03-19","2009-03-26","2009-04-02","2009-04-09","2009-04-17","2009-04-24","2009-05-01","2009-05-08","2009-05-15","2009-05-22","2009-06-01","2009-06-08","2009-06-15","2009-06-22","2009-06-29","2009-07-07","2009-07-14","2009-07-21","2009-07-28","2009-08-04","2009-08-11","2009-08-18","2009-08-25","2009-09-01","2009-09-09","2009-09-16","2009-09-23","2009-09-30","2009-10-07","2009-10-14","2009-10-21","2009-10-28","2009-11-04","2009-11-11","2009-11-18","2009-11-25","2009-12-03","2009-12-10","2009-12-17","2009-12-24","2010-01-04","2010-01-11","2010-01-19","2010-01-26","2010-02-02","2010-02-09","2010-02-17","2010-02-24","2010-03-03","2010-03-10","2010-03-17","2010-03-24","2010-03-31","2010-04-08","2010-04-15","2010-04-22","2010-04-29","2010-05-06","2010-05-13","2010-05-20","2010-05-27","2010-06-04","2010-06-11","2010-06-18","2010-06-25","2010-07-02","2010-07-12","2010-07-19","2010-07-26","2010-08-02","2010-08-09","2010-08-16","2010-08-23","2010-08-30","2010-09-07","2010-09-14","2010-09-21","2010-09-28","2010-10-05","2010-10-12","2010-10-19","2010-10-26","2010-11-02","2010-11-09","2010-11-16","2010-11-23","2010-12-01","2010-12-08","2010-12-15","2010-12-22","2010-12-30","2011-01-06","2011-01-13","2011-01-21","2011-01-28","2011-02-04","2011-02-11","2011-02-18","2011-02-28","2011-03-07","2011-03-14","2011-03-21","2011-03-28","2011-04-04","2011-04-11","2011-04-18","2011-04-26","2011-05-03","2011-05-10","2011-05-17","2011-05-24","2011-06-01","2011-06-08","2011-06-15","2011-06-22","2011-06-29","2011-07-07","2011-07-14","2011-07-21","2011-07-28","2011-08-04","2011-08-11","2011-08-18","2011-08-25","2011-09-01","2011-09-09","2011-09-16","2011-09-23","2011-09-30","2011-10-07","2011-10-14","2011-10-21","2011-10-28","2011-11-04","2011-11-11","2011-11-18","2011-11-28","2011-12-05","2011-12-12","2011-12-19","2011-12-27","2012-01-04","2012-01-11","2012-01-19","2012-01-26","2012-02-02","2012-02-09","2012-02-16","2012-02-24","2012-03-02","2012-03-09","2012-03-16","2012-03-23","2012-03-30","2012-04-09","2012-04-16","2012-04-23","2012-04-30","2012-05-07","2012-05-14","2012-05-21","2012-05-29","2012-06-05","2012-06-12","2012-06-19","2012-06-26","2012-07-03","2012-07-11","2012-07-18","2012-07-25","2012-08-01","2012-08-08","2012-08-15","2012-08-22","2012-08-29","2012-09-06","2012-09-13","2012-09-20","2012-09-27","2012-10-04","2012-10-11","2012-10-18","2012-10-25","2012-11-05","2012-11-12","2012-11-19","2012-11-27","2012-12-04","2012-12-11","2012-12-18","2012-12-26","2013-01-03","2013-01-10","2013-01-17","2013-01-25","2013-02-01","2013-02-08","2013-02-15","2013-02-25","2013-03-04","2013-03-11","2013-03-18","2013-03-25","2013-04-02","2013-04-09","2013-04-16","2013-04-23","2013-04-30","2013-05-07","2013-05-14","2013-05-21","2013-05-29","2013-06-05","2013-06-12","2013-06-19","2013-06-26","2013-07-03","2013-07-11","2013-07-18","2013-07-25","2013-08-01","2013-08-08","2013-08-15","2013-08-22","2013-08-29","2013-09-06","2013-09-13","2013-09-20","2013-09-27","2013-10-04","2013-10-11","2013-10-18","2013-10-25","2013-11-01","2013-11-08","2013-11-15","2013-11-22","2013-12-02","2013-12-09","2013-12-16","2013-12-23","2013-12-31","2014-01-08","2014-01-15","2014-01-23","2014-01-30","2014-02-06","2014-02-13","2014-02-21","2014-02-28","2014-03-07","2014-03-14","2014-03-21","2014-03-28","2014-04-04","2014-04-11","2014-04-21","2014-04-28","2014-05-05","2014-05-12","2014-05-19","2014-05-27","2014-06-03","2014-06-10","2014-06-17","2014-06-24","2014-07-01","2014-07-09","2014-07-16","2014-07-23","2014-07-30","2014-08-06","2014-08-13","2014-08-20","2014-08-27","2014-09-04","2014-09-11","2014-09-18","2014-09-25","2014-10-02","2014-10-09","2014-10-16","2014-10-23","2014-10-30","2014-11-06","2014-11-13","2014-11-20","2014-11-28","2014-12-05","2014-12-12","2014-12-19","2014-12-29","2015-01-06","2015-01-13","2015-01-21","2015-01-28","2015-02-04","2015-02-11","2015-02-19","2015-02-26","2015-03-05","2015-03-12","2015-03-19","2015-03-26","2015-04-02","2015-04-10","2015-04-17","2015-04-24","2015-05-01","2015-05-08","2015-05-15","2015-05-22","2015-06-01","2015-06-08","2015-06-15","2015-06-22","2015-06-29","2015-07-07","2015-07-14","2015-07-21","2015-07-28","2015-08-04","2015-08-11","2015-08-18","2015-08-25","2015-09-01","2015-09-09","2015-09-16","2015-09-23","2015-09-30","2015-10-07","2015-10-14","2015-10-21","2015-10-28","2015-11-04","2015-11-11","2015-11-18","2015-11-25","2015-12-03","2015-12-10","2015-12-17","2015-12-24","2016-01-04","2016-01-11","2016-01-19","2016-01-26","2016-02-02","2016-02-09","2016-02-17","2016-02-24","2016-03-02","2016-03-09","2016-03-16","2016-03-23","2016-03-31","2016-04-07","2016-04-14","2016-04-21","2016-04-28","2016-05-05","2016-05-12","2016-05-19","2016-05-26","2016-06-03","2016-06-10","2016-06-17","2016-06-24","2016-07-01","2016-07-11","2016-07-18","2016-07-25","2016-08-01","2016-08-08","2016-08-15","2016-08-22","2016-08-29","2016-09-06","2016-09-13","2016-09-20","2016-09-27","2016-10-04","2016-10-11","2016-10-18","2016-10-25","2016-11-01","2016-11-08","2016-11-15","2016-11-22","2016-11-30","2016-12-07","2016-12-14","2016-12-21","2016-12-29","2017-01-06","2017-01-13","2017-01-23","2017-01-30","2017-02-06","2017-02-13","2017-02-21","2017-02-28","2017-03-07","2017-03-14","2017-03-21","2017-03-28","2017-04-04","2017-04-11","2017-04-19","2017-04-26","2017-05-03","2017-05-10","2017-05-17","2017-05-24","2017-06-01","2017-06-08","2017-06-15","2017-06-22","2017-06-29","2017-07-07","2017-07-14","2017-07-21","2017-07-28","2017-08-04","2017-08-11","2017-08-18","2017-08-25","2017-09-01","2017-09-11","2017-09-18","2017-09-25","2017-10-02","2017-10-09","2017-10-16","2017-10-23","2017-10-30","2017-11-06","2017-11-13","2017-11-20","2017-11-28","2017-12-05","2017-12-12","2017-12-19","2017-12-27","2018-01-04","2018-01-11","2018-01-19","2018-01-26","2018-02-02","2018-02-09","2018-02-16","2018-02-26","2018-03-05","2018-03-12","2018-03-19","2018-03-26","2018-04-03","2018-04-10","2018-04-17","2018-04-24","2018-05-01","2018-05-08","2018-05-15","2018-05-22","2018-05-30","2018-06-06","2018-06-13","2018-06-20","2018-06-27","2018-07-05","2018-07-12","2018-07-19","2018-07-26","2018-08-02","2018-08-09","2018-08-16","2018-08-23","2018-08-30","2018-09-07","2018-09-14","2018-09-21","2018-09-28","2018-10-05","2018-10-12","2018-10-19","2018-10-26","2018-11-02","2018-11-09","2018-11-16","2018-11-26","2018-12-03","2018-12-11","2018-12-18","2018-12-26","2019-01-03","2019-01-10","2019-01-17","2019-01-25","2019-02-01","2019-02-08","2019-02-15","2019-02-25","2019-03-04","2019-03-11","2019-03-18","2019-03-25","2019-04-01","2019-04-08","2019-04-15","2019-04-23","2019-04-30","2019-05-07","2019-05-14","2019-05-21","2019-05-29","2019-06-05","2019-06-12","2019-06-19","2019-06-26","2019-07-03","2019-07-11","2019-07-18","2019-07-25","2019-08-01","2019-08-08","2019-08-15","2019-08-22","2019-08-29","2019-09-06","2019-09-13","2019-09-20","2019-09-27","2019-10-04","2019-10-11","2019-10-18","2019-10-25","2019-11-01","2019-11-08","2019-11-15","2019-11-22","2019-12-02","2019-12-09","2019-12-16","2019-12-23","2019-12-31","2020-01-08","2020-01-15","2020-01-23","2020-01-30","2020-02-06","2020-02-13","2020-02-21","2020-02-28","2020-03-06","2020-03-13","2020-03-20","2020-03-27","2020-04-03","2020-04-13","2020-04-20","2020-04-27","2020-05-04","2020-05-11","2020-05-18","2020-05-26","2020-06-02","2020-06-09","2020-06-16","2020-06-23","2020-06-30","2020-07-08","2020-07-15","2020-07-22","2020-07-29","2020-08-05","2020-08-12","2020-08-19","2020-08-26","2020-09-02","2020-09-10","2020-09-17","2020-09-24","2020-10-01","2020-10-08","2020-10-15","2020-10-22","2020-10-29","2020-11-05","2020-11-12","2020-11-19","2020-11-27","2020-12-04","2020-12-11","2020-12-18","2020-12-28","2021-01-05","2021-01-12","2021-01-20","2021-01-27","2021-02-03","2021-02-10","2021-02-18","2021-02-25","2021-03-04","2021-03-11","2021-03-18","2021-03-25","2021-04-01","2021-04-09","2021-04-16","2021-04-23","2021-04-30","2021-05-07","2021-05-14","2021-05-21","2021-05-28","2021-06-07","2021-06-14","2021-06-21","2021-06-28","2021-07-06","2021-07-13","2021-07-20","2021-07-27","2021-08-03","2021-08-10","2021-08-17","2021-08-24","2021-08-31","2021-09-08","2021-09-15","2021-09-22","2021-09-29","2021-10-06","2021-10-13","2021-10-20","2021-10-27","2021-11-03","2021-11-10","2021-11-17","2021-11-24","2021-12-02","2021-12-09","2021-12-16","2021-12-23","2021-12-31","2022-01-07","2022-01-14","2022-01-24","2022-01-31","2022-02-07","2022-02-14","2022-02-22","2022-03-01","2022-03-08","2022-03-15","2022-03-22","2022-03-29","2022-04-05","2022-04-12","2022-04-20","2022-04-27","2022-05-04","2022-05-11","2022-05-18","2022-05-25","2022-06-02","2022-06-09","2022-06-16","2022-06-24","2022-07-01","2022-07-11","2022-07-18","2022-07-25","2022-08-01","2022-08-08","2022-08-15","2022-08-22","2022-08-29","2022-09-06","2022-09-13","2022-09-20","2022-09-27","2022-10-04","2022-10-11","2022-10-18","2022-10-25","2022-11-01","2022-11-08","2022-11-15","2022-11-22","2022-11-30","2022-12-07","2022-12-14","2022-12-21","2022-12-29","2023-01-06","2023-01-13","2023-01-23","2023-01-30","2023-02-06","2023-02-13","2023-02-21","2023-02-28","2023-03-07","2023-03-14","2023-03-21","2023-03-28","2023-04-04","2023-04-12","2023-04-19","2023-04-26","2023-05-03","2023-05-10","2023-05-17","2023-05-24","2023-06-01","2023-06-08","2023-06-15","2023-06-23","2023-06-30","2023-07-10","2023-07-17","2023-07-24","2023-07-31","2023-08-07","2023-08-14","2023-08-21","2023-08-28","2023-09-05","2023-09-12","2023-09-19","2023-09-26","2023-10-03","2023-10-10","2023-10-17","2023-10-24","2023-10-31","2023-11-07","2023-11-14","2023-11-21","2023-11-29","2023-12-06","2023-12-13","2023-12-20","2023-12-28","2024-01-05","2024-01-12","2024-01-22","2024-01-29","2024-02-05","2024-02-12","2024-02-20","2024-02-27","2024-03-05","2024-03-12","2024-03-19","2024-03-26","2024-04-03","2024-04-10","2024-04-17","2024-04-24","2024-05-01","2024-05-08","2024-05-15","2024-05-22","2024-05-30","2024-06-06","2024-06-13","2024-06-21","2024-06-28","2024-07-08","2024-07-15","2024-07-22","2024-07-29","2024-08-05","2024-08-12","2024-08-19","2024-08-26","2024-09-03","2024-09-10","2024-09-17","2024-09-24","2024-10-01","2024-10-08","2024-10-15","2024-10-22","2024-10-29","2024-11-05","2024-11-12","2024-11-19","2024-11-26","2024-12-04","2024-12-11","2024-12-18","2024-12-26","2025-01-03","2025-01-13","2025-01-21","2025-01-28","2025-02-04","2025-02-11","2025-02-19","2025-02-26","2025-03-05","2025-03-12","2025-03-19","2025-03-26","2025-04-02","2025-04-09","2025-04-16","2025-04-24","2025-05-01","2025-05-08","2025-05-15","2025-05-22","2025-05-30","2025-06-06","2025-06-13","2025-06-23","2025-06-30","2025-07-08","2025-07-15","2025-07-22","2025-07-29","2025-08-05","2025-08-12","2025-08-19","2025-08-26","2025-09-03","2025-09-10","2025-09-17","2025-09-24","2025-10-01","2025-10-08","2025-10-15","2025-10-22","2025-10-29","2025-11-05","2025-11-12","2025-11-19","2025-11-26","2025-12-04","2025-12-11","2025-12-18","2025-12-26","2026-01-05","2026-01-12","2026-01-20","2026-01-27","2026-02-03","2026-02-10","2026-02-18","2026-02-25","2026-03-04","2026-03-11","2026-03-18","2026-03-25","2026-04-01","2026-04-09","2026-04-16","2026-04-23","2026-04-30","2026-05-07","2026-05-14","2026-05-21","2026-05-29","2026-06-05","2026-06-12","2026-06-22","2026-06-29","2026-07-07","2026-07-14","2026-07-21","2026-07-28","2026-08-04","2026-08-11","2026-08-18","2026-08-25","2026-09-01","2026-09-09","2026-09-16","2026-09-23","2026-09-30","2026-10-07","2026-10-14","2026-10-21","2026-10-28","2026-11-04","2026-11-11","2026-11-18","2026-11-25"],"hold":[1.0,0.99942,1.00795,1.00704,1.01238,1.0151,1.03,1.03466,1.0058,1.02274,1.0231,1.03636,1.03551,1.04594,1.05702,1.06413,1.06397,1.07311,1.06987,1.07566,1.0757,1.06959,1.06788,1.07481,1.0723,1.07674,1.09005,1.09504,1.08515,1.08387,1.08143,1.06135,1.08656,1.09303,1.10119,1.10938,1.12507,1.13582,1.14563,1.14934,1.14168,1.15527,1.15565,1.1404,1.1386,1.13497,1.15149,1.16143,1.12953,1.15426,1.15577,1.15202,1.13597,1.12523,1.13599,1.12361,1.13247,1.14245,1.15118,1.13995,1.1379,1.13685,1.13783,1.15555,1.14352,1.15144,1.15862,1.16465,1.16554,1.17574,1.15821,1.15611,1.14032,1.1362,1.12492,1.12244,1.11842,1.11195,1.1152,1.11772,1.10768,1.09852,1.09692,1.09678,1.07387,1.06408,1.04254,1.05898,1.01666,0.94262,0.93436,0.9213,0.93146,0.91945,0.92721,0.88744,0.93645,0.93272,0.94898,0.96745,0.96205,0.98449,0.96084,0.94888,0.95946,0.95032,0.96086,0.93671,0.91993,0.90459,0.92416,0.95475,0.97117,0.97455,0.97747,0.98631,0.98393,0.99075,1.01684,1.00682,1.01074,1.03493,1.024,1.02316,1.01537,1.03269,1.01846,1.02794,1.05239,1.06233,1.07556,1.06785,1.05713,1.06932,1.05724,1.0784,1.09817,1.09159,1.09156,1.09473,1.10787,1.11228,1.09347,1.10254,1.12056,1.12994,1.1347,1.13181,1.1252,1.12158,1.12685,1.13479,1.14113,1.14359,1.1154,1.11565,1.10181,1.11357,1.11437,1.12897,1.1327,1.14152,1.13258,1.13858,1.1467,1.15757,1.15193,1.14869,1.11859,1.13239,1.09858,1.11333,1.10028,1.11231,1.12508,1.12055,1.09829,1.11914,1.11986,1.13974,1.15127,1.15597,1.14524,1.14237,1.13988,1.15573,1.16727,1.17132,1.18052,1.18972,1.19999,1.19934,1.20859,1.21491,1.2233,1.19339,1.19767,1.20511,1.20764,1.20664,1.2183,1.21872,1.22301,1.23039,1.22135,1.22033,1.22766,1.22697,1.23885,1.24169,1.24157,1.23559,1.23844,1.24262,1.25502,1.25251,1.25349,1.26871,1.27127,1.26776,1.25674,1.25165,1.25994,1.25169,1.24208,1.24414,1.25249,1.27146,1.26373,1.27296,1.26439,1.23581,1.22078,1.21887,1.21968,1.24031,1.22235,1.23217,1.19537,1.18499,1.19223,1.21888,1.21448,1.2458,1.24272,1.23993,1.22139,1.21152,1.22885,1.21665,1.2051,1.21618,1.21989,1.22735,1.23182,1.24106,1.24554,1.25069,1.25432,1.2623,1.26256,1.25902,1.25735,1.2522,1.24833,1.24603,1.24881,1.2477,1.25651,1.25344,1.24135,1.23635,1.23779,1.22893,1.23509,1.24676,1.23472,1.25285,1.24568,1.25205,1.24588,1.2534,1.25891,1.25483,1.26012,1.25715,1.26129,1.27475,1.27017,1.2699,1.27419,1.27037,1.27458,1.26375,1.26509,1.25947,1.25913,1.26085,1.26345,1.27167,1.27413,1.27373,1.28191,1.28502,1.28701,1.28862,1.29173,1.29285,1.29119,1.28505,1.28924,1.29377,1.29058,1.29254,1.29304,1.29548,1.2923,1.29471,1.30331,1.30715,1.30537,1.31119,1.30073,1.29159,1.28447,1.28326,1.26651,1.27235,1.28745,1.29048,1.29195,1.29092,1.29263,1.28947,1.28385,1.28521,1.29034,1.29811,1.30706,1.30504,1.30681,1.31153,1.32069,1.32119,1.31653,1.31127,1.31928,1.32087,1.31812,1.32237,1.31673,1.32057,1.32566,1.32009,1.32517,1.32475,1.3188,1.31776,1.33053,1.33515,1.33832,1.33927,1.33086,1.33048,1.33457,1.33858,1.33854,1.34336,1.33889,1.34372,1.34646,1.34717,1.35264,1.35342,1.36066,1.35943,1.36413,1.3705,1.36948,1.36855,1.37325,1.37205,1.36546,1.37221,1.37861,1.38233,1.38246,1.37519,1.37161,1.3642,1.35886,1.36095,1.35178,1.36191,1.37056,1.36955,1.37099,1.37282,1.38051,1.38043,1.36626,1.37706,1.37785,1.36715,1.37559,1.38596,1.38449,1.38803,1.38236,1.39132,1.39572,1.39171,1.3818,1.39612,1.39803,1.41173,1.42483,1.42749,1.43754,1.43186,1.43172,1.43891,1.44149,1.43573,1.42669,1.42586,1.42876,1.40765,1.40061,1.40945,1.40867,1.39349,1.3939,1.38991,1.38112,1.32846,1.33955,1.34801,1.35644,1.34212,1.34086,1.36833,1.3743,1.37624,1.3835,1.38407,1.37182,1.37028,1.37572,1.36513,1.35744,1.35249,1.36446,1.3468,1.32308,1.3141,1.31634,1.31992,1.31725,1.33244,1.33762,1.34866,1.35518,1.36708,1.37254,1.38145,1.37579,1.39155,1.39371,1.39478,1.38761,1.38666,1.37463,1.38681,1.40231,1.40542,1.40109,1.39684,1.42357,1.42909,1.43347,1.4307,1.43476,1.43892,1.44872,1.44653,1.44454,1.4534,1.42905,1.44319,1.45261,1.44628,1.44267,1.44595,1.44816,1.43765,1.44033,1.42463,1.42878,1.42732,1.43627,1.42486,1.42509,1.42742,1.44028,1.44571,1.44773,1.44762,1.45534,1.46393,1.47069,1.47035,1.46503,1.46128,1.47266,1.47733,1.47827,1.47935,1.47417,1.48362,1.48297,1.48151,1.48665,1.49144,1.49915,1.50442,1.49843,1.49924,1.49908,1.49553,1.51252,1.51971,1.52219,1.52321,1.5163,1.5194,1.5296,1.54047,1.54565,1.54726,1.53909,1.54139,1.54916,1.5594,1.55529,1.55684,1.56544,1.56408,1.56462,1.57275,1.56284,1.56359,1.56937,1.57492,1.59455,1.60126,1.61012,1.62901,1.59504,1.55188,1.58114,1.59231,1.57761,1.59397,1.58152,1.57335,1.57129,1.58003,1.58157,1.56804,1.56787,1.57038,1.57216,1.57569,1.57424,1.58059,1.57737,1.5638,1.55071,1.55186,1.56158,1.55718,1.56584,1.55679,1.56305,1.54961,1.55668,1.56205,1.55003,1.55221,1.56266,1.56063,1.54661,1.52811,1.52474,1.51389,1.52791,1.52735,1.53432,1.52103,1.54327,1.52424,1.51547,1.50295,1.50754,1.53352,1.53947,1.54899,1.55945,1.55805,1.5693,1.58648,1.5821,1.58556,1.59812,1.59824,1.60867,1.61505,1.61301,1.61407,1.61384,1.599,1.59105,1.59194,1.58642,1.5981,1.60826,1.62344,1.62528,1.64146,1.63265,1.63765,1.63643,1.63042,1.62893,1.62226,1.63144,1.63857,1.65198,1.65084,1.6551,1.64537,1.6493,1.6502,1.65509,1.66261,1.67365,1.66958,1.66929,1.66781,1.66451,1.67337,1.69207,1.69676,1.70455,1.70883,1.72148,1.71825,1.70493,1.71495,1.72225,1.72387,1.66351,1.68345,1.58771,1.4948,1.55917,1.54444,1.59989,1.60856,1.61001,1.60802,1.62322,1.63137,1.63685,1.66092,1.68096,1.67075,1.68295,1.67935,1.72215,1.73036,1.7406,1.74942,1.76849,1.7608,1.76593,1.7736,1.7885,1.75383,1.76859,1.74119,1.75473,1.76901,1.77849,1.77747,1.75931,1.79459,1.79593,1.80887,1.8205,1.82873,1.8254,1.83729,1.83513,1.85986,1.86647,1.87851,1.86554,1.87252,1.89275,1.89098,1.86877,1.85071,1.86426,1.85515,1.84813,1.86077,1.86556,1.87577,1.88247,1.88154,1.89163,1.88301,1.88452,1.89659,1.90215,1.90393,1.89345,1.90348,1.90099,1.90364,1.90163,1.89667,1.90898,1.9042,1.89914,1.90642,1.91278,1.91616,1.91556,1.90151,1.88955,1.88964,1.89541,1.90988,1.90901,1.91227,1.91399,1.91875,1.91134,1.89828,1.9077,1.90968,1.91109,1.91771,1.89925,1.9022,1.88267,1.87874,1.87485,1.86112,1.8592,1.86563,1.83404,1.808,1.85468,1.86301,1.85544,1.83396,1.82934,1.78114,1.79797,1.74692,1.75236,1.77348,1.80138,1.77696,1.72513,1.75117,1.74348,1.72802,1.72357,1.74662,1.77622,1.77531,1.79532,1.76379,1.75209,1.71646,1.72224,1.69686,1.64005,1.67586,1.63143,1.6488,1.64666,1.65919,1.67896,1.72884,1.71705,1.74622,1.7414,1.75172,1.72914,1.72564,1.75182,1.78158,1.78722,1.78489,1.77581,1.77807,1.74986,1.73981,1.73996,1.73591,1.74503,1.75254,1.78476,1.78788,1.78691,1.76451,1.77167,1.77555,1.76744,1.74758,1.75605,1.77377,1.80018,1.7727,1.78346,1.77588,1.8062,1.80695,1.82637,1.80626,1.78237,1.75428,1.76892,1.77875,1.77623,1.77158,1.73879,1.7195,1.74229,1.74057,1.71584,1.71517,1.75425,1.77202,1.78194,1.7851,1.77934,1.80372,1.80122,1.82936,1.80237,1.80774,1.78145,1.8021,1.78057,1.81194,1.81496,1.83341,1.84246,1.86462,1.85976,1.86239,1.87199,1.86221,1.84024,1.85446,1.85333,1.88136,1.90579,1.90438,1.88482,1.90099,1.89612,1.89583,1.8874,1.89907,1.9186,1.91171,1.89773,1.87776,1.90018,1.93433,1.94104,1.92699,1.922,1.94651,1.97958,2.0258,2.02355,2.00969,2.01187,2.00593,2.01221,2.00677,2.00116,2.01112,2.02247,2.02457,1.97834,1.99254,1.97911,1.96544,2.0117,2.01162,2.02067,2.03224,2.052,2.05188,2.04556,2.02721,2.05292,2.03939,2.04149,1.98425,1.98774,2.01831,2.02312,2.03399,2.05458,2.04663,2.05397,2.06859,2.07368,2.07934,2.1017,2.09939,2.09634,2.11964,2.12211,2.11668,2.13003,2.13496,2.15419,2.15716,2.17635,2.19601,2.19436,2.20875,2.21218,2.21048,2.21559,2.2255,2.21039,2.22928,2.20201,2.22239,2.22729,2.2321,2.22446,2.25061,2.26502,2.28428,2.27463,2.31254,2.30027,2.31836,2.31956,2.33599,2.31019,2.30449,2.28426,2.27095,2.2743,2.30597,2.33075,2.33174,2.34328,2.35798,2.36464,2.34907,2.36349,2.33907,2.35377,2.36254,2.35864,2.35498,2.35617,2.35336,2.34411,2.36603,2.36982,2.37104,2.37865,2.36695,2.36756,2.34425,2.34595,2.32075,2.3301,2.32811,2.332,2.32722,2.33917,2.33513,2.29579,2.28712],"dir":[1.0,1.00164,1.0099,1.0094,1.01373,1.0167,1.03272,1.03673,1.00825,1.01429,1.01582,1.02344,1.02521,1.03458,1.04672,1.05406,1.05443,1.06268,1.06042,1.06574,1.06607,1.05781,1.06476,1.06894,1.06497,1.07065,1.0885,1.09243,1.08104,1.08041,1.07868,1.06536,1.06042,1.06851,1.07631,1.0785,1.09177,1.10256,1.10908,1.11329,1.10805,1.11397,1.11698,1.11168,1.10624,1.11887,1.11224,1.10633,1.08268,1.08347,1.08937,1.09873,1.10566,1.10473,1.10323,1.10516,1.10212,1.11003,1.13126,1.14101,1.14948,1.11477,1.12132,1.1027,1.11187,1.10537,1.08595,1.07619,1.0804,1.08898,1.08165,1.07503,1.09716,1.14292,1.15563,1.18795,1.1806,1.1841,1.15164,1.14512,1.15326,1.17472,1.17989,1.18303,1.20586,1.22964,1.24092,1.20387,1.27906,1.38268,1.3863,1.42547,1.40012,1.4266,1.41133,1.50665,1.41993,1.43661,1.41244,1.41095,1.41796,1.34939,1.39068,1.40464,1.37667,1.38629,1.38274,1.42296,1.43458,1.5046,1.4283,1.34775,1.28791,1.28927,1.28102,1.30032,1.29776,1.28541,1.2846,1.27697,1.31494,1.33519,1.32274,1.31327,1.31869,1.32068,1.38012,1.39187,1.39395,1.44756,1.45637,1.43045,1.35653,1.38545,1.40036,1.41034,1.41802,1.40356,1.3959,1.40264,1.4263,1.42559,1.39498,1.42643,1.44788,1.46927,1.47682,1.47397,1.45672,1.44296,1.45663,1.46718,1.47289,1.47117,1.41264,1.41262,1.39238,1.38713,1.39449,1.41635,1.43205,1.452,1.44372,1.45071,1.46815,1.48493,1.47703,1.47579,1.41685,1.42061,1.39399,1.36545,1.38365,1.36398,1.36035,1.35796,1.35734,1.33534,1.33726,1.33259,1.33478,1.34053,1.33499,1.3369,1.33961,1.34193,1.34315,1.34593,1.35661,1.36628,1.37683,1.37421,1.38349,1.3906,1.39749,1.35208,1.36025,1.37497,1.38837,1.39613,1.41159,1.41209,1.41353,1.41951,1.40747,1.40364,1.4349,1.44067,1.44574,1.4412,1.43866,1.42163,1.42242,1.41847,1.44078,1.44304,1.43187,1.45074,1.45669,1.45279,1.44473,1.44003,1.44644,1.44417,1.43728,1.44361,1.43757,1.44375,1.43493,1.44522,1.43564,1.42896,1.44605,1.46488,1.45505,1.43424,1.45168,1.44719,1.45459,1.46426,1.45298,1.3949,1.42357,1.39711,1.39306,1.39383,1.39333,1.40132,1.38487,1.40059,1.41823,1.41233,1.4139,1.41041,1.41531,1.41551,1.41869,1.41562,1.41445,1.41139,1.41425,1.41844,1.41725,1.41417,1.43044,1.42001,1.41783,1.41926,1.41984,1.42041,1.42238,1.42013,1.42603,1.44296,1.43651,1.41946,1.41645,1.40323,1.41402,1.42107,1.42284,1.42251,1.41484,1.41395,1.41593,1.42591,1.43127,1.43487,1.43568,1.43369,1.43738,1.42968,1.43188,1.41448,1.41672,1.40709,1.41394,1.41736,1.42769,1.42498,1.43071,1.42412,1.44443,1.45294,1.45691,1.46516,1.47711,1.47508,1.47964,1.45085,1.45889,1.46388,1.45577,1.45576,1.45813,1.45985,1.46422,1.46808,1.46587,1.46827,1.47175,1.48438,1.47403,1.45709,1.46494,1.47658,1.4921,1.49066,1.49124,1.4973,1.49536,1.5002,1.49399,1.48704,1.49725,1.48719,1.49231,1.4957,1.49558,1.49152,1.49385,1.49763,1.50782,1.50725,1.50218,1.50438,1.50952,1.51184,1.51234,1.51358,1.50797,1.52143,1.53238,1.52312,1.52783,1.52162,1.51416,1.51205,1.5139,1.51818,1.52291,1.52646,1.5207,1.52059,1.51149,1.51521,1.50373,1.51016,1.50981,1.51358,1.51341,1.51279,1.51398,1.51476,1.52237,1.51986,1.52619,1.53558,1.53377,1.53317,1.53878,1.53514,1.51891,1.52686,1.53358,1.5384,1.54115,1.53379,1.53397,1.52637,1.53063,1.5356,1.53367,1.5224,1.52582,1.53752,1.53706,1.5356,1.57006,1.57615,1.57577,1.57672,1.58757,1.5916,1.58595,1.59067,1.59997,1.59361,1.58981,1.59869,1.60813,1.61096,1.62325,1.6318,1.62144,1.63267,1.64753,1.64531,1.65837,1.6484,1.6422,1.649,1.66895,1.68714,1.68099,1.68162,1.65335,1.59991,1.58536,1.57694,1.58454,1.58883,1.59632,1.60021,1.60585,1.63679,1.61702,1.59346,1.57736,1.61685,1.61827,1.57656,1.57754,1.5794,1.58192,1.58318,1.59722,1.60456,1.60585,1.60099,1.62945,1.65495,1.62843,1.62909,1.67226,1.69705,1.68927,1.6907,1.70537,1.68085,1.68672,1.67218,1.66951,1.67478,1.67732,1.68871,1.69181,1.68178,1.67694,1.68421,1.68327,1.68363,1.67378,1.66302,1.66749,1.67405,1.67584,1.67821,1.69272,1.69776,1.69391,1.69057,1.69708,1.69581,1.70925,1.70597,1.70426,1.72033,1.69125,1.70057,1.71415,1.70546,1.70184,1.70466,1.70804,1.68765,1.6936,1.6704,1.6805,1.68728,1.68404,1.69496,1.69509,1.68742,1.67731,1.67888,1.67608,1.68515,1.68767,1.71199,1.72476,1.71878,1.71217,1.71413,1.71425,1.72369,1.72242,1.71417,1.71146,1.72449,1.72161,1.73665,1.71853,1.73636,1.75036,1.75038,1.74225,1.75442,1.74375,1.74017,1.76562,1.77802,1.77782,1.78335,1.7715,1.77367,1.78687,1.79533,1.79903,1.79987,1.78519,1.79464,1.80651,1.81989,1.81581,1.82224,1.83453,1.83047,1.83321,1.85007,1.84083,1.84511,1.85371,1.86201,1.88955,1.90289,1.92802,1.94795,1.91472,1.86869,1.86414,1.86733,1.851,1.8541,1.84034,1.8276,1.80159,1.80593,1.80535,1.78814,1.78807,1.78891,1.79617,1.79789,1.77927,1.78181,1.78361,1.79753,1.79541,1.80254,1.79478,1.80381,1.78848,1.80389,1.80151,1.81752,1.81389,1.81395,1.81608,1.82095,1.80167,1.79999,1.80262,1.79771,1.80765,1.81972,1.79682,1.80363,1.79699,1.80225,1.78556,1.78918,1.80287,1.81969,1.83639,1.78678,1.77828,1.77429,1.78371,1.78544,1.78219,1.78315,1.78044,1.79051,1.79395,1.79805,1.80428,1.80697,1.80557,1.81046,1.81095,1.79934,1.80176,1.80418,1.81143,1.81855,1.81754,1.8272,1.82283,1.84325,1.83204,1.83823,1.83328,1.83909,1.85799,1.87078,1.86294,1.87368,1.86744,1.84749,1.85637,1.85515,1.86379,1.84514,1.8442,1.84328,1.85018,1.841,1.83896,1.83854,1.83629,1.84548,1.85771,1.86226,1.86917,1.87407,1.88933,1.8901,1.88378,1.89128,1.90083,1.90428,1.85213,1.87293,1.87181,1.9976,1.90726,1.93279,1.85649,1.85654,1.86231,1.85565,1.84606,1.84541,1.83723,1.83786,1.83942,1.84421,1.85759,1.85402,1.89667,1.90214,1.91526,1.92254,1.94176,1.92591,1.93276,1.94094,1.95882,1.92037,1.9325,1.90108,1.91088,1.91483,1.92041,1.91992,1.90179,1.92083,1.91092,1.92761,1.94331,1.95591,1.95041,1.96332,1.96488,1.98746,1.99434,2.00519,1.98911,1.99825,2.02517,2.02765,2.00702,1.97456,1.99674,1.98684,1.9701,2.00045,2.01484,2.03235,2.03446,2.0383,2.06009,2.04417,2.03988,2.05823,2.06605,2.06593,2.04612,2.05346,2.05134,2.05908,2.05219,2.06352,2.05964,2.05358,2.0567,2.05582,2.06324,2.06152,2.07134,2.05314,2.03156,2.03109,2.0316,2.0326,2.03205,2.03918,2.04,2.04579,2.04886,2.03316,2.03333,2.03962,2.04612,2.05188,2.04555,2.04323,2.02658,2.03581,2.04045,2.05583,2.05807,2.06114,2.1136,2.1199,2.07472,2.08406,2.09064,2.11701,2.1355,2.15349,2.13589,2.18061,2.17417,2.15036,2.12136,2.1406,2.17446,2.13067,2.14606,2.16601,2.1684,2.13695,2.11009,2.11102,2.11148,2.116,2.12171,2.15312,2.14794,2.16733,2.23865,2.18602,2.24361,2.21544,2.21817,2.2119,2.18102,2.10286,2.10916,2.09488,2.07165,2.07536,2.08089,2.08314,2.05499,2.08136,2.07664,2.07666,2.03419,2.03536,2.08403,2.07308,2.07633,2.04135,2.05775,2.07065,2.08166,2.07454,2.07221,2.05763,2.06744,2.0588,2.04363,2.03979,2.07762,2.061,2.07514,2.04438,2.06639,2.0515,2.06688,2.07375,2.04931,2.01114,2.00827,2.02182,2.01081,1.98783,1.99111,2.00574,1.98682,2.00052,1.97883,1.98781,2.0026,1.98658,1.95317,1.96283,1.97162,1.98755,1.99239,2.02508,2.03417,2.04159,2.02175,2.04102,2.06307,2.05444,2.08083,2.05735,2.05208,2.05596,2.05539,2.07653,2.07339,2.08654,2.09387,2.08983,2.06802,2.07955,2.06705,2.09099,2.12143,2.11735,2.09636,2.1138,2.11476,2.12267,2.12849,2.14975,2.15287,2.13916,2.13407,2.11805,2.10838,2.11759,2.13297,2.12022,2.1265,2.14179,2.14416,2.14755,2.14082,2.12761,2.13627,2.13154,2.13134,2.14388,2.13636,2.14277,2.15125,2.15265,2.13135,2.14187,2.12974,2.12769,2.10888,2.10574,2.11226,2.11991,2.144,2.14254,2.13776,2.13216,2.13675,2.11227,2.11288,2.07022,2.08461,2.06429,2.06326,2.05592,2.07488,2.07036,2.06944,2.07607,2.07608,2.08246,2.10386,2.09534,2.08993,2.11532,2.11342,2.1112,2.12628,2.12605,2.1462,2.14818,2.16867,2.19319,2.1944,2.20885,2.21643,2.21282,2.21097,2.22783,2.21118,2.22574,2.20068,2.21122,2.21172,2.22115,2.2134,2.23728,2.25197,2.27481,2.26068,2.29896,2.28621,2.30541,2.30888,2.32934,2.30871,2.29696,2.28831,2.27679,2.27945,2.29344,2.30366,2.31072,2.32229,2.3337,2.34634,2.3357,2.34906,2.32424,2.33778,2.35032,2.34736,2.33167,2.32262,2.31881,2.31128,2.30833,2.31131,2.31197,2.31039,2.30596,2.3054,2.29474,2.30098,2.31075,2.3152,2.31589,2.3184,2.31947,2.30837,2.30295,2.32104,2.34763],"rank":[1.0,1.01438,1.03002,1.04499,1.02077,1.02666,1.04089,1.03733,1.03396,1.04244,1.05085,1.05915,1.07156,1.09323,1.11168,1.1314,1.15335,1.16078,1.16157,1.21829,1.21737,1.16432,1.19771,1.19357,1.1837,1.17454,1.17823,1.17038,1.16812,1.16966,1.17843,1.18729,1.18503,1.18797,1.18801,1.18321,1.17178,1.18097,1.15893,1.18145,1.20022,1.18698,1.20802,1.22519,1.22518,1.24865,1.23321,1.21694,1.22321,1.21435,1.2256,1.23809,1.24584,1.24589,1.24836,1.2519,1.24932,1.25417,1.27007,1.27388,1.28788,1.25829,1.26689,1.25211,1.26952,1.27929,1.22541,1.19623,1.20929,1.21439,1.22758,1.21398,1.25926,1.3139,1.31336,1.3569,1.28519,1.29757,1.25011,1.24197,1.24669,1.26636,1.25958,1.27269,1.27858,1.30758,1.29964,1.2665,1.28163,1.31799,1.31034,1.33631,1.31809,1.32672,1.30426,1.33426,1.28538,1.33302,1.33634,1.39249,1.38061,1.30061,1.33859,1.34772,1.33352,1.32786,1.33059,1.35263,1.31508,1.35192,1.31031,1.28555,1.26706,1.26918,1.24886,1.24882,1.25129,1.23938,1.20335,1.19391,1.2279,1.23197,1.23445,1.21535,1.22824,1.22779,1.28535,1.28652,1.27284,1.30462,1.30303,1.27589,1.22458,1.23935,1.24364,1.24534,1.24108,1.22723,1.22173,1.22329,1.23096,1.22568,1.21178,1.24401,1.25734,1.28038,1.29636,1.30731,1.29249,1.25565,1.2667,1.27042,1.26889,1.26626,1.24992,1.24962,1.23837,1.23038,1.23725,1.2452,1.24673,1.25462,1.27151,1.2699,1.28054,1.28306,1.2921,1.30026,1.28237,1.28296,1.28785,1.27437,1.29303,1.28478,1.27041,1.27195,1.27497,1.25633,1.25938,1.254,1.25279,1.2698,1.27683,1.28755,1.28594,1.27771,1.26786,1.28036,1.29128,1.29626,1.29886,1.29847,1.29814,1.30665,1.30395,1.26688,1.27136,1.28335,1.28514,1.30124,1.30602,1.31185,1.30479,1.30402,1.29987,1.30155,1.31635,1.31535,1.31597,1.31787,1.32338,1.30503,1.30063,1.29963,1.30371,1.31818,1.31448,1.32228,1.31724,1.30215,1.30539,1.30488,1.31325,1.30932,1.30743,1.31683,1.30689,1.3081,1.28182,1.28646,1.28525,1.30293,1.33499,1.35684,1.33531,1.33016,1.36038,1.33524,1.39124,1.39168,1.38156,1.34108,1.3627,1.33043,1.33367,1.33538,1.33519,1.34597,1.33644,1.34663,1.38251,1.38557,1.38651,1.3901,1.40991,1.40675,1.41588,1.39822,1.39044,1.38751,1.39698,1.40782,1.40489,1.40328,1.42678,1.41721,1.41656,1.42281,1.42149,1.42837,1.43184,1.42175,1.41852,1.43338,1.431,1.41646,1.41741,1.40492,1.4227,1.43598,1.43648,1.43823,1.42245,1.42283,1.42502,1.44032,1.44451,1.43729,1.44568,1.44338,1.45003,1.44633,1.44232,1.43589,1.43747,1.43174,1.43641,1.44395,1.45976,1.44218,1.442,1.43625,1.45469,1.45232,1.45144,1.45822,1.46345,1.45588,1.46528,1.4396,1.46274,1.47677,1.47099,1.47414,1.50336,1.51911,1.52918,1.54355,1.51842,1.52608,1.56201,1.56789,1.53058,1.51329,1.51635,1.53107,1.54995,1.54233,1.54217,1.54057,1.53366,1.54833,1.53143,1.48419,1.49016,1.48919,1.48619,1.48458,1.46989,1.46243,1.46883,1.4658,1.46318,1.45568,1.45745,1.46077,1.46786,1.48484,1.49193,1.48676,1.47303,1.49823,1.515,1.50542,1.51846,1.51307,1.5124,1.51183,1.50402,1.51852,1.52071,1.52633,1.52759,1.52791,1.52211,1.5228,1.51942,1.5198,1.5289,1.52812,1.52026,1.52149,1.51877,1.52024,1.51825,1.52024,1.51736,1.51694,1.51311,1.51405,1.51673,1.51494,1.49612,1.50313,1.51768,1.51756,1.52728,1.54241,1.55002,1.5665,1.57853,1.57808,1.57109,1.56192,1.56246,1.5955,1.59427,1.59631,1.62903,1.6874,1.68811,1.69969,1.72509,1.76538,1.76522,1.7725,1.79928,1.77237,1.75615,1.75078,1.76063,1.75967,1.8026,1.84077,1.82702,1.87562,1.92337,1.89943,1.93434,1.91773,1.89773,1.93624,2.04231,2.10622,2.09482,2.09235,2.021,1.905,1.88589,1.87824,1.89065,1.89385,1.91556,1.92354,1.92929,1.8682,1.85726,1.85035,1.83923,1.84647,1.84574,1.83519,1.83615,1.8418,1.84342,1.84696,1.83905,1.85689,1.86477,1.8468,1.8913,1.9329,1.90318,1.87957,1.8882,1.91324,1.9104,1.91242,1.92241,1.91407,1.94189,1.934,1.91894,1.92409,1.91099,1.92522,1.92622,1.92027,1.91171,1.92521,1.93191,1.92102,1.91214,1.90927,1.91638,1.92186,1.92774,1.93265,1.94077,1.95651,1.94424,1.94801,1.94832,1.94003,1.94166,1.9477,1.94478,1.95298,1.93328,1.93913,1.95279,1.94835,1.95126,1.94871,1.95686,1.94597,1.95164,1.96375,1.97513,1.98602,1.99051,2.0074,2.00547,1.99986,1.98627,1.97544,1.96861,1.98469,1.97428,1.99339,2.00333,1.99786,1.99741,1.99684,1.98589,1.99811,1.99459,1.98254,1.98276,2.01115,2.00492,2.04092,2.00013,2.0609,2.0896,2.07217,2.01495,2.02934,1.98615,1.96833,1.9807,2.00017,1.9936,2.00824,1.99401,1.99287,2.00786,2.01065,1.99953,1.99427,1.98248,1.99274,1.99543,1.99647,2.00191,2.01745,2.01882,2.00579,2.01063,2.00822,2.00255,2.01474,2.01995,2.02387,2.03058,2.04357,2.07459,2.09816,2.08879,2.06232,2.06311,2.05048,2.03534,2.04092,2.02329,2.0256,2.00127,2.00146,2.00397,1.98539,1.98317,2.00588,2.01493,2.01745,1.99053,1.98416,1.99573,2.02286,1.98855,1.99143,1.96627,1.98422,1.97516,1.98502,1.98779,2.00234,1.99806,1.99848,1.98943,1.99973,1.99024,1.99108,1.98032,1.95094,1.97633,1.96304,1.95144,1.95404,1.93603,1.93947,1.93479,1.93945,1.94986,1.9545,1.96418,1.94294,1.94152,1.93617,1.94407,1.94535,1.94159,1.94308,1.94378,1.94943,1.94481,1.95621,1.95116,1.94816,1.9507,1.95379,1.95875,1.96019,1.9656,1.96366,1.973,1.98292,1.98251,1.99212,1.9871,1.99705,1.98694,1.9914,1.98839,1.99858,2.01431,2.02763,2.01941,2.02725,2.02295,1.99564,2.00906,2.008,2.01531,2.00034,2.00134,1.99402,1.99455,1.98888,1.98508,1.98719,1.98977,1.99397,1.99255,1.99402,1.98987,1.98376,1.99342,2.01644,2.03765,2.03865,2.04971,2.04358,2.01124,2.03934,2.04732,2.08599,2.04975,2.05421,2.03571,2.04381,2.05141,2.04253,2.03488,2.03286,2.02955,2.03497,2.02601,2.03815,2.04989,2.04252,2.04791,2.06655,2.04582,2.04847,2.07614,2.00817,2.01525,2.01799,2.02856,1.98884,2.0023,1.95819,1.96334,1.95868,1.96203,1.96611,1.95544,1.98481,1.9595,1.98077,1.98366,2.00059,1.99074,2.00058,2.00097,2.01182,2.00925,2.00214,1.98607,1.99996,2.01151,2.00953,2.00601,1.98003,1.99264,1.99403,1.97819,1.99971,1.99874,1.99333,2.00081,2.01156,2.03411,2.00924,2.00469,2.00726,2.00171,1.9969,1.9815,1.9811,1.98009,1.99246,1.99448,2.07366,2.04757,2.0239,2.04542,2.00539,2.01799,2.00328,2.02059,2.01211,1.99797,2.02115,1.96706,1.96895,1.96493,1.96257,1.96247,1.9659,1.97015,1.96198,1.96558,1.96107,1.97028,1.9762,1.9744,1.97132,1.96402,1.96982,1.97598,1.98862,1.98647,1.99137,2.02487,2.019,1.89161,1.89313,1.90307,1.9071,1.92285,1.91205,1.91586,1.93094,1.93763,1.90917,1.89586,1.91724,1.91184,1.90483,1.9039,1.92643,1.93055,1.90865,1.86885,1.87947,1.89425,1.92875,1.92976,1.94343,1.94722,1.94448,1.95696,1.92972,1.94851,1.94813,1.95545,1.9673,1.95172,1.89682,1.88863,1.8797,1.86457,1.87317,1.88174,1.86503,1.86158,1.87201,1.84593,1.83851,1.81435,1.79681,1.80545,1.78789,1.78581,1.75694,1.76801,1.78209,1.78816,1.78103,1.76506,1.73811,1.74358,1.73576,1.72489,1.71937,1.7751,1.75186,1.75908,1.75034,1.7663,1.75066,1.7573,1.75012,1.73176,1.70442,1.71302,1.71376,1.73262,1.70918,1.70679,1.7277,1.70422,1.71091,1.68974,1.69588,1.69812,1.67748,1.65306,1.67525,1.67827,1.69473,1.70726,1.71968,1.72554,1.71293,1.71475,1.73231,1.74249,1.74055,1.82025,1.71244,1.6962,1.67476,1.66494,1.66,1.65556,1.67784,1.68406,1.69832,1.70565,1.72146,1.69121,1.66885,1.68002,1.67625,1.67593,1.67585,1.67138,1.673,1.68066,1.70159,1.68671,1.68217,1.69197,1.69215,1.66767,1.67267,1.6833,1.67987,1.69038,1.69654,1.68145,1.63898,1.62387,1.54877,1.55317,1.55745,1.538,1.56058,1.56035,1.56649,1.56815,1.57148,1.57642,1.57948,1.58203,1.58023,1.56821,1.56962,1.56838,1.57055,1.57401,1.57181,1.57538,1.58104,1.58013,1.57238,1.58319,1.58899,1.59753,1.59253,1.58697,1.58243,1.58317,1.58622,1.58541,1.58426,1.5903,1.58751,1.59523,1.59119,1.58609,1.59112,1.58512,1.5899,1.59555,1.59296,1.59295,1.59191,1.58741,1.59057,1.59174,1.59423,1.60278,1.62212,1.61167,1.61214,1.60857,1.60504,1.60195,1.60363,1.6043,1.61293,1.6206,1.63496,1.63421,1.67561,1.67867,1.70179,1.64079,1.64473,1.64943,1.66142,1.65252,1.64976,1.67023,1.67042,1.67117,1.65946,1.65231,1.67974,1.70496,1.7075,1.75797,1.76685,1.82901,1.78887,1.79654,1.81495,1.80326,1.73862,1.69117,1.68062,1.67673,1.66022,1.65328,1.66529,1.65671,1.6549,1.64325,1.64755,1.64761,1.65542,1.65852,1.65068,1.64526,1.65428,1.64735,1.64425,1.65818,1.66382]},"21":{"d":["2007-01-04","2007-02-05","2007-03-07","2007-04-05","2007-05-07","2007-06-06","2007-07-06","2007-08-06","2007-09-05","2007-10-04","2007-11-02","2007-12-04","2008-01-04","2008-02-05","2008-03-06","2008-04-07","2008-05-06","2008-06-05","2008-07-07","2008-08-05","2008-09-04","2008-10-03","2008-11-03","2008-12-03","2009-01-05","2009-02-04","2009-03-06","2009-04-06","2009-05-06","2009-06-05","2009-07-07","2009-08-05","2009-09-03","2009-10-05","2009-11-03","2009-12-03","2010-01-05","2010-02-04","2010-03-08","2010-04-07","2010-05-06","2010-06-07","2010-07-07","2010-08-05","2010-09-03","2010-10-05","2010-11-03","2010-12-03","2011-01-04","2011-02-03","2011-03-07","2011-04-05","2011-05-05","2011-06-06","2011-07-06","2011-08-04","2011-09-02","2011-10-04","2011-11-02","2011-12-02","2012-01-04","2012-02-03","2012-03-06","2012-04-04","2012-05-04","2012-06-05","2012-07-05","2012-08-03","2012-09-04","2012-10-03","2012-11-05","2012-12-05","2013-01-07","2013-02-06","2013-03-08","2013-04-09","2013-05-08","2013-06-07","2013-07-09","2013-08-07","2013-09-06","2013-10-07","2013-11-05","2013-12-05","2014-01-07","2014-02-06","2014-03-10","2014-04-08","2014-05-08","2014-06-09","2014-07-09","2014-08-07","2014-09-08","2014-10-07","2014-11-05","2014-12-05","2015-01-07","2015-02-06","2015-03-10","2015-04-09","2015-05-08","2015-06-09","2015-07-09","2015-08-07","2015-09-08","2015-10-07","2015-11-05","2015-12-07","2016-01-07","2016-02-08","2016-03-09","2016-04-08","2016-05-09","2016-06-08","2016-07-08","2016-08-08","2016-09-07","2016-10-06","2016-11-04","2016-12-06","2017-01-06","2017-02-07","2017-03-09","2017-04-07","2017-05-09","2017-06-08","2017-07-10","2017-08-08","2017-09-07","2017-10-06","2017-11-06","2017-12-06","2018-01-08","2018-02-07","2018-03-09","2018-04-10","2018-05-09","2018-06-08","2018-07-10","2018-08-08","2018-09-07","2018-10-08","2018-11-06","2018-12-07","2019-01-09","2019-02-08","2019-03-12","2019-04-10","2019-05-10","2019-06-11","2019-07-11","2019-08-09","2019-09-10","2019-10-09","2019-11-07","2019-12-09","2020-01-09","2020-02-10","2020-03-11","2020-04-09","2020-05-11","2020-06-10","2020-07-10","2020-08-10","2020-09-09","2020-10-08","2020-11-06","2020-12-08","2021-01-08","2021-02-09","2021-03-11","2021-04-12","2021-05-11","2021-06-10","2021-07-12","2021-08-10","2021-09-09","2021-10-08","2021-11-08","2021-12-08","2022-01-07","2022-02-08","2022-03-10","2022-04-08","2022-05-10","2022-06-09","2022-07-12","2022-08-10","2022-09-09","2022-10-10","2022-11-08","2022-12-08","2023-01-10","2023-02-09","2023-03-13","2023-04-12","2023-05-11","2023-06-12","2023-07-13","2023-08-11","2023-09-12","2023-10-11","2023-11-09","2023-12-11","2024-01-11","2024-02-12","2024-03-13","2024-04-12","2024-05-13","2024-06-12","2024-07-15","2024-08-13","2024-09-12","2024-10-11","2024-11-11","2024-12-11","2025-01-14","2025-02-13","2025-03-17","2025-04-15","2025-05-15","2025-06-16","2025-07-17","2025-08-15","2025-09-16","2025-10-15","2025-11-13","2025-12-15","2026-01-15","2026-02-17","2026-03-18","2026-04-17","2026-05-18","2026-06-17","2026-07-20","2026-08-18","2026-09-17","2026-10-16","2026-11-16"],"hold":[1.0,1.01192,1.01502,1.04401,1.07418,1.06992,1.08032,1.08327,1.10174,1.13945,1.15453,1.14877,1.14552,1.12368,1.14182,1.14992,1.15958,1.154,1.11227,1.10058,1.06999,1.00533,0.92463,0.92265,0.96597,0.9347,0.89015,0.95948,1.00068,1.01453,1.00565,1.06145,1.05357,1.07532,1.089,1.12081,1.12673,1.0918,1.12177,1.13682,1.10965,1.08569,1.10171,1.14061,1.14381,1.17767,1.2037,1.20105,1.21499,1.21654,1.2292,1.24106,1.24418,1.23809,1.2537,1.22354,1.22138,1.16816,1.22572,1.21664,1.20873,1.23819,1.24006,1.23362,1.24229,1.21852,1.24055,1.24542,1.24754,1.26123,1.25433,1.25617,1.27084,1.28059,1.2823,1.28427,1.29887,1.28178,1.26411,1.2781,1.27976,1.29445,1.30436,1.30546,1.31053,1.30728,1.3252,1.3308,1.33153,1.3493,1.35864,1.35251,1.37055,1.35091,1.35924,1.36997,1.36269,1.37225,1.36641,1.41034,1.42167,1.4162,1.38728,1.38391,1.3428,1.36098,1.37573,1.35841,1.32376,1.3132,1.34832,1.37217,1.37514,1.40433,1.42067,1.43106,1.44518,1.43907,1.42404,1.42254,1.43324,1.4475,1.44969,1.47058,1.47278,1.4966,1.48889,1.51825,1.53677,1.53922,1.55677,1.55003,1.58954,1.5591,1.58195,1.57058,1.56217,1.56985,1.55406,1.55161,1.54033,1.53408,1.52024,1.51591,1.52138,1.54656,1.58024,1.60671,1.58694,1.59931,1.62036,1.61314,1.63589,1.631,1.66,1.66155,1.70238,1.70381,1.6031,1.59758,1.61527,1.67788,1.71905,1.7625,1.7577,1.76378,1.78775,1.82371,1.86082,1.88326,1.86043,1.85748,1.87801,1.90162,1.90098,1.89855,1.91006,1.88715,1.91274,1.90405,1.89179,1.86737,1.83116,1.83546,1.73701,1.76844,1.71318,1.77881,1.73439,1.63078,1.67281,1.74022,1.75353,1.76871,1.72998,1.78167,1.76544,1.77097,1.80507,1.77953,1.76813,1.73914,1.73407,1.77633,1.79621,1.8023,1.85371,1.84297,1.88043,1.88713,1.90904,1.90015,1.92284,2.00544,2.00914,2.01205,1.96185,2.02833,2.03401,1.97894,2.04138,2.06578,2.09185,2.12168,2.18158,2.19686,2.20727,2.21305,2.27513,2.30242,2.27118,2.32754,2.33299,2.34198,2.32873,2.35699,2.33831,2.31735,2.29223],"dir":[1.0,1.0135,1.01089,1.02872,1.06122,1.05671,1.07429,1.0687,1.0904,1.11583,1.13718,1.13906,1.14873,1.15652,1.18039,1.15261,1.13873,1.14748,1.17769,1.14189,1.2016,1.28574,1.39677,1.43548,1.36255,1.36657,1.46611,1.22772,1.28519,1.31984,1.3145,1.31167,1.2517,1.24803,1.25476,1.31347,1.31279,1.25975,1.28651,1.32542,1.27061,1.27296,1.25059,1.25178,1.25651,1.28906,1.31712,1.30786,1.34524,1.36384,1.38323,1.39317,1.38848,1.38797,1.38776,1.36052,1.3865,1.39469,1.323,1.32503,1.38134,1.3812,1.37681,1.38972,1.37087,1.37534,1.36004,1.38025,1.38304,1.38851,1.37973,1.39173,1.39381,1.4188,1.42767,1.43802,1.4487,1.43786,1.47085,1.46434,1.45692,1.45415,1.46772,1.47198,1.47946,1.46577,1.46831,1.45582,1.47073,1.48559,1.49517,1.47277,1.49608,1.47989,1.5002,1.52069,1.56149,1.56061,1.58022,1.6052,1.60678,1.62952,1.51382,1.52875,1.50432,1.48358,1.48517,1.51599,1.53485,1.56806,1.52276,1.55032,1.55195,1.55542,1.58111,1.5693,1.59203,1.58821,1.55465,1.53838,1.53829,1.54518,1.56835,1.57452,1.59317,1.6169,1.60815,1.63934,1.65288,1.64873,1.67796,1.6688,1.70295,1.67864,1.68469,1.65932,1.63936,1.6415,1.63892,1.65961,1.68256,1.68121,1.66547,1.68117,1.67735,1.66569,1.6609,1.68057,1.66744,1.6868,1.69982,1.71696,1.71139,1.71593,1.68176,1.68589,1.71186,1.72171,1.63579,1.63627,1.62522,1.59029,1.62433,1.65233,1.64329,1.64842,1.67343,1.69398,1.7335,1.76029,1.74176,1.73613,1.76779,1.78439,1.78605,1.80672,1.8237,1.79068,1.79319,1.78991,1.7953,1.80006,1.83888,1.85514,1.88127,1.8589,1.88524,1.80239,1.82683,1.90472,1.85472,1.75056,1.76441,1.77341,1.81455,1.79898,1.79477,1.81346,1.82219,1.7933,1.81481,1.81377,1.81426,1.81968,1.86855,1.89395,1.89379,1.89379,1.89262,1.89859,1.93115,1.9144,1.95848,1.91475,1.92821,1.93664,1.90765,1.88587,1.88259,1.86041,1.83401,1.85216,1.87082,1.90192,1.96007,1.97638,1.97957,1.98526,2.0407,2.06505,2.03081,2.04589,2.05755,2.06717,2.0362,2.0431,2.04022,2.05922,2.07116],"rank":[1.0,1.00031,1.00078,1.04069,1.09071,1.06935,1.07765,1.06307,1.07729,1.06663,1.12973,1.13846,1.15634,1.17368,1.19101,1.17809,1.173,1.19283,1.29437,1.24872,1.25543,1.27778,1.31743,1.30099,1.27167,1.28856,1.30873,1.2182,1.26109,1.26553,1.23789,1.22835,1.16388,1.16213,1.16655,1.25003,1.23575,1.2136,1.22392,1.25882,1.24341,1.25176,1.22461,1.2259,1.24341,1.26286,1.26388,1.23954,1.26446,1.30125,1.36536,1.37092,1.31382,1.3063,1.29944,1.23517,1.28821,1.33125,1.22299,1.2208,1.2528,1.27428,1.26473,1.2836,1.26378,1.28054,1.26345,1.28216,1.29506,1.30206,1.30008,1.31257,1.30903,1.32816,1.33408,1.36905,1.37901,1.38348,1.43115,1.43506,1.38561,1.37368,1.38791,1.40982,1.42993,1.40312,1.38603,1.37363,1.38443,1.37756,1.37199,1.35531,1.39497,1.41299,1.45969,1.51381,1.61636,1.62463,1.656,1.73778,1.77135,1.99373,1.72292,1.73505,1.65754,1.65107,1.6525,1.6958,1.65284,1.66486,1.63948,1.65618,1.65671,1.64785,1.66262,1.63956,1.64775,1.64501,1.62121,1.62946,1.62031,1.61139,1.63814,1.62597,1.63202,1.67119,1.63251,1.67621,1.67315,1.63747,1.6539,1.62987,1.66109,1.6781,1.63708,1.60193,1.59088,1.58117,1.64595,1.66456,1.68767,1.71705,1.67052,1.70592,1.70656,1.70546,1.70079,1.70367,1.70795,1.72213,1.72861,1.75258,1.74809,1.7531,1.72808,1.73103,1.73119,1.76976,1.67253,1.68968,1.69011,1.67102,1.70419,1.63206,1.62433,1.62872,1.66294,1.66366,1.68809,1.69249,1.67008,1.67237,1.66642,1.6413,1.63608,1.6625,1.66672,1.66803,1.66934,1.67482,1.67812,1.68205,1.7091,1.72407,1.71697,1.74173,1.72659,1.69234,1.7253,1.74872,1.74424,1.65685,1.6303,1.62313,1.59899,1.6162,1.59866,1.59892,1.61182,1.5905,1.61272,1.6029,1.59504,1.58136,1.59964,1.60766,1.58234,1.5965,1.56545,1.5581,1.56968,1.56145,1.59067,1.50691,1.5284,1.57853,1.57134,1.56638,1.52131,1.52011,1.50486,1.50421,1.50339,1.50463,1.51523,1.52798,1.52224,1.53601,1.57477,1.53209,1.52586,1.4896,1.52636,1.5391,1.47481,1.4634,1.47942,1.486,1.51388]}},"stats":{"5":{"hold":{"cum":1.287121,"ann":0.04247,"vol":0.0713,"sharpe":0.620276,"mdd":-0.245204},"dir":{"cum":1.347631,"ann":0.043839,"vol":0.078399,"sharpe":0.587415,"mdd":-0.152444},"rank":{"cum":0.663821,"ann":0.025926,"vol":0.084181,"sharpe":0.346773,"mdd":-0.269784}},"21":{"hold":{"cum":1.292235,"ann":0.042641,"vol":0.068408,"sharpe":0.646669,"mdd":-0.232346},"dir":{"cum":1.071157,"ann":0.037331,"vol":0.075941,"sharpe":0.522991,"mdd":-0.1626},"rank":{"cum":0.513876,"ann":0.021093,"vol":0.085386,"sharpe":0.287809,"mdd":-0.266001}}},"yearly":{"5":{"hold":{"2007":0.154263,"2008":-0.166525,"2009":0.171298,"2010":0.081533,"2011":-0.002083,"2012":0.04732,"2013":0.040767,"2014":0.039371,"2015":-0.009722,"2016":0.046147,"2017":0.103329,"2018":-0.045697,"2019":0.13414,"2020":0.076605,"2021":0.045001,"2022":-0.10016,"2023":0.060105,"2024":0.089204,"2025":0.129517,"2026":0.016223},"dir":{"2007":0.083474,"2008":0.308717,"2009":0.027269,"2010":-0.030577,"2011":0.000171,"2012":0.008347,"2013":0.076021,"2014":0.036014,"2015":0.025739,"2016":0.036225,"2017":0.103464,"2018":-0.022728,"2019":0.02719,"2020":0.051206,"2021":0.044275,"2022":0.015236,"2023":-0.019947,"2024":0.04912,"2025":0.044545,"2026":0.049325},"rank":{"2007":0.214351,"2008":0.136915,"2009":-0.082511,"2010":0.035642,"2011":0.056201,"2012":0.036573,"2013":0.054832,"2014":0.138675,"2015":0.103233,"2016":0.050802,"2017":0.012005,"2018":-0.034275,"2019":0.018093,"2020":0.005579,"2021":-0.01238,"2022":-0.056255,"2023":-0.081553,"2024":-0.077909,"2025":0.035132,"2026":0.017649}},"21":{"hold":{"2007":0.148769,"2008":-0.196835,"2009":0.214775,"2010":0.071587,"2011":0.012978,"2012":0.032496,"2013":0.039234,"2014":0.049422,"2015":-0.008438,"2016":0.047209,"2017":0.089621,"2018":-0.022015,"2019":0.096078,"2020":0.097595,"2021":0.044053,"2022":-0.086042,"2023":0.020749,"2024":0.132702,"2025":0.099896,"2026":0.03578},"dir":{"2007":0.139057,"2008":0.260237,"2009":-0.084998,"2010":-0.004268,"2011":0.013126,"2012":0.05034,"2013":0.057663,"2014":0.033091,"2015":-0.003094,"2016":0.014772,"2017":0.084778,"2018":0.007408,"2019":0.002807,"2020":0.004803,"2021":0.056628,"2022":-0.021986,"2023":0.039484,"2024":0.064277,"2025":0.025107,"2026":0.043266},"rank":{"2007":0.138456,"2008":0.142769,"2009":-0.039173,"2010":-0.008392,"2011":-0.015117,"2012":0.075168,"2013":0.074095,"2014":0.073762,"2015":0.120217,"2016":-0.039116,"2017":0.00025,"2018":0.046663,"2019":0.014718,"2020":-0.038921,"2021":0.006709,"2022":-0.010729,"2023":-0.045564,"2024":-0.001785,"2025":-0.02694,"2026":-0.014409}}}};
  const VERSION = document.querySelector('meta[name="gtm-version"]').content;
  var WINS = S.windows.slice().sort(function (a, b) { return a.n - b.n; });

  var D = S.px.dates || [], N = D.length, CL = S.px.close || {};
  var VOLN = 252, START = Math.max(VOLN, WINS[WINS.length - 1].n);
  if (N < START + 30) return;
  var QX = WINS.find(w => w.key === '1m') || WINS[0], QY = WINS.find(w => w.key === '12m') || WINS[WINS.length - 1];   /* 象限保持原来的 1M × 12M，不随观察窗口变动。 */
  if (!WINS.some(w => w.key === '1w')) WINS.unshift({key:'1w', n:5, label:deskText('1 周','1W')});
  var KEYS = WINS.map(w => w.key);
  var LV_U = 0.5, LV_S = 1.25;
    // Resolve the dated onshore universe before building histories, membership,
  // signal caches or macro cards. Never mutate the producer's SNAPSHOT.
  const cnData = S.china || {"asOf": "2026-12-21", "checked": "2026-12-22T13:51:09+08:00", "edb": ["M0048266", "M0048268", "M0048269", "M0048271", "M0048274", "M1005929"], "wsd": {"large": "000300.SH", "small": "000852.SH", "growth": "000918.CSI", "value": "000919.CSI", "cgb5": "511010.SH", "cgb": "511260.SH", "cgb30": "511090.SH", "cdb": "159650.SZ", "local": "511060.SH", "corp": "511030.SH", "lgfv": "511220.SH", "convert": "511380.SH", "eq": "510300.SH"}, "axis": ["2022-12-14", "2022-12-15", "2022-12-16", "2022-12-19", "2022-12-20", "2022-12-21", "2022-12-22", "2022-12-23", "2022-12-27", "2022-12-28", "2022-12-29", "2022-12-30", "2023-01-03", "2023-01-04", "2023-01-05", "2023-01-06", "2023-01-09", "2023-01-10", "2023-01-11", "2023-01-12", "2023-01-13", "2023-01-17", "2023-01-18", "2023-01-19", "2023-01-20", "2023-01-23", "2023-01-24", "2023-01-25", "2023-01-26", "2023-01-27", "2023-01-30", "2023-01-31", "2023-02-01", "2023-02-02", "2023-02-03", "2023-02-06", "2023-02-07", "2023-02-08", "2023-02-09", "2023-02-10", "2023-02-13", "2023-02-14", "2023-02-15", "2023-02-16", "2023-02-17", "2023-02-21", "2023-02-22", "2023-02-23", "2023-02-24", "2023-02-27", "2023-02-28", "2023-03-01", "2023-03-02", "2023-03-03", "2023-03-06", "2023-03-07", "2023-03-08", "2023-03-09", "2023-03-10", "2023-03-13", "2023-03-14", "2023-03-15", "2023-03-16", "2023-03-17", "2023-03-20", "2023-03-21", "2023-03-22", "2023-03-23", "2023-03-24", "2023-03-27", "2023-03-28", "2023-03-29", "2023-03-30", "2023-03-31", "2023-04-03", "2023-04-04", "2023-04-05", "2023-04-06", "2023-04-10", "2023-04-11", "2023-04-12", "2023-04-13", "2023-04-14", "2023-04-17", "2023-04-18", "2023-04-19", "2023-04-20", "2023-04-21", "2023-04-24", "2023-04-25", "2023-04-26", "2023-04-27", "2023-04-28", "2023-05-01", "2023-05-02", "2023-05-03", "2023-05-04", "2023-05-05", "2023-05-08", "2023-05-09", "2023-05-10", "2023-05-11", "2023-05-12", "2023-05-15", "2023-05-16", "2023-05-17", "2023-05-18", "2023-05-19", "2023-05-22", "2023-05-23", "2023-05-24", "2023-05-25", "2023-05-26", "2023-05-30", "2023-05-31", "2023-06-01", "2023-06-02", "2023-06-05", "2023-06-06", "2023-06-07", "2023-06-08", "2023-06-09", "2023-06-12", "2023-06-13", "2023-06-14", "2023-06-15", "2023-06-16", "2023-06-20", "2023-06-21", "2023-06-22", "2023-06-23", "2023-06-26", "2023-06-27", "2023-06-28", "2023-06-29", "2023-06-30", "2023-07-03", "2023-07-05", "2023-07-06", "2023-07-07", "2023-07-10", "2023-07-11", "2023-07-12", "2023-07-13", "2023-07-14", "2023-07-17", "2023-07-18", "2023-07-19", "2023-07-20", "2023-07-21", "2023-07-24", "2023-07-25", "2023-07-26", "2023-07-27", "2023-07-28", "2023-07-31", "2023-08-01", "2023-08-02", "2023-08-03", "2023-08-04", "2023-08-07", "2023-08-08", "2023-08-09", "2023-08-10", "2023-08-11", "2023-08-14", "2023-08-15", "2023-08-16", "2023-08-17", "2023-08-18", "2023-08-21", "2023-08-22", "2023-08-23", "2023-08-24", "2023-08-25", "2023-08-28", "2023-08-29", "2023-08-30", "2023-08-31", "2023-09-01", "2023-09-05", "2023-09-06", "2023-09-07", "2023-09-08", "2023-09-11", "2023-09-12", "2023-09-13", "2023-09-14", "2023-09-15", "2023-09-18", "2023-09-19", "2023-09-20", "2023-09-21", "2023-09-22", "2023-09-25", "2023-09-26", "2023-09-27", "2023-09-28", "2023-09-29", "2023-10-02", "2023-10-03", "2023-10-04", "2023-10-05", "2023-10-06", "2023-10-09", "2023-10-10", "2023-10-11", "2023-10-12", "2023-10-13", "2023-10-16", "2023-10-17", "2023-10-18", "2023-10-19", "2023-10-20", "2023-10-23", "2023-10-24", "2023-10-25", "2023-10-26", "2023-10-27", "2023-10-30", "2023-10-31", "2023-11-01", "2023-11-02", "2023-11-03", "2023-11-06", "2023-11-07", "2023-11-08", "2023-11-09", "2023-11-10", "2023-11-13", "2023-11-14", "2023-11-15", "2023-11-16", "2023-11-17", "2023-11-20", "2023-11-21", "2023-11-22", "2023-11-24", "2023-11-27", "2023-11-28", "2023-11-29", "2023-11-30", "2023-12-01", "2023-12-04", "2023-12-05", "2023-12-06", "2023-12-07", "2023-12-08", "2023-12-11", "2023-12-12", "2023-12-13", "2023-12-14", "2023-12-15", "2023-12-18", "2023-12-19", "2023-12-20", "2023-12-21", "2023-12-22", "2023-12-26", "2023-12-27", "2023-12-28", "2023-12-29", "2024-01-02", "2024-01-03", "2024-01-04", "2024-01-05", "2024-01-08", "2024-01-09", "2024-01-10", "2024-01-11", "2024-01-12", "2024-01-16", "2024-01-17", "2024-01-18", "2024-01-19", "2024-01-22", "2024-01-23", "2024-01-24", "2024-01-25", "2024-01-26", "2024-01-29", "2024-01-30", "2024-01-31", "2024-02-01", "2024-02-02", "2024-02-05", "2024-02-06", "2024-02-07", "2024-02-08", "2024-02-09", "2024-02-12", "2024-02-13", "2024-02-14", "2024-02-15", "2024-02-16", "2024-02-20", "2024-02-21", "2024-02-22", "2024-02-23", "2024-02-26", "2024-02-27", "2024-02-28", "2024-02-29", "2024-03-01", "2024-03-04", "2024-03-05", "2024-03-06", "2024-03-07", "2024-03-08", "2024-03-11", "2024-03-12", "2024-03-13", "2024-03-14", "2024-03-15", "2024-03-18", "2024-03-19", "2024-03-20", "2024-03-21", "2024-03-22", "2024-03-25", "2024-03-26", "2024-03-27", "2024-03-28", "2024-04-01", "2024-04-02", "2024-04-03", "2024-04-04", "2024-04-05", "2024-04-08", "2024-04-09", "2024-04-10", "2024-04-11", "2024-04-12", "2024-04-15", "2024-04-16", "2024-04-17", "2024-04-18", "2024-04-19", "2024-04-22", "2024-04-23", "2024-04-24", "2024-04-25", "2024-04-26", "2024-04-29", "2024-04-30", "2024-05-01", "2024-05-02", "2024-05-03", "2024-05-06", "2024-05-07", "2024-05-08", "2024-05-09", "2024-05-10", "2024-05-13", "2024-05-14", "2024-05-15", "2024-05-16", "2024-05-17", "2024-05-20", "2024-05-21", "2024-05-22", "2024-05-23", "2024-05-24", "2024-05-28", "2024-05-29", "2024-05-30", "2024-05-31", "2024-06-03", "2024-06-04", "2024-06-05", "2024-06-06", "2024-06-07", "2024-06-10", "2024-06-11", "2024-06-12", "2024-06-13", "2024-06-14", "2024-06-17", "2024-06-18", "2024-06-20", "2024-06-21", "2024-06-24", "2024-06-25", "2024-06-26", "2024-06-27", "2024-06-28", "2024-07-01", "2024-07-02", "2024-07-03", "2024-07-05", "2024-07-08", "2024-07-09", "2024-07-10", "2024-07-11", "2024-07-12", "2024-07-15", "2024-07-16", "2024-07-17", "2024-07-18", "2024-07-19", "2024-07-22", "2024-07-23", "2024-07-24", "2024-07-25", "2024-07-26", "2024-07-29", "2024-07-30", "2024-07-31", "2024-08-01", "2024-08-02", "2024-08-05", "2024-08-06", "2024-08-07", "2024-08-08", "2024-08-09", "2024-08-12", "2024-08-13", "2024-08-14", "2024-08-15", "2024-08-16", "2024-08-19", "2024-08-20", "2024-08-21", "2024-08-22", "2024-08-23", "2024-08-26", "2024-08-27", "2024-08-28", "2024-08-29", "2024-08-30", "2024-09-03", "2024-09-04", "2024-09-05", "2024-09-06", "2024-09-09", "2024-09-10", "2024-09-11", "2024-09-12", "2024-09-13", "2024-09-16", "2024-09-17", "2024-09-18", "2024-09-19", "2024-09-20", "2024-09-23", "2024-09-24", "2024-09-25", "2024-09-26", "2024-09-27", "2024-09-30", "2024-10-01", "2024-10-02", "2024-10-03", "2024-10-04", "2024-10-07", "2024-10-08", "2024-10-09", "2024-10-10", "2024-10-11", "2024-10-14", "2024-10-15", "2024-10-16", "2024-10-17", "2024-10-18", "2024-10-21", "2024-10-22", "2024-10-23", "2024-10-24", "2024-10-25", "2024-10-28", "2024-10-29", "2024-10-30", "2024-10-31", "2024-11-01", "2024-11-04", "2024-11-05", "2024-11-06", "2024-11-07", "2024-11-08", "2024-11-11", "2024-11-12", "2024-11-13", "2024-11-14", "2024-11-15", "2024-11-18", "2024-11-19", "2024-11-20", "2024-11-21", "2024-11-22", "2024-11-25", "2024-11-26", "2024-11-27", "2024-11-29", "2024-12-02", "2024-12-03", "2024-12-04", "2024-12-05", "2024-12-06", "2024-12-09", "2024-12-10", "2024-12-11", "2024-12-12", "2024-12-13", "2024-12-16", "2024-12-17", "2024-12-18", "2024-12-19", "2024-12-20", "2024-12-23", "2024-12-24", "2024-12-26", "2024-12-27", "2024-12-30", "2024-12-31", "2025-01-02", "2025-01-03", "2025-01-06", "2025-01-07", "2025-01-08", "2025-01-10", "2025-01-13", "2025-01-14", "2025-01-15", "2025-01-16", "2025-01-17", "2025-01-21", "2025-01-22", "2025-01-23", "2025-01-24", "2025-01-27", "2025-01-28", "2025-01-29", "2025-01-30", "2025-01-31", "2025-02-03", "2025-02-04", "2025-02-05", "2025-02-06", "2025-02-07", "2025-02-10", "2025-02-11", "2025-02-12", "2025-02-13", "2025-02-14", "2025-02-18", "2025-02-19", "2025-02-20", "2025-02-21", "2025-02-24", "2025-02-25", "2025-02-26", "2025-02-27", "2025-02-28", "2025-03-03", "2025-03-04", "2025-03-05", "2025-03-06", "2025-03-07", "2025-03-10", "2025-03-11", "2025-03-12", "2025-03-13", "2025-03-14", "2025-03-17", "2025-03-18", "2025-03-19", "2025-03-20", "2025-03-21", "2025-03-24", "2025-03-25", "2025-03-26", "2025-03-27", "2025-03-28", "2025-03-31", "2025-04-01", "2025-04-02", "2025-04-03", "2025-04-04", "2025-04-07", "2025-04-08", "2025-04-09", "2025-04-10", "2025-04-11", "2025-04-14", "2025-04-15", "2025-04-16", "2025-04-17", "2025-04-21", "2025-04-22", "2025-04-23", "2025-04-24", "2025-04-25", "2025-04-28", "2025-04-29", "2025-04-30", "2025-05-01", "2025-05-02", "2025-05-05", "2025-05-06", "2025-05-07", "2025-05-08", "2025-05-09", "2025-05-12", "2025-05-13", "2025-05-14", "2025-05-15", "2025-05-16", "2025-05-19", "2025-05-20", "2025-05-21", "2025-05-22", "2025-05-23", "2025-05-27", "2025-05-28", "2025-05-29", "2025-05-30", "2025-06-02", "2025-06-03", "2025-06-04", "2025-06-05", "2025-06-06", "2025-06-09", "2025-06-10", "2025-06-11", "2025-06-12", "2025-06-13", "2025-06-16", "2025-06-17", "2025-06-18", "2025-06-20", "2025-06-23", "2025-06-24", "2025-06-25", "2025-06-26", "2025-06-27", "2025-06-30", "2025-07-01", "2025-07-02", "2025-07-03", "2025-07-07", "2025-07-08", "2025-07-09", "2025-07-10", "2025-07-11", "2025-07-14", "2025-07-15", "2025-07-16", "2025-07-17", "2025-07-18", "2025-07-21", "2025-07-22", "2025-07-23", "2025-07-24", "2025-07-25", "2025-07-28", "2025-07-29", "2025-07-30", "2025-07-31", "2025-08-01", "2025-08-04", "2025-08-05", "2025-08-06", "2025-08-07", "2025-08-08", "2025-08-11", "2025-08-12", "2025-08-13", "2025-08-14", "2025-08-15", "2025-08-18", "2025-08-19", "2025-08-20", "2025-08-21", "2025-08-22", "2025-08-25", "2025-08-26", "2025-08-27", "2025-08-28", "2025-08-29", "2025-09-02", "2025-09-03", "2025-09-04", "2025-09-05", "2025-09-08", "2025-09-09", "2025-09-10", "2025-09-11", "2025-09-12", "2025-09-15", "2025-09-16", "2025-09-17", "2025-09-18", "2025-09-19", "2025-09-22", "2025-09-23", "2025-09-24", "2025-09-25", "2025-09-26", "2025-09-29", "2025-09-30", "2025-10-01", "2025-10-02", "2025-10-03", "2025-10-06", "2025-10-07", "2025-10-08", "2025-10-09", "2025-10-10", "2025-10-13", "2025-10-14", "2025-10-15", "2025-10-16", "2025-10-17", "2025-10-20", "2025-10-21", "2025-10-22", "2025-10-23", "2025-10-24", "2025-10-27", "2025-10-28", "2025-10-29", "2025-10-30", "2025-10-31", "2025-11-03", "2025-11-04", "2025-11-05", "2025-11-06", "2025-11-07", "2025-11-10", "2025-11-11", "2025-11-12", "2025-11-13", "2025-11-14", "2025-11-17", "2025-11-18", "2025-11-19", "2025-11-20", "2025-11-21", "2025-11-24", "2025-11-25", "2025-11-26", "2025-11-28", "2025-12-01", "2025-12-02", "2025-12-03", "2025-12-04", "2025-12-05", "2025-12-08", "2025-12-09", "2025-12-10", "2025-12-11", "2025-12-12", "2025-12-15", "2025-12-16", "2025-12-17", "2025-12-18", "2025-12-19", "2025-12-22", "2025-12-23", "2025-12-24", "2025-12-26", "2025-12-29", "2025-12-30", "2025-12-31", "2026-01-02", "2026-01-05", "2026-01-06", "2026-01-07", "2026-01-08", "2026-01-09", "2026-01-12", "2026-01-13", "2026-01-14", "2026-01-15", "2026-01-16", "2026-01-20", "2026-01-21", "2026-01-22", "2026-01-23", "2026-01-26", "2026-01-27", "2026-01-28", "2026-01-29", "2026-01-30", "2026-02-02", "2026-02-03", "2026-02-04", "2026-02-05", "2026-02-06", "2026-02-09", "2026-02-10", "2026-02-11", "2026-02-12", "2026-02-13", "2026-02-17", "2026-02-18", "2026-02-19", "2026-02-20", "2026-02-23", "2026-02-24", "2026-02-25", "2026-02-26", "2026-02-27", "2026-03-02", "2026-03-03", "2026-03-04", "2026-03-05", "2026-03-06", "2026-03-09", "2026-03-10", "2026-03-11", "2026-03-12", "2026-03-13", "2026-03-16", "2026-03-17", "2026-03-18", "2026-03-19", "2026-03-20", "2026-03-23", "2026-03-24", "2026-03-25", "2026-03-26", "2026-03-27", "2026-03-30", "2026-03-31", "2026-04-01", "2026-04-02", "2026-04-06", "2026-04-07", "2026-04-08", "2026-04-09", "2026-04-10", "2026-04-13", "2026-04-14", "2026-04-15", "2026-04-16", "2026-04-17", "2026-04-20", "2026-04-21", "2026-04-22", "2026-04-23", "2026-04-24", "2026-04-27", "2026-04-28", "2026-04-29", "2026-04-30", "2026-05-01", "2026-05-04", "2026-05-05", "2026-05-06", "2026-05-07", "2026-05-08", "2026-05-11", "2026-05-12", "2026-05-13", "2026-05-14", "2026-05-15", "2026-05-18", "2026-05-19", "2026-05-20", "2026-05-21", "2026-05-22", "2026-05-26", "2026-05-27", "2026-05-28", "2026-05-29", "2026-06-01", "2026-06-02", "2026-06-03", "2026-06-04", "2026-06-05", "2026-06-08", "2026-06-09", "2026-06-10", "2026-06-11", "2026-06-12", "2026-06-15", "2026-06-16", "2026-06-17", "2026-06-18", "2026-06-22", "2026-06-23", "2026-06-24", "2026-06-25", "2026-06-26", "2026-06-29", "2026-06-30", "2026-07-01", "2026-07-02", "2026-07-06", "2026-07-07", "2026-07-08", "2026-07-09", "2026-07-10", "2026-07-13", "2026-07-14", "2026-07-15", "2026-07-16", "2026-07-17", "2026-07-20", "2026-07-21", "2026-07-22", "2026-07-23", "2026-07-24", "2026-07-27", "2026-07-28", "2026-07-29", "2026-07-30", "2026-07-31", "2026-08-03", "2026-08-04", "2026-08-05", "2026-08-06", "2026-08-07", "2026-08-10", "2026-08-11", "2026-08-12", "2026-08-13", "2026-08-14", "2026-08-17", "2026-08-18", "2026-08-19", "2026-08-20", "2026-08-21", "2026-08-24", "2026-08-25", "2026-08-26", "2026-08-27", "2026-08-28", "2026-08-31", "2026-09-01", "2026-09-02", "2026-09-03", "2026-09-04", "2026-09-08", "2026-09-09", "2026-09-10", "2026-09-11", "2026-09-14", "2026-09-15", "2026-09-16", "2026-09-17", "2026-09-18", "2026-09-21", "2026-09-22", "2026-09-23", "2026-09-24", "2026-09-25", "2026-09-28", "2026-09-29", "2026-09-30", "2026-10-01", "2026-10-02", "2026-10-05", "2026-10-06", "2026-10-07", "2026-10-08", "2026-10-09", "2026-10-12", "2026-10-13", "2026-10-14", "2026-10-15", "2026-10-16", "2026-10-19", "2026-10-20", "2026-10-21", "2026-10-22", "2026-10-23", "2026-10-26", "2026-10-27", "2026-10-28", "2026-10-29", "2026-10-30", "2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06", "2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13", "2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19", "2026-11-20", "2026-11-23", "2026-11-24", "2026-11-25", "2026-11-27", "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-21"], "fresh": {"cgb5": "111111111111111111111111100000111111111111111111111111111111111111111111111101111111111111111000111111111111111111111111111111111001111111111111111111111111111111111111111111111111111111111111111111000000111111111111111111111111111111111111111111111111111111111111111111111111111111111111100000011111111111111111111111111111110011111111111111111000111111111111111111111111011111111111111111111111111111111111111111111111111111111111111111100111111111000001111111111111111111111111111111111111111111111111111111111111111111111111110000001111111111111111111111111111111111111111101111111111111111100011111111111111111101111111111111111111111111111111111111111111111111111111111111111111111111111111111100000011111111111111111111111111111111111111111111111111111111110111111111111111111111111111110000011111111111111111111111111111111111111111111111000111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111110111000001111111111111111111111111111111111111111111111111111", "cgb": "111111111111111111111111100000111111111111111111111111111111111111111111111101111111111111111000111111111111111111111111111111111001111111111111111111111111111111111111111111111111111111111111111111000000111111111111111111111111111111111111111111111111111111111111111111111111111111111111100000011111111111111111111111111111110011111111111111111000111111111111111111111111011111111111111111111111111111111111111111111111111111111111111111100111111111000001111111111111111111111111111111111111111111111111111111111111111111111111110000001111111111111111111111111111111111111111101111111111111111100011111111111111111101111111111111111111111111111111111111111111111111111111111111111111111111111111111100000011111111111111111111111111111111111111111111111111111111110111111111111111111111111111110000011111111111111111111111111111111111111111111111000111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111110111000001111111111111111111111111111111111111111111111111111", "cgb30": "000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000111111001111111111111111111111111111111111111111111111111111111111111111111000000111111111111111111111111111111111111111111111111111111111111111111111111111111111111100000011111111111111111111111111111110011111111111111111000111111111111111111111111011111111111111111111111111111111111111111111111111111111111111111100111111111000001111111111111111111111111111111111111111111111111111111111111111111111111110000001111111111111111111111111111111111111111101111111111111111100011111111111111111101111111111111111111111111111111111111111111111111111111111111111111111111111111111100000011111111111111111111111111111111111111111111111111111111110111111111111111111111111111110000011111111111111111111111111111111111111111111111000111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111110111000001111111111111111111111111111111111111111111111111111", "cdb": "111111111111111111111111100000111111111111111111111111111111111111111111111101111111111111111000111111111111111111111111111111111001111111111111111111111111111111111111111111111111111111111111111111000000111111111111111111111111111111111111111111111111111111111111111111111111111111111111100000011111111111111111111111111111110011111111111111111000111111111111111111111111011111111111111111111111111111111111111111111111111111111111111111100111111111000001111111111111111111111111111111111111111111111111111111111111111111111111110000001111111111111111111111111111111111111111101111111111111111100011111111111111111101111111111111111111111111111111111111111111111111111111111111111111111111111111111100000011111111111111111111111111111111111111111111111111111111110111111111111111111111111111110000011111111111111111111111111111111111111111111111000111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111110111000001111111111111111111111111111111111111111111111111111", "local": "111111111111111111111111100000111111111111111111111111111111111111111111111101111111111111111000111111111111111111111111111111111001111111111111111111111111111111111111111111111111111111111111111111000000111111111111111111111111111111111111111111111111111111111111111111111111111111111111100000011111111111111111111111111111110011111111111111111000111111111111111111111111011111111111111111111111111111111111111111111111111111111111111111100111111111000001111111111111111111111111111111111111111111111111111111111111111111111111110000001111111111111111111111111111111111111111101111111111111111100011111111111111111101111111111111111111111111111111111111111111111111111111111111111111111111111111111100000011111111111111111111111111111111111111111111111111111111110111111111111111111111111111110000011111111111111111111111111111111111111111111111000111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111110111000001111111111111111111111111111111111111111111111111111", "corp": "111111111111111111111111100000111111111111111111111111111111111111111111111101111111111111111000111111111111111111111111111111111001111111111111111111111111111111111111111111111111111111111111111111000000111111111111111111111111111111111111111111111111111111111111111111111111111111111111100000011111111111111111111111111111110011111111111111111000111111111111111111111111011111111111111111111111111111111111111111111111111111111111111111100111111111000001111111111111111111111111111111111111111111111111111111111111111111111111110000001111111111111111111111111111111111111111101111111111111111100011111111111111111101111111111111111111111111111111111111111111111111111111111111111111111111111111111100000011111111111111111111111111111111111111111111111111111111110111111111111111111111111111110000011111111111111111111111111111111111111111111111000111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111110111000001111111111111111111111111111111111111111111111111111", "lgfv": "111111111111111111111111100000111111111111111111111111111111111111111111111101111111111111111000111111111111111111111111111111111001111111111111111111111111111111111111111111111111111111111111111111000000111111111111111111111111111111111111111111111111111111111111111111111111111111111111100000011111111111111111111111111111110011111111111111111000111111111111111111111111011111111111111111111111111111111111111111111111111111111111111111100111111111000001111111111111111111111111111111111111111111111111111111111111111111111111110000001111111111111111111111111111111111111111101111111111111111100011111111111111111101111111111111111111111111111111111111111111111111111111111111111111111111111111111100000011111111111111111111111111111111111111111111111111111111110111111111111111111111111111110000011111111111111111111111111111111111111111111111000111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111110111000001111111111111111111111111111111111111111111111111111", "convert": "111111111111111111111111100000111111111111111111111111111111111111111111111101111111111111111000111111111111111111111111111111111001111111111111111111111111111111111111111111111111111111111111111111000000111111111111111111111111111111111111111111111111111111111111111111111111111111111111100000011111111111111111111111111111110011111111111111111000111111111111111111111111011111111111111111111111111111111111111111111111111111111111111111100111111111000001111111111111111111111111111111111111111111111111111111111111111111111111110000001111111111111111111111111111111111111111101111111111111111100011111111111111111101111111111111111111111111111111111111111111111111111111111111111111111111111111111100000011111111111111111111111111111111111111111111111111111111110111111111111111111111111111110000011111111111111111111111111111111111111111111111000111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111110111000001111111111111111111111111111111111111111111111111111"}, "indexed": {"growth": [100.0, 100.904940317, 100.149059307, 98.989760777, 97.491562147, 97.092832154, 96.505442381, 95.956808921, 98.873154986, 98.108489428, 97.982291456, 97.857702664, 98.278082539, 97.05257218, 99.758620758, 100.96109324, 101.734766561, 102.741750896, 101.937819688, 102.440675691, 103.593596343, 106.19520235, 106.006692734, 106.969354571, 107.996272056, 107.996272056, 107.996272056, 107.996272056, 107.996272056, 107.996272056, 109.060779046, 107.734923137, 109.228720361, 108.932973921, 107.747244637, 106.39782325, 106.084114043, 105.652611945, 107.249749867, 106.244455883, 107.395728798, 107.217815834, 106.696481639, 105.212540397, 103.242269223, 105.235580304, 104.138077993, 104.544017849, 103.244334981, 102.497504348, 103.005380672, 103.804928738, 103.028923829, 103.068459366, 103.321502637, 101.537709817, 101.015405649, 100.768736198, 99.874410797, 100.124034811, 99.371922085, 99.056343955, 97.200430181, 97.115269378, 97.290272423, 98.875784872, 98.993938966, 100.021854835, 100.425477307, 100.543126123, 99.666377934, 100.495926174, 101.512865923, 101.792688975, 103.170180736, 102.137784322, 102.137784322, 102.651644853, 102.915688593, 102.888034212, 102.240079965, 101.050133935, 102.18266283, 102.991819311, 102.913523402, 101.720044479, 100.559995133, 98.473162811, 96.272847687, 94.564154735, 95.830265979, 96.078739418, 96.481945898, 96.481945898, 96.481945898, 96.481945898, 95.17258562, 94.423206271, 95.161526303, 94.466644023, 94.700332474, 94.921543173, 93.409748685, 95.448892013, 95.215014844, 94.904306872, 94.149921406, 94.341448491, 94.74116672, 93.598582979, 93.057333896, 92.680466855, 91.987197815, 91.080090278, 89.877153102, 90.500718003, 92.103917243, 90.991424991, 89.56086474, 88.289828549, 88.488390984, 89.211684548, 89.880964001, 90.378988401, 90.35751912, 93.300598295, 94.201009365, 93.391589083, 91.549332044, 91.549332044, 91.549332044, 90.989657529, 91.513325341, 91.465076279, 90.872712857, 91.837491183, 92.83592839, 92.475601624, 91.432850036, 90.447819969, 91.781305792, 92.387281306, 91.933425182, 93.545258806, 92.968492066, 91.936862702, 91.917026954, 91.280570338, 90.9751404, 90.616372084, 89.676025717, 92.120851188, 92.187322759, 91.830683108, 93.217300328, 94.092175535, 93.750034751, 93.284553153, 94.242511229, 94.73701491, 94.072692873, 93.911991859, 93.655600355, 94.088951084, 92.021865224, 90.858818702, 90.019193293, 89.138061962, 89.73804921, 88.634201489, 87.20686366, 87.317211297, 85.441613967, 86.768468259, 86.014257307, 86.845617651, 88.715768521, 89.072734878, 88.540455003, 89.016411499, 89.872473692, 89.497418755, 87.608247889, 86.852326294, 87.346482977, 87.165727058, 86.442908333, 85.915141472, 85.378419607, 85.99674503, 85.482876382, 84.793801766, 83.826728378, 85.309553542, 85.05143719, 84.243944679, 84.944910597, 84.661934118, 84.661934118, 84.661934118, 84.661934118, 84.661934118, 84.661934118, 84.661934118, 84.739379778, 83.950008314, 84.249135456, 85.064596763, 83.784790228, 82.469486329, 82.667860045, 81.96246837, 80.610441449, 80.321095208, 79.007633851, 79.701536011, 79.771751516, 79.735472897, 81.668822185, 82.767050961, 82.071444246, 81.501361798, 80.595177561, 81.753520323, 83.469410963, 83.015201752, 82.874444036, 83.062872483, 82.326839397, 82.26263245, 81.938900863, 82.754094312, 81.493963216, 81.491424646, 81.469565753, 81.396921256, 80.011533752, 79.556068446, 78.862945511, 79.142076596, 78.406469648, 78.275933176, 77.793375587, 76.98539606, 75.441931339, 76.02697329, 75.424321659, 75.556656031, 76.083016634, 75.858632215, 74.402625389, 73.861520381, 73.719293501, 72.883367383, 73.097485915, 72.44830804, 73.609751469, 73.870146649, 73.682880952, 73.688611505, 76.365272737, 76.475064364, 75.045147381, 74.4667674, 73.446798007, 72.762291193, 71.714363034, 72.052843083, 71.913173035, 72.785400094, 72.223850569, 72.22961156, 70.075591348, 71.651424357, 71.307654099, 69.916848543, 70.321885391, 70.498426594, 71.637041157, 70.587197401, 68.571958433, 66.700403334, 66.003370068, 66.36162093, 64.834461093, 65.381668002, 68.456379434, 69.44614776, 70.173045241, 70.173045241, 70.173045241, 70.173045241, 70.173045241, 70.173045241, 70.173045241, 70.36723468, 71.530563266, 72.10451749, 72.413271311, 71.95935431, 73.181727475, 71.957156651, 74.094898359, 74.641328073, 74.930820418, 74.996721775, 75.003692189, 73.969075795, 74.486548359, 76.967157318, 77.81750722, 77.578731484, 77.129536507, 77.052330296, 78.343356457, 77.701978952, 77.830784489, 77.447427962, 76.29069844, 75.658160273, 76.21891028, 74.653704362, 75.172443168, 77.340984568, 77.182826183, 76.889867908, 76.889867908, 76.889867908, 75.633703962, 76.163987072, 75.375354248, 75.158930508, 74.412349471, 75.946197659, 74.50759353, 75.457347419, 75.329400248, 74.376218985, 74.227386953, 73.664147077, 73.61323769, 73.78389209, 75.468589367, 77.281185114, 76.17676312, 76.17676312, 76.17676312, 76.17676312, 77.762606333, 77.92100011, 76.965030682, 78.085871196, 77.53553724, 77.104215743, 77.138653849, 76.350481661, 76.504948872, 77.15068111, 77.708884431, 76.898987279, 77.624316164, 76.474106566, 75.369816473, 75.227855421, 75.838640216, 75.594949678, 75.115326359, 75.439981247, 76.166986278, 75.826899077, 75.437785617, 74.455969854, 74.455969854, 74.312773, 74.308862669, 74.008944127, 73.978404177, 74.32401089, 74.355007417, 73.073802742, 72.75434269, 72.280585882, 71.614459857, 72.038258988, 71.174039281, 71.11915057, 71.175143184, 70.869423065, 70.674074935, 70.236247718, 69.349747038, 70.193574987, 69.829822876, 71.146031813, 71.018451933, 70.985198899, 71.811762138, 71.846888154, 72.540181544, 72.765503469, 72.322268348, 70.147142088, 69.448475289, 69.09857472, 69.804033359, 68.971171383, 68.528185858, 70.43077401, 69.60757321, 68.728193106, 67.857246493, 68.395407084, 68.365902042, 68.15707372, 67.750155774, 67.571623894, 67.740470247, 66.941896213, 67.550808026, 67.535318894, 67.469257228, 66.881792374, 66.714918435, 66.33890773, 66.273091601, 66.269972671, 65.937474799, 65.321815788, 65.838350848, 67.304061464, 66.407238078, 66.024250871, 66.121562718, 65.264236314, 64.627777669, 64.54781779, 65.021757229, 64.776477802, 64.301375613, 64.301375613, 64.301375613, 64.401930174, 64.910616161, 64.927245722, 64.873801824, 67.689132693, 68.595625372, 71.182651344, 75.855357034, 83.612423157, 83.612423157, 83.612423157, 83.612423157, 83.612423157, 83.612423157, 91.058312554, 82.94236042, 83.411348532, 80.056838398, 81.526272657, 79.270744144, 77.902201299, 77.09880175, 80.836043407, 81.62325171, 82.158656603, 82.749790309, 81.338842591, 83.108530216, 83.31537192, 82.113891732, 81.290402781, 81.04550485, 80.681732447, 82.022310438, 84.158593128, 83.602108567, 85.429481186, 84.941840369, 86.581334461, 86.14312372, 86.624055894, 84.432289928, 82.270335416, 81.383201615, 82.732466751, 82.898608137, 82.916514085, 80.175031048, 79.96241212, 79.381310939, 80.850000469, 80.959353782, 81.820442383, 81.604296648, 80.906429368, 80.497819042, 81.731957698, 81.713950288, 82.241569016, 82.027202918, 83.017360856, 80.826944328, 80.159296379, 80.599081805, 80.673459266, 80.69843506, 80.004295479, 80.112313558, 81.075606486, 81.133829226, 80.868005849, 80.887508803, 79.716909477, 77.613001163, 77.006106407, 76.689180867, 77.186042516, 76.937027273, 76.115677132, 76.129236464, 78.379533615, 77.496573945, 77.575586173, 77.810137047, 78.781366304, 77.970456566, 77.724718532, 78.255596207, 77.631300782, 77.631300782, 77.631300782, 77.631300782, 77.631300782, 77.631300782, 77.631300782, 77.133931824, 78.592562449, 79.963211637, 79.962824054, 79.274725499, 80.096386111, 79.925358333, 80.88712122, 80.439880394, 81.11121343, 81.173819312, 82.40184592, 81.882518636, 81.04315297, 81.687539826, 81.835894989, 80.177307847, 80.261082684, 79.810595086, 79.973108204, 81.49683458, 81.355094715, 81.194513426, 81.364613845, 81.140888926, 80.824503162, 83.188171506, 82.814847505, 83.254391452, 83.38708094, 82.684775727, 81.086089501, 81.624032964, 81.589874893, 81.398134738, 81.758755743, 81.355618257, 80.686288074, 80.714545137, 80.291535377, 79.449641286, 79.449641286, 73.228180667, 74.052178955, 74.657523378, 76.03120221, 76.724174982, 76.923037743, 76.855176148, 76.874748096, 76.891109798, 77.337650539, 77.223349957, 77.533329435, 77.28072042, 77.594082628, 77.371993271, 77.040294917, 77.143049166, 77.143049166, 77.143049166, 77.143049166, 77.932140596, 78.299009609, 79.074661432, 78.899100348, 80.15308084, 80.019662858, 80.923385635, 80.092096314, 79.959865433, 79.460071542, 80.109385375, 80.832796635, 80.521731518, 80.153247237, 78.55265962, 78.470985039, 78.997258385, 78.323141242, 78.323141242, 78.459385945, 78.819893314, 79.149444739, 78.995168276, 79.025547916, 78.60215666, 79.160946429, 79.258550486, 78.623563034, 78.616048786, 78.320752836, 78.572864688, 77.98496152, 77.8973352, 78.836648687, 80.007852724, 79.590796732, 79.510161118, 80.107155249, 80.181256734, 79.909942253, 80.841544657, 80.15776025, 80.946595997, 80.917620585, 81.045202494, 81.432359774, 81.349629992, 81.964124224, 81.825584459, 82.692432022, 83.384497727, 83.926702578, 84.707563441, 84.714290347, 85.178704568, 84.749797858, 85.170508498, 85.964261075, 85.622408442, 83.799104435, 83.312746093, 83.740887782, 84.189396878, 84.483018712, 84.259569769, 84.107998273, 84.690540209, 85.170644456, 86.755308685, 86.816837046, 87.301419809, 88.11536528, 87.859537902, 88.828985493, 89.225836416, 91.16522673, 93.701820185, 93.609299356, 92.402668977, 94.043965028, 95.809857987, 96.497704918, 96.903616364, 93.659636499, 97.312547309, 97.515387366, 96.551445083, 96.957372764, 99.826141442, 99.093267871, 100.095469304, 100.093783012, 101.083182017, 100.298703032, 100.405631413, 101.003567107, 101.270417276, 102.587993916, 103.926144945, 102.387643727, 104.458033178, 104.907930269, 104.907930269, 104.907930269, 104.907930269, 104.907930269, 104.907930269, 104.907930269, 106.125849269, 102.718116424, 101.511506337, 98.953384754, 101.019665009, 101.281440067, 98.611264262, 99.595969652, 101.760886843, 101.170836746, 101.370218991, 103.298872636, 104.672038072, 104.241560736, 106.020245978, 104.589689786, 102.756162505, 102.653209392, 101.093449934, 101.455063234, 103.379469694, 102.927995889, 102.835742918, 101.658337546, 101.778709592, 103.448487952, 101.357607311, 100.501614112, 99.750108128, 100.270665126, 99.437971576, 96.984069347, 97.222441267, 98.30674342, 99.689007935, 99.835593608, 101.16088539, 100.622473174, 100.103022108, 100.917340957, 101.897858011, 103.017657529, 102.596354354, 102.84266666, 101.947247502, 102.886418943, 101.846496106, 100.079048754, 102.572971507, 101.121483781, 101.539375817, 103.180556202, 103.527039544, 103.63334495, 104.108852986, 103.458457571, 104.145253359, 103.246972984, 103.246972984, 105.954472463, 107.210409135, 107.170991293, 106.176210763, 106.720343385, 107.027274955, 106.251836202, 106.379338971, 107.048535225, 106.886192562, 105.651840837, 106.273991363, 106.366652209, 105.431281521, 105.68755533, 105.95053981, 106.603595548, 107.349998013, 106.647851081, 104.143621856, 105.432770978, 105.793726806, 104.830734204, 103.957997808, 106.134094041, 106.288630247, 105.769824476, 106.101806922, 104.715918197, 104.715918197, 104.715918197, 104.715918197, 104.715918197, 104.715918197, 105.729925705, 106.635486967, 106.277694712, 105.30769517, 105.957761849, 103.867494036, 102.439693542, 103.727584539, 103.903468271, 102.663899389, 104.705226171, 105.498958456, 104.764289014, 104.43618646, 105.178780055, 104.192376198, 105.159975157, 103.146692369, 103.55259367, 100.084468834, 101.194982585, 103.010957004, 101.475323091, 102.176266689, 101.928103722, 100.403967442, 102.634976737, 101.122662765, 100.310675504, 100.362993178, 104.989978229, 104.627636435, 107.056175285, 107.35082594, 109.01526133, 108.502029862, 110.492163165, 110.442798024, 110.895322972, 111.072288285, 112.183043514, 111.984546014, 111.530635101, 111.342951382, 110.52943205, 112.190849971, 112.282066004, 112.282066004, 112.282066004, 112.282066004, 114.516076534, 115.538379545, 114.643544806, 117.11015003, 117.742870829, 119.603175863, 117.405642817, 115.997852585, 114.967353504, 115.218326957, 115.367047382, 113.784939986, 115.981058656, 119.370607549, 118.526448835, 119.253447778, 118.313162288, 115.938095745, 118.787878923, 119.975404078, 118.750332033, 115.166583556, 111.918230694, 114.563493611, 112.737535368, 111.887911931, 113.22299476, 117.751255618, 117.996054117, 119.85950649, 121.81691233, 124.507195801, 119.821387356, 121.581237261, 124.361245278, 119.590767106, 121.829108018, 124.277519143, 122.446656245, 116.823238869, 117.137222022, 115.85360053, 114.522415857, 119.02707674, 115.17146386, 112.535214794, 116.156629886, 115.369963389, 112.296136702, 106.089828362, 107.652658049, 113.356120533, 111.652644737, 111.725226327, 109.752946212, 111.54068589, 105.777628904, 106.769552275, 104.076774877, 105.70238699, 103.823177626, 107.220374696, 109.178243202, 108.898574371, 110.579334937, 110.401839994, 109.460288264, 110.74503598, 109.964984781, 110.308836208, 113.035063475, 112.363762907, 107.141445667, 107.123610742, 108.402922144, 105.888291072, 105.468548377, 106.396374378, 107.810988919, 106.944196145, 106.998754092, 106.025128311, 104.2757391, 104.331411095, 103.966741771, 105.320450926, 105.437454446, 104.685893672, 103.923577966, 102.823031806, 102.147780322, 103.688671976, 102.939327124, 104.59560094, 105.455189939, 105.664190746, 105.055623902, 102.385141683, 102.385141683, 98.934918738, 99.174061765, 99.079146441, 99.079146441, 99.079146441, 99.079146441, 99.079146441, 99.079146441, 97.085222532, 97.240065151, 95.738875433, 95.453792609, 93.112188111, 91.468195209, 91.526383453, 91.02165041, 90.253137427, 89.196128452, 86.311813823, 88.710699498, 87.635636441, 85.81035799, 87.525501873, 85.348951092, 83.036754231, 83.852984618, 82.684347559, 86.645157884, 87.210165221, 84.645456749, 84.679012139, 85.142929198, 86.599193737, 85.542984279, 83.896454837, 81.631630411, 81.211092256, 81.503393059, 81.465267838, 79.977742971, 80.736850461, 81.003881232, 78.705213265, 84.863215724, 87.009447742, 85.50400881, 85.451851445, 84.941331031, 83.037450258, 82.036592177, 82.699871188, 82.15096987, 82.886643782, 82.173033715, 82.429086338, 82.513865645, 83.160537417, 83.435695264, 83.093122253, 83.123641911], "value": [100.0, 99.024837149, 100.077679923, 97.873592621, 96.714294549, 96.851799796, 96.867653893, 96.751374115, 97.549918856, 97.831347823, 96.960719412, 97.782255873, 98.314190354, 99.735690084, 100.176154294, 100.252353753, 100.765625469, 99.800348003, 100.716756057, 100.770247238, 101.943565223, 102.462163803, 102.398520191, 102.825596965, 103.768674478, 103.768674478, 103.768674478, 103.768674478, 103.768674478, 103.768674478, 103.474783365, 102.903635292, 103.432873546, 102.892913631, 101.785469326, 100.624191835, 101.225853423, 100.853275108, 101.632990765, 101.426400258, 101.566238644, 101.978321021, 101.26810759, 100.889900228, 100.057970057, 103.905968899, 102.944514407, 102.951469315, 101.975043852, 101.40071231, 102.14112536, 104.013642301, 104.481012563, 105.472263763, 104.023970421, 103.294960702, 102.94032366, 102.464883456, 100.770017672, 102.228901495, 101.369746691, 102.46531682, 101.68831613, 102.714618284, 101.782730934, 101.645394347, 102.431697138, 103.399785614, 102.127133557, 101.092168807, 101.159403485, 100.662276337, 101.597529872, 101.60061027, 102.33812798, 103.409628834, 103.409628834, 103.083488407, 103.697436452, 103.850008714, 104.708746552, 104.361565714, 104.867432761, 107.289312446, 108.163194601, 106.984622369, 107.508224547, 105.387033935, 104.501087861, 104.890485386, 103.98726097, 105.337328247, 106.873641345, 106.873641345, 106.873641345, 106.873641345, 108.677660996, 109.175889123, 112.302802952, 111.094836924, 108.701339072, 108.373631507, 106.852404163, 108.246037413, 107.514450935, 106.623332602, 107.135664973, 105.887168863, 106.159621338, 104.283239258, 101.926214263, 101.837070103, 102.39693197, 103.001922262, 102.168352336, 102.087880142, 103.41736614, 103.42578043, 103.098541367, 103.443337531, 105.114255851, 105.17550542, 104.456268646, 104.427324612, 103.573531809, 104.146223595, 104.498515787, 102.231787465, 101.277018493, 101.277018493, 101.277018493, 99.606484345, 101.236575084, 101.273314987, 100.781889505, 101.351119063, 103.22867474, 102.151727553, 101.709881263, 101.858679743, 101.751559174, 102.226547274, 101.510716508, 102.710495469, 103.309952756, 102.177965991, 101.617710582, 101.89655342, 101.285580361, 101.020298304, 100.695816374, 104.161241417, 103.977998692, 103.959113389, 107.26621297, 107.896776427, 107.342075106, 106.131886038, 107.40605604, 107.799611518, 106.936680591, 106.59485707, 106.297702842, 106.655877073, 104.037205594, 103.464656701, 104.086365476, 103.510839255, 103.148200204, 102.560795122, 100.872628913, 102.355153331, 101.325431115, 100.774953337, 101.057017125, 102.845890116, 102.46752112, 101.665375944, 101.20505429, 102.585941951, 103.397581313, 103.557485626, 102.839059361, 102.550422495, 102.990174582, 102.706037675, 102.434897005, 103.101736548, 102.327558581, 102.317115679, 102.783195219, 102.67271315, 101.984425598, 103.585747991, 102.67710301, 102.095090383, 101.967564222, 101.805031614, 101.805031614, 101.805031614, 101.805031614, 101.805031614, 101.805031614, 101.805031614, 101.564381034, 100.482538005, 100.305723123, 101.617797255, 101.090151907, 100.740951827, 101.324269231, 100.780219296, 98.563470736, 98.048083734, 96.996794043, 97.184126788, 97.417033035, 97.798859573, 97.893796756, 96.92617444, 97.040029722, 96.707990859, 96.802033204, 96.99528781, 97.663289238, 97.344712771, 96.781740053, 96.923885809, 96.223445324, 96.1180301, 96.39520273, 96.991270408, 96.485312003, 96.127707003, 96.24859918, 96.549513133, 95.983717692, 96.164606196, 95.419613542, 95.204592347, 94.164237485, 94.499487928, 94.55471725, 94.105759104, 92.547805913, 92.254737021, 92.267309264, 92.272947681, 92.72126398, 93.473668331, 92.203590691, 91.881479378, 91.594407308, 91.677172817, 91.66061831, 90.847861571, 91.376809354, 91.879682674, 91.594545516, 92.154299627, 93.33382526, 93.772385011, 93.176610147, 93.685417041, 93.520670763, 93.804519542, 93.088009449, 93.234451366, 92.616410958, 92.582165827, 92.747743696, 94.016556381, 92.874107973, 93.43408228, 93.193743254, 92.257887695, 92.615764426, 94.837462707, 97.336396866, 98.272107189, 98.609735278, 97.649880719, 97.467668698, 96.846121556, 96.688592546, 97.417623347, 99.184753175, 99.505287979, 99.588995176, 99.588995176, 99.588995176, 99.588995176, 99.588995176, 99.588995176, 99.588995176, 102.027715155, 103.450828873, 104.380230821, 104.323439046, 102.478174849, 103.037507309, 102.254296629, 103.204968554, 103.483713007, 103.468456249, 104.487637177, 103.985939796, 104.342476612, 104.687654606, 104.511345706, 103.42773174, 102.391738629, 102.343138605, 102.471323011, 102.826861919, 101.952579196, 102.356378463, 102.420966107, 101.730727246, 101.752177596, 102.438024253, 102.134699859, 102.014805591, 103.720641341, 103.724848487, 103.574077614, 103.574077614, 103.574077614, 103.434480507, 102.666004205, 102.232583918, 102.300273043, 101.392792289, 103.860988051, 103.627840526, 105.256703791, 105.847229094, 105.726606305, 104.732818169, 103.657953472, 103.960596197, 104.575321954, 105.076588314, 105.545342999, 105.390123703, 105.390123703, 105.390123703, 105.390123703, 106.180891315, 106.214590642, 105.81312217, 106.548522252, 107.556000007, 107.973657555, 107.272282409, 106.762123887, 107.639430789, 109.035654853, 109.178587692, 109.2926538, 109.450838712, 108.424887934, 107.560638174, 108.372045628, 108.104667026, 107.239686404, 106.895168998, 106.955858707, 107.382649696, 106.490765363, 106.848897428, 107.042592426, 107.042592426, 105.40181282, 105.503639321, 104.789263253, 105.49150747, 104.549615266, 105.230767537, 105.11259267, 105.114337838, 104.798579409, 104.791743969, 104.906782218, 104.69869719, 105.531405074, 106.709848468, 107.100314177, 106.555228854, 105.153115724, 104.873565448, 105.648935752, 104.9024884, 104.739246012, 105.212805182, 105.625864386, 105.319740694, 105.169663204, 105.720895269, 105.748283878, 104.612382781, 103.953486683, 103.745120555, 103.019472336, 102.653082929, 103.248265138, 102.398182869, 103.388307322, 103.487543008, 102.574102913, 101.420272256, 100.652009123, 100.79579932, 100.819889677, 100.772674076, 100.663665445, 101.044159096, 100.77156607, 102.050959866, 102.662157806, 103.73968125, 103.315211688, 102.89479935, 103.221443416, 104.09976931, 104.203376117, 104.06933544, 103.261601039, 101.204883287, 101.363014321, 100.079476627, 99.275605023, 99.224210387, 98.799288721, 97.077275606, 97.339456182, 96.045520093, 96.309694143, 96.344386694, 96.344386694, 96.344386694, 97.545639093, 98.032124224, 98.600353531, 99.712061201, 103.751407848, 105.447920415, 109.427104416, 110.798725113, 118.043890644, 118.043890644, 118.043890644, 118.043890644, 118.043890644, 118.043890644, 122.537473108, 113.846085012, 117.853491556, 115.654756885, 118.483879325, 115.555066752, 116.442872777, 114.752830219, 116.441404025, 115.965991931, 116.689166461, 117.33343125, 116.49138847, 116.296756469, 116.12770466, 115.453186374, 114.144298053, 113.793149006, 114.669788293, 115.478593221, 117.356326928, 116.25282975, 119.431288136, 117.812043211, 116.654630858, 115.217541734, 116.182680992, 115.425364401, 114.384213086, 115.546418211, 114.983834349, 114.922289624, 114.828666588, 111.679281075, 111.418461497, 111.713111582, 113.055371278, 112.729739176, 113.304251091, 114.474315332, 114.419046187, 114.152747481, 115.440578993, 115.475943844, 116.306318589, 115.922154227, 116.863692712, 114.462541884, 114.642814308, 114.646824683, 115.525052191, 114.963103149, 114.124878658, 115.470171903, 117.035152619, 117.199292188, 117.193358614, 118.380752732, 117.0762613, 114.062902911, 113.137555845, 113.372179151, 113.675995472, 114.19459171, 111.654637886, 110.664405677, 112.545348621, 112.573107347, 113.318135138, 113.037013039, 112.447181119, 110.957022466, 112.489767923, 112.99224536, 113.948391727, 113.948391727, 113.948391727, 113.948391727, 113.948391727, 113.948391727, 113.948391727, 112.163240982, 112.506013219, 113.290420921, 113.466610353, 113.754298503, 114.270383572, 114.14613458, 114.956087336, 114.751405974, 114.482331396, 113.852969645, 113.853803578, 113.853412379, 112.578148425, 113.447413496, 114.261311036, 112.968520434, 112.94793447, 112.901142863, 113.910637518, 114.350473936, 114.234571302, 113.490433664, 113.910878797, 113.538267687, 113.886561216, 115.836498062, 115.86835852, 116.140169148, 116.656600908, 115.624735297, 114.746198577, 115.445598989, 115.8145511, 114.949947622, 115.20678962, 114.840885112, 114.617548012, 114.295434357, 114.696256297, 114.445694563, 114.445694563, 107.595426768, 110.307807956, 110.348338037, 111.278962775, 111.009000386, 111.436145093, 112.400834589, 113.280282544, 113.283936857, 113.126848239, 113.477765378, 113.195151101, 113.887088281, 113.613012447, 113.969671074, 113.687136443, 112.486286955, 112.486286955, 112.486286955, 112.486286955, 113.064827985, 114.206109824, 114.795496668, 115.347511132, 116.076221009, 116.939526738, 118.432168451, 117.8015558, 116.856355975, 116.724285348, 117.208704387, 117.736923649, 118.155248812, 117.00976217, 116.594182427, 116.658196156, 116.819360739, 116.897406094, 116.897406094, 117.364755273, 117.571903298, 117.414662416, 117.584925302, 117.799039946, 117.630868921, 118.465743625, 118.283646386, 117.80828817, 118.510544099, 118.73072584, 118.732370281, 118.656290291, 119.488105679, 120.668022511, 122.113373662, 122.083328648, 120.284275115, 119.927295565, 120.709407608, 121.417911007, 121.570326321, 122.816395592, 123.00680405, 122.746026637, 123.742201789, 122.855119599, 123.227299687, 122.413029688, 121.727168975, 121.537999704, 122.173850203, 122.823247429, 123.383699608, 123.872100912, 123.904249498, 123.010331868, 123.207992733, 122.586733719, 123.159915089, 121.214876428, 120.859998107, 121.30109011, 122.752796487, 122.816065298, 122.945577906, 122.921056528, 122.456382492, 122.850900741, 122.367425733, 122.52276684, 122.501264955, 122.692059927, 122.118705211, 123.231963622, 123.805646289, 124.843986593, 126.082508302, 125.380414006, 122.758887009, 123.49977793, 122.882070159, 122.733194376, 121.144402061, 121.020272537, 121.124429833, 120.98380905, 121.276318083, 121.080627268, 122.200346316, 120.795815718, 120.222753815, 119.101284913, 119.264916157, 116.973877283, 117.264809807, 116.637277555, 117.126023208, 117.308253969, 116.726946437, 116.90958011, 117.661989146, 117.225111316, 117.225111316, 117.225111316, 117.225111316, 117.225111316, 117.225111316, 117.225111316, 118.256817637, 118.70010457, 118.530176663, 120.036142563, 120.987845192, 121.759233231, 120.405008002, 120.691838794, 121.193395625, 121.525350158, 122.473351624, 122.064839229, 122.813664227, 122.126294939, 122.175344724, 122.279096766, 121.32598629, 122.407021154, 123.150779306, 123.250492864, 124.238576992, 124.35846189, 125.336679372, 124.923022829, 125.372929691, 125.867498819, 125.038248478, 123.82886289, 123.009048173, 123.961744026, 124.071982474, 121.963366447, 121.328940193, 122.439917, 122.067495634, 122.03828221, 122.997436359, 122.932274801, 122.479423406, 122.460983179, 123.664477358, 123.992295021, 122.909639141, 122.347118527, 122.031599034, 122.53745671, 123.147827745, 122.366357549, 123.475097261, 124.272630037, 124.20409761, 123.965302296, 124.393123988, 124.144911791, 124.602724618, 124.666164433, 124.578943472, 124.585181573, 124.585181573, 125.840578712, 128.248274508, 127.390593142, 125.856941134, 125.813684372, 125.658673559, 126.184013879, 124.730585758, 124.43251561, 123.029755948, 124.549896367, 123.115911067, 122.689768954, 121.742212565, 122.932471571, 122.419911978, 122.678977017, 124.812444717, 123.514460773, 121.56531101, 121.810295231, 124.062010416, 124.231214488, 123.616968944, 124.620281719, 124.599810538, 124.672435328, 123.980067127, 122.334953881, 122.334953881, 122.334953881, 122.334953881, 122.334953881, 122.334953881, 123.353638197, 123.468278219, 122.772665643, 123.119361582, 124.138950106, 124.630082775, 123.217913256, 124.265330781, 124.488831857, 123.484720286, 123.53639368, 124.764463116, 125.396113497, 125.006477036, 124.079138838, 124.307367095, 124.080926172, 122.959792248, 121.967842981, 118.275616267, 119.823735608, 120.609267713, 119.706040955, 119.695443446, 119.725476747, 119.627620798, 120.617339997, 120.557331958, 119.325031952, 118.935060512, 120.934300133, 119.992283777, 120.471863194, 120.279299627, 121.121075361, 121.430851024, 121.520871282, 120.778216452, 121.218774362, 121.535973434, 121.131904778, 121.31014859, 120.860119918, 120.384782784, 121.150867384, 121.965594173, 121.264137039, 121.264137039, 121.264137039, 121.264137039, 121.421773804, 120.888208937, 120.536570305, 121.113530142, 120.722846579, 120.403712595, 119.639284148, 118.690856346, 117.834608595, 118.245318263, 117.224352343, 116.61496282, 116.506970837, 117.545154193, 116.629001473, 115.642404838, 117.000235188, 118.27016525, 118.536506121, 118.304028552, 117.39838901, 117.697428956, 117.301282664, 117.404973801, 117.583355821, 117.239264752, 118.511246852, 117.966362984, 116.459467107, 116.440153125, 113.211288642, 116.215113021, 115.309515644, 113.521425051, 113.54893547, 111.76378004, 112.765279714, 111.404549339, 113.496353183, 113.582501274, 115.309906843, 113.997905329, 113.994365799, 114.062270434, 113.519368329, 113.589186793, 114.836642829, 116.153348101, 114.659153305, 114.709076846, 117.921534399, 117.102293597, 118.209103082, 119.290402649, 118.091375633, 118.117026101, 118.573187461, 119.398061996, 121.125912641, 120.122808349, 120.093046779, 118.003815009, 117.900515071, 117.848562918, 117.485401487, 118.386438, 117.844871125, 117.501934912, 117.226357531, 116.405528507, 116.853847149, 117.383221268, 117.927538248, 117.936146967, 117.964308604, 118.851529002, 118.705571984, 119.676436332, 119.389610225, 119.393747095, 120.295828367, 121.405088116, 120.319105874, 120.758075564, 121.34754908, 119.718292274, 120.494681569, 120.758722096, 119.590339776, 119.702576385, 118.682517016, 117.948543522, 117.791867185, 118.058421224, 118.623073521, 118.714316568, 117.948124213, 117.463997987, 117.463997987, 116.938376567, 116.892299425, 117.997326261, 117.997326261, 117.997326261, 117.997326261, 117.997326261, 117.997326261, 118.602000315, 118.594928282, 119.864347677, 119.285017222, 119.351975484, 118.746671295, 118.972615607, 119.850145048, 118.548298308, 117.41503019, 116.94628019, 116.803389516, 118.520148384, 118.621183117, 118.149277758, 119.401906052, 119.835014786, 119.779811231, 120.803086864, 120.113834199, 119.227513324, 119.750082456, 120.07753703, 119.336524298, 118.486774666, 118.278211767, 119.537188259, 121.306424002, 121.743960076, 121.889059736, 121.917549324, 123.061525048, 121.735592636, 121.844849573, 121.465974596, 121.881263868, 121.222447415, 121.42569282, 120.626707689, 120.384126882, 120.400496331, 121.081191812, 120.77973674, 120.48464392, 120.587297326, 120.317651176, 120.411428818, 119.791943083, 119.315167649, 119.02656592, 119.601155138, 119.041546262], "cgb5": [100.0, 100.063074287, 100.03815605, 100.184550693, 100.193895032, 100.139386388, 100.17131288, 100.200903286, 100.172091575, 100.316150132, 100.371437471, 100.532627317, 100.503815605, 100.67590718, 100.623734621, 100.418159165, 100.42049525, 100.362093132, 100.256969319, 100.284223641, 100.306027099, 100.232829777, 100.218034574, 100.240616726, 100.33795359, 100.33795359, 100.33795359, 100.33795359, 100.33795359, 100.33795359, 100.33795359, 100.325494471, 100.363650522, 100.429839589, 100.465659555, 100.41738047, 100.432175674, 100.465659555, 100.473446504, 100.513159944, 100.520946893, 100.524061673, 100.528733842, 100.519389503, 100.531069927, 100.425946114, 100.445413487, 100.443856097, 100.446192182, 100.429839589, 100.415823081, 100.422831335, 100.444634792, 100.431396979, 100.500700825, 100.578570316, 100.632300265, 100.647095468, 100.685251518, 100.681358044, 100.714841925, 100.690702383, 100.736645382, 100.791154026, 100.857343093, 100.809064009, 100.804391839, 100.784145772, 100.742096247, 100.749883196, 100.768571874, 100.790375331, 100.817629653, 100.825416602, 100.817629653, 100.851892229, 100.851892229, 100.883040025, 100.994393397, 101.029434667, 101.055131599, 101.032549447, 101.005295125, 100.983491668, 101.024762498, 101.083943311, 101.068369413, 101.114312412, 101.140009344, 101.147796293, 101.148574988, 101.291076156, 101.335461766, 101.335461766, 101.335461766, 101.335461766, 101.422675596, 101.603332814, 101.55349634, 101.590873696, 101.72325183, 101.861859523, 101.806572185, 101.861080829, 101.806572185, 101.797227846, 101.76608005, 101.833047812, 101.958417692, 102.211493537, 102.151534029, 102.024606759, 102.01993459, 102.125837097, 102.178788351, 102.262887401, 102.124279707, 102.22628874, 102.264444791, 102.361781654, 102.31505996, 102.375019467, 102.432642891, 102.546332347, 102.620308363, 102.349322535, 102.132066656, 102.18190313, 102.289363028, 102.289363028, 102.289363028, 102.350879925, 102.291699112, 102.3088304, 102.282354773, 102.420962467, 102.467684161, 102.597726211, 102.631210092, 102.641333126, 102.635103566, 102.647562685, 102.6452266, 102.631210092, 102.599283601, 102.670923532, 102.734776515, 102.761252141, 102.758916057, 102.862482479, 102.890515496, 102.632767482, 102.651456159, 102.738669989, 102.667808753, 102.575144059, 102.64834138, 102.652234854, 102.696620464, 102.73088304, 102.774489955, 102.795514717, 102.81498209, 102.77526865, 102.804859056, 102.85625292, 103.06883663, 103.124123968, 103.091418782, 103.143591341, 103.237813425, 103.180190002, 103.170066968, 103.145927426, 103.096869646, 102.968384987, 102.842236412, 103.039246223, 103.059492291, 102.949696309, 102.774489955, 102.696620464, 102.571250584, 102.653013549, 102.653013549, 102.670923532, 102.77526865, 102.827441209, 102.776047345, 102.665472668, 102.653792244, 102.613300109, 102.688833515, 102.614857499, 102.593832736, 102.477807195, 102.245756113, 102.695841769, 102.695841769, 102.695841769, 102.695841769, 102.695841769, 102.695841769, 102.695841769, 102.782276904, 102.709079583, 102.522192805, 102.507397602, 102.592275347, 102.603177075, 102.552561906, 102.533094534, 102.35010123, 102.429528111, 102.52452889, 102.476249805, 102.596168821, 102.717645227, 102.670923532, 102.807973836, 102.839121632, 102.860146395, 102.936458496, 102.929450241, 102.90063853, 102.927892852, 102.938015885, 102.94346675, 102.947360224, 103.07039402, 103.061828376, 103.059492291, 103.118673104, 103.128017443, 103.073508799, 103.02600841, 102.908425479, 102.85469553, 102.839900327, 102.830555988, 102.793178633, 102.866375954, 102.94346675, 102.869490734, 102.858589005, 102.844572496, 102.899859835, 102.951253699, 103.095312257, 103.085967918, 103.227690391, 103.131132222, 103.222239527, 103.305559882, 103.295436848, 103.224575611, 103.262731662, 103.40056066, 103.564086591, 103.664538234, 103.757202928, 103.849088927, 103.762653792, 103.73539947, 103.815605046, 103.922286248, 103.895810621, 103.912163214, 103.898925401, 103.924622333, 103.891138452, 103.786014639, 103.861548045, 103.838965893, 104.014172247, 104.062451332, 104.001713129, 103.965114468, 104.097492602, 104.169911229, 104.205731195, 104.475159632, 104.500856564, 104.405855786, 104.396511447, 104.519545242, 104.363027566, 104.314748482, 104.500856564, 104.500856564, 104.500856564, 104.500856564, 104.500856564, 104.500856564, 104.500856564, 104.502413954, 104.567045632, 104.612209936, 104.741473291, 104.75081763, 104.780408036, 104.78897368, 104.82868712, 104.765612833, 104.769506307, 104.773399782, 104.913564865, 105.003893475, 104.962622644, 104.896433577, 104.797539324, 104.768727613, 104.711882884, 104.776514562, 104.872294035, 104.954835695, 104.936147018, 104.954835695, 104.980532627, 104.930696153, 104.91901573, 104.961065255, 104.948606136, 105.028811712, 105.066189067, 105.172870269, 105.172870269, 105.172870269, 105.302912319, 105.400249182, 105.411150911, 105.430618284, 105.566889893, 105.552094689, 105.495249961, 105.522504283, 105.605045943, 105.673571095, 105.736645382, 105.884597415, 105.605045943, 105.679021959, 105.5045943, 105.068525152, 105.366765301, 105.366765301, 105.366765301, 105.366765301, 105.532627317, 105.661890671, 105.680579349, 105.587914655, 105.569225977, 105.681358044, 105.739760162, 105.738981467, 105.689144993, 105.612054197, 105.738202772, 105.683694129, 105.728858433, 105.802055755, 105.804391839, 105.837097025, 105.893163059, 105.934433889, 105.916523906, 106.027098583, 106.05201682, 106.082385921, 106.062139854, 106.100295904, 106.100295904, 106.100295904, 106.086279396, 106.09640243, 106.112755023, 106.157140632, 106.185952344, 106.296527021, 106.242797072, 106.307428749, 106.340133936, 106.418003426, 106.527799408, 106.602554119, 106.425790375, 106.521569849, 106.686653169, 106.547266781, 106.339355241, 106.470175985, 106.537143747, 106.531692883, 106.615791933, 106.656284068, 106.655505373, 106.68042361, 106.648497119, 106.72013705, 106.946737268, 107.05964803, 107.06120542, 107.076779318, 107.122722317, 107.104812335, 107.120386233, 107.195919639, 107.371904688, 107.528422364, 107.568135804, 107.413175518, 107.561906245, 107.468462856, 107.324404298, 106.840056066, 107.155427504, 107.254321757, 107.148419249, 107.130509266, 107.176452266, 107.159320978, 107.044852827, 107.259772621, 107.416290297, 107.417847687, 107.347765146, 107.382806416, 107.325182993, 107.292477807, 107.68494004, 107.722317396, 107.789285158, 107.824326429, 107.881171157, 107.973057156, 108.134247002, 107.966827597, 108.117894409, 108.117894409, 108.117894409, 108.144370036, 108.001090173, 108.078180969, 108.101541816, 107.98318019, 108.236256035, 108.15293568, 107.701292634, 107.338420807, 107.338420807, 107.338420807, 107.338420807, 107.338420807, 107.338420807, 107.296371282, 107.514405856, 107.769817785, 107.825883819, 107.808752531, 107.836785547, 107.851580751, 107.997975393, 107.878056378, 107.864039869, 107.712973057, 107.604734465, 107.64678399, 107.637439651, 107.658464414, 107.765145616, 107.798629497, 107.790063853, 107.951253699, 107.997196698, 107.987852359, 108.0275658, 108.121009189, 108.162280019, 108.191870425, 108.340601152, 108.339822458, 108.345273322, 108.421585423, 108.363183305, 108.339043763, 108.413019779, 108.480766236, 108.501012303, 108.589004828, 108.567980065, 108.522037066, 108.658308675, 108.895810621, 108.874785859, 108.969007943, 108.99236879, 108.958884909, 108.968229248, 109.307740227, 109.314748482, 109.45569226, 109.838810154, 109.922909204, 109.767170223, 109.760940663, 109.795981934, 110.136271609, 110.077090796, 109.992991746, 109.79364585, 110.020246068, 109.798318019, 109.964180034, 110.116025541, 110.408814826, 110.410372216, 110.230493693, 110.265534963, 109.95872917, 109.826351036, 109.882417069, 110.003893475, 109.985204797, 109.934589628, 109.966516119, 110.037377356, 109.909671391, 109.799096714, 110.182214608, 110.182214608, 110.182214608, 110.182214608, 110.182214608, 110.182214608, 110.182214608, 110.153402897, 110.258526709, 110.193895032, 110.014795203, 109.989098271, 109.990655661, 109.972745678, 109.738358511, 109.513315683, 109.653480766, 109.471266158, 109.367699735, 109.067123501, 109.214296838, 109.223641177, 109.178476873, 109.215075533, 109.484503971, 109.479831802, 109.442454446, 109.342002803, 109.123968229, 108.943311011, 108.691013861, 109.074131755, 109.088148264, 109.068680891, 108.845195452, 108.923843638, 108.855318486, 108.990032705, 108.948761875, 108.895810621, 109.03052484, 109.154337331, 109.194050771, 109.170689924, 109.162902975, 109.15745211, 109.236878991, 109.635570783, 109.635570783, 109.964958729, 109.87618751, 109.939261797, 110.043606915, 110.080205575, 109.985204797, 109.987540881, 110.079426881, 110.010901729, 109.87307273, 109.91278617, 109.812334527, 109.720448528, 109.818564087, 109.78897368, 109.933032238, 110.016352593, 110.016352593, 110.016352593, 110.016352593, 109.957950475, 109.928360069, 110.146394643, 110.115246846, 110.064631677, 109.991434356, 109.901105747, 109.824793646, 109.751596325, 109.805326273, 109.841924934, 109.83024451, 109.829465815, 109.912007475, 109.869179256, 109.87463012, 109.751596325, 109.855162747, 109.855162747, 109.849711883, 109.919794425, 109.971966983, 110.061516898, 110.099672948, 110.112132067, 110.106681202, 110.083320355, 110.105902507, 110.13004205, 110.249961065, 110.262420184, 110.286559726, 110.263977574, 110.222706743, 110.194673727, 110.224264133, 110.29824015, 110.248403675, 110.287338421, 110.349634013, 110.363650522, 110.372994861, 110.287338421, 110.285781031, 110.2141411, 110.184550693, 110.12848466, 110.237501947, 110.244510201, 110.238280642, 110.228936303, 110.161189846, 110.103566423, 110.061516898, 109.853605357, 109.8777449, 109.981311322, 109.845818408, 109.954057, 110.03971344, 110.045943, 110.024139542, 110.058402118, 110.069303847, 110.147173337, 110.191558947, 110.061516898, 110.03971344, 110.116025541, 110.074754711, 110.064631677, 109.832580595, 109.841146239, 109.792867155, 109.841146239, 109.812334527, 109.904999221, 109.909671391, 109.939261797, 109.886310544, 109.911228781, 109.996106525, 110.109017287, 110.175985049, 110.013237813, 109.991434356, 109.975860458, 109.916679645, 109.995327831, 110.030369101, 110.099672948, 110.165862015, 110.288117116, 110.216477184, 110.095779474, 110.182993303, 110.084637703, 109.991800356, 109.950888982, 110.032711729, 110.005175228, 110.168033963, 110.168033963, 110.168033963, 110.168033963, 110.168033963, 110.168033963, 110.168033963, 110.242775895, 110.21917318, 110.251430224, 110.288407811, 110.256150767, 110.26087131, 110.339547028, 110.241989138, 110.257724281, 110.278179968, 110.246709681, 110.239628866, 110.276606454, 110.496111706, 110.587375539, 110.6762791, 110.688867214, 110.640088269, 110.634580969, 110.638514755, 110.586588781, 110.60940474, 110.606257711, 110.619632583, 110.665264499, 110.621206097, 110.607831225, 110.628286912, 110.634580969, 110.601537168, 110.658970442, 110.629073669, 110.641661784, 110.644022055, 110.524434964, 110.561412552, 110.598390139, 110.570853638, 110.580294724, 110.469361962, 110.526008479, 110.514207121, 110.574787424, 110.591309324, 110.665264499, 110.634580969, 110.588162296, 110.567706609, 110.640875027, 110.706962629, 110.765182661, 110.708536144, 110.894997595, 110.849365678, 110.885064402, 110.751482223, 110.7333024, 110.735673682, 110.735673682, 110.632127733, 110.549132888, 110.488270002, 110.58391168, 110.575216982, 110.629756451, 110.661373535, 110.7333024, 110.77677589, 110.847914328, 110.911148496, 110.908777214, 110.898501662, 110.935651735, 110.914310204, 110.924585756, 110.941975152, 111.009951882, 110.998885903, 111.001257184, 111.039988111, 111.028131705, 111.094527581, 111.122982956, 111.190959686, 111.188588404, 111.239175738, 111.285020509, 111.327703572, 111.327703572, 111.327703572, 111.327703572, 111.327703572, 111.327703572, 111.340350406, 111.248660863, 111.141953206, 111.21151079, 111.307152468, 111.29845777, 111.394099448, 111.34746425, 111.375919625, 111.242337447, 111.248660863, 111.240756592, 111.243918301, 111.270002395, 111.195702248, 111.197283102, 111.306362041, 111.3664345, 111.334026989, 111.292134353, 111.263678978, 111.298555299, 111.341412191, 111.408872114, 111.478712975, 111.510458821, 111.416014929, 111.435856083, 111.488236729, 111.474744744, 111.417602222, 111.431094206, 111.432681498, 111.46125276, 111.48188756, 111.587442498, 111.655696067, 111.708870359, 111.696965667, 111.692997436, 111.77474299, 111.77474299, 111.823949051, 111.666807113, 111.761251005, 111.823949051, 111.803314251, 111.803314251, 111.803314251, 111.803314251, 111.75410819, 111.761251005, 111.824742697, 111.833472805, 111.874742405, 111.903313666, 111.91283742, 111.962837127, 112.004106727, 112.100137912, 112.124740942, 112.055693727, 112.066011127, 112.086645927, 112.14378845, 112.235057757, 112.300136742, 112.304104972, 112.285057465, 112.272359126, 112.304104972, 112.300930388, 112.228708588, 112.177915234, 112.124740942, 112.013630481, 112.033471635, 112.054900081, 112.149343973, 112.180296173, 112.246168803, 112.27156548, 112.19934368, 112.247756096, 112.261292307, 112.329142714, 112.428124484, 112.38581776, 112.262090547, 112.308388472, 112.354686397, 112.350695196, 112.39140544, 112.369054718, 112.377835359, 112.372247678, 112.3906072, 112.407370242, 112.38342304, 112.401782562, 112.404177282, 112.411361443, 112.471229449, 112.445685766, 112.451273447, 112.424931524, 112.417747363, 112.413756163, 112.434510405, 112.527904495, 112.517527374, 112.544667536, 112.551851697, 112.563825298, 112.620500344, 112.632473946, 112.607728503, 112.618903864, 112.656421148, 112.695534912, 112.725069795, 112.777753641, 112.766578279, 112.739438117, 112.755402918, 112.783341321, 112.792920202, 112.717885634, 112.658815868, 112.641254586, 112.642851067, 112.701122593, 112.684359551, 112.735446916, 112.728262755, 112.719482115, 112.720280355, 112.699526113, 112.668394749, 112.689947232, 112.713894434, 112.732253956, 112.751411718, 112.783466575, 112.785070094, 112.814735184, 112.77865602, 112.819545739, 112.819545739, 112.794691204, 112.845202034, 112.835580923, 112.835580923, 112.835580923, 112.835580923, 112.835580923, 112.835580923, 112.811528147, 112.837184442, 112.902126937, 112.934999064, 112.950232489, 112.972681746, 113.025597854, 113.037624241, 113.188354971, 113.16911275, 113.168310991, 113.173923305, 113.185147934, 113.210804229, 113.221227098, 113.276548483, 113.146663493, 113.184346175, 113.293385426, 113.330266349, 113.330266349, 113.408036992, 113.415252824, 113.38959653, 113.320645239, 113.3390857, 113.31984348, 113.208398951, 113.345499774, 113.323852276, 113.377570142, 113.377570142, 113.36955255, 113.39921764, 113.381578938, 113.28937663, 113.424873935, 113.512265688, 113.530706149, 113.543534296, 113.525093835, 113.581216979, 113.618097902, 113.630926049, 113.708696691, 113.791277889, 113.881876678, 113.935594545, 113.914748806, 113.962052598, 113.86022918, 113.787269093], "cgb": [100.0, 100.027757217, 100.041215261, 100.219534352, 100.161496535, 100.206076307, 100.209440818, 100.196823901, 100.100935334, 100.121122401, 100.238039163, 100.374301864, 100.380189758, 100.463461409, 100.465143665, 100.338974497, 100.387759908, 100.309535025, 100.195141646, 100.222057735, 100.206076307, 100.0454209, 99.981495189, 99.950373461, 100.068131351, 100.068131351, 100.068131351, 100.068131351, 100.068131351, 100.068131351, 100.135421573, 100.20102954, 100.209440818, 100.263272996, 100.350750286, 100.354955925, 100.33392773, 100.285983447, 100.296918108, 100.370096225, 100.392806675, 100.409629231, 100.371778481, 100.381030886, 100.411311486, 100.370937353, 100.39112442, 100.397012314, 100.38355427, 100.363367203, 100.34906803, 100.366731714, 100.342339008, 100.327198708, 100.460938026, 100.576172532, 100.681313505, 100.67963125, 100.716640872, 100.750285983, 100.783089967, 100.741033578, 100.839445529, 100.90337124, 100.934492968, 100.789818989, 100.831875379, 100.811688312, 100.779725456, 100.811688312, 100.804959289, 100.868043873, 100.765426284, 100.810847184, 100.829351995, 100.86552049, 100.86552049, 100.883184173, 101.011035597, 101.018605747, 101.12374672, 101.148980553, 101.098512886, 101.091783864, 101.115335442, 101.212906265, 101.136363636, 101.277673104, 101.364309266, 101.376926183, 101.417300316, 101.493842945, 101.565338806, 101.565338806, 101.565338806, 101.565338806, 101.74618128, 101.915247964, 101.805901353, 101.90178992, 102.038052621, 102.186091111, 102.083473521, 102.079267882, 102.04225826, 102.033005854, 102.025435704, 102.135623444, 102.157492766, 102.371980351, 102.337494112, 102.25085795, 102.07253886, 102.1675863, 102.200390283, 102.326559451, 102.263474867, 102.303007873, 102.415718996, 102.507401925, 102.48637373, 102.598243725, 102.666375076, 102.852264316, 103.120584079, 102.823665971, 102.444317341, 102.504878541, 102.626000942, 102.626000942, 102.626000942, 102.75974026, 102.594038086, 102.608337259, 102.643664626, 102.837965144, 102.788338604, 102.813572438, 102.849740933, 102.87749815, 102.896002961, 102.9759101, 102.993573784, 102.949835139, 102.908619878, 103.007031828, 103.15422919, 103.134042124, 103.141612274, 103.266099186, 103.335912792, 102.947311756, 103.046564834, 103.159275957, 103.124789718, 102.999461678, 103.076004307, 103.165163852, 103.218154902, 103.21899603, 103.255164525, 103.286286253, 103.319931364, 103.306473319, 103.320772492, 103.415819931, 103.6933921, 103.858253146, 103.849841868, 103.912926452, 104.147601104, 104.026478703, 104.016385169, 103.993674719, 103.945730435, 103.87171119, 103.686663078, 103.746383151, 103.817879012, 103.714420295, 103.468810982, 103.348529709, 103.25684678, 103.330866025, 103.319931364, 103.346006325, 103.441894893, 103.550400377, 103.434324743, 103.282080614, 103.28712738, 103.261893547, 103.288809636, 103.151705807, 103.021331001, 102.944788372, 102.933853711, 103.197126707, 103.197126707, 103.197126707, 103.197126707, 103.197126707, 103.197126707, 103.197126707, 103.223201669, 103.238341969, 103.059181751, 103.081892201, 103.208902496, 103.293015275, 103.232454074, 103.209743624, 103.054134984, 103.207220241, 103.316566853, 103.190397685, 103.289650764, 103.316566853, 103.324978131, 103.366193392, 103.500773838, 103.606755938, 103.7085324, 103.698438867, 103.687504206, 103.741336384, 103.748065406, 103.753953301, 103.768252473, 103.814514501, 103.754794428, 103.724513828, 103.806944351, 103.84900074, 103.846477357, 103.869187807, 103.812832245, 103.687504206, 103.65554135, 103.732083978, 103.70096225, 103.737971873, 103.830495929, 103.774140367, 103.778346006, 103.740495256, 103.779187134, 103.819561268, 104.011338403, 103.961711863, 104.089563286, 104.081993136, 104.148442231, 104.219938093, 104.230031626, 104.191339748, 104.237601776, 104.314985533, 104.449565978, 104.531996501, 104.531996501, 104.72209138, 104.913868515, 104.645548752, 104.854148442, 105.155272189, 104.997981293, 105.125832717, 105.091346477, 105.024897382, 104.913027387, 104.897887087, 105.021532871, 105.098916627, 105.154431061, 105.247796245, 105.19648745, 105.207422112, 105.215833389, 105.292376018, 105.351254963, 105.644808559, 105.817239755, 105.828174416, 105.805463966, 105.969483884, 105.693593971, 105.752472916, 105.897988022, 105.897988022, 105.897988022, 105.897988022, 105.897988022, 105.897988022, 105.897988022, 105.989670951, 106.061166812, 106.041820873, 106.194065002, 106.279018909, 106.436309804, 106.572572505, 106.742480318, 106.35051477, 106.48341296, 106.50612341, 106.845939035, 106.958650158, 106.934257452, 106.827434224, 106.419487249, 106.377430859, 106.342103492, 106.464908149, 106.554908822, 106.793789112, 106.67687235, 106.67687235, 106.671825584, 106.524628222, 106.540609649, 106.612946639, 106.632292578, 106.623040172, 106.668461073, 106.893042191, 106.893042191, 106.893042191, 106.936780836, 107.054538726, 106.97294933, 106.956967903, 107.154632932, 107.252203755, 107.26145616, 107.299306911, 107.483513895, 107.507906601, 107.581925846, 107.831740798, 107.350615706, 107.402765628, 107.153791804, 106.635657089, 107.028463764, 107.028463764, 107.028463764, 107.028463764, 107.10584752, 107.374167283, 107.480149384, 107.327905255, 107.180707893, 107.403606756, 107.456597806, 107.381737434, 107.3110827, 107.168090976, 107.355662472, 107.286689994, 107.367438261, 107.488560662, 107.442298634, 107.561738779, 107.650898324, 107.656786219, 107.494448557, 107.562579907, 107.570150057, 107.688749075, 107.719870803, 107.805665837, 107.805665837, 107.820806137, 107.780432003, 107.861180271, 107.917535832, 107.977255905, 108.075667855, 108.177444317, 108.092490411, 108.189220106, 108.306977996, 108.353240024, 108.492026109, 108.614830765, 108.269968374, 108.442399569, 108.535764753, 108.379314986, 108.063050939, 108.330529574, 108.326323935, 108.397819797, 108.53324137, 108.623242043, 108.600531593, 108.719971738, 108.656046027, 108.68127986, 108.902496467, 109.099320369, 109.194367808, 109.208666981, 109.382780432, 109.463528699, 109.517360877, 109.646053428, 109.824372519, 109.838671691, 110.144842204, 109.778951618, 110.064093937, 109.704091246, 109.482033511, 108.767916022, 109.098479241, 109.455117421, 109.322219232, 109.420631182, 109.586333356, 109.541753583, 109.423154566, 109.646053428, 109.693156584, 109.700726734, 109.478668999, 109.609884934, 109.479510127, 109.466052083, 109.806708835, 109.873999058, 109.994280331, 109.995962587, 110.080075365, 110.206244533, 110.35512415, 110.265964605, 110.479611063, 110.479611063, 110.479611063, 110.660453536, 110.594845569, 110.770641276, 110.825314582, 110.430825651, 110.781575937, 110.478769935, 109.567828545, 109.150629164, 109.150629164, 109.150629164, 109.150629164, 109.150629164, 109.150629164, 109.296985398, 109.512314111, 109.990074692, 109.913532064, 109.921943342, 110.069981832, 110.067458448, 110.238207388, 110.188580849, 110.197833255, 110.128019649, 109.921102214, 109.884933719, 109.818484624, 109.772222596, 109.931195747, 109.923625597, 109.948859431, 110.119608371, 110.135589799, 110.182692955, 110.253347689, 110.276899267, 110.426620012, 110.460265123, 110.692416392, 110.682322858, 110.660453536, 110.713444587, 110.532602113, 110.580546397, 110.635219703, 110.762229998, 110.828679093, 110.96662405, 111.112980284, 111.007839311, 111.288775991, 111.537749815, 111.631114999, 111.872518673, 111.980183029, 111.846443712, 111.986070924, 112.63289819, 112.81878743, 113.050097571, 113.448792141, 113.884496333, 113.642251531, 113.401688985, 113.288977862, 113.821411749, 113.971973622, 113.739822354, 113.578325819, 113.977861517, 113.807112577, 114.01823565, 114.601978333, 114.871980351, 114.943476213, 114.794596595, 114.782820806, 114.501884126, 114.441322926, 114.558239688, 114.76599825, 114.623847655, 114.54982841, 114.52711796, 114.577585627, 114.520388937, 114.397584281, 114.825718323, 114.825718323, 114.825718323, 114.825718323, 114.825718323, 114.825718323, 114.825718323, 114.879550501, 114.947681852, 114.902260951, 114.792073212, 114.824036068, 114.822353812, 114.793755467, 114.613754122, 114.192349102, 114.308424736, 114.194872485, 113.961880089, 113.459726802, 113.549727475, 113.843281071, 113.643092659, 113.81720611, 113.966085728, 113.926552722, 113.945898661, 113.660756342, 113.341968912, 113.093836216, 112.658132023, 113.086266066, 112.970190431, 112.79607698, 112.457943611, 112.443644438, 112.540374134, 113.006358926, 113.00467667, 112.881030886, 113.150191777, 113.242715833, 113.288136734, 113.13757486, 113.12243456, 113.139257116, 113.301594778, 113.98795505, 113.98795505, 114.7281475, 114.387490748, 114.470762398, 114.483379315, 114.464033376, 114.464033376, 114.54225826, 114.695343517, 114.666745172, 114.483379315, 114.594408182, 114.47749142, 114.408518942, 114.474126909, 114.54982841, 114.81562479, 114.852634412, 114.852634412, 114.852634412, 114.852634412, 114.813942534, 114.718053967, 114.808895767, 114.89132629, 114.775250656, 114.632258933, 114.540576004, 114.518706682, 114.433752776, 114.497678487, 114.565809838, 114.60281946, 114.570015477, 114.564127582, 114.54982841, 114.515342171, 114.400107664, 114.497678487, 114.497678487, 114.516183299, 114.559080816, 114.586838032, 114.678520961, 114.811419151, 114.856840051, 114.950205235, 114.942635085, 114.937588318, 114.965345535, 115.075533275, 115.068804253, 115.11927192, 115.093196958, 115.043570419, 114.940111702, 114.94095283, 115.052822825, 114.928335913, 115.005719669, 115.133571092, 115.153758159, 115.182356504, 115.122636431, 115.093196958, 114.94852298, 114.904784335, 114.818148173, 115.013289819, 115.022542225, 115.021701097, 114.953569746, 114.847587646, 114.737399906, 114.6827266, 114.392537514, 114.245340152, 114.538893749, 114.273097369, 114.463192248, 114.684408855, 114.681044344, 114.683567728, 114.697025772, 114.762633739, 114.795437723, 114.840017495, 114.613754122, 114.522912321, 114.578426755, 114.453939843, 114.43207052, 114.0258058, 114.074591212, 113.963562344, 113.989637306, 113.946739789, 114.127582262, 114.204124891, 114.279826391, 114.030011439, 114.067021062, 114.162909629, 114.258798197, 114.494313976, 114.167115268, 114.054404145, 113.998889711, 113.744869121, 113.805430321, 113.993842945, 114.076273467, 114.130105646, 114.280667519, 114.257115941, 114.099825045, 114.107395195, 113.958754353, 113.774381196, 113.738696069, 113.902677724, 113.847450742, 114.068358672, 114.068358672, 114.068358672, 114.068358672, 114.068358672, 114.068358672, 114.068358672, 114.178812637, 114.120187071, 114.232340328, 114.429458173, 114.369982961, 114.459195779, 114.639320707, 114.429458173, 114.422661006, 114.435405694, 114.350441106, 114.296063769, 114.423510652, 114.75232361, 114.75232361, 114.876371909, 114.946042871, 114.962186143, 115.002969146, 115.001269854, 114.88231943, 114.860228637, 114.815197405, 114.751473964, 114.83898749, 114.759120777, 114.821994572, 114.917154911, 114.942644288, 114.895913764, 114.926501016, 114.903560577, 114.91545562, 114.813498113, 114.553506472, 114.584093724, 114.686051231, 114.620628497, 114.67585548, 114.318154562, 114.517821345, 114.51272347, 114.684351939, 114.678404418, 114.79140732, 114.712390253, 114.480436926, 114.497429844, 114.626576019, 114.652065395, 114.72343565, 114.611282393, 114.884018722, 114.816047051, 114.793559695, 114.44560975, 114.398589488, 114.411413196, 114.411413196, 114.338745517, 114.183151193, 114.154939035, 114.331051292, 114.438770439, 114.44988432, 114.546489587, 114.596074591, 114.68413072, 114.756798398, 115.00899799, 115.114152396, 115.050888769, 115.051743683, 115.100473774, 115.058582994, 115.131250673, 115.182545505, 115.236405079, 115.242389476, 115.225291198, 115.184255333, 115.341559485, 115.436454924, 115.486039928, 115.512542258, 115.587774679, 115.676685721, 115.633940028, 115.633940028, 115.633940028, 115.633940028, 115.633940028, 115.633940028, 115.624535975, 115.439874579, 115.285990083, 115.414227163, 115.557852693, 115.612567181, 115.621971233, 115.62111632, 115.65873253, 115.381740436, 115.409952594, 115.404823111, 115.455263029, 115.441584407, 115.227001026, 115.283425341, 115.444149149, 115.486894842, 115.362077417, 115.245809131, 115.337284915, 115.405970661, 115.487593407, 115.479860726, 115.616471427, 115.641387844, 115.50821389, 115.564061032, 115.569216153, 115.614753053, 115.604442812, 115.668022635, 115.681769624, 115.760814809, 115.943821597, 115.960146146, 115.974752322, 116.143152934, 116.152603989, 116.205014383, 116.351935326, 116.272030954, 116.180097966, 115.931792982, 116.096756847, 116.161195857, 116.162055043, 116.162055043, 116.162055043, 116.162055043, 116.052079133, 116.065826122, 116.14143456, 116.186971461, 116.296088184, 116.342484271, 116.308116799, 116.345921018, 116.416374336, 116.545252355, 116.546111542, 116.438713192, 116.398331413, 116.499715455, 116.66467932, 116.827924812, 116.856277976, 116.92759048, 116.969690633, 116.916421052, 116.963676326, 116.910406744, 116.762626615, 116.634607782, 116.551266663, 116.429262137, 116.4902644, 116.566732025, 116.71021622, 116.824488064, 116.835657493, 116.815896196, 116.666397694, 116.773796043, 116.860493129, 116.906459199, 117.057366673, 116.95676169, 116.789375813, 116.880440669, 116.946354278, 116.961098112, 117.012267887, 117.039153702, 117.02874629, 117.012267887, 116.990585779, 117.026144437, 117.015737025, 117.053897535, 117.053897535, 117.069508654, 117.166644499, 117.154502518, 117.224752549, 117.231690824, 117.212610569, 117.218681559, 117.313215552, 117.411218681, 117.412085966, 117.473663154, 117.479734144, 117.471928585, 117.528302067, 117.576869989, 117.539576763, 117.546515038, 117.600286666, 117.735583023, 117.73905216, 117.838789859, 117.795425642, 117.694820659, 117.746857719, 117.818842319, 117.82317874, 117.762468837, 117.606357657, 117.652323727, 117.685280531, 117.762468837, 117.765937974, 117.830117015, 117.844860849, 117.855268261, 117.886490497, 117.851799124, 117.822311456, 117.827515162, 117.881286791, 117.904703468, 117.924651008, 117.963151305, 117.978910192, 118.034941791, 118.020933892, 118.073463516, 118.073463516, 118.048074198, 118.104105797, 118.020058398, 118.020058398, 118.020058398, 118.020058398, 118.020058398, 118.020058398, 117.955271861, 118.041945741, 118.162763878, 118.255566214, 118.31072232, 118.360625463, 118.37375787, 118.348368551, 118.629402042, 118.563740012, 118.554985074, 118.503330943, 118.563740012, 118.682807161, 118.691562098, 118.774734003, 118.477941625, 118.60313723, 118.813255728, 118.878042265, 118.966467133, 119.183589581, 119.17395915, 119.1109236, 118.990980958, 119.040008607, 118.967342627, 118.572494949, 118.864909859, 119.004988858, 119.134561931, 119.087285269, 119.023374226, 119.100417675, 118.918314977, 118.778235978, 119.089911751, 119.29565278, 119.353435367, 119.349057898, 119.319291111, 119.468125047, 119.536413559, 119.539915534, 119.70976132, 119.750909526, 119.898867968, 119.949646605, 119.976786911, 120.06783826, 119.926008274, 119.753536007], "cgb30": [null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, 100.0, 100.315904139, 99.830659537, 99.31570608, 99.326599327, 99.654387007, 99.654387007, 99.654387007, 99.753416518, 99.721727075, 99.749455338, 99.841552783, 100.192117251, 100.173301644, 100.244602892, 100.239651416, 100.253515548, 100.296098237, 100.385224797, 100.437710438, 100.444642503, 100.374331551, 100.45553575, 100.626856803, 100.685284215, 100.778371955, 100.977421272, 101.104179045, 100.640720935, 100.574371163, 100.8298673, 100.673400673, 100.524856407, 100.618934442, 100.746682511, 100.840760547, 100.954644484, 101.048722519, 101.05664488, 101.069518717, 101.015052486, 101.09724698, 101.335908101, 102.079619727, 102.277678748, 102.158843335, 102.358882947, 103.192711428, 103.06892454, 103.107546049, 103.237274708, 103.043176867, 102.924341454, 102.714398891, 102.764903941, 102.864923747, 102.532184591, 101.734006734, 101.296296296, 100.900178253, 101.156664686, 101.080411963, 101.277480689, 101.404238463, 101.860764508, 101.503267974, 101.112101406, 101.204198851, 101.066547831, 101.361655773, 101.086353733, 100.680332739, 100.727866904, 100.770449594, 101.304218657, 101.304218657, 101.304218657, 101.304218657, 101.304218657, 101.304218657, 101.304218657, 101.209150327, 101.109130521, 100.876411171, 100.91899386, 101.131907308, 101.206179441, 101.098237275, 101.007130125, 100.669439493, 100.897207368, 101.146761735, 100.971479501, 100.979401862, 100.891265597, 100.803129333, 100.799168152, 101.019013666, 101.171519113, 101.454743514, 101.538918598, 101.633986928, 101.582491582, 101.716181422, 101.829075064, 101.904337493, 102.138047138, 101.906318083, 101.818181818, 102.019211725, 102.163794811, 102.164785106, 102.175678352, 101.97563874, 101.658744306, 101.544860368, 101.772628243, 101.866706278, 102.051891464, 102.091503268, 102.048920578, 102.115270351, 102.194493959, 102.376708259, 102.393543276, 102.647058824, 102.458902753, 102.805506041, 102.701525054, 103.069914835, 103.436324025, 103.448207566, 103.526440879, 103.922558923, 104.383046148, 104.557338087, 104.486036839, 104.560308972, 104.796989503, 104.620716974, 104.367201426, 104.603881957, 105.102990691, 105.193107546, 105.659536542, 105.6882551, 105.488215488, 105.308972074, 105.438700733, 105.650623886, 105.725886314, 105.983363042, 106.713210537, 106.810259457, 106.759754407, 106.801346801, 106.903347197, 106.964745494, 107.989700931, 108.918597742, 108.877995643, 108.804713805, 109.900970489, 109.162210339, 109.425628837, 109.202812438, 109.202812438, 109.202812438, 109.202812438, 109.202812438, 109.202812438, 109.202812438, 109.812834225, 109.917805506, 109.947514359, 110.475341652, 110.91305209, 111.778570014, 111.887502476, 113.027332145, 111.952861953, 112.626262626, 112.565854625, 113.379877203, 113.768072886, 113.680926916, 112.863933452, 111.37254902, 111.124975243, 111.191325015, 111.733016439, 112.090512973, 113.270944742, 112.959992078, 112.812438107, 112.662903545, 112.057833234, 112.115270351, 112.346999406, 112.75103981, 112.353931472, 112.316300257, 112.853040206, 112.853040206, 112.853040206, 112.777777778, 112.887700535, 112.575757576, 111.945929887, 112.311348782, 112.377698554, 112.547039018, 112.903545256, 113.383838384, 113.633392751, 114.067142008, 114.652406417, 113.403292638, 112.786266999, 112.305689307, 111.049565567, 111.906378406, 111.906378406, 111.906378406, 111.906378406, 111.661574738, 112.052859289, 112.068911989, 111.714749305, 111.115782953, 111.758894229, 111.913401462, 111.771937047, 111.389682139, 111.121802715, 111.461919287, 111.25524078, 111.453892937, 111.807052327, 111.703713074, 112.112053619, 112.498321701, 112.755164894, 112.000688015, 112.143155724, 112.173254536, 112.326758475, 112.301676132, 112.483272296, 112.483272296, 112.686940921, 112.570558849, 112.847467916, 113.146449445, 113.328045609, 113.759461909, 114.242046189, 113.673178649, 114.127670705, 114.512935494, 114.440698346, 114.755732575, 115.119928196, 113.854774813, 114.179841979, 114.331339331, 113.542750465, 113.247782111, 113.738392741, 113.721336748, 113.706287342, 113.975170059, 114.172818923, 114.067473082, 114.100581775, 113.964133828, 114.113624593, 114.497886088, 114.533001369, 114.677475664, 114.977460487, 115.357708808, 115.861362256, 116.403140866, 116.180409659, 116.576710679, 116.826530816, 118.013427289, 117.230858186, 117.371319307, 116.616842428, 116.376051935, 115.083809622, 115.687792442, 116.45029567, 116.048978182, 116.249636926, 116.780379305, 116.983044637, 116.562231496, 117.086677688, 117.302147828, 117.234051133, 116.575444288, 116.795996272, 116.719768627, 116.756357897, 117.441390325, 117.843872286, 118.276845304, 118.363236634, 118.757587646, 118.960861364, 119.369441536, 119.419243597, 120.299418794, 120.299418794, 120.299418794, 121.686761916, 121.044416969, 122.059769188, 122.516118684, 121.459095353, 121.912395743, 120.892978049, 117.420046584, 116.98402446, 116.98402446, 116.98402446, 116.98402446, 116.98402446, 116.98402446, 117.042973838, 118.058326058, 119.328786792, 118.807389707, 118.874470034, 118.709818322, 118.572608563, 119.159053238, 118.940533992, 118.983221473, 118.615296044, 117.837774074, 117.92721451, 117.59587835, 117.145841637, 117.699829795, 117.892387017, 118.009774843, 118.683210261, 118.682180544, 118.884005226, 119.106424263, 118.943728856, 119.289714026, 119.32472443, 119.988892389, 120.007427308, 119.47197407, 119.373121165, 118.375324649, 118.777944296, 118.806776393, 119.225871524, 119.534786854, 119.846791337, 120.239113806, 119.940495654, 120.834290674, 121.783690455, 121.695134727, 122.424174905, 122.534354706, 121.98860429, 122.174983206, 124.463016081, 124.113941759, 124.613354875, 125.690439658, 126.999210939, 126.485381774, 125.706915143, 125.124094887, 126.765465006, 126.72221686, 125.811946355, 125.688380223, 127.314304575, 126.741781497, 127.832252611, 129.644555879, 129.770181447, 130.199573755, 129.740319632, 129.516870876, 128.599392347, 128.682799486, 128.16485145, 129.403601922, 129.176034296, 129.023636067, 128.887713321, 128.987595945, 128.970090743, 129.0545276, 130.143968996, 130.143968996, 130.143968996, 130.143968996, 130.143968996, 130.143968996, 130.143968996, 130.637203806, 131.157211277, 130.938911111, 130.537321182, 130.920376191, 130.911108731, 131.107784825, 130.540410336, 129.263560306, 129.681625719, 128.900069935, 128.480974804, 126.947725051, 127.59335809, 127.666468051, 127.337988084, 127.97126451, 128.493331417, 128.295625606, 128.42742948, 127.502742926, 126.227952332, 125.89226434, 124.597909109, 125.081876459, 125.001558473, 124.332241925, 122.529206117, 122.38504563, 122.544651884, 124.098495992, 124.138654985, 124.057307282, 124.907854156, 125.37637574, 125.581289575, 124.716326652, 124.559809551, 124.963458916, 125.895353494, 127.861084709, 127.861084709, 130.342704525, 129.424196277, 129.291362686, 129.411839664, 128.896980781, 129.12351869, 129.342848574, 129.422136842, 128.761058036, 128.428209342, 128.921173896, 128.393816467, 128.25207613, 128.699183516, 129.167135068, 130.184330426, 130.054054381, 130.054054381, 130.054054381, 130.054054381, 129.977973171, 129.344310489, 129.584018412, 129.655930788, 129.027479148, 128.532430178, 128.311482006, 128.291680048, 128.108251377, 128.481361969, 128.708563391, 128.548063304, 128.46781326, 128.508459386, 128.145770877, 128.171826086, 127.47771532, 128.135348794, 128.135348794, 128.226020921, 128.417787259, 128.294806673, 128.551189929, 129.028521357, 129.086885025, 129.421433908, 129.467291075, 129.486050826, 129.504810576, 129.782038, 129.983184213, 130.576200768, 130.479275391, 129.924820545, 129.600693745, 129.848739335, 130.104080382, 129.511063827, 129.839359459, 130.369843514, 130.334408429, 130.41048964, 130.068645298, 130.188499259, 129.822684126, 129.99777513, 129.581933995, 130.111375841, 130.138473258, 130.02278813, 129.825810751, 129.424560533, 129.140037651, 128.903456354, 128.111378002, 127.696579075, 128.248949505, 127.570471864, 127.96025779, 128.716901058, 128.44905351, 128.228105338, 128.636651014, 128.651241931, 128.640819847, 128.59496268, 127.746605076, 127.437069194, 127.447491277, 126.983708558, 126.670003842, 125.070214013, 125.192152391, 124.784648923, 125.373496645, 125.070214013, 125.634048734, 126.276049083, 126.514714797, 125.456873314, 125.436029146, 125.476675272, 126.03008791, 126.561614173, 125.279697893, 124.948275635, 124.806535298, 123.766411357, 123.461044308, 123.861252317, 124.257291493, 124.084284906, 124.539729958, 124.228109659, 123.515239142, 123.691372355, 123.178605843, 122.593926954, 122.758595874, 122.733582874, 122.166621527, 122.339628114, 122.339628114, 122.339628114, 122.339628114, 122.339628114, 122.339628114, 122.339628114, 122.736709499, 122.041556524, 122.705443248, 123.060836298, 122.774229, 123.268235762, 124.237489535, 123.838323733, 123.894602985, 124.127015449, 123.69449898, 123.539209935, 123.809141899, 124.562658542, 124.205181075, 124.482408499, 124.929515884, 125.020188011, 125.176519265, 125.220292016, 124.695019004, 124.721074213, 124.722116421, 124.851350257, 124.95765551, 124.673132628, 124.839885966, 125.006639303, 124.960782135, 124.539729958, 124.367765579, 123.993612779, 124.226025243, 123.753904856, 122.927433628, 123.128579842, 123.12752406, 122.430820792, 122.1151931, 120.504330695, 120.652116237, 120.186591781, 121.013135203, 121.106028972, 121.977963668, 121.55255243, 120.277374328, 120.193981058, 120.813624722, 121.379432224, 121.378376613, 121.081749919, 121.93785045, 121.819622016, 121.755229745, 120.714397287, 120.792512501, 120.231983054, 120.231983054, 120.140144896, 119.725289768, 119.08031144, 119.544780285, 119.349492248, 119.53950223, 119.946968081, 119.903688029, 119.77912593, 119.822405981, 120.086308734, 121.085972363, 121.066971365, 121.251703292, 121.562052929, 121.17675491, 121.315039952, 121.365709281, 121.030024979, 121.369931725, 121.29181651, 121.164087578, 121.642279366, 122.15741754, 122.133138487, 122.090914046, 122.150028263, 122.169029261, 122.185919037, 122.185919037, 122.185919037, 122.185919037, 122.185919037, 122.185919037, 122.286202084, 121.863957679, 121.386821501, 121.365709281, 121.934683617, 121.998020277, 122.077191103, 121.977963668, 122.079302325, 120.680617734, 120.721786564, 120.382935429, 120.388213484, 120.285819216, 119.5078339, 119.771736653, 120.069418958, 120.139089285, 119.666175552, 119.752735655, 120.48849653, 120.448383312, 120.721786564, 120.421993036, 120.718619731, 120.735509507, 120.496941418, 120.397713983, 120.314320713, 120.714397287, 121.090194807, 121.177810521, 121.29181651, 121.927294339, 122.193308315, 122.166918039, 121.774230743, 122.446654957, 122.505769174, 122.79395098, 123.43998492, 123.083188398, 122.448766179, 121.774230743, 122.311536748, 122.476212066, 122.25136692, 122.25136692, 122.25136692, 122.25136692, 121.488160158, 121.556774874, 121.566275373, 121.841789847, 122.194363926, 122.231310311, 121.981130501, 121.893514787, 122.05291205, 122.537437504, 122.44982179, 122.350594355, 122.520547728, 122.880511083, 123.071576677, 123.099022563, 123.30486671, 123.598326572, 123.75350139, 123.483264971, 123.547657243, 123.366092149, 123.071576677, 122.78339487, 122.496268675, 122.118359933, 122.565939002, 122.846731531, 123.16869289, 123.321756486, 123.323867708, 123.393538035, 123.032519069, 123.01246246, 123.324923319, 123.375592648, 123.717610616, 123.313311598, 122.74117043, 123.020907348, 122.932236023, 122.869954973, 123.196138776, 123.238363216, 123.211972941, 123.019851737, 122.81400759, 122.957570687, 122.759115817, 122.964959964, 122.920624302, 122.977627296, 123.55504652, 123.824227328, 123.907620598, 124.46287199, 124.242249289, 124.083907637, 124.377367499, 124.800667514, 124.89039445, 125.063514656, 125.013900939, 124.889338839, 125.33797352, 125.80772042, 125.629322159, 125.541706445, 125.846778027, 125.93333813, 125.73488326, 126.148682777, 125.853111693, 125.421366789, 125.432978511, 125.811942864, 125.864723415, 125.633544603, 124.918895948, 124.911506671, 125.030790715, 125.45303512, 125.293637857, 125.720104706, 125.80772042, 125.729605205, 125.820387752, 125.512149337, 125.482592228, 125.332695464, 125.626155326, 125.654656823, 125.691603209, 125.947061073, 126.158183276, 126.599428679, 126.530813963, 127.011116974, 127.011116974, 126.89288854, 127.316188556, 126.821106991, 126.821106991, 126.821106991, 126.821106991, 126.821106991, 126.821106991, 126.484367079, 126.889721707, 127.486141929, 127.534700036, 127.524143926, 127.750044682, 127.724710018, 127.438639434, 128.292628742, 127.937943442, 127.762712014, 127.281353393, 127.686708021, 128.235625748, 128.216624749, 128.225069638, 126.956225201, 127.296131947, 128.058283098, 128.032948433, 128.205013028, 128.784543474, 128.803544472, 128.416135231, 127.708875853, 127.933720998, 127.742655405, 126.598373068, 127.606481584, 127.771156902, 128.362299069, 128.37391079, 128.177567142, 128.357021014, 127.834493563, 127.041729693, 127.816548176, 128.383411289, 128.764486865, 128.969275401, 128.578699327, 129.481246742, 129.76098366, 129.827487154, 130.830317615, 130.790204397, 131.344400178, 131.624137096, 131.045662262, 131.381346564, 130.853541058, 130.668809131], "cdb": [100.0, 100.059041329, 100.055038527, 100.090063044, 100.075052537, 100.114079856, 100.16411488, 100.24517162, 100.240168118, 100.260182127, 100.332232563, 100.384268988, 100.329230461, 100.350245172, 100.340238167, 100.310217152, 100.232162514, 100.228159712, 100.212148504, 100.209146402, 100.283198239, 100.262183528, 100.26518563, 100.261182828, 100.375262684, 100.375262684, 100.375262684, 100.375262684, 100.375262684, 100.375262684, 100.371259882, 100.425297708, 100.437306114, 100.42930051, 100.485339738, 100.461322926, 100.440308216, 100.450315221, 100.471329931, 100.441308916, 100.442309617, 100.457320124, 100.500350245, 100.511357951, 100.504353047, 100.457320124, 100.472330631, 100.460322226, 100.450315221, 100.42930051, 100.442309617, 100.465325728, 100.440308216, 100.483338337, 100.515360753, 100.528369859, 100.533373361, 100.568397879, 100.569398579, 100.578404883, 100.567397178, 100.570399279, 100.57240068, 100.593415391, 100.63244271, 100.659461623, 100.660462324, 100.680476333, 100.675472831, 100.730511358, 100.73451416, 100.730511358, 100.710497348, 100.759531672, 100.753527469, 100.77454218, 100.77454218, 100.788551986, 100.818573001, 100.870609427, 100.868608026, 100.878615031, 100.869608726, 100.858601021, 100.861603122, 100.892624837, 100.905633944, 100.921645152, 100.952666867, 100.935654958, 100.952666867, 101.00070049, 101.0197138, 101.0197138, 101.0197138, 101.0197138, 101.030721505, 101.141799259, 101.136795757, 101.138797158, 101.175823076, 101.225858101, 101.24487141, 101.234864405, 101.216851796, 101.2248574, 101.240868608, 101.236865806, 101.28590013, 101.375963174, 101.381967377, 101.377964575, 101.380966677, 101.440008006, 101.468027619, 101.491043731, 101.488041629, 101.502051436, 101.541078755, 101.576103272, 101.558090663, 101.588111678, 101.600120084, 101.616131292, 101.621134794, 101.600120084, 101.554087862, 101.508055639, 101.59111378, 101.59111378, 101.59111378, 101.594115881, 101.558090663, 101.570099069, 101.618132693, 101.733213249, 101.749224457, 101.767237066, 101.77624337, 101.794255979, 101.79525668, 101.808265786, 101.787251076, 101.772240568, 101.785249675, 101.825277694, 101.85629941, 101.870309216, 101.874312018, 101.890323226, 101.920344241, 101.832282598, 101.870309216, 101.907335135, 101.887321125, 101.868307815, 101.903332333, 101.946362454, 102.00040028, 102.01941359, 102.013409387, 102.005403783, 102.001400981, 102.00040028, 102.031421995, 102.066446513, 102.12148504, 102.115480837, 102.125487841, 102.137496247, 102.156509557, 102.128489943, 102.134494146, 102.16251376, 102.123486441, 102.088461923, 102.057440208, 102.094466126, 102.155508856, 102.151506054, 102.139497648, 102.118482938, 102.071450015, 102.02141499, 101.972380666, 101.98038627, 102.045431802, 102.034424097, 102.065445812, 102.027419193, 102.015410788, 102.02041429, 102.06044231, 102.051436005, 102.046432503, 102.026418493, 102.006404483, 102.131492044, 102.131492044, 102.131492044, 102.131492044, 102.131492044, 102.131492044, 102.131492044, 102.170519364, 102.141499049, 102.08145702, 102.071450015, 102.106474532, 102.124487141, 102.12148504, 102.085459822, 102.041429, 102.024417092, 102.057440208, 102.032422696, 102.103472431, 102.145501851, 102.195536876, 102.173521465, 102.215550886, 102.164515161, 102.211548084, 102.206544581, 102.205543881, 102.219553688, 102.200540378, 102.236565596, 102.202541779, 102.229560692, 102.259581707, 102.304613229, 102.333633543, 102.34664265, 102.322625838, 102.313619534, 102.299609727, 102.242569799, 102.230561393, 102.235564895, 102.20354248, 102.235564895, 102.262583809, 102.251576103, 102.242569799, 102.22455719, 102.241569098, 102.255578905, 102.30561393, 102.328630041, 102.390673471, 102.411688182, 102.451716201, 102.520764535, 102.504753327, 102.482737917, 102.503752627, 102.53077154, 102.598819173, 102.69388572, 102.764935455, 102.855999199, 102.744921445, 102.681877314, 102.707895527, 102.735915141, 102.705894126, 102.756929851, 102.748924247, 102.770939658, 102.784949465, 102.791954368, 102.826978885, 102.831982388, 102.89802862, 102.927048934, 102.929050335, 102.909036325, 102.963074152, 102.993095167, 103.008105674, 103.080156109, 103.080156109, 103.071149805, 103.072150505, 103.060142099, 103.022115481, 103.044130892, 103.154207946, 103.154207946, 103.154207946, 103.154207946, 103.154207946, 103.154207946, 103.154207946, 103.272290603, 103.283298309, 103.313319324, 103.376363454, 103.380366256, 103.384369058, 103.384369058, 103.439407585, 103.400380266, 103.405383769, 103.457420194, 103.50945662, 103.555488842, 103.566496548, 103.545481837, 103.472430701, 103.463424397, 103.475432803, 103.454418093, 103.480436305, 103.565495847, 103.554488142, 103.543480436, 103.590513359, 103.575502852, 103.554488142, 103.622535775, 103.668567998, 103.661563094, 103.702591814, 103.762633844, 103.762633844, 103.762633844, 103.806664665, 103.840688482, 103.835684979, 103.848694086, 103.889722806, 103.874712299, 103.849694786, 103.855698989, 103.888722105, 103.964775343, 104.004803362, 104.056839788, 104.031822276, 103.998799159, 103.961773241, 103.759631742, 103.903732613, 103.903732613, 103.903732613, 103.903732613, 103.970779546, 104.050835585, 104.044831382, 104.02081457, 104.027819474, 104.079855899, 104.139897929, 104.150905634, 104.139897929, 104.133893726, 104.147903532, 104.098869208, 104.138897228, 104.174922446, 104.175923146, 104.205944161, 104.252977084, 104.269988992, 104.263984789, 104.272991094, 104.296007205, 104.321024717, 104.317021915, 104.344040829, 104.344040829, 104.358050635, 104.363054138, 104.34604223, 104.374061843, 104.419093365, 104.426098269, 104.453117182, 104.472130491, 104.493145202, 104.55118583, 104.593215251, 104.639247473, 104.6932853, 104.598218753, 104.616231362, 104.657260082, 104.625237666, 104.548183729, 104.618232763, 104.626238367, 104.628239768, 104.67327129, 104.699289503, 104.701290904, 104.720304213, 104.670269188, 104.700290203, 104.75432803, 104.831381967, 104.820374262, 104.804363054, 104.85639948, 104.873411388, 104.922445712, 104.969478635, 105.009506655, 105.046532573, 105.084559191, 105.058540979, 105.066546583, 105.008505954, 104.982487741, 104.840388272, 104.87841489, 104.965475833, 104.935454818, 104.922445712, 104.924447113, 104.923446412, 104.890423296, 104.948463925, 104.970479336, 105.002501751, 104.965475833, 104.972480737, 104.961473031, 104.964475133, 105.078554988, 105.088561993, 105.112578805, 105.135594916, 105.158611028, 105.164615231, 105.210647453, 105.202641849, 105.258681077, 105.258681077, 105.258681077, 105.236665666, 105.269688782, 105.316721705, 105.3067147, 105.300710497, 105.348744121, 105.411788252, 105.200640448, 105.18462924, 105.18462924, 105.18462924, 105.18462924, 105.18462924, 105.18462924, 105.023516462, 104.997498249, 105.176623637, 105.271690183, 105.28569999, 105.302711898, 105.283698589, 105.28569999, 105.28469929, 105.288702091, 105.295706995, 105.222655859, 105.255678975, 105.249674772, 105.260682478, 105.283698589, 105.279695787, 105.318723106, 105.36775743, 105.391774242, 105.38777144, 105.406784749, 105.400780546, 105.447813469, 105.462823977, 105.491844291, 105.492844991, 105.490843591, 105.516861803, 105.46882818, 105.447813469, 105.485840088, 105.493845692, 105.519863905, 105.537876514, 105.553887721, 105.545882117, 105.618933253, 105.751025718, 105.787050936, 105.810067047, 105.852096468, 105.845091564, 105.843090163, 105.953167217, 106.010207145, 106.052236566, 106.177324127, 106.226358451, 106.239367557, 106.279395577, 106.275392775, 106.360452317, 106.463524467, 106.466526569, 106.354448114, 106.443510457, 106.487541279, 106.496547583, 106.476533574, 106.539577704, 106.511558091, 106.503552487, 106.439507655, 106.332432703, 106.307415191, 106.312418693, 106.398478935, 106.36645652, 106.296407485, 106.385469829, 106.412488742, 106.311417993, 106.26538577, 106.439507655, 106.439507655, 106.439507655, 106.439507655, 106.439507655, 106.439507655, 106.439507655, 106.451516061, 106.516561593, 106.517562294, 106.485539878, 106.46952867, 106.481537076, 106.454518163, 106.402481737, 106.333433403, 106.324427099, 106.275392775, 106.22435705, 106.20434304, 106.139297508, 106.188331832, 106.16331432, 106.174322025, 106.254378065, 106.268387872, 106.324427099, 106.274392074, 106.20334234, 106.164315021, 106.1232863, 106.155308716, 106.223356349, 106.194336035, 106.129290503, 106.132292605, 106.094265986, 106.159311518, 106.190333233, 106.187331132, 106.208345842, 106.226358451, 106.260382268, 106.255378765, 106.299409587, 106.275392775, 106.28640048, 106.409486641, 106.409486641, 106.535574902, 106.545581907, 106.558591014, 106.560592415, 106.59161413, 106.584609226, 106.590613429, 106.604623236, 106.59261483, 106.598619033, 106.595616932, 106.587611328, 106.569598719, 106.568598019, 106.590613429, 106.637646352, 106.699689783, 106.699689783, 106.699689783, 106.699689783, 106.69368558, 106.736715701, 106.780746523, 106.818773141, 106.808766136, 106.779745822, 106.77574302, 106.771740218, 106.712698889, 106.726708696, 106.741719203, 106.7347143, 106.744721305, 106.748724107, 106.722705894, 106.723706595, 106.687681377, 106.760732513, 106.760732513, 106.747723406, 106.759731812, 106.781747223, 106.821775243, 106.851796257, 106.85780046, 106.869808866, 106.860802562, 106.880816572, 106.868808166, 106.927849495, 106.969878915, 107.007905534, 107.003902732, 106.960872611, 106.95887121, 106.948864205, 107.006904833, 107.004903432, 106.995897128, 107.024917442, 107.04092865, 107.068948264, 107.03992795, 107.022916041, 107.006904833, 106.994896427, 106.989892925, 107.014910437, 107.04092865, 107.049934954, 107.049934954, 107.048934254, 107.030921645, 106.994896427, 106.931852297, 106.905834084, 106.939857901, 106.946862804, 106.969878915, 107.01991394, 107.04092865, 107.048934254, 107.017912539, 107.029920945, 107.052937056, 107.074952467, 107.065946162, 107.031922346, 107.056939858, 107.058941259, 107.051936355, 106.908836185, 106.891824277, 106.909836886, 106.919843891, 106.957870509, 106.977884519, 106.990893626, 107.047933553, 107.024917442, 107.01991394, 107.057940558, 107.070949665, 107.10197138, 107.051936355, 107.030921645, 106.986890824, 106.962874012, 106.954868408, 106.948864205, 106.966876814, 106.966876814, 107.012909036, 107.012909036, 107.01991394, 107.013909737, 107.010907635, 106.948864205, 106.916841789, 106.945862103, 106.95887121, 107.059941959, 107.059941959, 107.059941959, 107.059941959, 107.059941959, 107.059941959, 107.059941959, 107.043930752, 107.045932153, 107.064945462, 107.090963675, 107.058941259, 107.094966477, 107.120984689, 107.117982588, 107.115981187, 107.105974182, 107.113979786, 107.126988892, 107.12298609, 107.202041429, 107.254077854, 107.237065946, 107.267086961, 107.262083458, 107.257079956, 107.276093265, 107.259081357, 107.236065246, 107.240068048, 107.257079956, 107.263084159, 107.276093265, 107.300110077, 107.30511358, 107.304112879, 107.299109377, 107.310117082, 107.32712899, 107.322125488, 107.332132493, 107.315120584, 107.294105874, 107.310117082, 107.309116381, 107.315120584, 107.255078555, 107.262083458, 107.259081357, 107.295106575, 107.303112179, 107.323126188, 107.32612829, 107.311117782, 107.28509957, 107.358150705, 107.375162614, 107.393175223, 107.378164715, 107.397178025, 107.389172421, 107.444210948, 107.417192034, 107.455218653, 107.439207445, 107.439207445, 107.36715701, 107.361152807, 107.395176624, 107.424196938, 107.433203242, 107.406184329, 107.426198339, 107.453217252, 107.47022916, 107.492244571, 107.511257881, 107.506254378, 107.513259281, 107.518262784, 107.512258581, 107.516261383, 107.533273291, 107.5512859, 107.547283098, 107.545281697, 107.581306915, 107.577304113, 107.616331432, 107.61232863, 107.617332132, 107.614330031, 107.63234264, 107.643350345, 107.648353848, 107.648353848, 107.648353848, 107.648353848, 107.648353848, 107.648353848, 107.654358051, 107.658360853, 107.645351746, 107.675372761, 107.722405684, 107.743420394, 107.756429501, 107.758430902, 107.765435805, 107.729410587, 107.749424597, 107.756429501, 107.778444911, 107.804463124, 107.819473632, 107.822475733, 107.849494646, 107.869508656, 107.863504453, 107.853497448, 107.863504453, 107.867507255, 107.87851496, 107.892524767, 107.930551386, 107.960572401, 107.916541579, 107.934554188, 107.971580106, 107.972580807, 107.945561893, 107.955568898, 107.957570299, 107.97958571, 107.975582908, 108.010607425, 107.99959972, 108.034624237, 108.042629841, 108.057640348, 108.077654358, 108.104673271, 108.117682378, 108.095666967, 108.100670469, 108.119683779, 108.147703392, 108.147703392, 108.147703392, 108.147703392, 108.108676073, 108.118683078, 108.141699189, 108.165716001, 108.18272791, 108.194736315, 108.189732813, 108.215751026, 108.226758731, 108.241769238, 108.266786751, 108.26578605, 108.267787451, 108.267787451, 108.287801461, 108.317984803, 108.315973271, 108.307927143, 108.310944441, 108.326030932, 108.319996335, 108.326030932, 108.330053996, 108.316979037, 108.318990569, 108.278759928, 108.271719566, 108.281777226, 108.295857951, 108.316979037, 108.341117422, 108.341117422, 108.348157784, 108.383359596, 108.381348064, 108.401463384, 108.411521045, 108.424596003, 108.401463384, 108.417555641, 108.432642131, 108.430630599, 108.43565943, 108.411521045, 108.431636365, 108.438676728, 108.426607535, 108.431636365, 108.421578705, 108.434653664, 108.438676728, 108.436665196, 108.466838177, 108.467843943, 108.467843943, 108.467843943, 108.454768984, 108.462815113, 108.467843943, 108.489970796, 108.484941965, 108.487959263, 108.498016924, 108.492988094, 108.515114946, 108.517126479, 108.520143777, 108.524166841, 108.535230267, 108.549310992, 108.553334056, 108.563391716, 108.571437844, 108.570432078, 108.574455143, 108.588535867, 108.606639656, 108.603622358, 108.590547399, 108.604628124, 108.612674252, 108.626754976, 108.631783807, 108.641841467, 108.652904893, 108.67402598, 108.675031746, 108.673020214, 108.677043278, 108.67402598, 108.697158599, 108.696152833, 108.693135535, 108.701181663, 108.726325814, 108.733366176, 108.723308516, 108.747446901, 108.747446901, 108.744429603, 108.792706372, 108.804775565, 108.804775565, 108.804775565, 108.804775565, 108.804775565, 108.804775565, 108.778625648, 108.776614116, 108.786671776, 108.804775565, 108.811815927, 108.825896652, 108.84902927, 108.872161889, 108.890265678, 108.89730604, 108.894288742, 108.90233487, 108.913398297, 108.916415595, 108.910380999, 108.928484787, 108.930496319, 108.94055398, 108.962680833, 108.987824983, 109.006934538, 109.028055625, 109.029061391, 109.009951836, 109.00894607, 108.995871112, 108.994865346, 108.987824983, 109.038113285, 109.080355459, 109.076332395, 109.124609164, 109.131649527, 109.130643761, 109.069292032, 109.005583586, 109.050042255, 109.065198619, 109.079344559, 109.075302862, 109.086417529, 109.105615591, 109.113698985, 109.117740682, 109.118751107, 109.152095109, 109.180386989, 109.220803961, 109.218783112, 109.198574626, 109.201605899, 109.226866507], "local": [100.0, 99.963851302, 100.222111723, 100.225068709, 100.218169075, 100.228025695, 100.235910991, 100.209298117, 100.103832283, 100.023008, 100.02793631, 99.995409464, 99.979638872, 100.040749916, 100.080176395, 100.055534846, 99.953025998, 99.737166021, 99.753922275, 99.792363093, 99.803205375, 100.157058031, 100.120588537, 100.058491832, 100.093975663, 100.093975663, 100.093975663, 100.093975663, 100.093975663, 100.093975663, 100.080176395, 100.100875297, 100.187613553, 100.295050711, 100.293079387, 100.282237105, 100.261538203, 100.40840184, 100.429100742, 100.468527222, 100.488240462, 100.46754156, 100.461627588, 100.458670602, 100.46754156, 100.429100742, 100.424172432, 100.448813982, 100.42811508, 100.421215446, 100.407416178, 100.425158094, 100.33447719, 100.298993358, 100.32462057, 100.363061388, 100.381788966, 100.456699278, 100.613419535, 100.739584271, 100.76422582, 100.75929751, 100.740569933, 100.720856693, 100.733670299, 100.751412215, 100.749440891, 100.782953398, 100.739241734, 100.763060677, 100.757105941, 100.768022957, 100.777947516, 100.809706107, 100.844442065, 100.857343993, 100.857343993, 100.879178024, 100.920861174, 101.012167122, 101.109427805, 101.095533422, 101.023084137, 101.014152033, 101.003235018, 101.097518334, 101.129276924, 101.201726209, 101.429991079, 101.386323017, 101.367466353, 101.468696861, 101.406172136, 101.406172136, 101.406172136, 101.406172136, 101.408157048, 101.479613876, 101.58183684, 101.71681085, 101.828958373, 101.952022911, 101.915302041, 101.865679243, 101.817048901, 101.697954187, 101.565957545, 101.573897192, 101.668180508, 101.891483098, 101.882550994, 101.875603803, 101.822011181, 101.922249232, 102.062185522, 102.156468838, 102.032411843, 102.154483926, 102.214031283, 102.252737066, 102.277548464, 102.38175634, 102.467107552, 102.640787344, 102.719191364, 102.626892961, 102.520700173, 102.699342245, 102.815326857, 102.815326857, 102.815326857, 102.837330993, 102.766317644, 102.769318208, 102.806325165, 102.839331369, 102.744313508, 102.645294895, 102.622290571, 102.664298467, 102.770318396, 102.796323285, 102.810325917, 102.803324601, 102.75831614, 102.788321781, 102.915345658, 102.88433983, 102.866336445, 102.995360699, 103.088378184, 102.888340582, 102.977357315, 103.102380816, 103.012363895, 103.014364271, 103.089378372, 103.283414846, 103.28641541, 103.243407326, 103.234405634, 103.254409394, 103.259410334, 103.267411838, 103.267411838, 103.284415034, 103.384433836, 103.409438536, 103.373431767, 103.421440792, 103.4624485, 103.4374438, 103.478451509, 103.414439476, 103.39243534, 103.194398113, 103.173394165, 103.182395857, 103.25140883, 103.228404506, 103.168393225, 103.167393037, 103.155390781, 103.153390405, 103.132386457, 103.109382132, 103.159391533, 103.153390405, 103.135387021, 103.023365963, 103.034368031, 102.948351862, 102.918346222, 102.887340394, 102.882339454, 102.983016267, 103.027326063, 103.087748513, 103.087748513, 103.087748513, 103.087748513, 103.087748513, 103.087748513, 103.087748513, 103.124001983, 103.167304738, 102.877276979, 102.835988306, 102.847065755, 102.886340347, 102.781608101, 102.781608101, 102.721185651, 102.849079836, 102.883319224, 102.803762999, 102.717157488, 102.751396876, 102.772544733, 102.742333508, 102.81685453, 102.861164326, 102.929643103, 102.934678307, 103.016248614, 103.016248614, 103.040417594, 103.043438716, 103.068614737, 103.135079432, 103.075664023, 103.09681188, 103.138100554, 103.141121677, 103.158241371, 103.064586574, 102.981002185, 103.016248614, 103.022290859, 103.081706268, 103.089762594, 103.081706268, 103.153206167, 103.233769433, 103.352600251, 103.321381985, 103.338501679, 103.393888925, 103.479487395, 103.488550763, 103.549980253, 103.55803658, 103.735275766, 103.791670052, 103.64363505, 103.644642091, 103.683916683, 103.65048494, 103.683912084, 103.710248622, 103.705183904, 103.549190562, 103.5755271, 103.636303727, 103.697080353, 103.879410233, 103.996911711, 104.028312968, 104.045533013, 104.113400246, 104.154930941, 104.137710896, 104.175189816, 104.23799233, 104.261290037, 104.230901724, 104.217733455, 104.197474579, 104.393985672, 104.383856234, 104.46590468, 104.692804086, 104.924768211, 105.011881376, 105.084813328, 105.192185368, 104.922742324, 105.009855489, 105.303609184, 105.303609184, 105.303609184, 105.303609184, 105.303609184, 105.303609184, 105.303609184, 105.342101047, 105.374515248, 105.378567023, 105.54671569, 105.537599196, 105.627751193, 105.692579594, 105.732084402, 105.590272273, 105.741200896, 105.71283847, 105.839456442, 105.884025968, 105.878961249, 105.868831812, 105.640919462, 105.664217169, 105.54671569, 105.77462804, 105.801977522, 105.908336619, 105.842495273, 105.892129518, 105.927582551, 105.924543719, 105.94075082, 105.976203852, 105.953761441, 105.984354443, 106.118963649, 106.248474021, 106.248474021, 106.248474021, 106.247454255, 106.339233259, 106.316798391, 106.337193725, 106.458545964, 106.505455233, 106.639044672, 106.660459773, 106.677795807, 106.716546942, 106.88786775, 106.996982788, 106.746120177, 106.826681747, 106.531969167, 106.124062482, 106.388182061, 106.388182061, 106.388182061, 106.388182061, 106.43203203, 106.605392371, 106.635985372, 106.669637674, 106.544206368, 106.541147068, 106.606412138, 106.606412138, 106.542166835, 106.419794829, 106.36064836, 106.390221594, 106.390221594, 106.412656462, 106.463644798, 106.645163273, 106.73898181, 106.719606243, 106.563581936, 106.698191142, 106.749179477, 106.938856086, 106.919480518, 107.02451649, 107.02451649, 107.123433861, 107.148928029, 107.144848962, 107.137710595, 107.145868728, 107.210114031, 107.275379101, 107.168303596, 107.365118572, 107.501767311, 107.506866145, 107.532482019, 107.558122108, 107.472997012, 107.668887292, 107.744781956, 107.690424967, 107.556070901, 107.744781956, 107.724269885, 107.755037991, 107.810420584, 107.831958258, 107.830932655, 107.863751969, 107.864777572, 107.963235514, 108.09758958, 108.149895362, 108.191945108, 108.32219676, 108.342708831, 108.365272109, 108.458602033, 108.589879289, 108.727310166, 108.721156544, 108.749873444, 108.710900509, 108.765257498, 108.64218507, 108.605263342, 108.29347986, 108.537573507, 108.58167446, 108.373476938, 108.545778336, 108.643210674, 108.70269568, 108.537573507, 108.628852224, 108.744745426, 108.669876367, 108.605263342, 108.652441106, 108.601160928, 108.556034371, 108.878073889, 108.897560357, 108.978583038, 108.996018298, 109.119090726, 109.15498685, 109.232932721, 109.257547206, 109.278059277, 109.278059277, 109.278059277, 109.343697905, 109.347800319, 109.468821539, 109.441130243, 109.305750573, 109.5149737, 109.311159691, 108.870550776, 108.592596555, 108.592596555, 108.592596555, 108.592596555, 108.592596555, 108.592596555, 108.643040099, 108.955995963, 109.331748892, 109.115562276, 108.963202184, 108.990997606, 108.988938686, 109.091884694, 109.04967683, 109.066148192, 109.04658845, 109.021881408, 109.019822488, 109.024969789, 108.994085986, 108.930259461, 108.985850305, 108.984820845, 109.012616268, 109.070266032, 109.205125303, 109.210272603, 109.318365911, 109.357485394, 109.43572436, 109.604555814, 109.573672011, 109.615879875, 109.762063206, 109.592202293, 109.623086095, 109.713678582, 109.754856985, 109.676618019, 109.767210506, 109.775446187, 109.853685153, 109.883539495, 110.184141839, 110.112079633, 110.246938904, 110.246938904, 110.298411908, 110.348855452, 110.646369415, 110.562983148, 110.647398875, 110.884174693, 111.058153447, 111.069477508, 111.084919409, 111.173452976, 111.409199334, 111.348461189, 111.462731258, 111.387088443, 111.54043997, 111.166386584, 111.296942613, 111.337352813, 111.683429906, 111.537331493, 111.423354007, 111.472053478, 111.425426325, 111.283472547, 111.517644472, 111.462728047, 111.446149504, 111.435787914, 111.482415068, 111.431643279, 111.350822879, 111.30005109, 111.467908842, 111.467908842, 111.467908842, 111.467908842, 111.467908842, 111.467908842, 111.467908842, 111.467908842, 111.588103282, 111.397450033, 111.272074798, 111.403666987, 111.407811622, 111.415064735, 111.278291752, 111.179856651, 111.283472547, 111.015107376, 110.936359295, 110.633800878, 110.837924193, 110.794405517, 110.559197432, 110.686644985, 110.862792008, 110.581992929, 110.698042733, 110.536401935, 110.29186842, 110.507389484, 110.195505637, 110.739489092, 110.475268556, 110.506546015, 110.145304645, 110.375374797, 110.125524858, 110.37745688, 110.235875248, 110.220259627, 110.276475863, 110.373292715, 110.348307721, 110.346225638, 110.32540481, 110.350389803, 110.577336832, 110.90734696, 110.90734696, 111.166566271, 111.05517484, 111.151991692, 111.231110839, 111.132211905, 111.129088781, 111.137417112, 111.219659384, 111.170730437, 111.184263975, 111.318558318, 111.212372094, 111.160320023, 111.298778531, 111.32792769, 111.38622601, 111.388308092, 111.388308092, 111.388308092, 111.388308092, 111.391431217, 111.437237039, 111.596516375, 111.529889725, 111.603803665, 111.594434292, 111.509068896, 111.536135973, 111.533012849, 111.591311168, 111.571531381, 111.613173038, 111.602762624, 111.595475334, 111.517397228, 111.535094932, 111.428908708, 111.561120967, 111.561120967, 111.505945772, 111.56320305, 111.551751594, 111.618378245, 111.584023878, 111.638158032, 111.64440428, 111.657937818, 111.674594481, 111.714154055, 111.813052989, 111.790150078, 111.849827733, 111.847733951, 111.775498476, 111.85820286, 111.838311933, 111.88018757, 111.817374114, 111.881234461, 111.917875644, 111.954516827, 111.959751281, 111.945094808, 111.983829773, 111.932532117, 111.963938845, 111.917875644, 111.9922049, 111.979642209, 112.015236501, 112.008955155, 111.938813463, 111.862390424, 111.840405715, 111.66766871, 111.70116922, 111.814233441, 111.635215091, 111.763982676, 111.854015297, 111.828889914, 111.838311933, 111.878093788, 111.934625899, 111.917875644, 111.871812443, 111.762935785, 111.773404695, 111.818421005, 111.749326203, 111.784920495, 111.548323143, 111.614277272, 111.50016616, 111.494931705, 111.472946996, 111.566120289, 111.56716718, 111.621605509, 111.507494396, 111.571354744, 111.580776762, 111.732575948, 111.731529057, 111.592292562, 111.621605509, 111.593339453, 111.544135579, 111.581823653, 111.603808363, 111.618464836, 111.637308873, 111.66766871, 111.592903456, 111.596061894, 111.622382217, 111.55079094, 111.530787494, 111.449720901, 111.507625611, 111.486569353, 111.635015972, 111.635015972, 111.635015972, 111.635015972, 111.635015972, 111.635015972, 111.635015972, 111.72871632, 111.652913791, 111.673970049, 111.715029752, 111.738191636, 111.849789803, 111.880321378, 111.79399072, 111.892955132, 111.877162939, 111.865581997, 111.840314487, 111.890849507, 112.008764551, 112.040348939, 112.079303016, 112.103517713, 112.094042396, 112.078250203, 112.131943661, 112.150894293, 112.157211171, 112.180373054, 112.20774619, 112.236172138, 112.214063067, 112.258281209, 112.298288099, 112.348823119, 112.373037815, 112.445681905, 112.428836899, 112.474107854, 112.489900047, 112.365668125, 112.371985002, 112.421467209, 112.424625647, 112.484635983, 112.277231841, 112.397252512, 112.261439648, 112.343559054, 112.38567157, 112.406727828, 112.367773751, 112.357245622, 112.369879377, 112.329872486, 112.301446538, 112.269862151, 112.202482125, 112.259334022, 112.263545274, 112.398305325, 112.403569389, 112.375039995, 112.327438692, 112.327438692, 112.303109138, 112.305224751, 112.296762297, 112.296762297, 112.300993524, 112.305224751, 112.397253936, 112.461780147, 112.519959517, 112.586601341, 112.736809896, 112.808740754, 112.770659712, 112.774890938, 112.761139451, 112.782295586, 112.769601905, 112.787584619, 112.899712132, 112.874324771, 112.952602469, 112.91346362, 112.962122729, 113.046747268, 113.063672175, 113.055209721, 113.090117344, 113.099637604, 113.085886117, 113.085886117, 113.085886117, 113.085886117, 113.085886117, 113.085886117, 113.158874781, 113.064729982, 112.915579233, 113.045689461, 113.135603033, 113.166279428, 113.244557126, 113.224458798, 113.236094672, 113.125024966, 113.221285378, 113.225516605, 113.217054151, 113.275233521, 113.238210286, 113.250903966, 113.279464748, 113.361973673, 113.32071921, 113.20753389, 113.209649504, 113.333412891, 113.331297278, 113.343990958, 113.406401555, 113.384187614, 113.36937832, 113.496315127, 113.512182228, 113.501604161, 113.486794867, 113.528049329, 113.528049329, 113.59257554, 113.685662532, 113.755477776, 113.725859187, 113.813657146, 113.862316255, 113.924726852, 113.981848416, 113.961750088, 113.951172021, 113.820003986, 113.904628524, 113.989253063, 113.978674995, 113.978674995, 113.978674995, 113.978674995, 113.908859751, 113.904628524, 113.907801945, 113.916264398, 114.036854366, 114.147924072, 114.137346005, 114.195525375, 114.224086156, 114.228317383, 114.231490804, 114.216681509, 114.251589131, 114.338329283, 114.34573393, 114.399682073, 114.444109956, 114.444109956, 114.464208284, 114.415549174, 114.456803637, 114.506520553, 114.421896015, 114.371121292, 114.305537275, 114.205045635, 114.270629653, 114.293901401, 114.360543224, 114.4039133, 114.448341183, 114.399682073, 114.326693409, 114.404971107, 114.396508653, 114.385930586, 114.396508653, 114.34573393, 114.258993779, 114.40073988, 114.358427611, 114.349965157, 114.402855494, 114.398624267, 114.385930586, 114.428242855, 114.454688023, 114.471612931, 114.479017578, 114.541428175, 114.576335797, 114.573162377, 114.634515167, 114.608069999, 114.621821486, 114.673654016, 114.660960335, 114.651440075, 114.711735058, 114.741353647, 114.713850672, 114.756162941, 114.750873907, 114.761451975, 114.829151605, 114.830209412, 114.814342311, 114.860885807, 114.889446589, 114.941279118, 114.968782093, 115.029077077, 115.012152169, 115.051291018, 115.061869085, 115.102065741, 115.080909607, 115.032250497, 114.978302354, 114.997342875, 114.987822614, 114.994169455, 114.919065177, 114.953972799, 114.943394732, 114.938105698, 114.951857186, 114.933874471, 114.887330975, 114.886273169, 114.909544917, 114.912718337, 114.90531369, 114.933874471, 114.942336925, 114.985707001, 114.986764808, 115.004747522, 115.004747522, 115.004747522, 115.104181355, 115.08937206, 115.08937206, 115.08937206, 115.08937206, 115.08937206, 115.08937206, 115.025903657, 115.0798518, 115.109470388, 115.156013884, 115.205730801, 115.215251061, 115.258621137, 115.235349389, 115.452199768, 115.343245675, 115.37392207, 115.383442331, 115.406714079, 115.434217054, 115.458546609, 115.502974491, 115.36440181, 115.412003113, 115.555864828, 115.539997727, 115.59077245, 115.672223568, 115.673281375, 115.637315946, 115.580194382, 115.574905349, 115.592888063, 115.333725415, 115.529419659, 115.528361853, 115.579136576, 115.514610365, 115.494512037, 115.48710739, 115.475471516, 115.271314818, 115.427870214, 115.499801071, 115.533650886, 115.556922634, 115.560096055, 115.608755164, 115.628853492, 115.59077245, 115.667992341, 115.702899963, 115.801275989, 115.848877291, 115.854166325, 115.882138692, 115.792848803, 115.822970693], "corp": [100.0, 100.189829154, 100.169847138, 99.710260765, 99.710260765, 99.760215806, 99.820161854, 99.560395644, 99.750224798, 100.729343591, 100.859226696, 100.869217704, 100.739334599, 100.749325607, 100.939154761, 100.619442502, 100.41962234, 100.199820162, 100.149865121, 100.159856129, 100.119892097, 99.920071935, 99.880107903, 99.920071935, 99.880107903, 99.880107903, 99.880107903, 99.880107903, 99.880107903, 99.880107903, 100.109901089, 100.539514437, 100.759316615, 101.069037866, 101.198920971, 101.388750125, 101.578579279, 101.198920971, 101.408732141, 101.628534319, 101.998201619, 102.227994805, 102.19802178, 102.178039764, 102.178039764, 102.19802178, 102.178039764, 102.158057748, 102.247976821, 102.018183635, 102.098111699, 102.048156659, 102.068138675, 102.237985813, 102.287940853, 102.35787791, 102.707563193, 102.517734039, 102.747527225, 102.727545209, 102.218003797, 102.547707064, 102.677590169, 103.237086622, 103.796583075, 103.8265561, 103.856529124, 103.636726946, 103.706664002, 103.756619043, 103.836547108, 103.786592067, 103.776601059, 103.806574083, 103.816565091, 103.886502148, 103.886502148, 104.056349286, 103.646717954, 103.566789889, 103.676690978, 103.706664002, 103.756619043, 103.92646618, 103.946448197, 103.936457189, 104.356079528, 104.356079528, 104.416025577, 104.096313318, 103.8265561, 104.416025577, 104.50594465, 104.50594465, 104.50594465, 104.50594465, 104.55589969, 104.665800779, 104.465980617, 104.475971626, 104.455989609, 104.535917674, 104.595863723, 104.545908682, 104.475971626, 104.495953642, 104.426016585, 104.50594465, 104.655809771, 104.865620941, 104.835647917, 104.785692876, 104.775701868, 104.775701868, 104.735737836, 104.965531022, 104.995504046, 104.965531022, 104.965531022, 105.095414127, 105.005495054, 105.065441103, 105.105405135, 105.095414127, 105.1853332, 105.095414127, 104.855629933, 104.745728844, 104.825656909, 104.825656909, 104.825656909, 104.775701868, 104.76571086, 104.835647917, 104.895593965, 105.155360176, 105.045459087, 104.985270119, 105.036442507, 105.159256236, 105.220663101, 105.363945786, 105.404883696, 105.394649219, 105.496993994, 105.476525039, 105.486759516, 105.568635336, 105.548166381, 105.568635336, 105.548166381, 105.476525039, 105.486759516, 105.445821606, 105.476525039, 105.486759516, 105.435587129, 105.445821606, 105.456056084, 105.456056084, 105.476525039, 105.773324886, 105.568635336, 105.558400859, 105.609573246, 105.619807724, 105.752855931, 105.763090409, 105.711918021, 105.752855931, 105.824497273, 105.834731751, 105.834731751, 105.844966228, 105.844966228, 105.814262796, 105.793793841, 105.711918021, 105.722152499, 105.660745634, 105.619807724, 105.599338769, 105.537931904, 105.425352651, 105.456056084, 105.404883696, 105.445821606, 105.496993994, 105.537931904, 105.517462949, 105.507228471, 105.496993994, 105.527697426, 105.548166381, 105.537931904, 105.548166381, 105.507228471, 105.599338769, 105.599338769, 105.599338769, 105.599338769, 105.599338769, 105.599338769, 105.599338769, 105.568635336, 105.670980111, 105.650511156, 105.619807724, 105.630042201, 105.589104291, 105.578869814, 105.578869814, 105.527697426, 105.404883696, 105.323007876, 105.210428624, 105.210428624, 105.230897579, 105.230897579, 105.241132056, 105.312773399, 105.312773399, 105.323007876, 105.363945786, 105.363945786, 105.394649219, 105.384414741, 105.394649219, 105.394649219, 105.425352651, 105.435587129, 105.466290561, 105.486759516, 105.537931904, 105.558400859, 105.558400859, 105.527697426, 105.548166381, 105.548166381, 105.496993994, 105.486759516, 105.496993994, 105.496993994, 105.507228471, 105.496993994, 105.445821606, 105.425352651, 105.466290561, 105.456056084, 105.466290561, 105.466290561, 105.507228471, 105.578869814, 105.630042201, 105.681214589, 105.701683544, 105.722152499, 105.742621454, 105.804028319, 105.844966228, 105.896138616, 105.998483391, 106.059890256, 106.049655778, 106.039421301, 106.049655778, 106.080359211, 106.121297121, 106.141766076, 106.152000553, 106.152000553, 106.162235031, 106.162235031, 106.162235031, 106.192938463, 106.213407418, 106.254345328, 106.244110851, 106.264579806, 106.315752193, 106.305517716, 106.336221148, 106.397628013, 106.438565923, 106.489738311, 106.57161413, 106.540910698, 106.561379653, 106.684193383, 106.684193383, 106.684193383, 106.684193383, 106.684193383, 106.684193383, 106.684193383, 106.69442786, 106.725131293, 106.766069203, 106.837710545, 106.89911741, 106.94005532, 106.929820843, 106.991227708, 106.970758753, 107.02193114, 107.001462185, 107.032165618, 107.011696663, 107.073103528, 107.093572483, 107.052634573, 107.06286905, 107.083338005, 107.114041438, 107.14474487, 107.14474487, 107.154979348, 107.195917258, 107.257324122, 107.247089645, 107.2675586, 107.30849651, 107.288027555, 107.288027555, 107.339199942, 107.410841285, 107.410841285, 107.410841285, 107.441544717, 107.47224815, 107.492717105, 107.543889492, 107.625765312, 107.666703222, 107.707641132, 107.707641132, 107.738344565, 107.820220385, 107.88162725, 107.953268592, 107.902096204, 107.902096204, 107.809985907, 107.697406655, 107.850923817, 107.850923817, 107.850923817, 107.850923817, 107.79975143, 107.850923817, 107.922565159, 107.932799637, 107.953268592, 107.983972024, 107.973737547, 108.014675457, 108.004440979, 108.014675457, 108.024909934, 108.014675457, 108.035144412, 108.065847844, 108.096551277, 108.096551277, 108.127254709, 108.137489187, 108.137489187, 108.157958142, 108.188661574, 108.229599484, 108.270537394, 108.321709782, 108.321709782, 108.301240827, 108.29090257, 108.25989143, 108.301239617, 108.311576664, 108.311576664, 108.342587804, 108.363261898, 108.373598945, 108.394273038, 108.383935992, 108.383935992, 108.425284179, 108.435621226, 108.445958273, 108.456295319, 108.507980553, 108.456295319, 108.476969413, 108.476969413, 108.497643507, 108.538991694, 108.538991694, 108.538991694, 108.559665788, 108.570002834, 108.601013975, 108.632025115, 108.673373303, 108.68371035, 108.68371035, 108.704384443, 108.745732631, 108.797417865, 108.818091958, 108.807754912, 108.818091958, 108.838766052, 108.838766052, 108.849103099, 108.838766052, 108.838766052, 108.663036256, 108.725058537, 108.776743771, 108.787080818, 108.807754912, 108.818091958, 108.807754912, 108.694047396, 108.735395584, 108.735395584, 108.694047396, 108.528654647, 108.590676928, 108.632025115, 108.694047396, 108.68371035, 108.725058537, 108.766406724, 108.766406724, 108.776743771, 108.756069677, 108.787080818, 108.818091958, 108.859440146, 108.859440146, 108.859440146, 108.880114239, 108.849103099, 108.890451286, 108.880114239, 108.849103099, 108.931799473, 108.921462427, 108.725058537, 108.549328741, 108.549328741, 108.549328741, 108.549328741, 108.549328741, 108.549328741, 108.042813446, 107.712027948, 108.352924851, 108.694047396, 108.807754912, 108.890451286, 108.900788333, 108.94213652, 108.952473567, 108.973147661, 108.973147661, 108.828429005, 108.880114239, 108.890451286, 108.849103099, 108.900788333, 108.890451286, 108.900788333, 108.931799473, 108.952473567, 108.952473567, 108.983484708, 109.004158801, 109.066181082, 109.066181082, 109.10752927, 109.117866316, 109.117866316, 109.128203363, 109.128203363, 109.148877457, 109.16955155, 109.16955155, 109.179888597, 109.210899738, 109.221236785, 109.241910878, 109.283259066, 109.36595544, 109.386629534, 109.458988862, 109.469325908, 109.521011143, 109.531348189, 109.583033424, 109.583033424, 109.634718658, 109.727752079, 109.769100267, 109.717415032, 109.624381611, 109.614044564, 109.738089126, 109.779437313, 109.75855952, 109.654156819, 109.716798439, 109.76899979, 109.727238709, 109.883842761, 109.988245462, 110.061327352, 110.071767623, 110.061327352, 109.998685732, 109.904723301, 109.84208168, 109.915163571, 109.75855952, 109.862962221, 109.852521951, 109.862962221, 109.83164141, 109.873402491, 109.946484381, 109.946484381, 109.946484381, 109.946484381, 109.946484381, 109.946484381, 109.946484381, 109.977805192, 110.019566272, 110.082207893, 110.082207893, 110.061327352, 110.071767623, 110.061327352, 110.019566272, 109.936044111, 109.936044111, 109.84208168, 109.633276279, 109.382709796, 109.633276279, 109.654156819, 109.643716549, 109.601955468, 109.716798439, 109.695917899, 109.716798439, 109.643716549, 109.591515198, 109.560194388, 109.507993037, 109.570634658, 109.622836008, 109.622836008, 109.591515198, 109.570634658, 109.623860417, 109.702162429, 109.739747395, 109.792992763, 109.833709809, 109.84310605, 109.921408062, 109.967345242, 109.972565376, 109.953772893, 110.022678664, 110.189722955, 110.189722955, 110.461169929, 110.271157047, 110.275333155, 110.264892886, 110.274289128, 110.248188457, 110.261760806, 110.269068994, 110.156314097, 110.102024702, 110.138565641, 110.050867388, 110.081144166, 110.076968058, 110.065483763, 110.151093963, 110.210603492, 110.210603492, 110.210603492, 110.210603492, 110.17823866, 110.246100404, 110.307697986, 110.318138254, 110.296213691, 110.295169664, 110.364075435, 110.371383622, 110.300389798, 110.339018791, 110.37555973, 110.387044025, 110.430893151, 110.432981205, 110.476830331, 110.440289393, 110.417320803, 110.472654224, 110.472654224, 110.466390063, 110.495622814, 110.555132343, 110.537383887, 110.548868182, 110.584365094, 110.59898147, 110.604201604, 110.620906033, 110.637610462, 110.684591669, 110.679371535, 110.725308715, 110.724264688, 110.73679301, 110.746189252, 110.740969118, 110.77959811, 110.777510056, 110.75662952, 110.803610727, 110.823447237, 110.941422268, 110.933070053, 110.927849919, 110.91114549, 110.870428444, 110.834931532, 110.894441061, 110.932026026, 110.969610992, 110.990491528, 110.892353007, 110.827623344, 110.806742807, 110.604201604, 110.613597845, 110.719044554, 110.593761336, 110.657446972, 110.783774217, 110.864164283, 110.899661195, 110.916365624, 110.946642402, 110.98005126, 110.986315421, 110.901749248, 110.816139049, 110.86834039, 110.870428444, 110.838063612, 110.719044554, 110.755585493, 110.707560259, 110.734704957, 110.738881064, 110.798390593, 110.757673547, 110.823447237, 110.772289922, 110.783774217, 110.854768041, 110.901749248, 110.921585758, 110.880868712, 110.818227102, 110.77646603, 110.774377976, 110.792126432, 110.730528849, 110.75662952, 110.784818244, 110.818227102, 110.787950325, 110.753497439, 110.729484823, 110.711736367, 110.666843213, 110.635522409, 110.64805073, 110.626126167, 110.867296363, 110.867296363, 110.867296363, 110.867296363, 110.867296363, 110.867296363, 110.867296363, 110.792126432, 110.792126432, 110.795258512, 110.817183076, 110.766025761, 110.811962942, 110.929937973, 110.896529114, 110.898617168, 110.892353007, 110.966478911, 111.004063877, 111.037472735, 111.108466559, 111.146051525, 111.161711927, 111.214957295, 111.251498234, 111.27237877, 111.298479441, 111.268202663, 111.233749778, 111.278642931, 111.274466824, 111.268202663, 111.273422797, 111.309963736, 111.329800246, 111.31518387, 111.295347361, 111.319359977, 111.27237877, 111.303699575, 111.31518387, 111.212869242, 111.267158636, 111.279686958, 111.277598905, 111.27237877, 111.210781188, 111.243146019, 111.203473, 111.2462781, 111.270290717, 111.290127226, 111.306831656, 111.256718368, 111.277598905, 111.300567495, 111.324580112, 111.375737426, 111.402882123, 111.427938767, 111.438379035, 111.48953635, 111.486404269, 111.518769101, 111.55844212, 111.55844212, 111.40392615, 111.299523468, 111.326668165, 111.387221721, 111.441511116, 111.447775277, 111.466567759, 111.462391652, 111.440467089, 111.463435679, 111.491624403, 111.523989235, 111.502064671, 111.618995676, 111.606467354, 111.596027085, 111.586630844, 111.607511381, 111.618995676, 111.616907622, 111.607511381, 111.658668695, 111.643008292, 111.659712722, 111.694165607, 111.743234867, 111.783951914, 111.822580906, 111.875826274, 111.875826274, 111.875826274, 111.875826274, 111.875826274, 111.875826274, 111.865386006, 111.76202735, 111.744278894, 111.789172048, 111.84763755, 111.883134462, 111.886266542, 111.89670681, 111.953084259, 111.894618757, 111.944732044, 111.945776071, 111.963524527, 111.973964795, 111.918631374, 111.963524527, 111.988581171, 112.010505734, 112.013637815, 111.995889359, 112.010505734, 112.036606405, 112.054354861, 112.086719692, 112.134744926, 112.149361302, 112.128480765, 112.15980157, 112.198430562, 112.236015528, 112.265248279, 112.284040762, 112.298657137, 112.29761311, 112.315361566, 112.323713781, 112.325801835, 112.325801835, 112.332065996, 112.347726398, 112.364430827, 112.3633868, 112.408279954, 112.368606934, 112.408279954, 112.436468678, 112.45212908, 112.45212908, 112.45212908, 112.45212908, 112.394707605, 112.410368007, 112.423940356, 112.413500088, 112.419764249, 112.445864919, 112.454217134, 112.487625992, 112.495978207, 112.56070787, 112.561751897, 112.562795923, 112.593072701, 112.619173372, 112.642141962, 112.674506793, 112.692255249, 112.73819243, 112.785173637, 112.795613905, 112.835286924, 112.851991353, 112.823802629, 112.768469207, 112.720443974, 112.547135521, 112.636921828, 112.661978472, 112.69538733, 112.729840215, 112.762205046, 112.748632698, 112.714179813, 112.710003705, 112.734016322, 112.786217663, 112.8070982, 112.816494441, 112.801878066, 112.821714575, 112.827978736, 112.831110817, 112.851991353, 112.864519675, 112.879136051, 112.87287189, 112.877047997, 112.878092024, 112.874959943, 112.880180077, 112.891664373, 112.893752426, 112.911500882, 112.914632963, 112.932381419, 112.93864558, 112.952217928, 112.933425445, 112.911500882, 112.924029204, 112.932381419, 112.955350009, 112.950129875, 112.965790277, 112.977274572, 112.991890947, 113.005463296, 113.014859538, 113.036784101, 113.052444503, 113.061840745, 113.071236986, 113.071236986, 113.061840745, 113.063928798, 113.072281013, 113.094205576, 113.093161549, 113.063928798, 113.062884771, 113.061840745, 113.075413093, 113.069148932, 113.093161549, 113.123438327, 113.144318864, 113.170419534, 113.154759132, 113.168331481, 113.179815776, 113.202784366, 113.194432151, 113.204872419, 113.223664902, 113.247677519, 113.287350538, 113.29674678, 113.298834833, 113.298834833, 113.310319128, 113.329111611, 113.371916711, 113.371916711, 113.371916711, 113.371916711, 113.371916711, 113.371916711, 113.370872684, 113.386533087, 113.424118052, 113.423074025, 113.433514294, 113.466923152, 113.496155903, 113.502420064, 113.537916976, 113.549401271, 113.584898183, 113.590118317, 113.622483148, 113.638143551, 113.63501147, 113.613086907, 113.214268661, 113.266470002, 113.475275366, 113.442910535, 113.480495501, 113.579678049, 113.548357244, 113.455438857, 113.315539263, 113.191300071, 112.901060614, 112.608733104, 113.028431886, 112.904192694, 113.125526381, 113.115086113, 112.901060614, 112.959526116, 112.64945015, 112.295525057, 112.763249073, 113.036784101, 113.172507588, 113.226796983, 113.025299806, 113.220532822, 113.339551879, 113.167287454, 113.1651994, 113.151627051, 113.161023293, 113.098381683, 112.904192694, 112.786217663, 112.707915652, 112.754896859], "lgfv": [100.0, 99.695015146, 99.790516299, 99.733404141, 99.782209076, 99.826860399, 99.763517824, 99.773901853, 99.634755867, 99.679407191, 99.639947882, 99.691868026, 99.861127694, 99.998196874, 100.008580902, 99.762479421, 99.563106069, 99.359579105, 99.243277983, 99.113477624, 98.97848525, 98.396994759, 98.552751927, 98.438530004, 98.625438605, 98.625438605, 98.625438605, 98.625438605, 98.625438605, 98.625438605, 97.670127976, 97.763582277, 98.137399479, 98.334691892, 98.480065248, 98.812347206, 99.02002343, 98.822731017, 99.227699653, 99.424992066, 99.528830178, 99.528830178, 99.300386332, 99.165396786, 99.040791052, 99.19654822, 99.186164409, 99.165396786, 99.300386332, 99.310770143, 99.321153954, 99.269234898, 99.238083465, 99.279618709, 99.414608255, 99.466527311, 99.5495978, 99.778041646, 99.829960702, 99.861112135, 99.798809268, 99.819576891, 99.819576891, 99.788425457, 99.767657835, 99.975334058, 100.037636926, 100.141475037, 100.401070317, 100.495032128, 100.348872721, 100.474152212, 100.515912043, 100.495032128, 100.48459217, 100.536791958, 100.536791958, 100.536791958, 100.756031068, 100.745591111, 100.902190475, 100.933510348, 101.069229797, 101.330228738, 101.768706958, 101.883546492, 102.061025772, 102.186305263, 102.248945009, 102.165425348, 102.248945009, 102.374224501, 102.530823865, 102.530823865, 102.530823865, 102.530823865, 102.823142679, 102.885782424, 102.844022594, 102.94842217, 103.031941831, 103.042381789, 103.031941831, 102.864902509, 102.791822806, 102.739623018, 102.603903569, 102.823142679, 102.990182001, 103.063261704, 102.979742043, 103.000621958, 103.011061916, 103.136341408, 103.146781365, 103.146781365, 103.031941831, 103.105021535, 103.115461492, 103.115461492, 103.12590145, 103.240740984, 103.282500814, 103.324260645, 103.334700602, 103.251180941, 103.021501874, 103.105021535, 103.32524508, 103.32524508, 103.32524508, 103.283298365, 103.188918257, 103.157458221, 103.042104755, 103.188918257, 103.188918257, 103.220378293, 103.283298365, 103.440598545, 103.493031939, 103.503518617, 103.608385404, 103.56643869, 103.618872083, 103.597898726, 103.56643869, 103.56643869, 103.545465332, 103.555952011, 103.72373887, 103.555952011, 103.681792155, 103.776172263, 103.797145621, 103.776172263, 103.765685585, 103.755198906, 103.776172263, 103.818118978, 103.902012407, 103.912499086, 103.975419158, 104.017365873, 104.059312588, 104.111745981, 104.321479555, 104.290019519, 104.331966234, 104.373912948, 104.489266414, 104.510239771, 104.531213129, 104.489266414, 104.573159843, 104.625593237, 104.499753093, 104.52072645, 104.510239771, 104.510239771, 104.415859663, 104.384399627, 104.227099447, 104.206126089, 104.059312588, 104.090772624, 104.069799266, 104.153692696, 104.153692696, 104.153692696, 104.195639411, 104.195639411, 104.237586125, 104.248072804, 104.248072804, 104.310992876, 104.237586125, 104.415859663, 104.415859663, 104.415859663, 104.415859663, 104.415859663, 104.415859663, 104.415859663, 104.405372984, 104.447319699, 104.43683302, 104.405372984, 104.457806378, 104.457806378, 104.478779735, 104.478779735, 104.43683302, 104.426346342, 104.457806378, 104.373912948, 104.352939591, 104.447319699, 104.457806378, 104.43683302, 104.541699807, 104.541699807, 104.615106558, 104.657053273, 104.667539951, 104.709486666, 104.730460024, 104.751433381, 104.793380096, 104.877273525, 104.908733561, 104.898246883, 104.961166955, 105.013600348, 105.003113669, 105.034573705, 105.045060384, 105.097493778, 105.013600348, 105.003113669, 104.961166955, 105.045060384, 105.045060384, 105.055547063, 105.066033741, 105.003113669, 104.961166955, 104.982140312, 105.013600348, 104.950680276, 105.055547063, 105.07652042, 105.139440492, 105.191873886, 105.191873886, 105.191873886, 105.212847243, 105.286253994, 105.338687387, 105.401607459, 105.485500889, 105.611341033, 105.684747784, 105.684747784, 105.779127892, 105.936428072, 105.904968036, 105.883994679, 105.894481358, 105.904968036, 105.915454715, 105.936428072, 105.967888108, 105.978374787, 106.03080818, 106.051781538, 106.062268217, 106.051781538, 106.072754895, 106.177621682, 106.198595039, 106.240541754, 106.35589522, 106.376868577, 106.408328613, 106.492222043, 106.439788649, 106.502708721, 106.649522223, 106.649522223, 106.649522223, 106.649522223, 106.649522223, 106.649522223, 106.649522223, 106.565628793, 106.607575508, 106.628548865, 106.75438901, 106.775362367, 106.806822403, 106.785849046, 106.827795761, 106.775362367, 106.859255797, 106.890715833, 106.901202511, 106.869742475, 106.943149226, 106.943149226, 106.880229154, 106.827795761, 106.722928974, 106.806822403, 106.838282439, 106.869742475, 106.859255797, 106.901202511, 106.953635905, 106.932662547, 106.922175869, 106.974609262, 106.943149226, 106.964122583, 107.016555977, 107.110936085, 107.110936085, 107.110936085, 107.142396121, 107.289209623, 107.289209623, 107.310319307, 107.384195412, 107.447517787, 107.510840163, 107.521393892, 107.616377456, 107.732468478, 107.838005771, 107.99631171, 107.785237124, 107.806344583, 107.55305508, 107.384195412, 107.605823727, 107.605823727, 107.605823727, 107.605823727, 107.669146102, 107.816898312, 107.880220688, 107.869666959, 107.838005771, 107.901328146, 107.943543064, 107.99631171, 107.975204251, 107.975204251, 107.985757981, 107.985757981, 108.017419168, 108.038526627, 108.080741544, 108.101849003, 108.186278837, 108.228493754, 108.270708671, 108.2812624, 108.2812624, 108.323477318, 108.334031047, 108.355138505, 108.355138505, 108.355138505, 108.365692235, 108.365692235, 108.418460881, 108.397353423, 108.386799693, 108.397353423, 108.407907152, 108.43956834, 108.418460881, 108.43956834, 108.43956834, 108.481783257, 108.513444445, 108.545105632, 108.555659362, 108.597874279, 108.566213091, 108.566213091, 108.566213091, 108.597874279, 108.650642925, 108.682304113, 108.703411572, 108.72451903, 108.756180218, 108.840610052, 108.956701074, 109.083345826, 109.041130909, 108.977808533, 109.051684638, 109.062238367, 109.083345826, 109.083345826, 109.093899555, 109.199436848, 109.304974141, 109.304974141, 109.326081599, 109.252205494, 109.146668201, 108.87227124, 108.903932428, 108.998915991, 108.998915991, 109.062238367, 109.072792096, 109.041130909, 108.914486157, 108.988362262, 108.967254804, 108.840610052, 108.618981737, 108.72451903, 108.756180218, 108.798395135, 108.819502594, 108.893378699, 108.946147345, 109.030577179, 109.041130909, 109.030577179, 109.009469721, 109.02002345, 109.051684638, 109.051684638, 109.051684638, 108.998915991, 108.925039886, 108.935593616, 108.925039886, 108.914486157, 108.967254804, 108.9352834, 108.636888963, 108.391779247, 108.391779247, 108.391779247, 108.391779247, 108.391779247, 108.391779247, 107.70973482, 107.091632057, 108.09338481, 108.231925085, 108.732801461, 108.860684791, 108.881998679, 108.871341735, 108.80740007, 108.764772294, 108.743458405, 108.530319522, 108.647545908, 108.690173684, 108.615575075, 108.594261187, 108.594261187, 108.604918131, 108.690173684, 108.711487573, 108.690173684, 108.690173684, 108.743458405, 108.818057014, 108.881998679, 108.967254233, 108.967254233, 108.988568121, 109.020538954, 108.956597289, 109.031195898, 109.095137563, 109.084480619, 109.116451451, 109.212363949, 109.201707005, 109.244334782, 109.500101442, 109.862437544, 109.873094488, 109.97966393, 109.915722265, 109.926379209, 109.958350042, 110.267401423, 110.043605595, 110.086233372, 110.192802814, 110.342000032, 110.352656976, 110.096890316, 109.958350042, 110.075576428, 110.075576428, 109.990320874, 109.97966393, 110.086233372, 110.064919483, 110.118204204, 110.352656976, 110.544481971, 110.629737525, 110.469883362, 110.523168083, 110.405941697, 110.36331392, 110.224773646, 110.299372255, 110.032948651, 110.214116702, 110.150175037, 110.160831981, 110.139518093, 110.118204204, 110.256744479, 110.256744479, 110.256744479, 110.256744479, 110.256744479, 110.256744479, 110.256744479, 110.256744479, 110.331343088, 110.448569474, 110.448569474, 110.448569474, 110.43791253, 110.384627809, 110.299372255, 110.203459758, 110.150175037, 110.043605595, 109.926379209, 109.52141533, 109.553386163, 109.830466711, 109.755868102, 109.766525046, 109.873094488, 109.894408377, 109.926379209, 109.862437544, 109.691926437, 109.659955605, 109.382875056, 109.574700051, 109.755868102, 109.76668323, 109.647724263, 109.690982069, 109.723425424, 109.918085552, 110.026230067, 109.982972261, 110.134374583, 110.156003486, 110.210075744, 110.199261292, 110.242519098, 110.296591356, 110.383106968, 110.67509716, 110.67509716, 110.945458449, 110.761612773, 110.67509716, 110.729169418, 110.67509716, 110.707540515, 110.804870579, 110.826499482, 110.588581548, 110.545323742, 110.599395999, 110.426364775, 110.491251484, 110.566952645, 110.588581548, 110.685911612, 110.707540515, 110.707540515, 110.707540515, 110.707540515, 110.653468257, 110.696726063, 110.794056127, 110.869757288, 110.848128385, 110.826499482, 110.837313933, 110.934643997, 110.858942836, 110.848128385, 110.945458449, 111.042788513, 111.053602964, 111.053602964, 111.16174748, 111.183376383, 111.064417416, 111.140118577, 111.140118577, 111.194190835, 111.194190835, 111.150933028, 111.183376383, 111.194190835, 111.215819738, 111.215819738, 111.237448641, 111.280706447, 111.313149802, 111.399665414, 111.388850962, 111.453737672, 111.464552123, 111.432108769, 111.345593156, 111.323964253, 111.421294317, 111.432108769, 111.421294317, 111.518624381, 111.551067736, 111.702470057, 111.659212251, 111.626768897, 111.605139993, 111.561882187, 111.44292322, 111.58351109, 111.6483978, 111.680841154, 111.702470057, 111.626768897, 111.518624381, 111.345593156, 111.16174748, 111.205005286, 111.378036511, 111.280706447, 111.334778705, 111.496995478, 111.518624381, 111.507809929, 111.659212251, 111.6483978, 111.680841154, 111.670026703, 111.561882187, 111.572696639, 111.58351109, 111.529438833, 111.518624381, 111.031974061, 111.042788513, 111.064417416, 111.107675222, 111.075231867, 111.16174748, 111.150933028, 111.30233535, 111.237448641, 111.280706447, 111.323964253, 111.388850962, 111.507809929, 111.432108769, 111.356407608, 111.291520898, 111.16174748, 111.183376383, 111.215819738, 111.323964253, 111.313149802, 111.334778705, 111.290883787, 111.246986387, 111.192114637, 111.115294186, 110.983601986, 110.786063685, 110.928730236, 110.917755885, 111.082371136, 111.082371136, 111.082371136, 111.082371136, 111.082371136, 111.082371136, 111.082371136, 111.016525036, 110.983601986, 111.060422436, 111.071396786, 111.115294186, 111.279909437, 111.411601637, 111.389652937, 111.422575987, 111.488422088, 111.587191238, 111.609139938, 111.609139938, 111.762780839, 111.938370439, 111.883498689, 111.94934479, 111.916421739, 111.938370439, 112.02616524, 111.99324219, 111.94934479, 112.01519089, 112.05908829, 112.05908829, 112.03713959, 112.07006264, 112.10298569, 112.09201134, 112.11396004, 112.11396004, 112.11396004, 112.09201134, 112.05908829, 111.916421739, 111.806678239, 111.773755189, 111.784729539, 111.806678239, 111.664011688, 111.806678239, 111.784729539, 111.806678239, 111.861549989, 111.905447389, 111.905447389, 111.773755189, 111.773755189, 111.729857789, 111.806678239, 111.872524339, 111.850575639, 111.894473039, 111.916421739, 111.905447389, 111.784729539, 111.883498689, 112.03713959, 112.03713959, 111.927396089, 111.927396089, 111.94934479, 111.96031914, 112.01519089, 112.00421654, 112.05908829, 112.11396004, 112.13590874, 112.212729191, 112.278575291, 112.355395741, 112.366370091, 112.377344441, 112.388318791, 112.355395741, 112.366370091, 112.421241841, 112.487087942, 112.421241841, 112.432216191, 112.454164892, 112.498062292, 112.629754492, 112.607805792, 112.629754492, 112.717549293, 112.706574943, 112.783395393, 112.783395393, 112.783395393, 112.783395393, 112.783395393, 112.783395393, 112.783395393, 112.695600592, 112.607805792, 112.750472343, 112.805344093, 112.816318443, 112.838267143, 112.849241493, 112.915087593, 112.849241493, 112.893138893, 112.882164543, 112.893138893, 112.893138893, 112.893138893, 112.926061943, 112.948010643, 112.980933694, 113.013856744, 112.991908044, 112.980933694, 113.046779794, 113.134574594, 113.145548944, 113.167497644, 113.167497644, 113.134574594, 113.167497644, 113.266266795, 113.321138545, 113.288215495, 113.332112895, 113.354061595, 113.343087245, 113.343087245, 113.332112895, 113.332112895, 113.343087245, 113.343087245, 113.354061595, 113.386984645, 113.397958995, 113.419907695, 113.343087245, 113.419907695, 113.485753796, 113.441856395, 113.441856395, 113.441856395, 113.441856395, 113.408933345, 113.441856395, 113.452830745, 113.452830745, 113.452830745, 113.474779446, 113.496728146, 113.529651196, 113.562574246, 113.606471646, 113.628420346, 113.639394696, 113.661343396, 113.760112547, 113.793035597, 113.847907347, 113.869856047, 113.924727797, 113.979599548, 114.023496948, 114.100317398, 114.144214798, 114.100317398, 113.891804747, 113.694266446, 113.606471646, 113.705240796, 113.749138197, 113.771086897, 113.793035597, 113.847907347, 113.804009947, 113.738163847, 113.705240796, 113.782061247, 113.847907347, 113.880830397, 113.858881697, 113.814984297, 113.858881697, 113.902779097, 113.913753447, 113.924727797, 113.935702147, 113.913753447, 113.935702147, 113.913753447, 113.924727797, 113.913753447, 113.935702147, 113.924727797, 113.924727797, 113.957650847, 114.001548248, 114.023496948, 114.034471298, 114.012522598, 114.012522598, 113.990573898, 114.023496948, 114.045445648, 114.045445648, 114.034471298, 114.034471298, 114.034471298, 114.045445648, 114.067394348, 114.078368698, 114.111291748, 114.177137848, 114.177137848, 114.221035248, 114.232009598, 114.199086548, 114.210060898, 114.199086548, 114.232009598, 114.210060898, 114.188112198, 114.199086548, 114.199086548, 114.221035248, 114.232009598, 114.275906999, 114.297855699, 114.341753099, 114.363701799, 114.352727449, 114.385650499, 114.385650499, 114.407599199, 114.396624849, 114.429547899, 114.451496599, 114.462470949, 114.484419649, 114.50636835, 114.52831705, 114.52831705, 114.5173427, 114.55026575, 114.6051375, 114.6051375, 114.6051375, 114.6051375, 114.6051375, 114.6051375, 114.57221445, 114.6490349, 114.6490349, 114.68195795, 114.68195795, 114.72585535, 114.7368297, 114.758778401, 114.813650151, 114.835598851, 114.846573201, 114.835598851, 114.868521901, 114.868521901, 114.857547551, 114.791701451, 114.210060898, 114.396624849, 114.57221445, 114.5831888, 114.5831888, 114.68195795, 114.61611185, 114.418573549, 114.155189148, 114.242983949, 113.913753447, 113.452830745, 114.001548248, 113.716215146, 113.880830397, 114.045445648, 113.935702147, 113.902779097, 113.507702496, 112.980933694, 113.562574246, 113.804009947, 114.001548248, 114.034471298, 113.727189497, 113.946676497, 114.045445648, 113.771086897, 113.760112547, 113.694266446, 113.771086897, 113.573548596, 113.408933345, 113.107223341, 112.917258631, 112.850212263], "convert": [100.0, 100.044955943, 99.577414134, 98.624348139, 98.372594857, 98.174788707, 97.95900018, 97.599352634, 99.082898759, 98.849127855, 98.471497932, 98.588383384, 98.957022118, 99.244740155, 100.233770905, 100.089911886, 100.224779716, 99.80219385, 99.766229095, 100.0, 100.377629923, 101.717317029, 101.672361086, 101.888149613, 102.805250854, 102.805250854, 102.805250854, 102.805250854, 102.805250854, 102.805250854, 102.508541629, 102.319726668, 103.048012947, 103.263801475, 102.670383025, 101.690343463, 101.861176047, 101.64538752, 102.391656177, 102.211832404, 102.499550441, 102.463585686, 101.951087934, 100.899118864, 100.224779716, 101.528502068, 101.492537313, 101.366660673, 100.917101241, 100.584427261, 100.863154109, 101.64538752, 101.771264161, 101.933105557, 101.933105557, 101.231792843, 101.222801654, 101.267757598, 100.863154109, 101.276748786, 101.168854523, 101.240784032, 100.917101241, 100.998021939, 101.096925013, 101.465563748, 101.834202482, 101.816220104, 101.618413954, 101.492537313, 101.348678295, 101.24977522, 101.44758137, 101.44758137, 101.969070311, 101.753281784, 101.753281784, 102.130911707, 102.229814782, 102.014026254, 102.148894084, 102.014026254, 102.697356591, 103.155907211, 103.173889588, 102.859197986, 102.616435893, 102.049991009, 101.456572559, 101.492537313, 101.735299407, 102.310735479, 102.400647366, 102.400647366, 102.400647366, 102.400647366, 102.490559252, 101.879158425, 102.787268477, 102.688365402, 102.409638554, 102.580471138, 101.519510879, 102.283761913, 101.84319367, 101.987052688, 102.049991009, 101.996043877, 102.067973386, 101.726308218, 101.492537313, 101.64538752, 101.627405143, 101.44758137, 101.007013127, 101.393634238, 101.996043877, 101.798237727, 101.339687107, 101.357669484, 101.64538752, 101.897140802, 102.085955763, 102.310735479, 102.157885272, 102.481568063, 102.63441827, 101.987052688, 101.789246538, 101.789246538, 101.789246538, 101.519510879, 101.753281784, 101.906131991, 101.735299407, 101.771264161, 102.094946952, 101.834202482, 101.888149613, 101.9780615, 101.906131991, 102.076964575, 102.023017443, 102.346700234, 102.400647366, 102.23880597, 102.310735479, 102.310735479, 102.139902895, 102.211832404, 102.014026254, 102.580471138, 102.526524006, 102.43661212, 103.443625247, 103.812263981, 103.389678115, 103.434634059, 103.650422586, 104.090990829, 103.749325661, 103.668404963, 103.353713361, 103.5605107, 103.128933645, 103.021039381, 102.904153929, 102.661391836, 103.155907211, 102.814242043, 102.57147995, 102.463585686, 101.735299407, 102.193850027, 101.879158425, 101.834202482, 102.364682611, 102.355691422, 102.005035066, 102.454594497, 102.742312534, 102.562488761, 101.735299407, 101.636396332, 101.537493257, 101.510519691, 101.213810466, 100.98903075, 100.935083618, 101.168854523, 100.962057184, 100.881136486, 100.638374393, 101.285739975, 101.042977882, 101.105916202, 101.177845711, 101.492537313, 101.492537313, 101.492537313, 101.492537313, 101.492537313, 101.492537313, 101.492537313, 101.303722352, 101.007013127, 100.746268657, 100.917101241, 100.809206977, 100.467541809, 100.206797339, 99.424563927, 98.480489121, 98.174788707, 97.077863694, 98.399568423, 98.660312893, 98.705268837, 99.334652041, 99.496493436, 98.930048552, 98.633339327, 98.669304082, 98.921057364, 99.487502248, 99.712281964, 99.532458191, 99.424563927, 99.226757777, 99.271713721, 99.595396511, 99.838158605, 99.199784211, 99.118863514, 99.415572739, 99.397590361, 98.723251214, 98.237727028, 98.453515555, 98.543427441, 98.237727028, 98.165797518, 98.363603668, 98.15680633, 97.6263262, 97.770185218, 97.950008991, 98.039920878, 98.399568423, 98.543427441, 97.95900018, 97.869088293, 97.293652221, 97.149793203, 97.050890128, 96.77216328, 97.2307139, 97.248696278, 96.871066355, 97.2307139, 97.994964934, 98.318647725, 98.363603668, 98.093868009, 97.743211653, 97.491458371, 97.16777558, 97.293652221, 97.185757957, 97.590361446, 97.671282143, 97.500449559, 96.754180903, 96.547383564, 96.250674339, 95.12677576, 95.468440928, 95.495414494, 96.430498112, 96.556374753, 95.989929869, 95.495414494, 94.866031289, 94.866031289, 94.848048912, 94.290595217, 95.693220644, 95.738176587, 96.340586225, 96.340586225, 96.340586225, 96.340586225, 96.340586225, 96.340586225, 96.340586225, 96.889048732, 97.2307139, 97.284661032, 97.554396691, 97.36558173, 97.806149973, 96.916022298, 97.356590541, 97.725229275, 97.545405503, 97.149793203, 97.104837259, 97.284661032, 97.266678655, 97.509440748, 97.374572919, 97.455493616, 97.446502428, 97.716238087, 98.003956123, 98.084876821, 98.489480309, 98.705268837, 98.273691782, 98.039920878, 97.976982557, 97.347599353, 97.76119403, 98.246718216, 98.462506743, 98.61535695, 98.61535695, 98.61535695, 98.291674159, 98.723251214, 98.507462687, 98.723251214, 98.840136666, 98.714260025, 97.82413235, 98.831145477, 98.867110232, 98.732242402, 98.462506743, 98.55241863, 98.858119043, 98.903074987, 99.505484625, 99.838158605, 100.098903075, 100.098903075, 100.098903075, 100.098903075, 100.962057184, 101.222801654, 100.782233411, 101.555475634, 101.78025535, 101.573458011, 101.64538752, 101.537493257, 101.546484445, 101.753281784, 102.157885272, 101.9780615, 102.112929329, 101.519510879, 101.492537313, 101.654378709, 101.5824492, 101.546484445, 101.537493257, 100.710303902, 100.935083618, 100.674339148, 100.431577054, 100.422585866, 100.422585866, 100.521488941, 100.800215789, 100.548462507, 100.638374393, 100.305700414, 100.422585866, 99.14583708, 98.741233591, 97.068872505, 97.671282143, 98.912066175, 98.507462687, 98.696277648, 99.34364323, 99.181801834, 98.894083798, 98.345621291, 97.509440748, 98.102859198, 97.95900018, 98.435533177, 98.237727028, 97.725229275, 97.653299766, 97.023916562, 96.978960619, 97.059881316, 96.538392375, 95.648264701, 94.848048912, 94.785110592, 95.675238266, 95.576335192, 95.405502607, 96.700233771, 96.502427621, 96.097824132, 95.297608344, 95.441467362, 95.657255889, 95.567344003, 95.477432117, 94.964934364, 94.812084158, 94.39848948, 94.128753821, 93.229634958, 93.715159144, 92.825031469, 92.75310196, 92.204639453, 92.420427981, 93.049811185, 92.923934544, 92.860996224, 93.472397051, 94.39848948, 93.679194389, 93.688185578, 94.416471858, 93.966912426, 93.337529221, 93.094767128, 92.735119583, 92.708146017, 92.519331056, 92.519331056, 92.519331056, 92.09674519, 92.75310196, 92.411436792, 92.195648265, 94.722172271, 94.73116346, 96.538392375, 99.172810646, 100.908110052, 100.908110052, 100.908110052, 100.908110052, 100.908110052, 100.908110052, 102.23880597, 97.662290955, 97.662290955, 96.457471678, 98.201762273, 98.0219385, 98.525445064, 98.453515555, 99.586405323, 100.053947132, 100.323682791, 100.620392016, 99.550440568, 100.476532998, 100.944074807, 100.116885452, 100.107894264, 100.107894264, 99.928070491, 100.566444884, 101.483546125, 101.411616616, 102.400647366, 102.014026254, 103.155907211, 102.778277288, 102.760294911, 101.717317029, 101.123898579, 100.719295091, 101.303722352, 101.84319367, 101.969070311, 101.240784032, 101.078942636, 101.078942636, 101.906131991, 102.580471138, 103.155907211, 103.263801475, 102.697356591, 103.057004136, 103.965114188, 104.046034886, 104.990109693, 105.619492897, 106.428699874, 105.835281424, 104.819277108, 104.261823413, 104.585506204, 104.360726488, 104.882215429, 104.360726488, 104.765329977, 104.747347599, 105.026074447, 104.882215429, 104.090990829, 103.281783852, 103.182880777, 102.96709225, 103.929149434, 103.794281604, 103.605466643, 103.578493077, 104.756338788, 104.891206618, 104.666426902, 105.214889408, 105.853263801, 105.691422406, 105.817299047, 106.230893724, 105.718395972, 105.718395972, 105.718395972, 105.718395972, 105.718395972, 105.718395972, 105.718395972, 106.069052329, 106.869268117, 107.597554397, 107.633519151, 107.381765869, 107.813342924, 107.759395792, 107.804351735, 107.058083079, 108.03812264, 108.29886711, 109.323862615, 108.883294372, 108.964215069, 109.854342744, 109.728466103, 108.146016903, 107.570580831, 108.083078583, 108.388778997, 109.602589462, 109.68351016, 109.809386801, 109.521668765, 109.350836181, 108.757417731, 109.773422046, 109.908289876, 110.196007912, 109.68351016, 109.251933106, 108.49667326, 107.912245999, 108.146016903, 108.559611581, 108.550620392, 108.155008092, 107.462686567, 107.777378169, 107.957201942, 107.588563208, 107.588563208, 103.09296889, 104.180902715, 105.421686747, 106.275849667, 105.889228556, 106.185937781, 105.700413595, 105.26883654, 105.40370437, 105.646466463, 105.86225499, 106.500629383, 106.078043517, 106.248876101, 105.637475274, 106.024096386, 106.338787988, 106.338787988, 106.338787988, 106.338787988, 107.004135947, 107.165977342, 107.804351735, 107.381765869, 108.217946413, 108.137025715, 108.065096206, 107.669483906, 107.822334113, 107.822334113, 108.29886711, 108.523646826, 107.966193131, 107.786369358, 107.354792304, 107.372774681, 108.020140263, 108.011149074, 108.011149074, 108.163999281, 108.82934724, 109.054126956, 109.09009171, 109.539651142, 109.332853803, 109.48570401, 109.557633519, 109.22495954, 109.42276569, 109.413774501, 109.476712821, 108.865311994, 109.377809746, 110.178025535, 111.400827189, 111.149073908, 111.26595936, 111.553677396, 112.030210394, 111.706527603, 112.290954864, 112.111131092, 112.893364503, 112.91134688, 113.396871066, 113.360906312, 112.84840856, 112.677575976, 112.767487862, 113.56770365, 113.873404064, 114.844452437, 115.437870887, 115.527782773, 116.319007373, 116.453875202, 115.563747527, 115.87843913, 115.617694659, 114.943355512, 114.772522928, 115.725588923, 116.525804711, 117.397950009, 117.3260205, 116.975364143, 117.91943895, 117.910447761, 118.683689984, 118.198165798, 119.088293472, 120.401007013, 120.472936522, 120.994425463, 121.372055386, 122.828627945, 123.161301924, 122.891566265, 119.636755979, 119.627764791, 119.025355152, 117.317029311, 117.469879518, 117.469879518, 120.014385902, 120.535874843, 119.241143679, 118.557813343, 120.167236109, 120.086315411, 119.187196547, 119.025355152, 119.861535695, 119.115267038, 118.297068873, 118.054306779, 117.793562309, 119.546844093, 119.843553318, 119.420967452, 120.55385722, 121.228196368, 121.228196368, 121.228196368, 121.228196368, 121.228196368, 121.228196368, 121.228196368, 121.920517892, 121.14727567, 120.913504765, 119.780614997, 120.670742672, 119.942456393, 118.845531379, 118.9084697, 119.780614997, 119.573817659, 119.807588563, 120.320086315, 121.165258047, 120.778636936, 122.046394533, 121.138284481, 121.219205179, 121.40802014, 120.859557634, 121.434993706, 121.929509081, 122.109332854, 122.945513397, 122.675777738, 122.325121381, 123.565905413, 122.92753102, 122.765689624, 122.307139004, 122.53191872, 122.010429779, 121.075346161, 120.976443086, 121.156266858, 120.185218486, 120.383024636, 120.490918899, 119.852544506, 119.645747168, 119.304082, 120.544866031, 120.904513577, 120.29311275, 120.724689804, 120.266139184, 120.679733861, 120.374033447, 119.726667865, 120.823592879, 120.823592879, 121.336090631, 121.947491458, 121.614817479, 122.415033267, 122.945513397, 122.603848229, 122.882575076, 122.846610322, 122.846610322, 124.662830426, 126.452076965, 126.784750944, 127.090451358, 128.340226578, 129.9046934, 128.627944614, 128.780794821, 129.18539831, 129.509081101, 129.491098723, 130.201402625, 131.631001618, 133.312353893, 131.873763712, 132.260384823, 133.573098364, 132.305340766, 130.093508362, 126.928609962, 130.03956123, 129.877719835, 129.059521669, 129.70688725, 131.586045675, 131.154468621, 131.307318828, 132.152490559, 131.442186657, 131.442186657, 131.442186657, 131.442186657, 131.442186657, 131.442186657, 132.512138105, 132.323323143, 131.190433375, 131.235389318, 130.677935623, 128.529041539, 128.385182521, 128.070490919, 128.573997482, 127.881675958, 128.98759216, 129.491098723, 128.025534976, 126.793742133, 126.326200324, 124.402085956, 125.95756159, 123.862614638, 122.92753102, 122.073368099, 124.518971408, 125.534975724, 123.934544147, 124.447041899, 123.458011149, 121.479949649, 123.808667506, 122.576874663, 122.873583888, 123.152310735, 127.108433735, 126.541988851, 125.696817119, 125.211292933, 126.595935983, 126.317209135, 128.421147276, 128.924653839, 128.627944614, 128.376191332, 129.212371876, 128.45711203, 128.079482108, 128.573997482, 127.557993167, 128.663909369, 128.511059162, 128.511059162, 128.511059162, 128.511059162, 130.282323323, 130.3003057, 130.255349757, 130.677935623, 129.401186837, 129.859737457, 127.953605467, 126.955583528, 126.883654019, 129.032548103, 128.349217767, 126.829706887, 127.07246898, 126.901636396, 125.948570401, 127.000539471, 125.876640892, 126.209314871, 126.964574717, 126.622909549, 125.867649703, 125.409099083, 124.294191692, 125.220284122, 123.808667506, 124.204279806, 125.238266499, 127.333213451, 127.845711203, 127.297248696, 126.47905053, 126.227297249, 125.274231253, 125.75975544, 124.905592519, 124.006473656, 124.006473656, 125.463046215, 125.912605646, 125.355151951, 126.110411796, 124.923574897, 124.554936163, 125.472037403, 124.671821615, 123.44901996, 124.483006653, 124.087394354, 123.673799676, 123.098363604, 123.260204999, 124.689803992, 123.925552958, 124.078403165, 123.467002338, 124.653839238, 123.547923035, 124.17730624, 123.727746808, 124.815680633, 124.24024456, 125.436072649, 126.254270815, 126.056464665, 126.209314871, 125.741773062, 124.977522028, 124.465024276, 123.18827549, 123.206257867, 124.231253372, 123.952526524, 122.918539831, 122.747707247, 122.765689624, 122.244200683, 122.981478151, 123.431037583, 124.141341485, 123.565905413, 123.422046395, 123.062398849, 122.316130192, 121.650782233, 120.895522388, 121.111310915, 120.347059881, 119.627764791, 119.196187736, 119.987412336, 119.322064377, 120.068333034, 119.807588563, 120.535874843, 120.598813163, 119.870526884, 119.304082, 117.991368459, 117.991368459, 117.227117425, 117.640712102, 117.227117425, 117.227117425, 117.227117425, 117.227117425, 117.227117425, 117.227117425, 116.004315771, 116.256069052, 114.772522928, 114.853443625, 113.594677216, 111.481747887, 112.147095846, 113.127135407, 113.891386441, 113.360906312, 112.147095846, 114.35892825, 114.286998741, 113.10915303, 114.242042798, 113.387879878, 110.411796439, 110.771443985, 110.196007912, 112.740514296, 114.898399568, 113.864412875, 114.008271894, 114.601690343, 115.356950189, 114.170113289, 111.850386621, 108.155008092, 108.316849488, 107.543607265, 105.062039202, 104.198885093, 107.067074267, 107.085056644, 105.062039202, 109.512677576, 110.321884553, 109.512677576, 109.989210574, 109.593598274, 107.570580831, 107.417730624, 108.901276749, 108.361805431, 108.613558712, 108.146016903, 107.795360547, 107.103039022, 106.087034706, 106.365761554, 105.916202122, 106.446682251], "eq": [100.0, 100.428449015, 101.328191945, 101.542416452, 101.906598115, 102.485004284, 102.035132819, 102.249357326, 101.820908312, 101.820908312, 103.770351328, 105.377035133, 104.99143102, 104.177377892, 104.648671808, 105.248500428, 104.884318766, 104.241645244, 104.434447301, 104.091688089, 103.827979266, 103.959852229, 103.893915747, 103.388402724, 103.564233341, 103.520275686, 103.849958093, 104.795047659, 103.542254514, 101.102604704, 102.509249639, 103.454339205, 102.838932046, 102.179567233, 103.893915747, 104.02578871, 103.806000439, 103.893915747, 102.663101429, 102.663101429, 102.663101429, 102.663101429, 102.663101429, 102.663101429, 103.652148649, 104.399428771, 104.069746364, 103.849958093, 104.157661673, 102.816953219, 101.322392975, 102.289461368, 102.575186121, 101.739990691, 102.926847354, 103.542254514, 103.168614453, 102.794974392, 102.860910873, 102.113630751, 102.465291985, 101.080625877, 100.575112854, 97.366204096, 98.443166624, 99.871790386, 98.640976068, 99.08055261, 98.904721993, 98.09150539, 99.652002115, 98.662954895, 97.893695946, 97.717865329, 101.146562359, 100.487197545, 102.025715443, 102.245503714, 103.564233341, 103.168614453, 104.311513462, 104.157661673, 104.729111177, 104.970878276, 105.740137225, 105.520348953, 105.102751238, 105.102751238, 104.839005313, 105.959925496, 106.025861977, 106.025861977, 106.025861977, 106.025861977, 107.432506912, 107.959998763, 107.388549258, 109.146855427, 109.080918945, 110.267775609, 108.597384749, 107.212718641, 106.641269136, 107.014909197, 107.058866851, 105.674200743, 106.861057407, 109.278728389, 108.399575305, 108.399575305, 108.201765861, 106.99293037, 108.487490613, 109.124876599, 108.267702342, 106.443459692, 104.157661673, 106.069819631, 105.146708893, 104.421407598, 105.893989014, 108.113850552, 107.916041108, 108.97102481, 109.542474314, 111.894208815, 108.619363576, 109.168834254, 110.949119249, 107.850104627, 108.993003637, 110.311733263, 109.850177894, 106.597311482, 107.190739814, 106.069819631, 105.454412472, 108.047914071, 106.135756112, 104.267555808, 106.311586729, 106.333565556, 104.465365252, 100.860837606, 102.20154606, 105.212645374, 104.729111177, 105.212645374, 103.322466242, 104.465365252, 101.696033036, 102.35539785, 101.21249884, 102.267482541, 101.080625877, 102.223524887, 103.608190995, 103.498296859, 104.421407598, 104.597238215, 103.915894574, 104.355471117, 103.937873402, 103.87193692, 105.520348953, 105.212645374, 102.289461368, 102.267482541, 102.860910873, 101.696033036, 101.454265938, 102.245503714, 103.102677971, 102.838932046, 102.970805009, 102.948826182, 101.542181247, 101.564160074, 101.454265938, 101.630096555, 101.915821307, 101.476244765, 100.641049335, 100.047621003, 99.410235017, 100.003663349, 99.608044461, 100.706985816, 101.278435321, 101.388329457, 100.882816433, 99.2344044, 99.2344044, 97.080479343, 97.058500516, 97.41016175, 97.41016175, 97.41016175, 97.41016175, 97.41016175, 97.41016175, 96.465072184, 96.377156876, 95.827686198, 95.498003791, 94.377083609, 93.234184599, 93.102311636, 93.190226945, 92.750650403, 91.981391454, 90.267042939, 91.827539664, 91.849518491, 90.618704173, 91.256090159, 90.354958248, 89.343932201, 89.783508743, 89.937360533, 91.761603183, 92.201179725, 90.640683, 90.772555963, 90.882450098, 91.212132505, 90.420894729, 89.739551089, 89.102165103, 88.838419177, 89.190080411, 89.234038065, 88.310927327, 88.420821462, 88.640609733, 87.255943625, 91.47587843, 91.9374338, 91.409941949, 91.234111332, 90.750577136, 89.673614607, 89.299974546, 89.849445224, 89.431847509, 89.95933936, 89.387889855, 89.453826336, 89.343932201, 89.475805163, 89.431847509, 89.629656953, 89.343932201]}, "shifts": [[32.42, 30.67, 30.42, 29.17, 28.67, 23.67, 27.69, 28.17, 28.67, 28.67, 28.39, 30.9, 30.88, 29.31, 26.38, 20.82, 20.57, 22.07, 20.97, 19.61, 22.29, 23.33, 23.49, 23.08, 24.08, 25.18, 25.49, 24.98, 25.03, 25.44, 25.68, 25.68, 26.23, 26.99, 26.52, 26.48, 26.46, 26.61, 26.59, 26.6, 26.6, 26.6, 26.6, 26.6, 25.88, 27.2, 27.64, 26.92, 26.13, 25.13, 24.13, 24.13, 23.53, 23.63, 23.13, 22.63, 21.38, 22.63, 22.63, 21.88, 21.38, 20.18, 20.63, 20.63, 21.13, 21.63, 20.63, 19.88, 17.19, 15.57, 17.57, 18.97, 18.62, 17.12, 16.58, 15.48, 15.8, 14.96, 14.3, 12.31, 9.52, 11.08, 10.58, 10.46, 9.83, 10.02, 9.77, 10.37, 9.71, 9.94, 11.36, 11.36, 11.36, 11.36, 12.4, 13.02, 13.59, 13.63, 14.17, 16.4, 15.42, 15.51, 15.11, 14.27, 12.69, 12.55, 12.13, 12.42, 11.67, 10.27, 10.73, 10.23, 10.58, 10.33, 10.97, 12.83, 12.7, 12.85, 13.72, 14.62, 14.87, 15.57, 15.07, 13.87, 12.12, 11.62, 11.6, 11.37, 10.73, 8.48, 5.41, 7.13, 8.09, 8.02, 8.32, 6.43, 5.93, 5.92, 5.98, 5.48, 6.68, 6.82, 6.97, 9.2, 9.3, 9.14, 8.75, 8.65, 8.65, 8.82, 9.54, 10.09, 10.57, 9.68, 10.8, 11.2, 11.46, 11.5, 15.31, 15.63, 16.46, 16.4, 15.82, 15.72, 15.5, 14.93, 14.78, 14.8, 14.93, 15.28, 15.14, 15.23, 16.64, 16.54, 17.27, 17.47, 17.27, 17.17, 18.32, 18.52, 18.4, 17.97, 17.87, 18.02, 18.02, 17.98, 17.97, 17.93, 17.78, 18.07, 18.42, 18.22, 18.22, 17.22, 17.0, 17.14, 17.14, 17.14, 17.14, 17.14, 17.14, 16.97, 17.02, 16.67, 14.82, 14.02, 13.17, 12.89, 13.2, 12.58, 12.85, 12.88, 12.84, 12.84, 12.95, 11.94, 11.38, 11.44, 12.49, 11.7, 11.81, 11.95, 11.8, 11.63, 12.52, 13.0, 12.83, 12.59, 12.12, 12.12, 12.5, 12.46, 12.31, 12.68, 12.77, 13.08, 12.87, 12.83, 12.03, 11.63, 11.31, 10.79, 10.07, 9.71, 9.53, 7.47, 6.2, 5.49, 3.29, 0.99, -0.76, -0.36, 0.0], [30.61, 30.11, 30.16, 29.26, 28.51, 27.07, 28.27, 28.62, 28.65, 28.65, 29.67, 34.63, 38.31, 36.75, 36.76, 36.81, 36.76, 36.78, 35.11, 33.6, 32.7, 32.96, 33.68, 32.99, 32.93, 33.1, 32.26, 31.4, 30.63, 30.89, 29.71, 29.71, 28.46, 28.71, 28.59, 28.63, 28.63, 28.38, 28.34, 28.34, 28.34, 28.34, 28.34, 28.34, 27.47, 28.82, 29.84, 29.0, 28.01, 27.02, 26.53, 27.05, 27.04, 28.04, 28.4, 28.53, 28.31, 27.79, 28.6, 26.71, 25.91, 24.96, 25.46, 26.26, 26.38, 25.06, 24.28, 23.31, 20.03, 21.56, 23.88, 24.01, 24.21, 24.89, 26.8, 26.8, 26.72, 26.44, 25.94, 25.05, 24.72, 23.22, 23.25, 22.59, 20.99, 20.06, 18.01, 20.29, 20.59, 18.61, 18.7, 18.7, 18.7, 18.7, 20.02, 19.47, 20.15, 20.04, 19.82, 19.35, 20.11, 19.97, 19.9, 19.6, 19.44, 20.07, 20.74, 20.5, 18.75, 16.78, 17.78, 18.5, 18.34, 19.12, 18.88, 19.19, 20.09, 20.92, 21.43, 21.91, 22.16, 22.66, 21.31, 20.38, 18.96, 19.54, 20.63, 20.69, 20.12, 19.61, 18.15, 19.84, 21.48, 20.28, 19.05, 19.77, 19.53, 19.49, 20.04, 20.14, 20.34, 19.95, 19.81, 19.52, 19.58, 19.41, 19.29, 19.39, 19.28, 18.75, 19.09, 19.16, 18.81, 18.63, 19.08, 18.3, 18.14, 17.6, 17.52, 17.18, 17.37, 17.26, 17.02, 16.73, 16.47, 15.7, 15.01, 15.8, 16.2, 16.34, 16.08, 16.23, 17.25, 16.76, 17.0, 16.21, 16.03, 15.28, 15.78, 15.78, 15.8, 15.68, 16.06, 15.8, 15.41, 15.91, 16.47, 16.79, 19.25, 19.26, 19.66, 19.69, 19.69, 19.53, 19.2, 19.05, 19.05, 19.05, 19.05, 19.05, 19.05, 19.43, 18.76, 18.25, 18.24, 17.98, 17.98, 17.99, 17.79, 16.89, 17.73, 16.93, 16.77, 16.59, 16.33, 15.6, 14.59, 17.17, 16.17, 15.17, 14.45, 14.6, 13.72, 13.76, 14.42, 14.57, 14.6, 15.39, 15.74, 15.83, 15.5, 14.77, 15.02, 14.83, 14.8, 13.95, 12.52, 11.29, 9.38, 9.12, 9.45, 9.19, 8.5, 8.25, 7.09, 5.14, 4.2, 2.83, 2.35, -0.49, -1.25, 0.06, 0.0], [34.18, 32.53, 32.98, 31.6, 32.09, 31.75, 33.8, 35.2, 35.3, 35.3, 36.49, 38.8, 39.78, 38.34, 37.62, 36.58, 36.54, 35.2, 34.95, 33.22, 32.4, 32.71, 33.7, 31.99, 32.32, 32.42, 31.42, 30.38, 29.82, 29.88, 29.45, 29.73, 29.0, 27.78, 27.54, 27.1, 26.39, 26.12, 26.64, 26.65, 26.65, 26.65, 26.65, 26.65, 26.1, 26.52, 28.22, 27.28, 26.02, 26.36, 25.3, 25.38, 25.64, 28.13, 27.83, 28.29, 27.6, 28.33, 30.06, 30.1, 28.32, 28.68, 28.52, 29.37, 29.72, 29.44, 28.72, 27.5, 25.04, 26.07, 27.65, 27.12, 26.63, 27.09, 27.65, 28.01, 27.72, 27.5, 27.17, 25.39, 24.65, 22.07, 22.32, 21.69, 20.41, 20.14, 20.27, 22.01, 20.88, 19.34, 20.12, 20.12, 20.12, 20.12, 21.15, 20.9, 20.82, 20.6, 20.15, 19.67, 19.63, 18.93, 18.0, 16.57, 15.95, 16.71, 18.01, 17.2, 16.12, 14.67, 14.47, 13.91, 14.71, 14.97, 14.12, 14.68, 15.49, 17.05, 18.35, 19.93, 20.01, 20.53, 18.09, 17.25, 16.21, 16.84, 16.61, 17.39, 16.68, 15.82, 13.77, 14.88, 18.23, 16.8, 16.2, 16.28, 16.24, 16.35, 16.67, 16.95, 17.04, 16.54, 16.53, 16.93, 17.13, 16.63, 15.63, 16.28, 16.08, 16.78, 17.33, 15.77, 14.6, 13.36, 13.87, 13.44, 13.2, 13.75, 12.99, 12.5, 13.05, 12.98, 12.3, 11.61, 11.12, 10.67, 11.44, 11.26, 11.47, 10.78, 10.93, 12.09, 13.86, 12.92, 13.26, 12.33, 12.61, 12.17, 11.91, 12.94, 13.24, 13.49, 14.53, 14.08, 13.91, 13.32, 13.4, 13.08, 12.92, 12.79, 13.0, 12.85, 12.85, 13.2, 12.29, 13.05, 13.05, 13.05, 13.05, 13.05, 13.05, 13.37, 13.2, 11.27, 12.27, 11.97, 11.28, 10.4, 10.67, 8.47, 7.62, 7.91, 7.74, 7.43, 7.03, 6.43, 5.07, 8.17, 6.24, 5.38, 4.8, 4.71, 3.43, 3.21, 3.59, 4.1, 5.13, 5.42, 7.14, 6.76, 5.72, 4.92, 5.14, 4.92, 4.79, 5.45, 5.27, 4.24, 2.89, 2.77, 3.14, 3.2, 2.38, 2.07, 0.9, -0.24, -1.45, -3.48, -4.08, -3.93, -5.29, -2.75, 0.0], [32.01, 31.52, 32.59, 32.01, 32.08, 32.32, 34.27, 34.0, 33.23, 33.23, 34.28, 36.7, 38.6, 37.3, 36.36, 34.48, 33.66, 33.45, 34.1, 32.65, 31.69, 31.52, 32.68, 31.41, 30.94, 31.43, 30.37, 30.15, 29.5, 30.43, 30.16, 30.28, 30.14, 29.5, 29.48, 29.4, 28.48, 27.4, 27.79, 27.77, 27.77, 27.77, 27.77, 27.77, 27.4, 30.05, 31.34, 26.96, 26.04, 26.52, 26.13, 26.24, 26.55, 28.96, 28.7, 29.21, 28.96, 29.88, 31.54, 31.43, 30.2, 30.96, 31.43, 31.5, 31.22, 30.78, 30.39, 30.2, 29.03, 29.99, 30.82, 30.6, 30.41, 30.03, 29.77, 30.42, 29.73, 27.99, 26.64, 26.5, 26.65, 24.68, 24.68, 23.63, 22.26, 23.9, 24.44, 25.47, 24.98, 23.09, 23.1, 23.1, 23.1, 23.1, 24.94, 24.75, 24.92, 24.66, 24.38, 23.48, 24.2, 24.94, 24.24, 21.51, 22.26, 22.93, 23.54, 22.5, 20.61, 20.12, 19.54, 18.66, 18.85, 19.71, 19.21, 20.47, 21.18, 22.21, 23.12, 23.22, 22.71, 22.81, 21.67, 21.16, 21.21, 22.15, 22.71, 22.98, 22.1, 21.68, 20.0, 21.46, 22.86, 22.24, 22.14, 22.5, 22.17, 22.26, 22.32, 22.74, 22.49, 22.43, 22.82, 22.43, 22.9, 22.94, 21.51, 21.63, 21.26, 21.83, 21.98, 21.72, 20.4, 19.72, 20.17, 19.67, 19.77, 19.88, 19.59, 19.15, 19.95, 19.77, 18.87, 18.08, 17.7, 17.0, 16.46, 16.76, 17.03, 16.4, 16.6, 17.11, 18.33, 17.94, 17.25, 16.84, 17.0, 16.52, 16.49, 16.59, 16.61, 16.42, 17.43, 17.3, 17.09, 17.01, 17.0, 16.63, 16.74, 16.2, 16.47, 15.83, 15.83, 16.29, 15.21, 16.76, 16.76, 16.76, 16.76, 16.76, 16.76, 17.33, 17.08, 15.75, 14.93, 13.8, 14.37, 13.32, 13.26, 11.88, 12.6, 12.48, 12.45, 12.21, 11.17, 11.14, 10.76, 13.44, 13.17, 10.49, 9.41, 8.73, 7.09, 7.34, 8.05, 8.86, 8.85, 9.68, 11.44, 8.91, 7.26, 6.43, 6.76, 6.96, 6.97, 7.59, 8.08, 5.93, 5.18, 3.57, 4.25, 4.25, 3.26, 3.05, 2.12, 1.09, 0.06, -0.76, -1.82, -0.74, -3.36, -0.96, 0.0], [28.07, 25.67, 26.87, 25.27, 24.97, 25.32, 28.48, 29.18, 29.48, 29.48, 31.19, 33.78, 36.39, 34.5, 33.4, 32.09, 32.2, 33.26, 33.73, 33.28, 36.75, 33.21, 33.96, 31.56, 29.96, 31.45, 30.85, 30.95, 31.75, 31.05, 31.05, 31.25, 30.2, 27.75, 27.75, 27.65, 27.47, 27.55, 27.35, 27.35, 27.35, 27.35, 27.35, 27.35, 27.2, 28.46, 32.45, 31.7, 29.81, 31.21, 30.47, 30.22, 30.97, 35.87, 36.22, 37.78, 36.98, 39.49, 42.25, 41.32, 39.01, 41.72, 41.75, 40.36, 37.5, 37.52, 37.82, 38.03, 35.82, 38.01, 39.56, 40.17, 40.08, 38.8, 36.62, 36.82, 33.73, 31.1, 30.56, 30.8, 31.29, 28.05, 28.55, 26.76, 24.5, 26.42, 27.83, 28.66, 27.12, 27.05, 24.75, 24.75, 24.75, 24.75, 27.0, 27.05, 27.45, 26.6, 26.25, 26.35, 26.95, 28.25, 27.55, 24.95, 26.15, 26.05, 26.35, 25.05, 23.75, 23.95, 23.65, 22.0, 22.15, 23.4, 22.05, 23.45, 24.15, 24.95, 26.45, 26.67, 25.2, 25.05, 24.75, 24.8, 24.86, 25.06, 25.76, 26.06, 25.06, 24.91, 23.7, 26.55, 28.3, 28.75, 28.4, 29.0, 28.45, 28.1, 28.25, 29.15, 28.55, 27.55, 28.1, 27.35, 27.9, 27.73, 24.25, 23.45, 21.45, 22.25, 22.45, 23.55, 21.35, 21.65, 21.86, 21.16, 21.71, 21.7, 20.73, 18.71, 19.86, 20.26, 18.96, 19.26, 19.19, 17.99, 17.2, 16.15, 16.15, 15.2, 15.55, 16.35, 17.55, 17.75, 17.85, 16.75, 17.4, 16.15, 16.35, 16.8, 16.71, 16.85, 17.55, 18.05, 16.95, 16.75, 16.9, 15.6, 14.95, 13.8, 13.95, 11.1, 11.1, 12.66, 10.15, 12.85, 12.85, 12.85, 12.85, 12.85, 12.85, 13.45, 12.05, 9.8, 9.75, 8.75, 9.8, 9.05, 9.15, 8.05, 9.2, 9.4, 9.75, 9.25, 6.97, 7.45, 7.65, 11.35, 9.45, 8.25, 7.2, 7.2, 5.7, 5.7, 7.0, 8.13, 8.65, 9.7, 10.65, 8.65, 8.45, 7.66, 7.25, 7.65, 7.69, 9.2, 10.22, 9.27, 8.26, 6.66, 7.03, 7.31, 4.98, 5.3, 3.55, 2.24, 0.68, -1.72, -3.22, -0.6, -1.72, -0.3, 0.0], [22.74, 21.1, 20.88, 21.15, 19.68, 18.64, 19.12, 20.62, 20.8, 20.8, 20.5, 21.19, 21.46, 21.98, 22.02, 21.81, 21.38, 21.45, 21.24, 21.79, 20.08, 18.97, 18.19, 17.67, 17.75, 17.66, 17.97, 17.11, 17.3, 17.67, 17.65, 17.87, 18.13, 17.23, 16.53, 16.21, 15.72, 14.12, 14.66, 14.66, 14.66, 14.66, 14.66, 14.66, 14.25, 14.32, 15.09, 15.8, 15.4, 14.64, 13.97, 13.62, 13.26, 13.71, 14.75, 14.41, 14.38, 13.99, 13.99, 14.1, 13.48, 12.92, 12.2, 11.91, 12.17, 11.37, 10.46, 9.89, 9.04, 8.72, 8.2, 8.26, 7.02, 5.86, 5.02, 4.62, 4.85, 5.09, 5.5, 5.76, 5.78, 6.28, 5.86, 5.46, 5.0, 5.14, 5.34, 5.91, 6.13, 6.15, 5.92, 5.92, 5.92, 5.92, 5.74, 6.53, 6.29, 5.72, 5.72, 4.8, 3.88, 3.36, 2.92, 2.58, 1.63, 1.7, 0.81, -0.02, -0.81, -1.73, -2.81, -3.82, -3.63, -4.6, -4.15, -5.2, -4.79, -3.44, -2.33, 0.02, 2.29, 2.77, 2.2, 2.19, 0.74, -0.71, -0.4, -0.67, -1.67, -1.82, -2.53, -3.64, -3.12, -1.53, -2.22, -2.51, -1.48, -1.33, -2.18, -1.42, -1.1, -1.16, -2.01, -1.07, 0.89, 0.38, 0.29, -0.36, -1.84, -0.59, 0.39, 0.53, 1.35, 2.24, 1.74, 1.64, 0.97, -0.01, -0.45, 0.29, 0.08, 1.06, 0.7, 0.67, 0.95, -0.78, -2.34, -1.97, -1.57, -1.05, -2.08, -2.79, -2.32, -1.79, -0.9, -1.27, -1.92, -2.02, -2.39, -3.24, -3.75, -4.29, -3.89, -3.88, -1.18, -1.09, -0.9, -2.68, -3.4, -4.41, -3.9, -4.7, -4.7, -5.05, -5.91, -5.82, -5.82, -5.82, -5.82, -5.82, -5.82, -5.17, -5.8, -4.95, -6.16, -6.73, -7.8, -7.93, -8.47, -9.01, -8.71, -9.29, -10.58, -10.53, -10.79, -10.84, -10.89, -7.03, -2.39, -4.31, -5.66, -7.14, -8.09, -9.39, -8.99, -6.96, -3.94, 2.01, 2.52, 5.25, 2.38, 1.28, 0.32, 0.38, 0.65, 1.6, 6.95, 7.77, 6.56, 2.88, -0.54, -0.69, -4.14, -4.91, -4.9, -6.28, -6.64, -6.94, -8.05, -7.16, -5.61, -2.47, 0.0]], "yields": [1.0505, 1.0925, 1.2773, 1.5154, 1.9705, 1.6618], "periods": {"1w": {"start": "2026-12-14", "returns": {"large": -0.27008, "small": 1.381029, "growth": 0.84261, "value": -1.137668, "cgb5": -0.083075, "cgb": -0.121212, "cgb30": -0.514366, "cdb": 0.042571, "local": 0.018734, "corp": -0.358893, "lgfv": -0.80941, "convert": -1.251147, "eq": -0.12285}, "bp": [-5.49, -2.83, 3.48, 0.76, 1.72, 6.94]}, "1m": {"start": "2026-11-19", "returns": {"large": 0.065659, "small": 5.389859, "growth": 2.035682, "value": -2.358974, "cgb5": 0.361358, "cgb": 0.519559, "cgb30": 1.796875, "cdb": 0.138008, "local": 0.210967, "corp": -0.327627, "lgfv": -0.904997, "convert": 1.317929, "eq": 0.123153}, "bp": [-12.46, -14.77, -4.92, -6.43, -7.66, -1.28]}, "3m": {"start": "2026-09-22", "returns": {"large": -12.259225, "small": -19.332718, "growth": -21.33225, "value": 0.275645, "cgb5": 0.862063, "cgb": 1.456005, "cgb30": 3.214375, "cdb": 0.453863, "local": 0.728146, "corp": -0.470003, "lgfv": -1.42745, "convert": -11.19862, "eq": -11.879471}, "bp": [-18.07, -19.26, -12.79, -16.2, -13.8, 4.41]}, "6m": {"start": "2026-06-23", "returns": {"large": -18.944025, "small": -27.892031, "growth": -30.627041, "value": 3.236533, "cgb5": 1.415272, "cgb": 2.646125, "cgb30": 6.206725, "cdb": 0.811005, "local": 1.308773, "corp": 0.036124, "lgfv": -0.780698, "convert": -15.029068, "eq": -17.745852}, "bp": [-11.6, -20.63, -16.61, -22.71, -25.76, 0.4]}, "12m": {"start": "2025-12-18", "returns": {"large": -12.417352, "small": -13.934911, "growth": -17.798238, "value": -4.209361, "cgb5": 2.782396, "cgb": 4.449524, "cgb30": 7.653172, "cdb": 1.724518, "local": 3.135778, "corp": 1.284817, "lgfv": 0.933338, "convert": -11.899092, "eq": -10.656068}, "bp": [-32.42, -30.61, -34.18, -32.01, -28.07, -22.74]}, "ytd": {"start": "2025-12-31", "returns": {"large": -13.876708, "small": -17.593612, "growth": -19.49048, "value": -4.449675, "cgb5": 2.755747, "cgb": 4.669222, "cgb30": 8.680574, "cdb": 1.66388, "local": 3.111913, "corp": 1.072491, "lgfv": 0.725717, "convert": -13.349923, "eq": -12.253845}, "bp": [-28.67, -28.65, -35.3, -33.23, -29.48, -20.8]}}};
  const cnKinds = [
    ['cgb5','5年国债','5Y CGB'], ['cgb','10年国债','10Y CGB'], ['cgb30','30年国债','30Y CGB'],
    ['cdb','0–3年国开债','0–3Y CDB'], ['local','5年地方债','5Y local'],
    ['corp','公司债','Corporate'], ['lgfv','城投债','LGFV'], ['convert','可转债','Convertible']
  ];
  const cnReady = (()=>{
    const d=cnData;
    if(!d || d.asOf!==S.asOf || d.axis?.length!==N || !D.every((day,i)=>day===d.axis[i]) ||
      !Array.isArray(d.edb) || d.edb.length!==6 || !d.wsd || !d.indexed || !d.fresh || !Array.isArray(d.shifts) || d.shifts.length!==6 ||
      !Array.isArray(d.yields) || d.yields.length!==6 || !d.yields.every(Number.isFinite) ||
      !d.shifts.every(a=>Array.isArray(a) && a.length===253 && a.every(Number.isFinite) && a[252]===0)) return false;
    const codes=new Set(S.assets.map(a=>a.k));
    return [...cnKinds.map(a=>a[0]),'growth','value','eq'].every(id=>{
      const code=d.wsd[id], prices=d.indexed[id], bond=cnKinds.some(k=>k[0]===id);
      if(!code || codes.has(code) || !Array.isArray(prices) || prices.length!==(id==='eq'?253:N)) return false;
      codes.add(code);
      const start=bond?prices.findIndex(v=>v!=null):0;
      return start>=0 && start<=prices.length-253 && prices.slice(start).every(v=>Number.isFinite(v)&&v>0)
        && (!bond || (d.fresh[id]?.length===N && /^[01]+$/.test(d.fresh[id])));
    });
  })();
  const cnBonds = cnReady ? cnKinds.map(([id,zh,en])=>({
    k:cnData.wsd[id],g:'A债',cnBond:id,name:deskText(zh,en),rep:cnData.wsd[id]+' · ETF'
  })) : [];
  if(cnReady){
    CL={...CL,...Object.fromEntries(cnBonds.map(a=>[a.k,cnData.indexed[a.cnBond]]))};
    S={...S,assets:S.assets.concat(cnBonds)};
  }
  function cnMacro(){
    if(!cnReady) return [];
    const t=deskText, dates=D.slice(-64), src=t('Wind EDB · 中债到期收益率','Wind EDB · ChinaBond yields');
    const series=cnData.shifts.map((a,j)=>a.slice(-dates.length).map(v=>cnData.yields[j]+v/100));
    const specs=[
      ['cn1y',0,'中国 1 年国债','China 1Y CGB'],['cn3y',1,'中国 3 年国债','China 3Y CGB'],
      ['cn5y',2,'中国 5 年国债','China 5Y CGB'],['cn10y',3,'中国 10 年国债','China 10Y CGB'],
      ['cn30y',4,'中国 30 年国债','China 30Y CGB'],['cn10s1s',3,'国债 10 年减 1 年','CGB 10Y − 1Y',0],
      ['cnAAA',5,'3 年 AAA 企业债','China 3Y AAA'],['cnCredit',5,'3 年 AAA 信用利差','3Y AAA spread',1]
    ];
    return specs.map(([id,j,zh,en,base])=>({
      id,name:t(zh,en),grp:'利率',unit:'%',cu:'bp',freq:'d',dec:3,src,
      note:cnData.edb[j]+(base==null?'':' − '+cnData.edb[base]),
      d:dates,v:series[j].map((x,i)=>+(x-(base==null?0:series[base][i])).toFixed(6))
    }));
  }

  var GROUPS = [['股票', Tn('股票')], ...chinaGroups.map(g=>[g,Tn(g)]), ['行业', Tn('美股行业')], ['债券', deskText('海外债','Global bonds')], ...(cnReady?[['A债',deskText('A债','CNY bonds')]]:[]), ['商品', Tn('商品')], ['外汇', Tn('外汇')]];
  var COLS1 = [['股票'], chinaGroups];                                   /* 01 屏两列 */
  var COLS2 = [['行业'], ['债券', 'A债'], ['商品', '外汇']];                 /* 02 屏三列 */
  var PANELS = [['股票', ...chinaGroups, '外汇'], ['行业', '债券', 'A债', '商品']];   /* 04 屏热力图，一次看一组 */
  function gName(g) { var x = GROUPS.filter(function (y) { return y[0] === g; })[0]; return x ? (LANG === 'en' && DL[x[1]] ? DL[x[1]] : x[1]) : (LANG === 'en' && g === '中国' ? 'China' : g); }

  var TXT_ZH = {
    word: { su: '强势向上', u: '向上', f: '没有方向', d: '向下', sd: '强势向下', na: '缺数据' },
    dir: { '1': '向上', '0': '没有方向', '-1': '向下' },
    h1: function (U, Dn, F, n) {
      if (U >= 0.6 * n) return '多数资产在向上。';
      if (Dn >= 0.6 * n) return '多数资产在向下。';
      if (F > 0.5 * n) return '多数资产没有方向。';
      if (U - Dn >= 0.2 * n) return '向上的多，向下的少。';
      if (Dn - U >= 0.2 * n) return '向下的多，向上的少。';
      return '涨跌分化，谁也不占上风。';
    },
    lead: function (n, U, Dn, F, M) {
      var s = n + ' 类资产里，' + U + ' 类向上，' + Dn + ' 类向下，' + F + ' 类没有方向。';
      if (M.p == null) return s;
      if (!M.below) return s + '整体趋势度是近 ' + M.years + ' 年最低的，方向比哪一天都模糊。';
      if (!M.above) return s + '整体趋势度是近 ' + M.years + ' 年最高的，方向比哪一天都明确。';
      return s + '整体趋势度在近 ' + M.years + ' 年的 ' + M.p + '% 分位，' + (M.p < 50 ? '方向比 ' + Math.floor(M.above / M.tot * 100) + '% 的交易日都模糊。' : '方向比 ' + Math.floor(M.below / M.tot * 100) + '% 的交易日都明确。');
    },
    asof: function (lab, d, bj) { return '按 ' + lab + '算 · 美东 ' + d + ' 收盘（北京时间 ' + bj + '）· 个人研究，不构成投资建议。'; },
    scale: [['sd', '强势向下'], ['d', '向下'], ['f', '没有方向'], ['u', '向上'], ['su', '强势向上']],
    turn: '刚换方向',
    /* 首屏「今日变化」、周期分歧、方向分布 / 趋势强度、观点样本 */
    stName: { su: '强势向上', u: '向上', f: '中性', d: '向下', sd: '强势向下' },
    dir3: { '1': '向上', '0': '中性', '-1': '向下' },
    stateT: '当前状态', todayT: '今日变化',
    how: { rU: '由下行转为上行', rD: '由上行转为下行', fadeU: '上行趋势消退', fadeD: '下行趋势消退', newU: '出现上行趋势', newD: '出现下行趋势',
      strU: '上行趋势加强', wkU: '上行趋势减弱', strD: '下行趋势加强', wkD: '下行趋势减弱' },
    todayNone: '较上期无状态变化', todayNoComp: '暂无可比快照',
    todayCmp: function (a, b, gap) { return '对比 ' + a + ' → ' + b + ' 收盘' + (gap > 4 ? '（相隔 ' + gap + ' 天）' : ''); },
    todayCnt: function (comp, lab) { return '已比较 ' + comp + ' 类资产，按 ' + lab + '算。'; },
    todayMiss: function (a, b, c) { return [a ? a + ' 类今天没有新收盘价（休市沿用旧价）' : '', b ? b + ' 类和上一期之间有数据缺口' : '', c ? c + ' 类缺少可比数据' : ''].filter(Boolean).join('、') + '，没有比较。'; },
    todayMore: function (n) { return '还有 ' + n + ' 条'; },
    todaySum: function (n, a, b, c, e) { return '共 ' + n + ' 类资产状态有变化：方向反转 ' + a + '、进出中性 ' + b + '、强弱变化 ' + c + (e ? '；其中 ' + e + ' 类只是刚过临界线' : '') + '。'; },
    todayEdge: '（刚过临界线）',
    scoreSame: function (v) { return '前后分数按现有精度均显示为 ' + v; },
    durHead: '状态变化（按实际更新的期，最近几次）',
    durGap: function (a, b) { return a + ' 到 ' + b + ' 之间缺了应有的数据，更早的状态不往前推断。'; },
    durStart: function (d) { return '可用历史从 ' + d + ' 起，看不到更早的起点。'; },
    durStale: function (d) { return '今天没有新收盘价（休市沿用旧价），最近一次更新是 ' + d + '。'; },
    durOld: function (n, open) { return '旧状态此前' + (open ? '至少' : '') + '维持 ' + n + ' 期'; },
    durOldFull: function (nm, n, open) { return '旧状态“' + nm + '”此前' + (open ? '至少' : '') + '维持了 ' + n + ' 期'; },
    durNoChg: function (n, open) { return '可用历史里没有状态变化，已经' + (open ? '至少' : '') + '维持 ' + n + ' 期。'; },
    durNote: '“期”是这个资产实际有新收盘价的交易日：A股、港股指数休市时沿用的旧价（和前一个收盘价完全相同）不算新一期；美股上市的资产每个美股交易日算一期。状态分向上、中性、向下三档，按右上角选中的窗口算。“至少 N 期”：可用历史从那里开始、看不到起点，或再往前两期之间有数据缺口，不往前推算。',
    todayNote: '状态按趋势度划分：±0.5 以内是中性（页面其他地方写作“没有方向”），0.5 到 1.25 是向上或向下，超过 1.25 是强势。方向反转、进出中性排在前面；强弱变化只列分数变动不少于 0.1 的；跨线时分数只动了不到 0.1 的，标“刚过临界线”并排在后面。',
    cyHeadT: '趋势度', cyNa: '暂无',
    tagDiv: '周期分歧', tagWeak: '各周期均弱',
    tagDivT: '当前趋势度接近中性，但各周期里同时有明确向上和明确向下的信号',
    tagWeakT: '当前趋势度和 1 周、1、3、6、12 个月五个周期都在 ±0.5 以内',
    cyLegend: '右边五列是各周期自己的方向：↑ 向上、↓ 向下、— 中性，“暂无”是这个周期数据不够；周期方向按同一套 ±0.5 判定，详情里有各周期的实际数值。“周期分歧”：当前中性，但各周期里既有向上也有向下；“各周期均弱”：五个周期都在中性区。不满足这两种情况的中性资产不加标注。',
    distT: '方向分布', strT: '趋势强度', distN: '按标的', distG: '按大类等权',
    distNoteN: '每类资产算一票，向上、中性、向下各有几类。',
    distNoteG: function (g) { return '先在每个大类里算向上、中性、向下的占比，再对有数据的 ' + g + ' 个大类取算术平均；用百分比，不是标的数。只改变方向分布，不影响右边的趋势强度。'; },
    strNote: '趋势强度是所有资产趋势度绝对值的平均，分位是和近几年每个交易日比。低分位表示整体趋势较弱、方向模糊，不等于下跌。',
    climTtl2: ['整体趋势度：所有资产趋势度绝对值的平均', '向上和向下的资产各有几类', '向上和向下的资产各占几成（按大类等权）'],
    trkInd: '新观点（独立判断）', trkAll: '逐日记录（含维持原判）',
    trkHead: function (n, y) { return '一周后：到期 ' + n + ' 条，命中 ' + y + ' 条'; },
    trkWait: function (d) { return '一周后：尚未到期。观点从 ' + d + ' 开始记录，满 5 个交易日才有第一批结果。'; },
    noChange: '最近一个交易日，没有资产换方向。',
    changed: function (n) { return '最近一个交易日，' + n + ' 类资产换了方向：'; },
    capped: function (y, d) { return '近 ' + y + ' 年一直' + d; },
    groupsNote: '每组按趋势度从高到低排，柱子越长，方向越明确。点一下资产看详情，鼠标放上去能看到每个窗口的涨跌。',
    quadCorners: ['一路向上', '回落中', '一路向下', '反弹中', '没走出方向'],
    quadDesc: function (lx, ly) { return [ly + '和 ' + lx + '都在涨', ly + '在涨，' + lx + '在跌', ly + '和 ' + lx + '都在跌', ly + '在跌，' + lx + '在涨', '两个都在 ±0.5 以内']; },
    quadNote: function (lx, ly) { return '横轴是过去 ' + lx + '的趋势度，纵轴是过去 ' + ly + '的，不受右上角窗口的影响。鼠标放在点上，能看到它过去 4 周怎么走过来。'; },
    all: '全部',
    heatGrad: ['强势向下', '强势向上'],
    heatNote: '每格是一个月，按月末的趋势度上色，颜色越深，方向越明确。',
    climHead: function (M) { return M.p == null ? '整体趋势度' : (!M.below ? '整体趋势度是近 ' + M.years + ' 年最低' : (!M.above ? '整体趋势度是近 ' + M.years + ' 年最高' : '整体趋势度在近 ' + M.years + ' 年的 ' + M.p + '% 分位')); },
    climTtl: ['整体趋势度：所有资产趋势度绝对值的平均', '向上和向下的资产各有几类'],
    rules: function (n) {
      return [
        ['趋势度', trendFormula()],
        ['五档和判断', '1.25 以上是强势向上，0.5 到 1.25 是向上，−0.5 到 0.5 是没有方向，−1.25 到 −0.5 是向下，−1.25 以下是强势向下。各屏的判断按这些数字和固定规则自动写出，比如一组里六成以上向上就写向上为主，平均高于 0.25 写偏强。'],
        ['整体趋势度', '所有资产趋势度绝对值的平均。越高，越多资产在走明确的方向。分位和近 3 年的交易日比；固定起点或样本不完整时不显示。'],
        ['趋势象限', '横轴是过去 1 个月的趋势度，纵轴是过去 12 个月的，不受窗口选择影响。两个都在 ±0.5 以内的，单独列为没走出方向。轨迹是过去 4 周的位置，每周一个点。'],
        ['浮层里的数', '鼠标放在资产上，能看到每个窗口的涨跌和趋势度、离一年高点多远、半年直线度（过去半年的价格有多接近一条直线，100% 就是一条直线），还有过去一年的走势；点一下，右边滑出它的全部数字。'],
        ['今日变化和周期分歧', '今日变化：把最近两个交易日的收盘数据，按同一套窗口和五档规则各算一遍，找出状态变了的资产；方向反转和进出中性区排在前面，同方向的加强或减弱只在跨过 1.25 那条线、且分数变动不少于 0.1 时才列。周期分歧：每类资产右边五列是 1 周、1、3、6、12 个月各自的方向，按 ±0.5 判定；当前为中性、但各周期里既有向上又有向下的，标“周期分歧”，五个周期都在中性区的标“各周期均弱”，其余中性资产不标。方向分布按标的数，也可切到按大类等权（先算每个大类里上、中、下的占比，再对有数据的大类取算术平均）。'],
        ['状态持续了几期', '资产行第二行写当前状态已经连续了几期；今日变化里写旧状态此前维持了几期；详情里列最近几次状态变化的日期。只数这个资产实际有新收盘价的期，A股、港股指数休市时沿用的旧价不算新一期；两期之间有数据缺口时不往前推算，写“至少 N 期”。不改趋势评分和状态的判定。'],
        ['资产和数据', n + ' 类资产。股票、美股行业、海外债、商品、外汇用美国上市的 ETF，按含分红的复权价算；中国一组里，A股、港股用指数点位，不含分红，休市日沿用前一个收盘价，中概互联用 KWEB；人民币用美元兑离岸人民币的倒数，涨代表人民币走强。美股收盘后定时检查，校验通过后发布。行情与观点日期分别显示。']
      ];
    },
    opDriven: 'Driven 怎么看', opMe: '我最近怎么看', opByDriven: 'Driven 按看板数据写', opByMe: '个人观点',
    up: '看涨', dn: '看跌',
    trackHead: function (s, nAll) { return 'Driven 的判断，一周后对了 ' + Math.round(s.hits / s.n * 100) + '%，跑赢 ' + nAll + ' 类平均的有 ' + Math.round(s.rel / s.n * 100) + '%。'; },
    trackWait: function (d) { return '观点从 ' + d + ' 开始记录，第一批结果 5 个交易日后揭晓。'; },
    tiles: ['一周后对了', '一周后跑赢平均', '一个月后对了', '记录'],
    relDef: function (n) { return '看涨的比 ' + n + ' 类平均涨得多、看跌的比平均涨得少才算'; },
    vsRule: function (x) { return ' · 规则 ' + x; },
    stratName: ['一直拿着', '按方向', '按排名'],
    stratDesc: function (n) { return [n + ' 类一直拿着', '按方向：向上的看涨、向下的看跌', '按排名：看涨最强 3 类、看跌最弱 3 类']; },
    holdBtn: [['5', '每周换仓'], ['21', '每月换仓']],
    ruleHead: function (o) {
      if (o.best == null) return '过去 ' + o.y + ' 年，按趋势看涨看跌，两种做法都没跑赢 ' + o.n + ' 类一直拿着。';
      return '过去 ' + o.y + ' 年，' + o.best + '的做法跑赢了 ' + o.n + ' 类一直拿着。';
    },
    ruleSub: function (o) {
      return '同样一倍仓位、' + o.freq + '换仓、按波动配、不算成本：一直拿着 ' + o.c0 + '；按方向看涨看跌 ' + o.c1 + '，平均净仓位 ' + o.net + '%' +
        (o.c1raw < o.c0raw && o.netRaw > 0.5 ? '，多数时候是净看涨，赚的主要是普涨' : '') + '；按排名看涨最强 3 类、看跌最弱 3 类 ' + o.c2 + '。';
    },
    ruleNote: '成交假设：趋势度只用本节回测窗口，多个窗口等权，与顶部观察周期无关。只用当天收盘时能看到的数据，信号和成交都用当天收盘价（理论结果）；每个仓位按过去一年的日波动配，波动大的少配，看涨看跌合计一倍仓位；不算交易成本、借券成本和现金利息。没做的对照：“下一可成交价”需要开盘价或日内价，快照里只有收盘价；“计入成本”需要明确的费率和冲击成本参数，现在没有。数据和参数补齐之前不模拟。',
    longEyebrow: function (y) { return '拉长到 ' + y + ' 年'; },
    longHead: function (o) {
      var s = '一直拿着近 3 年年化 ' + o.r3;
      if (o.top) s += '，是 ' + o.y + ' 年里最好的一段';
      else if (o.tenth >= 7) s += '，' + o.y + ' 年里' + '零一二三四五六七八九'.charAt(o.tenth) + '成以上的 3 年没这么好';
      return s + (o.above ? '，中位数只有 ' : '，中位数是 ') + o.med + '。';
    },
    longSub: function (o) {
      var s = o.ins ? '按方向看涨看跌像一份危机保险：2008 年 ' + o.d08 + '，一直拿着 ' + o.h08 + (o.prem ? '；代价是反弹时少赚，2009 年 ' + o.d09 + ' 对 ' + o.h09 : '') + '。' : '按方向看涨看跌和一直拿着比，';
      s += o.y + ' 年下来年化 ' + o.a1 + ' 对 ' + o.a0 + '，最大回撤 ' + o.m1 + ' 对 ' + o.m0 + '，夏普 ' + o.s1 + ' 对 ' + o.s0 +
        (o.sd <= -0.1 ? '，算上风险反而差一些。' : (o.sd >= 0.1 ? '，算上风险也更好。' : '，差不多。'));
      return s + '按排名的做法年化' + (o.weak ? '只有 ' : ' ') + o.a2 + '。';
    },
    longDesc: ['一直拿着：有数据的都拿', '按方向：向上的看涨、向下的看跌', '按排名：看涨最强 3 类、看跌最弱 3 类'],
    longEnd: function (name, a) { return name + ' 年化 ' + a; },
    longBands: [['2008', '金融危机'], ['2022', '加息']],
    longAria: function (y) { return '三种做法 ' + y + ' 年的累计收益'; },
    longNote: function (o) {
      return '数据来自万得，' + o.start + ' 到 ' + o.asOf + '，提前算好放进页面，不每天更新。' + o.y0 + ' 年初有 ' + o.n0 + ' 类，其余上市后陆续加入，' + o.full + ' 年起 ' + o.nAll + ' 类都在。' +
        '趋势度固定用 1、3、6、12 个月四个窗口的平均，不跟右上角的选择变；其余和上一屏一样：当天收盘算、当天收盘成交，按波动配，一倍仓位，不算成本。纵轴是对数刻度。';
    },
    lwTitle: '上周回看', lwEmpty: '上周的判断还没满一周，下周再看。', recentTitle: '最近的观点',
    trackNote: '命中：看涨之后涨了、看跌之后跌了。跑赢平均：再减去全部资产的平均涨跌，去掉大盘一起涨跌的影响。都从写观点那天的收盘价算起，整组按组里各类资产的平均算。“新观点（独立判断）”：同一个资产或整组、同一方向、连续几天都写的观点，只算一次，从第一次发布那天起算观察期，后面的是“维持原判”；“逐日记录”：每天的每个判断各算一次，原来的逐日记录都保留在“最近的观点”里。没到期的不算命中，也不算没命中。“规则”是按排名的那条机械做法，按每天的判断算。',
    updates: ['美股收盘后定时检查，校验通过后发布。行情与观点日期分别显示。', '全球行情与观点来自 Driven，境内补充数据来自 Wind。'],
    srcNames: { px: '行情', macro: '宏观', other: '其他指标', news: '新闻', cal: '日历' },
    srcLine: function (parts) { return '数据来自 Driven：' + parts.join('、') + '，各屏底部写了具体来源和日期。'; },
    last: '个人研究，不构成投资建议。',
    fail: function (t) { return '本次更新失败（美东 ' + t + '）'; },

    /* 下面是 Driven 补的数据（ext）用到的文案 */
    srcPre: '来源：',
    clickHint: '点一下看详情',
    newsEyebrow: function (d) { return '发生了什么 · ' + d; },
    newsHead: '最近一个交易日，这几类资产最值得看。',
    newsNote: 'Driven 每天收盘后写，只写发生了什么、数据和出处，不写判断，判断在后面的“Driven 怎么看”。“5 日”是到那天为止 5 个交易日的涨跌。点来源看原文，点卡片看详情，整组的跳到分组那一屏。',
    r5: '5 日',
    macHead0: '利率、通胀、就业和市场情绪。',
    macHead: function (list) { return list.map(function (m) { return m.short + ' ' + macVal(m, m.v[m.L]) + '，' + macPos(m); }).join('；') + '。'; },
    macSub: function (mv) {
      return mv.length ? '过去 1 个月，和各自平常的起伏比，变化最大的是' + mv.map(function (o) { return o.m.short + ' ' + macChg(o.m, o.m.v[o.m.back], o.m.v[o.m.L]); }).join('、') + '。'
        : '过去 1 个月，没有哪一项的变化超出平常的起伏。';
    },
    macNote: function (src) { return '每张卡片：最新一期的数，和 1 个月前比的变化（月度、季度数据和上一期比），整段历史的走势，现在在这段历史里的分位。鼠标放上去看最近几期。' + (src ? '来源：' + src + '。' : ''); },
    valHead: function (d, hi, lo) {
      var f = function (x) { var r = d.vals[x.a.k]; return x.a.name + '（' + mVal(d, r.v) + '，' + pLong(r.p) + '）'; };
      return '按' + d.name + '和自己' + (d.lb || '的历史') + '比，最贵的是' + f(hi) + '，最便宜的是' + f(lo) + '。';
    },
    valHead0: function (d, hi, lo) { return d.name + '最高的是' + hi.a.name + '（' + mVal(d, d.vals[hi.a.k].v) + '），最低的是' + lo.a.name + '（' + mVal(d, d.vals[lo.a.k].v) + '）。'; },
    valSub: function (hot, cold) {
      var nm = function (l) { return l.slice(0, 3).map(function (x) { return x.a.name; }).join('、') + (l.length > 3 ? ' 等 ' + l.length + ' 类' : ''); };
      var s = (hot.length ? '估值偏高、趋势向上的：' + nm(hot) : '') + (hot.length && cold.length ? '；' : '') + (cold.length ? '估值偏低、趋势向下的：' + nm(cold) : '');
      return s ? s + '。' : '没有估值偏高又在向上的，也没有估值偏低又在向下的。';
    },
    valRange: function (lb) { return (lb || '历史') + '的区间'; },
    valNow: '现在', valP: '分位',
    valCorners: ['估值低、向上', '估值高、向上', '估值低、向下', '估值高、向下'],
    valAxis: '← 更便宜　　估值在自己历史里的分位　　更贵 →',
    valAria: '估值分位和趋势度',
    valNote: function (d) {
      return [d.note, '分位是和自己' + (d.lb || '的历史') + '比，不和别的资产比；比七成的时候都贵算偏高，都便宜算偏低', '区间条：细线是最低到最高，灰框是中间一半，竖线是中位数，圆点是现在，颜色是趋势',
        d.src ? '来源：' + d.src + (d.asOf ? '，' + d.asOf : '') : ''].filter(Boolean).join('；') + '。';
    },
    optTitle: '期权：隐含波动和实际波动', optIv: '隐含', optRv: '过去一个月实际', optIvS: '隐含', optDf: '差', optPcr: '看跌/看涨',
    flowTitle: '资金：净申购占规模',
    noneInGroup: '这一组没有这项数据。',
    optLine: function (O) {
      var hi = maxBy(O, function (o) { return o.df; }), lo = maxBy(O, function (o) { return -o.df; });
      if (hi.df > 0) return '期权给' + hi.x.a.name + '定的波动比它过去一个月实际的高 ' + hi.df.toFixed(1) + ' 个点' + (lo.df < 0 ? '，给' + lo.x.a.name + '定的反而低 ' + (-lo.df).toFixed(1) + ' 个点' : '') + '。';
      return '期权给的波动普遍比过去一个月实际的低，' + lo.x.a.name + '低得最多，差 ' + (-lo.df).toFixed(1) + ' 个点。';
    },
    flowLine: function (F, fd) {
      var fh = maxBy(F, function (o) { return o.f; }), fl = maxBy(F, function (o) { return -o.f; });
      return FLOW[fd.id][1] + (fh.f > 0 ? '净流入最多的是' + fh.x.a.name + '（规模的 ' + mVal(fd, fh.f) + '）' : '没有资产净流入') + (fl.f < 0 ? '，流出最多的是' + fl.x.a.name + '（' + mVal(fd, fl.f) + '）' : '') + '。';
    },
    optHint: '隐含比实际高得越多，期权越贵。',
    flowHint: '按 ETF 份额的变化算净申购，除以期初规模。',
    sentNote: function (iv, fd) {
      var s = [], src = [];
      if (iv) s.push('隐含波动是从期权价格倒推的、市场给未来一个月定的年化波动，实际波动是过去 21 个交易日的年化波动，隐含比实际高得越多，期权越贵');
      if (fd) s.push('资金是净申购除以期初规模');
      [iv, fd].forEach(function (d) { var t = d && d.src ? d.src + (d.asOf ? ' ' + d.asOf : '') : ''; if (t && src.indexOf(t) < 0) src.push(t); });
      return s.join('；') + '。' + (src.length ? '口径见体检表；来源：' + src.join('、') + '。' : '');
    },
    colTrend: '趋势度', colVol: '年化波动', colDd: '离一年高点', colMa: '距 200 日线',
    tblHead: function (lab, b, w, rb, rw) { return lab + ' · 收益最高的是' + b.a.name + '（' + pct(rb, true) + '），收益最低的是' + w.a.name + '（' + pct(rw, true) + '）。'; },
    tblSub: function (cnt) {
      var parts = SECS.filter(function (s) { return cnt[s]; }).map(function (s) { return s + ' ' + cnt[s] + ' 项'; });
      return '“价格”这一栏由页面用收盘价算' + (parts.length ? '；Driven 另外补了' + parts.join('、') + '，表头下面是单位和数据日期' : '') + '。点表头排序，点资产看详情。';
    },
    tblNotePrice: '趋势度按右上角选中的窗口算；涨跌按收盘价算；年化波动是过去一年的日波动乘以 √252；离一年高点是现价比过去一年最高收盘价低多少；距 200 日线是现价比过去 200 个交易日的均价高多少。',
    tblNote: function (ds) {
      var src = [];
      ds.forEach(function (d) { if (d.src && src.indexOf(d.src) < 0) src.push(d.src); });
      return ds.filter(function (d) { return d.note; }).map(function (d) { return d.short + '：' + d.note; }).concat(src.length ? ['来源：' + src.join('、')] : []).join('；') + '。';
    },
    calHead: function (big) {
      if (!big.length) return '接下来两周没有特别要紧的事。';
      var s = big.map(function (e) { return mmdd(e.d) + ' ' + e.name; });
      return '接下来两周最要紧的是 ' + (s.length > 1 ? s.slice(0, -1).join('、') + '和 ' + s[s.length - 1] : s[0]) + '。';
    },
    calSub: '时间都是北京时间。每件事后面是和它关系最大的资产，颜色是它们现在的趋势，点一下看详情。',
    calPast: '刚公布的', calNext: '接下来两周', calNoPast: '过去一周没有重要数据公布。', calNoNext: '接下来两周没有登记的事件。',
    evAct: '公布', evCons: '预期', evPrev: '前值',
    calNote: function (src, more) { return (more > 0 ? '右边只列了最要紧的，另有 ' + more + ' 项没列。' : '') + '左边只列重要的，写了公布值、预期和前值。' + (src ? '来源：' + src + '。' : ''); },
    dRet: '涨跌和趋势度', dRow: ['涨跌', '趋势度'], dR2: '半年直线度', dRv: '实际波动', dRvT: '过去 21 个交易日的年化波动', dViews: '最近的判断',
    dScore: function (s) { return '一周后 ' + pct(s.r, true) + '，' + (s.hit ? '对了' : '错了'); },
    dWait: '还没满一周',
    dLegend: '过去一年的价格，虚线是 200 日均线', dLegendInv: '过去一年（按倒数画），虚线是 200 日均线',
    dChartAria: '过去一年的价格',
    dNote: '价格、涨跌、趋势度由页面用收盘价算；其余数据来自 Driven，来源和日期见各屏底部。'
  };

  var TXT_EN = {
    word: { su: 'Strong up', u: 'Up', f: 'No direction', d: 'Down', sd: 'Strong down', na: 'No data' },
    dir: { '1': 'Up', '0': 'No direction', '-1': 'Down' },
    h1: function (U, Dn, F, n) {
      if (U >= 0.6 * n) return 'Most assets are trending up.';
      if (Dn >= 0.6 * n) return 'Most assets are trending down.';
      if (F > 0.5 * n) return 'Most assets have no direction.';
      if (U - Dn >= 0.2 * n) return 'More up than down.';
      if (Dn - U >= 0.2 * n) return 'More down than up.';
      return 'Split evenly; neither side has the upper hand.';
    },
    lead: function (n, U, Dn, F, M) {
      var s = n + ' assets: ' + U + ' up, ' + Dn + ' down, ' + F + ' with no direction. ';
      if (M.p == null) return s;
      if (!M.below) return s + 'Overall trend strength is at a ' + M.years + '-year low: direction is fuzzier than on any other day.';
      if (!M.above) return s + 'Overall trend strength is at a ' + M.years + '-year high: direction is clearer than on any other day.';
      return s + 'Overall trend strength is at the ' + M.p + '% percentile of the past ' + M.years + ' years: ' + (M.p < 50 ? 'direction is fuzzier than on ' + Math.floor(M.above / M.tot * 100) + '% of days.' : 'direction is clearer than on ' + Math.floor(M.below / M.tot * 100) + '% of days.');
    },
    asof: function (lab, d, bj) { return 'Windows: ' + lab + ' · US Eastern close ' + d + ' (Beijing time ' + bj + ') · Personal research, not investment advice.'; },
    scale: [['sd', 'Strong down'], ['d', 'Down'], ['f', 'No direction'], ['u', 'Up'], ['su', 'Strong up']],
    turn: 'Just turned',
    stName: { su: 'Strong up', u: 'Up', f: 'Neutral', d: 'Down', sd: 'Strong down' },
    dir3: { '1': 'Up', '0': 'Neutral', '-1': 'Down' },
    stateT: 'Current state', todayT: 'What changed today',
    how: { rU: 'Down to up', rD: 'Up to down', fadeU: 'Uptrend faded', fadeD: 'Downtrend faded', newU: 'Uptrend emerged', newD: 'Downtrend emerged',
      strU: 'Uptrend strengthened', wkU: 'Uptrend weakened', strD: 'Downtrend strengthened', wkD: 'Downtrend weakened' },
    todayNone: 'No state change since the previous period', todayNoComp: 'No comparable snapshot yet',
    todayCmp: function (a, b, gap) { return 'Compared ' + a + ' → ' + b + ' close' + (gap > 4 ? ' (' + gap + ' days apart)' : ''); },
    todayCnt: function (comp, lab) { return comp + ' assets compared, using ' + lab + '.'; },
    todayMiss: function (a, b, c) { return [a ? a + ' with no new close today (holiday, last price carried)' : '', b ? b + ' with a data gap since the previous period' : '', c ? c + ' without comparable data' : ''].filter(Boolean).join('; ') + '; not compared.'; },
    todayMore: function (n) { return n + ' more'; },
    todaySum: function (n, a, b, c, e) { return n + ' assets changed state: direction reversals ' + a + ', entering or leaving neutral ' + b + ', strength changes ' + c + (e ? '; ' + e + ' of them only just crossed the threshold' : '') + '.'; },
    todayEdge: ' (just crossed the threshold)',
    scoreSame: function (v) { return 'both scores display as ' + v + ' at the available precision'; },
    durHead: 'State changes (by periods actually updated, most recent)',
    durGap: function (a, b) { return 'Data is missing between ' + a + ' and ' + b + '; earlier states are not inferred.'; },
    durStart: function (d) { return 'Available history starts on ' + d + '; no earlier starting point.'; },
    durStale: function (d) { return 'No new close today (holiday, last price carried); last updated ' + d + '.'; },
    durOld: function (n, open) { return 'Previous state lasted ' + (open ? 'at least ' : '') + n + ' period(s)'; },
    durOldFull: function (nm, n, open) { return 'Previous state “' + nm + '” lasted ' + (open ? 'at least ' : '') + n + ' period(s)'; },
    durNoChg: function (n, open) { return 'No state change in the available history; it has lasted ' + (open ? 'at least ' : '') + n + ' periods.'; },
    durNote: 'A “period” is a trading day on which this asset actually has a new close: stale prices carried over on China A-share and Hong Kong index holidays (identical to the previous close) do not count as a new period; US-listed assets count one period per US trading day. States are Up, Neutral or Down, computed with the window selected at top right. “At least N periods”: the available history starts there and the start is not visible, or there is a data gap two periods further back, so it is not extrapolated.',
    todayNote: 'States follow trend strength: within ±0.5 is Neutral (written “No direction” elsewhere on the page), 0.5 to 1.25 is Up or Down, above 1.25 is Strong. Direction reversals and entering or leaving neutral come first; strength changes are listed only if the score moved by 0.1 or more; those that crossed a line with a score move under 0.1 are tagged “just crossed the threshold” and listed last.',
    cyHeadT: 'Trend strength', cyNa: 'n/a',
    tagDiv: 'Windows disagree', tagWeak: 'All windows weak',
    tagDivT: 'Current trend strength is near neutral, but the windows contain both clear up and clear down signals',
    tagWeakT: 'Current trend strength and the 1W and 1, 3, 6 and 12-month windows are all within ±0.5',
    cyLegend: 'The five columns on the right are each window’s own direction: ↑ up, ↓ down, — neutral; “n/a” means that window has too little data. Window direction uses the same ±0.5 rule; the drawer shows each window’s actual value. “Windows disagree”: current score neutral, but the windows include both up and down; “All windows weak”: all five windows are in the neutral zone. Other neutral assets carry no tag.',
    distT: 'Direction mix', strT: 'Trend strength', distN: 'By asset', distG: 'Equal-weighted by group',
    distNoteN: 'Each asset counts as one vote: how many are up, neutral and down.',
    distNoteG: function (g) { return 'First compute the share up, neutral and down within each group, then take the arithmetic average across the ' + g + ' groups that have data; percentages, not asset counts. This only changes the direction mix, not the trend strength on the right.'; },
    strNote: 'Trend strength is the average of the absolute trend strength of all assets; the percentile compares it with every trading day of recent years. A low percentile means weak, fuzzy direction overall, not a decline.',
    climTtl2: ['Overall trend strength: average absolute trend strength of all assets', 'How many assets are up and down', 'Share of assets up and down (equal-weighted by group)'],
    trkInd: 'New views (independent calls)', trkAll: 'Daily log (including unchanged calls)',
    trkHead: function (n, y) { return 'After one week: ' + n + ' matured, ' + y + ' hit'; },
    trkWait: function (d) { return 'After one week: none matured yet. Views are logged from ' + d + '; the first results arrive after 5 trading days.'; },
    noChange: 'No asset changed direction on the latest trading day.',
    changed: function (n) { return 'On the latest trading day, ' + n + ' assets changed direction: '; },
    capped: function (y, d) { return 'Has been ' + d + ' for the past ' + y + ' years'; },
    groupsNote: 'Each group is sorted by trend strength from high to low; the longer the bar, the clearer the direction. Click an asset for details; hover to see each window’s return.',
    quadCorners: ['Rising throughout', 'Pulling back', 'Falling throughout', 'Rebounding', 'No direction'],
    quadDesc: function (lx, ly) { return [ly + ' and ' + lx + ' both rising', ly + ' rising, ' + lx + ' falling', ly + ' and ' + lx + ' both falling', ly + ' falling, ' + lx + ' rising', 'Both within ±0.5']; },
    quadNote: function (lx, ly) { return 'The horizontal axis is trend strength over the past ' + lx + ', the vertical axis over the past ' + ly + '; neither follows the window selector at top right. Hover over a dot to see how it moved over the past 4 weeks.'; },
    all: 'All',
    heatGrad: ['Strong down', 'Strong up'],
    heatNote: 'Each cell is one month, colored by trend strength at month end; the darker the color, the clearer the direction.',
    climHead: function (M) { return M.p == null ? 'Overall trend strength' : (!M.below ? 'Overall trend strength is at a ' + M.years + '-year low' : (!M.above ? 'Overall trend strength is at a ' + M.years + '-year high' : 'Overall trend strength is at the ' + M.p + '% percentile of the past ' + M.years + ' years')); },
    climTtl: ['Overall trend strength: average absolute trend strength of all assets', 'How many assets are up and down'],
    rules: function (n) {
      return [
        ['Trend strength', trendFormula()],
        ['Five levels and the read-outs', 'Above 1.25 is strong up, 0.5 to 1.25 is up, −0.5 to 0.5 is no direction, −1.25 to −0.5 is down, below −1.25 is strong down. Each screen’s read-out is written automatically from these numbers and fixed rules, e.g. if over 60% of a group is up it says “mostly up”, and an average above 0.25 says “firm”.'],
        ['Overall trend strength', 'The average of the absolute trend strength of all assets. The higher it is, the more assets are moving in a clear direction. The three-year percentile is omitted for fixed starts and incomplete histories.'],
        ['Trend quadrant', 'The horizontal axis is trend strength over the past 1 month, the vertical axis over the past 12 months; neither follows the window selector. Assets within ±0.5 on both are listed separately as having no direction. The trail shows the position over the past 4 weeks, one dot per week.'],
        ['Numbers in the pop-up', 'Hover over an asset to see each window’s return and trend strength, the distance from the one-year high, and half-year straightness (how close the past half year’s prices are to a straight line; 100% is a straight line), plus the past year’s chart. Click to slide out all its numbers on the right.'],
        ['Daily changes and window disagreement', 'Daily changes: we recompute the last two trading days’ closes with the same windows and five-level rules and find assets whose state changed. Direction reversals and entering or leaving the neutral zone come first; a strengthening or weakening in the same direction is listed only when it crosses the 1.25 line and the score moves by 0.1 or more. Window disagreement: the five columns on the right of each asset are the 1W and 1, 3, 6 and 12-month directions, judged at ±0.5; assets that are neutral on the current score but have both up and down windows are tagged “Windows disagree”, those with all five windows in the neutral zone are tagged “All windows weak”, other neutral assets are untagged. The direction mix counts assets and can be switched to equal weighting by group (first the share up, neutral and down within each group, then the arithmetic average across groups with data).'],
        ['How long a state has lasted', 'The second line of each asset row shows how many periods the current state has lasted; the daily changes show how many periods the previous state lasted; the drawer lists the dates of the last few state changes. Only periods in which the asset actually has a new close count: stale prices carried over on China A-share and Hong Kong index holidays do not count as a new period; with a data gap between two periods nothing is extrapolated and “at least N periods” is shown. This does not change the trend scores or the state rules.'],
        ['Assets and data', n + ' assets. Equities, US sectors, offshore bonds, commodities and FX use US-listed ETFs, priced with dividend-adjusted prices. In the China group, A-share and Hong Kong use index levels, excluding dividends, with the last close carried over on holidays; the China internet group uses KWEB; the renminbi is the inverse of USD/offshore CNY, so a rise means a stronger renminbi. Checked after US closes and published after validation. Prices and views are dated separately.']
      ];
    },
    opDriven: 'Driven’s view', opMe: 'My latest view', opByDriven: 'Written by Driven from the board data', opByMe: 'Personal view',
    up: 'Bullish', dn: 'Bearish',
    trackHead: function (s, nAll) { return 'Driven’s calls were right ' + Math.round(s.hits / s.n * 100) + '% of the time after one week, and beat the ' + nAll + '-asset average ' + Math.round(s.rel / s.n * 100) + '% of the time.'; },
    trackWait: function (d) { return 'Views are logged from ' + d + '; the first results are revealed after 5 trading days.'; },
    tiles: ['Right after 1 week', 'Beat average after 1 week', 'Right after 1 month', 'Log'],
    relDef: function (n) { return 'Counts as a hit only if a bullish call rose more than the ' + n + '-asset average, or a bearish call rose less'; },
    vsRule: function (x) { return ' · rule ' + x; },
    stratName: ['Buy and hold', 'By direction', 'By ranking'],
    stratDesc: function (n) { return ['Hold all ' + n + ' assets', 'By direction: bullish on up, bearish on down', 'By ranking: bullish on the strongest 3, bearish on the weakest 3']; },
    holdBtn: [['5', 'Weekly rebalance'], ['21', 'Monthly rebalance']],
    ruleHead: function (o) {
      if (o.best == null) return 'Over the past ' + o.y + ' years, neither trend approach, bullish/bearish by trend, beat holding all ' + o.n + ' assets.';
      return 'Over the past ' + o.y + ' years, ' + o.best + ' beat holding all ' + o.n + ' assets.';
    },
    ruleSub: function (o) {
      return 'Same 1x exposure, ' + o.freq + ' rebalance, volatility-weighted, before costs: buy and hold ' + o.c0 + '; by direction ' + o.c1 + ', average net exposure ' + o.net + '%' +
        (o.c1raw < o.c0raw && o.netRaw > 0.5 ? ', net long most of the time, earning mostly from a broad rally' : '') + '; by ranking, bullish on the strongest 3 and bearish on the weakest 3, ' + o.c2 + '.';
    },
    ruleNote: 'Execution assumptions: trend strength uses only the backtest windows above (equal weights), independently of the observation period, and only data visible at that day’s close; signals and trades both use that day’s close (theoretical result); each position is sized by the past year’s daily volatility, with volatile assets getting less, and bullish plus bearish positions total 1x exposure; no trading costs, borrowing costs or cash interest. Comparisons not done: “next tradable price” needs opening or intraday prices and the snapshot only has closes; “with costs” needs explicit fee and impact parameters, which we do not have. Nothing is simulated until the data and parameters are complete.',
    longEyebrow: function (y) { return 'Stretched to ' + y + ' years'; },
    longHead: function (o) {
      var s = 'Buy and hold earned ' + o.r3 + ' a year over the past 3 years';
      if (o.top) s += ', the best stretch in ' + o.y + ' years';
      else if (o.tenth >= 7) s += '; ' + o.tenth + ' out of 10 of the 3-year stretches in ' + o.y + ' years were not this good';
      return s + (o.above ? '; the median is only ' : '; the median is ') + o.med + '.';
    },
    longSub: function (o) {
      var s = o.ins ? 'By direction works like crisis insurance: in 2008 it returned ' + o.d08 + ' versus ' + o.h08 + ' for buy and hold' + (o.prem ? '; the price is lagging in rebounds, 2009: ' + o.d09 + ' versus ' + o.h09 : '') + '. ' : 'Comparing by direction with buy and hold, ';
      s += (o.ins ? 'Over ' : 'over ') + o.y + ' years annualized ' + o.a1 + ' versus ' + o.a0 + ', max drawdown ' + o.m1 + ' versus ' + o.m0 + ', Sharpe ' + o.s1 + ' versus ' + o.s0 +
        (o.sd <= -0.1 ? '; adjusted for risk it is a bit worse. ' : (o.sd >= 0.1 ? '; adjusted for risk it is better too. ' : '; about the same. '));
      return s + 'By ranking returned ' + (o.weak ? 'only ' : '') + o.a2 + ' a year.';
    },
    longDesc: ['Buy and hold: hold everything with data', 'By direction: bullish on up, bearish on down', 'By ranking: bullish on the strongest 3, bearish on the weakest 3'],
    longEnd: function (name, a) { return name + ' ' + a + ' a year'; },
    longBands: [['2008', 'Financial crisis'], ['2022', 'Rate hikes']],
    longAria: function (y) { return 'Cumulative return of the three approaches over ' + y + ' years'; },
    longNote: function (o) {
      return 'Data from Wind, ' + o.start + ' to ' + o.asOf + ', precomputed and built into the page; not updated daily. ' + o.n0 + ' assets existed at the start of ' + o.y0 + ', the rest joined after listing, and all ' + o.nAll + ' have been present since ' + o.full + '. ' +
        'Trend strength is fixed at the average of the 1, 3, 6 and 12-month windows and does not follow the selector at top right; everything else is as on the previous screen: signal at the close, trade at the close, volatility-weighted, 1x exposure, no costs. The vertical axis is logarithmic.';
    },
    lwTitle: 'Last week’s review', lwEmpty: 'Last week’s calls are less than a week old; check back next week.', recentTitle: 'Recent views',
    trackNote: 'Hit: a bullish call followed by a rise, or a bearish call followed by a fall. Beat the average: subtract the average return of all assets to remove the market-wide move. Both are measured from the close on the day the view was written; a whole-group call uses the average of the assets in that group. “New views (independent calls)”: a view on the same asset or group in the same direction that is repeated over several days counts once, with the observation period starting on the day it was first published; later repeats are “unchanged calls”. “Daily log”: every call on every day counts once, and the earlier daily log is kept in “Recent views”. Calls not yet matured count as neither hit nor miss. “Rule” is the mechanical ranking approach, computed from each day’s calls.',
    updates: ['Checked after US closes and published after validation. Prices and views are dated separately.', 'Global prices and views: Driven. Onshore supplement: Wind.'],
    srcNames: { px: 'Prices', macro: 'Macro', other: 'Other indicators', news: 'News', cal: 'Calendar' },
    srcLine: function (parts) { return 'Data from Driven: ' + parts.join(', ') + '; the specific sources and dates are at the bottom of each screen.'; },
    last: 'Personal research, not investment advice.',
    fail: function (t) { return 'Update failed (US Eastern ' + t + ')'; },

    srcPre: 'Source: ',
    clickHint: 'Click for details',
    newsEyebrow: function (d) { return 'What happened · ' + d; },
    newsHead: 'On the latest trading day, these assets deserve a look.',
    newsNote: 'Written by Driven after each close; only what happened, with data and sources, no judgment; the judgment is in “Driven’s view” further down. “5d” is the return over the 5 trading days up to that day. Click a source for the original, click a card for details; whole-group items jump to the group screen.',
    r5: '5d',
    macHead0: 'Rates, inflation, jobs and market sentiment.',
    macHead: function (list) { return list.map(function (m) { return m.short + ' ' + macVal(m, m.v[m.L]) + ', ' + macPos(m); }).join('; ') + '.'; },
    macSub: function (mv) {
      return mv.length ? 'Over the past month, relative to their usual fluctuation, the biggest moves were ' + mv.map(function (o) { return o.m.short + ' ' + macChg(o.m, o.m.v[o.m.back], o.m.v[o.m.L]); }).join(', ') + '.'
        : 'Over the past month, no series moved beyond its usual fluctuation.';
    },
    macNote: function (src) { return 'Each card: the latest reading, the change versus 1 month ago (monthly and quarterly series versus the previous period), the history of the series, and where today sits within that history as a percentile. Hover to see the last few readings.' + (src ? ' Source: ' + src + '.' : ''); },
    valHead: function (d, hi, lo) {
      var f = function (x) { var r = d.vals[x.a.k]; return x.a.name + ' (' + mVal(d, r.v) + ', ' + pLong(r.p) + ')'; };
      return 'Compared with its own ' + (d.lb || 'history') + ' by ' + d.name + ', the richest is ' + f(hi) + ' and the cheapest is ' + f(lo) + '.';
    },
    valHead0: function (d, hi, lo) { return d.name + ' is highest for ' + hi.a.name + ' (' + mVal(d, d.vals[hi.a.k].v) + ') and lowest for ' + lo.a.name + ' (' + mVal(d, d.vals[lo.a.k].v) + ').'; },
    valSub: function (hot, cold) {
      var nm = function (l) { return l.slice(0, 3).map(function (x) { return x.a.name; }).join(', ') + (l.length > 3 ? ' and ' + (l.length - 3) + ' more' : ''); };
      var s = (hot.length ? 'Richly valued and trending up: ' + nm(hot) : '') + (hot.length && cold.length ? '; ' : '') + (cold.length ? 'Cheaply valued and trending down: ' + nm(cold) : '');
      return s ? s + '.' : 'Nothing is both richly valued and trending up, or both cheaply valued and trending down.';
    },
    valRange: function (lb) { return 'Range over ' + (lb || 'history'); },
    valNow: 'Now', valP: 'Percentile',
    valCorners: ['Cheap, up', 'Rich, up', 'Cheap, down', 'Rich, down'],
    valAxis: '← cheaper    percentile within its own history    richer →',
    valAria: 'Valuation percentile versus trend strength',
    valNote: function (d) {
      return [d.note, 'The percentile compares with the asset’s own ' + (d.lb || 'history') + ', not with other assets; above the 70th percentile counts as rich, below the 30th as cheap', 'Range bar: the thin line runs from low to high, the grey box is the middle half, the tick is the median, the dot is now, and its color is the trend',
        d.src ? 'Source: ' + d.src + (d.asOf ? ', ' + d.asOf : '') : ''].filter(Boolean).join('; ') + '.';
    },
    optTitle: 'Options: implied versus realized volatility', optIv: 'Implied', optRv: 'Realized, past month', optIvS: 'Implied', optDf: 'Gap', optPcr: 'Put/call',
    flowTitle: 'Flows: net creations as a share of assets',
    noneInGroup: 'No data on this measure for this group.',
    optLine: function (O) {
      var hi = maxBy(O, function (o) { return o.df; }), lo = maxBy(O, function (o) { return -o.df; });
      if (hi.df > 0) return 'Options price ' + hi.x.a.name + ' volatility ' + hi.df.toFixed(1) + ' points above its realized level over the past month' + (lo.df < 0 ? ', while ' + lo.x.a.name + ' is priced ' + (-lo.df).toFixed(1) + ' points below' : '') + '.';
      return 'Options generally price volatility below the past month’s realized level; ' + lo.x.a.name + ' is lowest, by ' + (-lo.df).toFixed(1) + ' points.';
    },
    flowLine: function (F, fd) {
      var fh = maxBy(F, function (o) { return o.f; }), fl = maxBy(F, function (o) { return -o.f; });
      return FLOW[fd.id][1] + ': ' + (fh.f > 0 ? 'largest net inflow was ' + fh.x.a.name + ' (' + mVal(fd, fh.f) + ' of assets)' : 'no asset had net inflows') + (fl.f < 0 ? ', largest outflow was ' + fl.x.a.name + ' (' + mVal(fd, fl.f) + ')' : '') + '.';
    },
    optHint: 'The more implied exceeds realized, the pricier the options.',
    flowHint: 'Net creations are computed from the change in ETF shares, divided by the opening size.',
    sentNote: function (iv, fd) {
      var s = [], src = [];
      if (iv) s.push('Implied volatility is backed out of option prices and is the annualized volatility the market prices in for the next month; realized volatility is the annualized volatility over the past 21 trading days; the more implied exceeds realized, the pricier the options');
      if (fd) s.push('Flows are net creations divided by the opening size');
      [iv, fd].forEach(function (d) { var t = d && d.src ? d.src + (d.asOf ? ' ' + d.asOf : '') : ''; if (t && src.indexOf(t) < 0) src.push(t); });
      return s.join('; ') + '.' + (src.length ? ' Definitions are in the checkup table; sources: ' + src.join(', ') + '.' : '');
    },
    colTrend: 'Trend strength', colVol: 'Annualized vol', colDd: 'From 1-year high', colMa: 'vs 200-day avg',
    tblHead: function (lab, b, w, rb, rw) { return lab + ' · The best performer was ' + b.a.name + ' (' + pct(rb, true) + '), and the ' + (rw < 0 ? 'worst' : 'weakest gainer') + ' was ' + w.a.name + ' (' + pct(rw, true) + ').'; },
    tblSub: function (cnt) {
      var parts = SECS.filter(function (s) { return cnt[s]; }).map(function (s) { return Tn(s) + ' ' + cnt[s] + ' items'; });
      return 'The “Price” tab is computed by the page from closing prices' + (parts.length ? '; Driven adds ' + parts.join(', ') + ', with units and data dates under the column headers' : '') + '. Click a header to sort, click an asset for details.';
    },
    tblNotePrice: 'Trend strength uses the window selected at top right; returns use closing prices; annualized volatility is the past year’s daily volatility times √252; “from 1-year high” is how far the price is below the highest close of the past year; “vs 200-day avg” is how far the price is above the average of the past 200 trading days.',
    tblNote: function (ds) {
      var src = [];
      ds.forEach(function (d) { if (d.src && src.indexOf(d.src) < 0) src.push(d.src); });
      return ds.filter(function (d) { return d.note; }).map(function (d) { return d.short + ': ' + d.note; }).concat(src.length ? ['Source: ' + src.join(', ')] : []).join('; ') + '.';
    },
    calHead: function (big) {
      if (!big.length) return 'Nothing especially important in the next two weeks.';
      var s = big.map(function (e) { return mmdd(e.d) + ' ' + e.name; });
      return 'The most important items in the next two weeks are ' + (s.length > 1 ? s.slice(0, -1).join(', ') + ' and ' + s[s.length - 1] : s[0]) + '.';
    },
    calSub: 'All times are Beijing time. After each event are the assets most affected, colored by their current trend; click for details.',
    calPast: 'Just released', calNext: 'Next two weeks', calNoPast: 'No major data released in the past week.', calNoNext: 'No events scheduled for the next two weeks.',
    evAct: 'Actual', evCons: 'Forecast', evPrev: 'Prior',
    calNote: function (src, more) { return (more > 0 ? 'The right side lists only the most important; ' + more + ' more are not shown. ' : '') + 'The left side lists only important releases, with actual, forecast and prior.' + (src ? ' Source: ' + src + '.' : ''); },
    dRet: 'Returns and trend strength', dRow: ['Return', 'Trend strength'], dR2: 'Half-year straightness', dRv: 'Realized volatility', dRvT: 'Annualized volatility over the past 21 trading days', dViews: 'Recent calls',
    dScore: function (s) { return 'After 1 week ' + pct(s.r, true) + ', ' + (s.hit ? 'right' : 'wrong'); },
    dWait: 'Not yet a week old',
    dLegend: 'Price over the past year; dashed line is the 200-day average', dLegendInv: 'Past year (plotted inverted); dashed line is the 200-day average',
    dChartAria: 'Price over the past year',
    dNote: 'Price, returns and trend strength are computed by the page from closing prices; other data come from Driven, with sources and dates at the bottom of each screen.'
  };
  var TXT = LANG === 'en' ? TXT_EN : TXT_ZH;

  /* ---------- 小工具 ---------- */
  function esc(s) { s = String(s); if (LANG === 'en' && Object.prototype.hasOwnProperty.call(DL, s)) s = DL[s]; return s.replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function pct(x, signed, digits) {
    if (x == null || isNaN(x)) return '—';
    var dg = digits == null ? 1 : digits, s = Math.abs(x * 100).toFixed(dg);
    if (+s === 0) return (0).toFixed(dg) + '%';
    return (x < 0 ? MINUS : (signed ? '+' : '')) + s + '%';
  }
  function fS(v) {
    if (v == null || isNaN(v)) return '—';
    var s = Math.abs(v).toFixed(2);
    return +s === 0 ? '0.00' : (v < 0 ? MINUS : '+') + s;
  }
  function fSd(v, d) {
    if (v == null || isNaN(v)) return '—';
    var t = Math.abs(v).toFixed(d);
    return +t === 0 ? (0).toFixed(d) : (v < 0 ? MINUS : '+') + t;
  }
  function scoreTxt(a, b) {   /* 平时两位小数；前后状态不同、两位小数却一样时，一位一位加，直到能区分；加到 6 位还一样就如实说明 */
    for (var d = 2; d <= 6; d++) { var x = fSd(a, d), y = fSd(b, d); if (x !== y) return x + ' → ' + y; }
    return fSd(a, 2) + ' → ' + fSd(b, 2) + ' · ' + TXT.scoreSame(fSd(a, 2));
  }
  function fT(t) { return t === 0 ? '0' : (t < 0 ? MINUS + Math.abs(t) : String(t)); }
  function tone(x) { return x > 0 ? 'pos' : (x < 0 ? 'neg' : ''); }
  function days(a, b) { return (Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5; }
  function svgEl(tag, attrs) { var e = document.createElementNS(NS, tag); for (var k in attrs) e.setAttribute(k, attrs[k]); return e; }
  function txt(tag, attrs, s) { var e = svgEl(tag, attrs); e.textContent = s; return e; }
  function textW(s, px) { var w = 0; for (var i = 0; i < s.length; i++) w += s.charCodeAt(i) > 255 ? px : px * 0.6; return w; }
  function lvl(s) { return s == null ? 'na' : (s >= LV_S ? 'su' : (s >= LV_U ? 'u' : (s > -LV_U ? 'f' : (s > -LV_S ? 'd' : 'sd')))); }
  function dir3(s) { return s == null ? null : (s >= LV_U ? 1 : (s <= -LV_U ? -1 : 0)); }
  function avg(list) { var v = list.filter(function (x) { return x.s != null; }); return v.length ? v.reduce(function (t, x) { return t + x.s; }, 0) / v.length : null; }
  function maxBy(list, f) { return list.reduce(function (m, x) { return f(x) > f(m) ? x : m; }); }
  /* 色带：五档的颜色正好落在各档中间，档与档之间连续过渡 */
  var STOPS = [[-2.4, [42, 79, 143]], [-1.6, [63, 111, 181]], [-0.875, [159, 184, 224]], [0, [236, 238, 242]], [0.875, [255, 210, 63]], [1.6, [236, 122, 8]], [2.4, [196, 90, 0]]];
  function heatColor(v) {
    if (v == null || isNaN(v)) return null;
    var a = STOPS[0], b = STOPS[STOPS.length - 1], i;
    if (v <= a[0]) return 'rgb(' + a[1].join(',') + ')';
    if (v >= b[0]) return 'rgb(' + b[1].join(',') + ')';
    for (i = 1; i < STOPS.length; i++) if (v <= STOPS[i][0]) { a = STOPS[i - 1]; b = STOPS[i]; break; }
    var t = (v - a[0]) / (b[0] - a[0]);
    return 'rgb(' + [0, 1, 2].map(function (j) { return Math.round(a[1][j] + (b[1][j] - a[1][j]) * t); }).join(',') + ')';
  }
  var DOT = { sd: '#3f6fb5', d: '#9fb8e0', f: '#c6cbd3', u: '#ffd23f', su: '#ec7a08', na: '#ffffff' };

  /* ---------- 每类资产：波动和各窗口的趋势度（和窗口选择无关，只算一次） ---------- */
  /* 期：这个资产实际有新收盘价的交易日。休市时脚本沿用前一个收盘价，价格和前一个完全相同就不算新一期；
     缺口：两期之间这个资产出现过空值，或者美股交易日历里缺了日子（相邻日期隔了 4 天以上），那就不跨过去判断连续 */
  var DGAP = D.map(function (d, i) { return i > 0 && days(D[i - 1], d) > 4; });
  function trendHistory(a, c0) {
    var c = a.inv ? c0.map(function (v) { return (v != null && v > 0) ? 1 / v : null; }) : c0;
    var lp = new Array(N), rr = new Array(N), sd = new Array(N), last = null, i;
    for (i = 0; i < N; i++) { var v = c[i]; if (v != null && v > 0) last = Math.log(v); lp[i] = last; }
    rr[0] = null;
    for (i = 1; i < N; i++) rr[i] = (lp[i] != null && lp[i - 1] != null) ? lp[i] - lp[i - 1] : null;
    var s1 = 0, s2 = 0, cnt = 0;
    for (i = 0; i < N; i++) {
      sd[i] = null;
      if (rr[i] != null) { s1 += rr[i]; s2 += rr[i] * rr[i]; cnt++; }
      var j = i - VOLN;
      if (j >= 1 && rr[j] != null) { s1 -= rr[j]; s2 -= rr[j] * rr[j]; cnt--; }
      if (i >= VOLN && cnt >= VOLN * (a.cnBond ? 1 : 0.8)) { var m = s1 / cnt; sd[i] = Math.sqrt(Math.max((s2 - cnt * m * m) / (cnt - 1), 1e-12)); }
    }
    var z = {};
    WINS.forEach(function (w) {
      var arr = new Array(N);
      for (var t = 0; t < N; t++) arr[t] = (t >= START && lp[t] != null && lp[t - w.n] != null && sd[t]) ? (lp[t] - lp[t - w.n]) / (sd[t] * Math.sqrt(w.n)) : null;
      z[w.key] = arr;
    });
    var L = N - 1, r = {};
    WINS.forEach(function (w) { var p0 = c[L - w.n], p1 = c[L]; r[w.key] = (p0 != null && p1 != null && p0 > 0) ? p1 / p0 - 1 : null; });
    var hi = null;
    for (i = Math.max(0, L - 251); i <= L; i++) if (c[i] != null && (hi == null || c[i] > hi)) hi = c[i];
    /* 半年直线度：近 126 个交易日的对数价格对时间做回归的 R² */
    var x0 = L - 125, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, k = 0;
    for (i = Math.max(0, x0); i <= L; i++) { if (lp[i] == null) continue; var xx = i - x0, yy = lp[i]; sx += xx; sy += yy; sxx += xx * xx; syy += yy * yy; sxy += xx * yy; k++; }
    var cxx = sxx - sx * sx / k, cyy = syy - sy * sy / k, cxy = sxy - sx * sy / k;
    var spark = [];
    for (i = Math.max(0, L - 251); i <= L; i++) spark.push(c[i]);
    var tail = [20, 15, 10, 5, 0].map(function (b) { var t = L - b, px = z[QX.key][t], py = z[QY.key][t]; return (px == null || py == null) ? null : [px, py]; });
    /* A股、港股指数有自己的休市日，脚本在那几天沿用前一个收盘价，所以价格和前一天完全相同才算沿用；美股上市的资产每个美股交易日都是新一期 */
    var CARRY = a.cnBond || a.supplement || /^\^|\.(SS|SZ|HK)$/.test(a.k);
    var upd = new Array(N), brk = new Array(N), upos = new Array(N), ul = [], lastU = -1, gapSince = false;
    for (i = 0; i < N; i++) {
      upd[i] = false; brk[i] = false; upos[i] = -1;
      if (c[i] == null && lastU >= 0) gapSince = true;
      if (DGAP[i]) gapSince = true;
      if (c[i] != null && (a.cnBond ? cnData.fresh[a.cnBond][i]==='1' : !CARRY || i === 0 || c[i - 1] == null || c[i] !== c[i - 1])) { upd[i] = true; brk[i] = lastU >= 0 && gapSince; upos[i] = ul.length; ul.push(i); lastU = i; gapSince = false; }
    }
    return {
      a: a, z: z, c: c, lp: lp, sd: sd, upd: upd, brk: brk, ul: ul, upos: upos,
      st: { r: r, dd: (hi && c[L] != null) ? c[L] / hi - 1 : null, r2: (k > 60 && cxx > 0 && cyy > 0) ? (cxy * cxy) / (cxx * cyy) : null, spark: spark },
      q: tail[4] ? { x: tail[4][0], y: tail[4][1], tail: tail } : null
    };
  }
  var A = S.assets.map(a=>trendHistory(a, CL[a.k] || []));

  var MONTHS = (function () {
    var out = [];
    for (var i = START; i < N; i++) if (i === N - 1 || D[i].slice(0, 7) !== D[i + 1].slice(0, 7)) out.push(i);
    return out;
  })();

  /* ---------- 观点记录和打分（和窗口选择无关） ---------- */
  var KIDX = {};
  A.forEach(function (x, i) { KIDX[x.a.k] = i; });
  function hasOwn(o, k) { return o != null && Object.prototype.hasOwnProperty.call(o, k); }   /* 拿快照里的代码查表一律用它，constructor 这类名字不会被当成资产或组 */
  var VIEWS = (S.views || []).filter(function (v) { return v && v.date && v.text; }).map(function (v) {
    return { date: v.date, by: v.by === 'me' ? 'me' : 'driven', text: String(v.text), calls: v.calls || [] };
  }).sort(function (a, b) { return a.date < b.date ? -1 : (a.date > b.date ? 1 : 0); });
  if (!VIEWS.length && S.opinion && S.opinion.text && S.opinion.date) VIEWS = [{ date: S.opinion.date, by: S.opinion.by === 'driven' ? 'driven' : 'me', text: String(S.opinion.text), calls: [] }];
  var REVIEWS = (S.reviews || []).filter(function (r) { return r && r.date && r.text; });
  var HZ = [5, 21];
  var GMEM = {};   /* 组 -> 组里各类资产的下标 */
  A.forEach(function (x, i) { (GMEM[x.a.g] = GMEM[x.a.g] || []).push(i); if(x.a.baseGroup) (GMEM[x.a.baseGroup] ||= []).push(i); });
  function validCalls(v) {
    return (v.calls || []).filter(function (c) {
      return c && (c.d === 1 || c.d === -1) && (c.k != null ? hasOwn(KIDX, c.k) : (c.g != null && hasOwn(GMEM, c.g)));
    });
  }
  function callName(c) { return c.k != null ? A[KIDX[c.k]].a.name : gName(c.g) + Tn('整组'); }
  function callKey(c) { return c.k != null ? c.k : 'g:' + c.g; }
  function retOf(xi, i0, i1) { var x = A[xi], p0 = x.c[i0], p1 = x.c[i1]; return (p0 == null || p1 == null || !(p0 > 0)) ? null : p1 / p0 - 1; }
  function dateIdx(d) { var lo = 0, hi = N - 1, ans = -1; while (lo <= hi) { var m = (lo + hi) >> 1; if (D[m] <= d) { ans = m; lo = m + 1; } else hi = m - 1; } return ans; }
  function avgAll(i0, i1) {   /* 全部资产的平均涨跌，用来去掉大盘一起涨跌的影响 */
    var t = 0, m = 0;
    for (var xi = 0; xi < A.length; xi++) { var r = retOf(xi, i0, i1); if (r != null) { t += r; m++; } }
    return m ? t / m : null;
  }
  function grpRet(g, i0, i1) {   /* 一整组的平均涨跌 */
    var rs = (GMEM[g] || []).map(function (xi) { return retOf(xi, i0, i1); }).filter(function (v) { return v != null; });
    return rs.length ? rs.reduce(function (t, v) { return t + v; }, 0) / rs.length : null;
  }
  function scoreCall(i0, c) {
    return HZ.map(function (h) {
      var i1 = i0 + h, r = null;
      if (i1 > N - 1) return null;
      r = c.k != null ? retOf(KIDX[c.k], i0, i1) : grpRet(c.g, i0, i1);
      var base = avgAll(i0, i1);
      if (r == null || base == null) return null;
      return { r: r, dr: c.d * r, hit: c.d * r > 0, rel: c.d * (r - base) > 0 };
    });
  }
  var TRACK = (function () {
    var rows = [];
    /* 维持原判：同一个人写的上一条观点里，同一个资产（或整组）、同一方向已经有了，这条就只是维持原判 */
    var lastBy = {}, keySets = VIEWS.map(function (v) { var o = {}; validCalls(v).forEach(function (c) { o[callKey(c) + '|' + c.d] = 1; }); return o; });
    VIEWS.forEach(function (v, vi) {
      var pv = lastBy[v.by] == null ? -1 : lastBy[v.by];
      lastBy[v.by] = vi;
      var i0 = dateIdx(v.date);
      if (i0 < 0) return;
      validCalls(v).forEach(function (c) { rows.push({ v: v, i0: i0, c: c, s: scoreCall(i0, c), cont: pv >= 0 && keySets[pv][callKey(c) + '|' + c.d] === 1 }); });
    });
    var mine = rows.filter(function (r) { return r.v.by === 'driven'; });
    var stat = HZ.map(function (h, hi) {
      var m = mine.filter(function (r) { return r.s[hi]; });
      return { n: m.length, hits: m.filter(function (r) { return r.s[hi].hit; }).length, rel: m.filter(function (r) { return r.s[hi].rel; }).length,
        avg: m.length ? m.reduce(function (t, r) { return t + r.s[hi].dr; }, 0) / m.length : null };
    });
    return { rows: rows, mine: mine, stat: stat };
  })();
  var trackMode = 'i';   /* i：新观点（独立判断，默认）；a：逐日记录 */
  function trackSet(mode) {
    var rows = TRACK.mine.filter(function (r) { return mode === 'a' || !r.cont; });
    var stat = HZ.map(function (h, hi) {
      var m = rows.filter(function (r) { return r.s[hi]; });
      return { n: m.length, hits: m.filter(function (r) { return r.s[hi].hit; }).length, rel: m.filter(function (r) { return r.s[hi].rel; }).length };
    });
    var ds = rows.map(function (r) { return r.v.date; }).sort();
    return { rows: rows, stat: stat, n: rows.length, d0: ds[0], d1: ds[ds.length - 1], all: TRACK.mine.length, cont: TRACK.mine.filter(function (r) { return r.cont; }).length };
  }

  /* ---------- Driven 补的数据（快照 v: 4 的 ext）。每一块都可以缺，缺了对应的屏不出现；格式不对的条目直接跳过 ---------- */
  var EXT = (S.ext && typeof S.ext === 'object') ? S.ext : {};
  var SECS = ['估值', '期权', '资金', '盈利', '其他'];
  var WEEK = [Tn('周日'), Tn('周一'), Tn('周二'), Tn('周三'), Tn('周四'), Tn('周五'), Tn('周六')];
  var CHG_LAB = { d: Tn('1 个月'), w: Tn('4 周'), m: Tn('比上月'), q: Tn('比上季') };
  var FLOW = { f5: [Tn('1 周'), Tn('过去一周')], f21: [Tn('1 个月'), Tn('过去一个月')], f63: [Tn('3 个月'), Tn('过去 3 个月')] };
  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function isDate(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s); }
  function str(v) { return v == null ? '' : String(v); }
  function mmdd(d) { return d ? d.slice(5) : ''; }
  function wday(d) { return WEEK[new Date(d + 'T00:00:00Z').getUTCDay()]; }
  function numFmt(v, dec) {
    var s = Math.abs(v).toFixed(dec);
    if (Math.abs(v) >= 10000) s = s.replace(/^\d+/, function (m) { return m.replace(/\B(?=(\d{3})+$)/g, ','); });
    return (v < 0 && +Math.abs(v).toFixed(dec) !== 0 ? MINUS : '') + s;
  }
  function sgnFmt(x, dec) { return (+Math.abs(x).toFixed(dec) === 0 ? '' : (x < 0 ? MINUS : '+')) + numFmt(Math.abs(x), dec); }
  function withUnit(s, unit) { return unit ? s + (unit === '%' || unit === 'bp' ? '' : ' ') + unit : s; }
  function spanLabel(d0, d1) { var y = days(d0, d1) / 365.25; return y >= 0.9 ? Tn('近 ') + Math.round(y) + Tn(' 年') : Tn('近 ') + Math.max(1, Math.round(y * 12)) + Tn(' 个月'); }
  function pShort(p) { return p >= 100 ? Tn('最高') : (p <= 0 ? Tn('最低') : p + '%'); }
  function pLong(p) { return p >= 100 ? Tn('历史最高') : (p <= 0 ? Tn('历史最低') : p + Tn('% 分位')); }

  /* 宏观和市场指标：每条一个序列，d、v 等长，从早到晚 */
  var MACID = {};
  var MAC = (Array.isArray(EXT.macro) ? EXT.macro : []).concat(cnMacro()).map(function (m) {
    if (!m || !m.id || !m.name || !Array.isArray(m.d) || !Array.isArray(m.v)) return null;
    var d = [], v = [], i;
    for (i = 0; i < m.d.length && i < m.v.length; i++) {
      if (!isDate(m.d[i]) || !isNum(m.v[i]) || (d.length && m.d[i] <= d[d.length - 1])) continue;
      d.push(m.d[i]); v.push(m.v[i]);
    }
    if (v.length < 3) return null;
    var L = v.length - 1, freq = ['d', 'w', 'm', 'q'].indexOf(m.freq) >= 0 ? m.freq : 'd', unit = str(m.unit), below = 0, above = 0;
    var cu = ['bp', 'pt', '%', ''].indexOf(m.cu) >= 0 ? m.cu : (unit === '%' ? (freq === 'd' || freq === 'w' ? 'bp' : 'pt') : (v.every(function (x) { return x > 0; }) ? '%' : ''));
    v.forEach(function (x) { if (x < v[L]) below++; else if (x > v[L]) above++; });
    return { id: str(m.id), name: str(m.name), short: str(m.short || m.name), grp: str(m.grp || '其他'), unit: unit, cu: cu, freq: freq, key: !!m.key,
      dec: isNum(m.dec) ? Math.max(0, Math.min(4, Math.round(m.dec))) : 2, src: str(m.src), note: str(m.note), d: d, v: v, L: L,
      back: Math.max(0, L - { d: 21, w: 4, m: 1, q: 1 }[freq]), below: below, above: above, span: spanLabel(d[0], d[L]) };
  }).filter(function (m) { if (!m || hasOwn(MACID, m.id)) return false; MACID[m.id] = m; return true; });
  function macVal(m, v) { return withUnit(numFmt(v, m.dec), m.unit); }
  function macChg(m, a, b) {
    if (m.cu === 'bp') return sgnFmt((b - a) * 100, 0) + 'bp';
    if (m.cu === 'pt') return sgnFmt(b - a, Math.max(1, Math.min(2, m.dec))) + Tn(' 个百分点');
    if (m.cu === '%') return a > 0 ? pct(b / a - 1, true) : '—';
    return withUnit(sgnFmt(b - a, m.dec), m.unit);
  }
  function macPos(m) { return m.span + (!m.above && !m.below ? Tn('没变过') : (!m.above ? Tn('最高') : (!m.below ? Tn('最低') : ' ' + Math.max(1, Math.min(99, Math.round(m.below / m.v.length * 100))) + Tn('% 分位')))); }
  function chgLab(m) { return m.L - m.back === { d: 21, w: 4, m: 1, q: 1 }[m.freq] ? CHG_LAB[m.freq] : Tn('比 ') + macDate(m, m.d[m.back]); }   /* 序列不够长时，写清楚是和哪天比 */
  function macDate(m, d) {
    if (m.freq === 'd' || m.freq === 'w') return mmdd(d);
    var y = d.slice(0, 4), mo = +d.slice(5, 7), pre = y !== S.asOf.slice(0, 4) ? y + ' 年 ' : '';
    if (LANG === 'en') { var py = y !== S.asOf.slice(0, 4) ? ' ' + y : ''; return m.freq === 'q' ? 'Q' + (Math.floor((mo - 1) / 3) + 1) + py : MONEN[mo - 1] + py; }
    return m.freq === 'q' ? pre + '一二三四'.charAt(Math.floor((mo - 1) / 3)) + '季度' : pre + mo + ' 月';
  }

  /* 各资产的指标：defs 说明每项是什么，by 按资产代码放数；p 是现在在自己 lb 那段历史里的分位，h 是那段历史的 [最低, 25%, 中位, 75%, 最高] */
  var MD = (function () {
    var m = EXT.m && typeof EXT.m === 'object' ? EXT.m : {}, by = m.by && typeof m.by === 'object' ? m.by : {}, out = { defs: [], byId: {} };
    (Array.isArray(m.defs) ? m.defs : []).forEach(function (d) {
      if (!d || !d.id || !d.name || hasOwn(out.byId, d.id)) return;
      var vals = {}, n = 0, neg = false;
      S.assets.forEach(function (a) {
        var row = hasOwn(by, a.k) ? by[a.k] : null, r = row && typeof row === 'object' && hasOwn(row, d.id) ? row[d.id] : null;
        if (!r || !isNum(r.v)) return;
        var h = Array.isArray(r.h) && r.h.length === 5 && r.h.every(function (y, i) { return isNum(y) && (!i || y >= r.h[i - 1]); }) && r.h[4] > r.h[0] ? r.h : null;
        vals[a.k] = { v: r.v, p: isNum(r.p) ? Math.max(0, Math.min(100, Math.round(r.p))) : null, h: h, d: isDate(r.d) ? r.d : null };
        if (r.v < 0) neg = true;
        n++;
      });
      if (!n) return;
      var def = { id: str(d.id), name: str(d.name), short: str(d.short || d.name), sec: SECS.indexOf(d.sec) >= 0 ? d.sec : '其他', unit: str(d.unit),
        dec: isNum(d.dec) ? Math.max(0, Math.min(4, Math.round(d.dec))) : 1, inv: !!d.inv, lb: str(d.lb), src: str(d.src), asOf: isDate(d.asOf) ? d.asOf : '',
        note: str(d.note), vals: vals, n: n, signed: neg };
      out.defs.push(def); out.byId[def.id] = def;
    });
    return out;
  })();
  function mNum(d, v) { return (d.signed && v > 0 ? '+' : '') + numFmt(v, d.dec); }
  function mVal(d, v) { return withUnit(mNum(d, v), d.unit); }

  /* 发生了什么：最近一个交易日 Driven 写的几条，每条点名一类资产或一整组，带出处 */
  var NEWS = (function () {
    var n = EXT.news;
    if (!n || !isDate(n.date) || !Array.isArray(n.items)) return null;
    var items = n.items.filter(function (it) { return it && it.text && (it.k != null ? hasOwn(KIDX, it.k) : hasOwn(GMEM, it.g)); }).map(function (it) {
      return { k: it.k != null ? it.k : null, g: it.k != null ? A[KIDX[it.k]].a.g : it.g, isG: it.k == null, text: str(it.text),
        src: (Array.isArray(it.src) ? it.src : []).filter(function (s) { return s && (s.pub || s.t); }).slice(0, 3).map(function (s) {
          return { t: str(s.t), pub: str(s.pub || s.t), d: isDate(s.d) ? s.d : '', u: /^https?:\/\//.test(str(s.u)) ? str(s.u) : '' };
        }) };
    });
    var i1 = dateIdx(n.date);   /* 新闻那天在价格序列里的位置；过期 3 个交易日以上就不显示，免得旧文字配今天的涨跌 */
    return items.length && i1 >= 5 && N - 1 - i1 <= 3 ? { date: n.date, i1: i1, head: str(n.head), items: items } : null;
  })();

  /* 日历：北京时间；ks 是最相关的资产，gs 是最相关的整组 */
  function evKey(e) { return e.d + ' ' + (e.t || '23:59'); }
  var CAL = (function () {
    var c = EXT.cal;
    if (!c || !Array.isArray(c.items)) return null;
    var items = c.items.filter(function (e) { return e && isDate(e.d) && e.name; }).map(function (e) {
      return { d: e.d, t: /^([01]\d|2[0-3]):[0-5]\d$/.test(str(e.t)) ? e.t : '', name: str(e.name), en: str(e.en), cty:str(e.cty), reg: str(e.reg), imp: e.imp === 3 || e.imp === 2 ? e.imp : 1,
        ks: (Array.isArray(e.ks) ? e.ks : []).filter(function (k) { return hasOwn(KIDX, k); }), gs: (Array.isArray(e.gs) ? e.gs : []).filter(function (g) { return hasOwn(GMEM, g); }),
        prev: str(e.prev), cons: str(e.cons), act: str(e.act) };
    }).sort(function (a, b) { return evKey(a) < evKey(b) ? -1 : (evKey(a) > evKey(b) ? 1 : b.imp - a.imp); });
    return items.length ? { src: str(c.src), items: items } : null;
  })();
  function calSplit() {   /* 已经过去的（7 天内）和接下来的（14 天内），按看板更新的北京时间分 */
    if (!CAL) return null;
    if(DESK){
      var stamp=dkNowBJ(),day=stamp.slice(0,10);
      return {past:CAL.items.filter(function(e){return (e.d+' '+(e.t||'99:99'))<=stamp&&days(e.d,day)<=7}).reverse(),
              next:CAL.items.filter(function(e){return (e.d+' '+(e.t||'99:99'))>stamp&&days(day,e.d)<=14})};
    }
    var now = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(str(S.asOfBJ)) ? S.asOfBJ.slice(0, 16) : S.asOf + ' 23:59', today = now.slice(0, 10);
    return {
      past: CAL.items.filter(function (e) { return evKey(e) <= now && days(e.d, today) <= 7; }).reverse(),
      next: CAL.items.filter(function (e) { return evKey(e) > now && days(today, e.d) <= 14; })
    };
  }
  function extSrcParts() {   /* 页脚"数据来自 Driven"后面列的几类，只列这一版快照里真有的 */
    var p = [];
    if (MAC.length) p.push(TXT.srcNames.macro);
    SECS.forEach(function (s) { if (MD.defs.some(function (d) { return d.sec === s; })) p.push(s === '其他' ? TXT.srcNames.other : Tn(s)); });
    if (NEWS) p.push(TXT.srcNames.news);
    if (CAL) p.push(TXT.srcNames.cal);
    return p;
  }

  /* ---------- 规则回测：三种做法的累计曲线，加上排名规则每天的判断对错 ---------- */
  var NB = 3;
  // These switches filter only their respective charts. The dashboard and
  // track record always retain the current full-universe denominator.
  function scoped(rows,scope) {
    return scope==='all'?rows:rows.filter(x=>Boolean(x.a.cnBond)===(scope==='cn'));
  }
  let climateScope='all', ruleScope='all';
  function scopeControl(id,select) {
    if(!cnReady)return;
    const el=$(id),t=deskText;
    el.hidden=false;
    const options=[['all',t('全球 · 含 A债','Global + CNY')],['cn',t('仅 A债','CNY only')],['base',t('全球 · 不含 A债','Ex CNY bonds')]];
    btnRow(id,options,'all');
    el.onclick=e=>{
      const btn=e.target.closest('[data-o]');
      if(!btn)return;
      for(const b of el.children)b.setAttribute('aria-pressed',String(btn===b));
      select(btn.dataset.o);
    };
  }
  function showClimate(){
    const rows=scoped(cur.R,climateScope), m=rows===cur.R?cur.M:market(rows);
    renderDist(rows,m); renderClim(rows,m);
  }
  function showRules(){
    cur.RB=ruleBacktest(ruleKeys);
    cur.chartRB=ruleScope==='all'?cur.RB:ruleBacktest(ruleKeys,ruleScope);
    renderRule(cur.chartRB);renderTrack();
  }
  function ruleBacktest(keys,scope='all') {
    const R = scoped(A,scope).map(x => ({a:x.a, ser:windowSeries(x,keys)}));
    var calls = HZ.map(function () { return { n: 0, hits: 0, rel: 0 }; }), first = null, t;
    function score(tt) {
      var row = [];
      R.forEach(function (x) { var v = x.ser[tt]; if (v != null) row.push({ xi: KIDX[x.a.k], s: v }); });
      return row.length >= NB * 2 + (scope==='cn'?1:2) ? row : null;
    }
    /* 排名规则每天的判断：一周后、一个月后对了几成，跑赢平均几成 */
    for (t = START; t < N; t++) {
      var row = score(t);
      if (!row) continue;
      if (first == null) first = t;
      row.sort(function (a, b) { return b.s - a.s; });
      var picks = row.slice(0, NB).map(function (y) { return [y.xi, 1]; }).concat(row.slice(-NB).map(function (y) { return [y.xi, -1]; }));
      HZ.forEach(function (h, hi) {
        if (t + h > N - 1) return;
        const returns=row.map(y=>retOf(y.xi,t,t+h)).filter(Number.isFinite);
        const base=returns.length?returns.reduce((a,b)=>a+b,0)/returns.length:null;
        picks.forEach(function (p) {
          var r = retOf(p[0], t, t + h);
          if (r == null || base == null) return;
          calls[hi].n++; if (p[1] * r > 0) calls[hi].hits++; if (p[1] * (r - base) > 0) calls[hi].rel++;
        });
      });
    }
    /* 三条曲线：一直拿着 / 按方向 / 按排名，一倍仓位，按波动配，不重叠换仓 */
    function curves(hold) {
      var out = [0, 1, 2].map(function () { return { pts: [], cum: 1, peak: 1, mdd: 0 }; }), net = 0, np_ = 0;
      if (first == null) return null;
      out.forEach(function (o) { o.pts.push([first, 0]); });
      for (var tt = first; tt + hold <= N - 1; tt += hold) {
        var row2 = score(tt);
        if (!row2) continue;
        row2.sort(function (a, b) { return b.s - a.s; });
        var books = [
          row2.map(function (y) { return [y.xi, 1]; }),
          row2.filter(function (y) { return y.s >= LV_U; }).map(function (y) { return [y.xi, 1]; }).concat(row2.filter(function (y) { return y.s <= -LV_U; }).map(function (y) { return [y.xi, -1]; })),
          row2.slice(0, NB).map(function (y) { return [y.xi, 1]; }).concat(row2.slice(-NB).map(function (y) { return [y.xi, -1]; }))
        ];
        books.forEach(function (bk, bi) {
          var o = out[bi], pnl = 0, inv = 0, w = [], ok = true;
          bk.forEach(function (p) { var sg = A[p[0]].sd[tt]; if (!sg) { ok = false; return; } w.push(1 / sg); inv += 1 / sg; });
          if (ok && bk.length) {
            bk.forEach(function (p, j) { var r = retOf(p[0], tt, tt + hold); if (r != null) pnl += p[1] * w[j] / inv * r; });
            if (bi === 1) { net += bk.reduce(function (a, p, j) { return a + p[1] * w[j] / inv; }, 0); np_++; }
          } else if (bi === 1) np_++;
          o.cum *= 1 + pnl; o.peak = Math.max(o.peak, o.cum); o.mdd = Math.min(o.mdd, o.cum / o.peak - 1);
          o.pts.push([tt + hold, o.cum - 1]);
        });
      }
      return { lines: out, net: np_ ? net / np_ : 0 };
    }
    return { size:R.length, scope, calls: calls, first: first, years: first == null ? 0 : Math.max(1, Math.round((N - first) / 252)), cv: { 5: curves(5), 21: curves(21) } };
  }

  /* ---------- 选窗口 ---------- */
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
      showRules();
    });
  }


  /* ---------- 状态持续了几期（按选中的窗口算；只数实际更新的期）---------- */
  function lastUpd(X) { return X.ul.length ? X.ul[X.ul.length - 1] : -1; }
  function runsBack(x, keyF, e, maxRuns) {
    var X = x.x, ser = x.ser, runs = [], cur = null, j = e >= 0 ? X.upos[e] : -1;
    while (j >= 0) {
      var i = X.ul[j];
      if (i < observationStart()) { if (cur) cur.open = 'start'; break; }
      if (ser[i] == null) { if (cur) { cur.open = 'gap'; cur.gapPrev = i; } break; }
      var key = keyF(ser[i]);
      if (cur && cur.key !== key) { if (runs.length >= maxRuns) break; cur = null; }
      if (!cur) { cur = { key: key, n: 0, start: i, open: null }; runs.push(cur); }
      cur.n++; cur.start = i;
      if (X.brk[i]) { cur.open = 'gap'; cur.gapPrev = j > 0 ? X.ul[j - 1] : i; break; }
      if (j === 0) { cur.open = 'start'; break; }
      j--;
    }
    return runs;
  }
  function openWhy(r) {
    return r.open === 'gap' ? TXT.durGap(D[r.gapPrev], D[r.start]) : (r.open === 'start' ? TXT.durStart(D[r.start]) : '');
  }
  function durTxt(x) {
    var r = x.runs && x.runs[0];
    if (!r) return '';
    return TXT.dir3[r.key] + ' · ' + (r.open ? Tn('至少 ') + r.n + Tn(' 期') : Tn('连续第 ') + r.n + Tn(' 期'));
  }
  function chgHtml(x) {
    var e = lastUpd(x.x), runs = e < 0 ? [] : runsBack(x, dir3, e, 6), li = [];
    if (!runs.length) return '';
    if (e < N - 1) li.push('<li class="gp">' + esc(TXT.durStale(D[e])) + '</li>');
    for (var k = 0; k < runs.length - 1; k++) {
      var nw = runs[k], od = runs[k + 1];
      li.push('<li><b>' + D[nw.start] + '</b> ' + TXT.dir3[od.key] + ' → ' + TXT.dir3[nw.key] + '<small>' + esc(TXT.durOld(od.n, !!od.open)) + '</small></li>');
    }
    var last = runs[runs.length - 1];
    if (runs.length === 1) li.push('<li>' + esc(TXT.durNoChg(last.n, last.open)) + '</li>');
    if (last.open) li.push('<li class="gp">' + esc(openWhy(last)) + '</li>');
    return '<div class="dsec"><h4>' + TXT.durHead + '</h4><ul class="dchg">' + li.join('') + '</ul></div>';
  }

  /* ---------- 按选中的窗口算趋势度 ---------- */
  function compute(universe=A) {
    return universe.map(function (x) {
      var ser = windowSeries(x,sel), i;
      var s = ser[N - 1], dir = dir3(s), dirP = dir3(ser[N - 2]), n = 0;
      i = N - 1;
      while (i >= START && ser[i] != null && dir3(ser[i]) === dir) { n++; i--; }
      /* 各周期方向：每个窗口自己的趋势度按同一套 ±0.5 判定；缺数据的窗口是 null，不当成中性 */
      var wd = WINS.map(function (w) { return dir3(x.z[w.key][N - 1]); });
      var wUp = wd.indexOf(1) >= 0, wDn = wd.indexOf(-1) >= 0, wNull = wd.indexOf(null) >= 0, tag = null;
      if (dir === 0) { if (wUp && wDn) tag = 'div'; else if (!wNull && !wUp && !wDn) tag = 'weak'; }
      var o = { a: x.a, x: x, ser: ser, s: s, sP: ser[N - 2], wd: wd, tag: tag, lv: lvl(s), dir: dir, prevDir: dirP, changed: dir != null && dirP != null && dir !== dirP, streak: n, capped: i < START, s20: ser[N - 21] };
      o.runs = s == null ? [] : runsBack(o, dir3, lastUpd(x), 8);
      return o;
    });
  }
  function sampleNote(M) {
    return winLabel(sel) + deskText(' · 有效观测 ', ' · ') + M.tot +
      deskText(' 期，不展示近三年分位。',' observations. Three-year percentile unavailable.');
  }
  function market(R) {
    var T = new Array(N), U = new Array(N), Dn = new Array(N), F = new Array(N), EU = new Array(N), ED = new Array(N), EF = new Array(N), i;
    for (i = START; i < N; i++) {
      var t = 0, m = 0, u = 0, d = 0, gc = {};
      for (var j = 0; j < R.length; j++) {
        var v = R[j].ser[i]; if (v == null) continue; t += Math.abs(v); m++; if (v >= LV_U) u++; else if (v <= -LV_U) d++;
        var bucket = R[j].a.baseGroup || R[j].a.g, gg = gc[bucket] = gc[bucket] || { n: 0, u: 0, d: 0 }; gg.n++; if (v >= LV_U) gg.u++; else if (v <= -LV_U) gg.d++;
      }
      T[i] = m ? t / m : null; U[i] = u; Dn[i] = d; F[i] = m - u - d;
      /* 按大类等权：先在每个大类里算上、下占比，再对有数据的大类取算术平均 */
      var gk = Object.keys(gc);
      EU[i] = gk.length ? gk.reduce(function (a, g) { return a + gc[g].u / gc[g].n; }, 0) / gk.length : null;
      ED[i] = gk.length ? gk.reduce(function (a, g) { return a + gc[g].d / gc[g].n; }, 0) / gk.length : null;
      EF[i] = EU[i] == null ? null : 1 - EU[i] - ED[i];
    }
    var now = T[N - 1], below = 0, above = 0, tot = 0, hiI = -1, loI = -1;
    for (i = START; i < N; i++) {
      if (T[i] == null) continue;
      tot++; if (T[i] < now) below++; else if (T[i] > now) above++;
      if (hiI < 0 || T[i] > T[hiI]) hiI = i;
      if (loI < 0 || T[i] < T[loI]) loI = i;
    }
    // Anchored windows grow each day, so do not compare them to a rolling percentile.
    const comparable = !isCustom() || (custom.base == null && tot === N - START);
    return { comparable:comparable, T: T, U: U, D: Dn, F: F, EU: EU, ED: ED, EF: EF, now: now, p: (comparable && tot && now != null) ? Math.max(1, Math.min(99, Math.round(below / tot * 100))) : null, below: below, above: above, tot: tot, hiI: hiI, loI: loI, years: Math.max(1, Math.round((N - START) / 252)) };
  }

  /* ---------- 判断句 ---------- */
  function verdict(list, g) {
    var v = list.filter(function (x) { return x.s != null; }), n = v.length;
    if (!n) return '';
    if (g === '外汇') { var usd = v.filter(function (x) { return x.a.k === 'UUP'; })[0]; if (usd) return Tn('美元') + TXT.word[usd.lv]; }
    var u = v.filter(function (x) { return x.dir === 1; }).length, d = v.filter(function (x) { return x.dir === -1; }).length, m = avg(v);
    if (u >= 0.6 * n) return Tn('向上为主 ') + u + '/' + n;
    if (d >= 0.6 * n) return Tn('向下为主 ') + d + '/' + n;
    if (n - u - d >= 0.6 * n) return Tn('多数没有方向');
    if (m >= 0.25) return Tn('偏强');
    if (m <= -0.25) return Tn('偏弱');
    return Tn('分化');
  }
  function readings(R) {
    var K = {}, out = [], said = {};
    R.forEach(function (x) { K[x.a.k] = x; });
    var v = R.filter(function (x) { return x.s != null; });
    if (!v.length) return out;
    var hi = maxBy(v, function (x) { return x.s; }), lo = maxBy(v, function (x) { return -x.s; });
    out.push(Tn('趋势度最高的是') + hi.a.name + Tn('，') + TXT.word[hi.lv] + Tn('；最低的是') + lo.a.name + Tn('，') + TXT.word[lo.lv] + Tn('。'));
    said[hi.a.k] = said[lo.a.k] = 1;
    var pick = function (ks) { return ks.map(function (k) { return K[k]; }).filter(function (x) { return x && x.s != null; }); };
    var dw = function (m) { return m >= LV_U ? Tn('向上') : (m <= -LV_U ? Tn('向下') : Tn('没有方向')); };
    var aa = avg(pick(['000016.SS', '000300.SS', '000905.SS', '000852.SS', '399006.SZ', '000688.SS'])), ha = avg(pick(['^HSI', '^HSCE', '^HSTECH']));
    if (aa != null && ha != null && (Math.abs(aa) >= LV_U || Math.abs(ha) >= LV_U)) out.push(dw(aa) === dw(ha) ? Tn('A股、港股整体') + dw(aa) + Tn('。') : Tn('A股整体') + dw(aa) + Tn('，港股整体') + dw(ha) + Tn('。'));
    var eq = avg(R.filter(function (x) { return x.a.g === '股票'; })), bd = avg(R.filter(function (x) { return x.a.g === '债券' || x.a.g==='A债'; }));
    if (eq != null && bd != null) {
      if (eq >= 0.4 && bd <= -0.4) out.push(Tn('股强债弱。'));
      else if (eq <= -0.4 && bd >= 0.4) out.push(Tn('股弱债强。'));
      else if (eq >= 0.4 && bd >= 0.4) out.push(Tn('股票、债券一起向上。'));
      else if (eq <= -0.4 && bd <= -0.4) out.push(Tn('股票、债券一起向下。'));
    }
    var usd = K.UUP;
    if (usd && !said.UUP && usd.dir) out.push(Tn('美元') + TXT.word[usd.lv] + Tn('。'));
    var cnh = K.USDCNH;
    if (cnh && !said.USDCNH && cnh.dir) out.push(Tn('人民币对美元') + (cnh.dir > 0 ? Tn('走强') : Tn('走弱')) + Tn('。'));
    var aL = avg(pick(['000016.SS', '000300.SS'])), aS = avg(pick(['000852.SS', '399006.SZ', '000688.SS']));
    if (aL != null && aS != null) {
      if (aS - aL >= 0.75) out.push(Tn('A股里小盘和成长强于大盘。'));
      else if (aL - aS >= 0.75) out.push(Tn('A股里大盘强于小盘和成长。'));
    }
    var defs = pick(['XLP', 'XLV', 'XLU']), cycs = pick(['XLK', 'XLY', 'XLC', 'XLF', 'XLI', 'XLB', 'XLE']), da = avg(defs), ca = avg(cycs);
    if (da != null && ca != null && Math.abs(da - ca) >= 0.5) {
      var defUp = da > ca, strong = defUp ? defs : cycs, weak = defUp ? cycs : defs;
      var ups = strong.filter(function (x) { return x.dir === 1; }).sort(function (a, b) { return b.s - a.s; }).slice(0, 3).map(function (x) { return x.a.name; });
      var downs = weak.filter(function (x) { return x.dir === -1; }).sort(function (a, b) { return a.s - b.s; }).slice(0, 3).map(function (x) { return x.a.name; });
      var detail = [ups.length ? ups.join(Tn('、')) + Tn('向上') : '', downs.length ? downs.join(Tn('、')) + Tn('向下') : ''].filter(Boolean).join(Tn('，'));
      out.push(Tn('美股里') + (defUp ? Tn('防守行业强于进攻行业') : Tn('进攻行业强于防守行业')) + (detail ? Tn('：') + detail : '') + Tn('。'));
    }
    var gd = K.GLD, sv = K.SLV;
    if (gd && sv && gd.dir != null && gd.dir !== 0 && gd.dir === sv.dir) out.push(Tn('黄金、白银都在') + (gd.dir > 0 ? Tn('走强') : Tn('走弱')) + Tn('。'));
    var spy = K.SPY, iwm = K.IWM;
    if (spy && iwm && spy.s != null && iwm.s != null) {
      if (iwm.s - spy.s >= 0.75) out.push(Tn('美国小盘强于大盘。'));
      else if (spy.s - iwm.s >= 0.75) out.push(Tn('美国大盘强于小盘。'));
    }
    var ra = avg(pick(['VGK', 'EWJ', 'EEM']));
    if (spy && spy.s != null && ra != null) {
      if (spy.s - ra >= 0.75) out.push(Tn('美股强于欧洲、日本和新兴市场。'));
      else if (ra - spy.s >= 0.75) out.push(Tn('欧洲、日本和新兴市场强于美股。'));
    }
    return out.slice(0, 3);
  }

  /* ---------- 首屏 ---------- */
  function renderHero(R, M) {
    var v = R.filter(function (x) { return x.s != null; }), n = v.length;
    var U = v.filter(function (x) { return x.dir === 1; }).length, Dn = v.filter(function (x) { return x.dir === -1; }).length, F = n - U - Dn;
    if (!DESK) $('h1').textContent = TXT.h1(U, Dn, F, n);
    $('lead').textContent = TXT.lead(n, U, Dn, F, M);
    $('reads').innerHTML = readings(R).map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('');
    $('asof').textContent = TXT.asof(winLabel(sel), S.asOf, S.asOfBJ) + ' · ' + VERSION;
    $('states').innerHTML = GROUPS.map(function (g) {
      var list = R.filter(function (x) { return x.a.g === g[0]; });
      if (!list.length) return '';
      var c = { su: 0, u: 0, f: 0, d: 0, sd: 0, na: 0 };
      list.forEach(function (x) { c[x.lv]++; });
      var bar = ['su', 'u', 'f', 'd', 'sd'].map(function (l) { return c[l] ? '<i class="lv-' + l + '" style="flex:' + c[l] + '"></i>' : ''; }).join('');
      return '<div class="gc" data-grp="' + g[0] + '" tabindex="0"><div class="gn">' + esc(g[1]) + '<span>' + list.length + Tn(' 类</span></div>') +
        '<div class="gv">' + esc(vShort(list, g[0])) + '</div><div class="gb">' + bar + '</div></div>';
    }).join('');
    $('scaleHero').innerHTML = TXT.scale.map(function (s) { return '<span><i class="lv-' + s[0] + '"></i>' + s[1] + '</span>'; }).join('');
    renderToday(R);
  }

  /* ---------- 首屏右边：今日变化。比较最近两个可比交易日（同一套窗口、同一套五档规则）---------- */
  function changeEvents(R) {
    var out = [], comp = 0, EPS = 0.1, stale = 0, gap = 0, other = 0, L = N - 1;
    R.forEach(function (x) {
      var X = x.x;
      if (x.s == null) { other++; return; }
      if (!X.upd[L]) { stale++; return; }
      var j = X.upos[L], p = j > 0 ? X.ul[j - 1] : -1;
      if (p < START || x.ser[p] == null) { other++; return; }
      if (X.brk[L]) { gap++; return; }
      comp++;
      var sP = x.ser[p], lP = lvl(sP), lN = x.lv, dP = dir3(sP), dN = x.dir, dv = Math.abs(x.s - sP), kind, how, H = TXT.how;
      if (lP === lN) return;
      if (dP * dN === -1) { kind = 0; how = dN > 0 ? H.rU : H.rD; }
      else if (dP !== dN) { kind = 1; how = dN === 0 ? (dP > 0 ? H.fadeU : H.fadeD) : (dN > 0 ? H.newU : H.newD); }
      else { if (dv < EPS) return; kind = 2; how = dN > 0 ? (lN === 'su' ? H.strU : H.wkU) : (lN === 'sd' ? H.strD : H.wkD); }
      var old = runsBack(x, kind === 2 ? lvl : dir3, p, 1)[0];
      out.push({ x: x, kind: kind, how: how, from: kind === 2 ? TXT.stName[lP] : TXT.dir3[dP], to: kind === 2 ? TXT.stName[lN] : TXT.dir3[dN], sP: sP, old: old, pd: p !== N - 2 ? D[p] : null,
        edge: kind < 2 && dv < EPS, dv: dv });
    });
    out.sort(function (a, b) { return (+a.edge - +b.edge) || (a.kind - b.kind) || (b.dv - a.dv); });
    return { list: out, comp: comp, stale: stale, gap: gap, other: other };
  }
  function evLine(e) {
    var x = e.x;
    return '<li class="tv k' + e.kind + (e.edge ? ' edge' : '') + '"><div class="t1"><span class="tn" data-k="' + esc(x.a.k) + '" role="button" tabindex="0">' + esc(x.a.name) + '</span>' +
      Tn('<span class="ts">｜') + e.from + ' → ' + e.to + '</span></div>' +
      '<div class="t2">' + esc(e.how) + (e.edge ? esc(TXT.todayEdge) : '') + '<small>' + esc(gName(x.a.g)) + ' · ' + scoreTxt(e.sP, x.s) + (e.pd ? Tn(' · 对比 ') + e.pd : '') + '</small></div>' +
      (e.old ? '<div class="t3" title="' + esc(openWhy(e.old)) + '">' + esc(TXT.durOldFull(e.from, e.old.n, !!e.old.open)) + '</div>' : '') + '</li>';
  }
  function renderToday(R) {
    var box = $('today');
    if (!box) return;
    var ev = changeEvents(R), head = '<div class="tp-h"><h3>' + TXT.todayT + '</h3><span class="tp-d">';
    if (DESK) dk.events = ev;
    if (N < 2 || !ev.comp) { box.innerHTML = head + '</span></div><p class="tp-e">' + TXT.todayNoComp + '</p>'; return; }
    head += esc(TXT.todayCmp(D[N - 2], D[N - 1], days(D[N - 2], D[N - 1]))) + '</span></div>';
    var body, n = ev.list.length;
    if (!n) body = '<p class="tp-e">' + TXT.todayNone + '</p>';
    else {
      var take=DESK?(LANG==='en'?3:(window.innerWidth<1340?4:5)):3, top=ev.list.slice(0,take),rest=ev.list.slice(take);
      var cnt = [0, 0, 0], edge = 0;
      ev.list.forEach(function (e) { cnt[e.kind]++; if (e.edge) edge++; });
      body = '<ul class="tl">' + top.map(evLine).join('') + '</ul>' +
        (rest.length ? '<details class="tmore"><summary>' + esc(TXT.todayMore(rest.length)) + '</summary><ul class="tl">' + rest.map(evLine).join('') + '</ul></details>' : '') +
        '<p class="tp-s">' + esc(TXT.todaySum(n, cnt[0], cnt[1], cnt[2], edge)) + '</p>';
    }
    body += '<p class="tp-n">' + esc(TXT.todayCnt(ev.comp, winLabel(sel))) + (ev.comp < R.length ? esc(TXT.todayMiss(ev.stale, ev.gap, ev.other)) : '') + '</p>';
    box.innerHTML = head + body + '<p class="tp-n">' + esc(TXT.todayNote) + '</p>';
  }
  function renderFail() {
    if (!S.updateFailed) return;
    var f = document.createElement('span');
    f.style.cssText = 'color:#d92d20;letter-spacing:0;margin-left:14px';
    f.textContent = TXT.fail(S.updateFailed);
    $('eyebrow').appendChild(f);
  }

  /* ---------- 01、02 分组 ---------- */
  function vShort(list, g) { return verdict(list, g).replace(/\s*\d+\/\d+$/, ''); }
  function groupsHead(R, gs) {
    return gs.map(function (g) {
      var list = R.filter(function (x) { return x.a.g === g; });
      if (!list.length) return '';
      return g === '外汇' ? vShort(list, g) : gName(g) + vShort(list, g);
    }).filter(Boolean).join(Tn('，')) + Tn('。');
  }
  /* 周期分歧：1 周及 1、3、6、12 个月各自的方向，每个窗口用自己的趋势度按 ±0.5 判定；缺数据的窗口写“暂无” */
  function cyHead() {
    return '<div class="brh cyc" aria-hidden="true"><span></span><span></span><span class="r">' + TXT.cyHeadT + '</span><span class="cy">' +
      WINS.map(function (w) { return '<b class="' + (sel.includes(w.key) ? 'selected-win' : '') + '" title="' + esc(w.label) + '">' + esc(wTiny(w)) + '</b>'; }).join('') + '</span></div>';
  }
  function cyCells(x) {
    return WINS.map(function (w, i) {
      var d = x.wd[i], z = x.x.z[w.key][N - 1];
      if (d == null) return '<b class="cw na" title="' + esc(w.label + Tn('：数据不够')) + '">' + TXT.cyNa + '</b>';
      return '<b class="cw ' + (sel.includes(w.key) ? 'selected-win ' : '') + (d > 0 ? 'up' : (d < 0 ? 'dn' : 'ft')) + (Math.abs(z) >= LV_S ? ' st' : '') + '" title="' + esc(w.label + Tn('：') + TXT.dir3[d] + ' ' + fS(z)) + '">' + (d > 0 ? '↑' : (d < 0 ? '↓' : '—')) + '</b>';
    }).join('');
  }
  function durCell(x) {
    var t = durTxt(x), r = x.runs && x.runs[0];
    return t ? '<span class="du"' + (r && r.open ? ' title="' + esc(openWhy(r)) + '"' : '') + '>' + esc(t) + '</span>' : '';
  }
  function cycText(x) {
    return WINS.map(function (w, i) { var d = x.wd[i]; return w.label + ' ' + (d == null ? TXT.cyNa : (d > 0 ? '↑' : (d < 0 ? '↓' : '—'))); }).join(' · ');
  }
  function colsHtml(R, defs, maxAbs) {
    var has = function (g) { return R.some(function (x) { return x.a.g === g; }); }, k = 0;
    return defs.map(function (gs) { return gs.filter(has); }).filter(function (gs) { return gs.length; }).map(function (gs) {
      return '<div class="col">' + gs.map(function (g, gi) {
        var list = R.filter(function (x) { return x.a.g === g; }).sort(function (a, b) { return (b.s == null ? -99 : b.s) - (a.s == null ? -99 : a.s); });
        return '<h3' + (gi ? ' class="sub"' : '') + '><span>' + esc(gName(g)) + '</span><em>' + esc(verdict(list, g)) + '</em></h3>' + cyHead() + list.map(function (x) {
          var w = x.s == null ? 0 : Math.min(50, Math.abs(x.s) / maxAbs * 50);
          var tg = x.tag ? '<i class="tg tg-' + x.tag + '" title="' + esc(x.tag === 'div' ? TXT.tagDivT : TXT.tagWeakT) + '">' + (x.tag === 'div' ? TXT.tagDiv : TXT.tagWeak) + '</i>' : '';
          return '<div class="br cyc' + (x.changed ? ' turn' : '') + (tg ? ' hastag' : '') + '" data-k="' + esc(x.a.k) + '"><span class="nm"><span class="n1">' + esc(x.a.name) + '</span>' + durCell(x) + tg + '</span>' +
            '<span class="tr"><i class="fl ' + (x.s != null && x.s < 0 ? 'n' : 'p') + ' lv-' + x.lv + '" style="width:' + w.toFixed(2) + '%;--d:' + (0.025 * k++).toFixed(3) + 's"></i></span>' +
            '<span class="v">' + fS(x.s) + '</span><span class="cy">' + cyCells(x) + '</span></div>';
        }).join('');
      }).join('') + '</div>';
    }).join('');
  }
  function renderGroups(R) {
    var maxAbs = 2;
    R.forEach(function (x) { if (x.s != null) maxAbs = Math.max(maxAbs, Math.abs(x.s)); });
    var known = COLS1.concat(COLS2).reduce(function (a, c) { return a.concat(c); }, []);
    var extra = GROUPS.filter(function (g) { return known.indexOf(g[0]) < 0; }).map(function (g) { return [g[0]]; });
    $('g1Head').textContent = groupsHead(R, ['股票', ...chinaGroups]);
    const rows=R.concat(cur.supplement);
    const scale=Math.max(maxAbs,...cur.supplement.map(x=>Math.abs(x.s)));
    $('cols').innerHTML = colsHtml(rows,[COLS1[0],COLS1[1].concat(cnExtraGroups)],scale);
    $('g2Head').textContent = groupsHead(R, ['行业', '债券', 'A债', '商品', '外汇']);
    $('cols2').innerHTML = colsHtml(R, COLS2.concat(extra), scale);
    $('groupsNote').textContent = TXT.groupsNote;
    $('cyNote').textContent = TXT.cyLegend + ' ' + TXT.durNote;
  }

  /* ---------- 02 象限 ---------- */
  var qGroup = 'all';
  function renderFilters() {
    var opts = [['all', TXT.all]].concat(GROUPS.filter(function (g) { return S.assets.some(function (a) { return a.g === g[0]; }); }));
    $('qFilters').innerHTML = opts.map(function (o) { return '<button class="fbtn" type="button" data-g="' + o[0] + '" aria-pressed="' + (qGroup === o[0]) + '">' + esc(o[1]) + '</button>'; }).join('');
    $('qFilters').querySelectorAll('.fbtn').forEach(function (b) {
      b.addEventListener('click', function () {
        qGroup = b.getAttribute('data-g');
        $('qFilters').querySelectorAll('.fbtn').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
        renderQuad(cur.R); renderQuadList(cur.R);
      });
    });
  }
  function quadSub(R) {
    var P = R.filter(function (x) { return x.x.q; });
    if (P.length < 2) return '';
    var lx = QX.label, ly = QY.label, out = [];
    var a = maxBy(P, function (x) { return x.x.q.x; }), b = maxBy(P, function (x) { return -x.x.q.x; });
    var ya = a.x.q.y, yb = b.x.q.y;
    if (a.x.q.x >= LV_U) out.push(ya >= LV_U ? a.a.name + Tn('长短期都在向上，过去 ') + lx + Tn('涨势最明确。') : (ya <= -LV_U ? a.a.name + Tn('长期向下，过去 ') + lx + Tn('反弹最明确。') : a.a.name + Tn('过去 ','o0') + lx + Tn('涨势最明确，但 ') + ly + Tn('还没走出方向。')));
    if (b.x.q.x <= -LV_U) out.push(yb <= -LV_U ? b.a.name + Tn('长短期都在向下，过去 ') + lx + Tn('跌势最明确。') : (yb >= LV_U ? b.a.name + Tn('长期向上，但过去 ') + lx + Tn('掉头最明显。') : b.a.name + Tn('过去 ','o1') + lx + Tn('跌势最明确，') + ly + Tn('看还没有方向。')));
    var c = maxBy(P, function (x) { return x.x.q.y; }), d = maxBy(P, function (x) { return -x.x.q.y; });
    out.push(Tn('只看 ') + ly + Tn('，趋势度最高的是') + c.a.name + Tn('，最低的是') + d.a.name + Tn('。'));
    return out.join('');
  }
  function placeLabels(g, pts, bx, obstPts) {   /* 标签按 pts 的顺序放，放不下就不放，避免互相压住；obstPts 是要避开的点，默认就是 pts */
    var placed = [], obst = (obstPts || pts).map(function (p) { return [p.x - 7, p.y - 7, p.x + 7, p.y + 7]; });
    var clash = function (b) { return placed.concat(obst).some(function (o) { return b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]; }); };
    pts.forEach(function (p) {
      var w = textW(p.name, 12), cx = p.x, cy = p.y;
      var opts = [[cx + 10, cy + 4, 'start', [cx + 9, cy - 8, cx + 11 + w, cy + 6]], [cx - 10, cy + 4, 'end', [cx - 11 - w, cy - 8, cx - 9, cy + 6]],
        [cx, cy - 12, 'middle', [cx - w / 2 - 1, cy - 24, cx + w / 2 + 1, cy - 9]], [cx, cy + 20, 'middle', [cx - w / 2 - 1, cy + 8, cx + w / 2 + 1, cy + 23]]];
      for (var i = 0; i < opts.length; i++) {
        var o = opts[i], b = o[3];
        if (b[0] < bx[0] || b[2] > bx[2] || b[1] < bx[1] || b[3] > bx[3] || clash(b)) continue;
        g.appendChild(txt('text', { x: o[0].toFixed(1), y: o[1].toFixed(1), 'text-anchor': o[2], 'class': 'qlab', 'data-k': p.k }, p.name));
        placed.push(b);
        break;
      }
    });
  }
  function renderQuad(R) {
    $('quadSub').textContent=quadSub(qGroup==='all'?R:R.filter(x=>x.a.g===qGroup));
    var box = $('quad');
    box.innerHTML = '';
    var W = Math.max(360, box.clientWidth), H = Math.round(Math.max(300, Math.min(540, window.innerHeight - 364)));
    var M = { l: 36, r: 10, t: 10, b: 26 }, iw = W - M.l - M.r, ih = H - M.t - M.b;
    var P = R.filter(function (x) { return x.x.q; });
    var lim = 2;
    P.filter(x=>qGroup==='all'||x.a.g===qGroup).forEach(x=>{
      for(const [a,b] of x.x.q.tail.filter(Boolean))lim=Math.max(lim,Math.abs(a),Math.abs(b));
    });
    lim = Math.ceil((lim + Math.max(.35,lim*54/(ih-54))) * 2) / 2;
    var X = function (v) { return M.l + (v + lim) / (2 * lim) * iw; }, Y = function (v) { return M.t + (lim - v) / (2 * lim) * ih; };
    var svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, height: H, role: 'img', 'aria-label': Tn('趋势象限') });
    var qd = svgEl('defs', {}), qc = svgEl('clipPath', { id: 'quadClip' });
    qc.appendChild(svgEl('rect', { x: M.l, y: M.t, width: iw, height: ih })); qd.appendChild(qc); svg.appendChild(qd);
    svg.appendChild(svgEl('rect', { x: X(0), y: M.t, width: X(lim) - X(0), height: Y(0) - M.t, fill: 'rgba(255,210,63,.13)' }));
    svg.appendChild(svgEl('rect', { x: M.l, y: Y(0), width: X(0) - M.l, height: M.t + ih - Y(0), fill: 'rgba(63,111,181,.07)' }));
    for (var t = -Math.floor(lim); t <= Math.floor(lim); t++) {
      if (t === 0) continue;
      svg.appendChild(svgEl('line', { x1: X(t), x2: X(t), y1: M.t, y2: M.t + ih, 'class': 'grid' }));
      svg.appendChild(svgEl('line', { x1: M.l, x2: M.l + iw, y1: Y(t), y2: Y(t), 'class': 'grid' }));
      svg.appendChild(txt('text', { x: X(t), y: M.t + ih + 17, 'text-anchor': 'middle' }, fT(t)));
      svg.appendChild(txt('text', { x: M.l - 8, y: Y(t) + 4, 'text-anchor': 'end' }, fT(t)));
    }
    svg.appendChild(svgEl('line', { x1: X(0), x2: X(0), y1: M.t, y2: M.t + ih, 'class': 'axis' }));
    svg.appendChild(svgEl('line', { x1: M.l, x2: M.l + iw, y1: Y(0), y2: Y(0), 'class': 'axis' }));
    svg.appendChild(svgEl('rect', { x: X(-LV_U), y: Y(LV_U), width: X(LV_U) - X(-LV_U), height: Y(-LV_U) - Y(LV_U), fill: 'none', stroke: '#a9aeb7', 'stroke-dasharray': '3 3' }));
    var cn = TXT.quadCorners;
    [[M.l + iw - 10, M.t + 20, 'end', 0], [M.l + 10, M.t + 20, 'start', 1], [M.l + 10, M.t + ih - 12, 'start', 2], [M.l + iw - 10, M.t + ih - 12, 'end', 3]].forEach(function (c) {
      svg.appendChild(txt('text', { x: c[0], y: c[1], 'text-anchor': c[2], 'class': 'qcorner' }, cn[c[3]]));
    });
    svg.appendChild(txt('text', { x: M.l + iw - 4, y: Y(0) - 7, 'text-anchor': 'end' }, QX.label + ' →'));
    svg.appendChild(txt('text', { x: X(0) + 7, y: M.t + 12, 'text-anchor': 'start' }, '↑ ' + QY.label));
    var gT = svgEl('g', { 'clip-path': 'url(#quadClip)' }), gD = svgEl('g', {'clip-path':'url(#quadClip)'}), gL = svgEl('g', {});
    var on = function (x) { return qGroup === 'all' || x.a.g === qGroup; };
    var order = P.slice().sort(function (p1, p2) { return Math.hypot(p1.x.q.x, p1.x.q.y) - Math.hypot(p2.x.q.x, p2.x.q.y); });
    order.forEach(function (x, i) {
      var pts = x.x.q.tail.filter(Boolean), tl = svgEl('g', { 'class': 'tail' + (qGroup !== 'all' && on(x) ? ' on' : ''), 'data-tail': x.a.k });
      tl.appendChild(svgEl('polyline', { points: pts.map(function (p) { return X(p[0]).toFixed(1) + ',' + Y(p[1]).toFixed(1); }).join(' ') }));
      pts.slice(0, -1).forEach(function (p) { tl.appendChild(svgEl('circle', { cx: X(p[0]).toFixed(1), cy: Y(p[1]).toFixed(1), r: 2.2 })); });
      gT.appendChild(tl);
      gD.appendChild(svgEl('circle', { cx: X(x.x.q.x).toFixed(1), cy: Y(x.x.q.y).toFixed(1), r: 6.5, fill: DOT[x.lv], 'class': 'qdot' + (on(x) ? '' : ' dim'), 'data-k': x.a.k, style: '--d:' + (0.3 + i * 0.018).toFixed(3) + 's' }));
    });
    /* 标签：从离中心最远的点开始放，放不下就不放，避免互相压住 */
    var shown = P.filter(on).map(function (x) { return { x: X(x.x.q.x), y: Y(x.x.q.y), name: x.a.name, k: x.a.k, d: Math.hypot(x.x.q.x, x.x.q.y) }; });
    var cand = shown.slice().sort(function (p1, p2) { return p2.d - p1.d; });
    if (qGroup === 'all') cand = cand.slice(0, 10);
    placeLabels(gL, cand, [M.l, M.t + 24, M.l + iw, M.t + ih - 24], shown);
    svg.appendChild(gT); svg.appendChild(gD); svg.appendChild(gL);
    box.appendChild(svg);
  }
  function renderQuadList(R) {
    var Q = [[], [], [], [], []], desc = TXT.quadDesc(QX.label, QY.label);
    R.forEach(function (x) {
      if (!x.x.q || !(qGroup === 'all' || x.a.g === qGroup)) return;
      var q = x.x.q;
      Q[Math.abs(q.x) < LV_U && Math.abs(q.y) < LV_U ? 4 : (q.y >= 0 ? (q.x >= 0 ? 0 : 1) : (q.x < 0 ? 2 : 3))].push(x);
    });
    $('quadList').innerHTML = Q.map(function (list, i) {
      list.sort(function (p1, p2) { return Math.hypot(p2.x.q.x, p2.x.q.y) - Math.hypot(p1.x.q.x, p1.x.q.y); });
      return '<div class="q"><h4>' + TXT.quadCorners[i] + '<em>' + list.length + '</em><small>' + desc[i] + '</small></h4><p>' +
        (list.length ? list.slice(0, qGroup==='all'?4:list.length).map(function (x) { return '<span class="nw" data-k="' + esc(x.a.k) + '">' + esc(x.a.name) + '</span>'; }).join(Tn('、')) + (qGroup==='all' && list.length > 4 ? Tn(' 等') : '') : '—') + '</p></div>';
    }).join('');
    $('quadNote').textContent = TXT.quadNote(QX.label, QY.label);
  }

  /* ---------- 03 热力图 ---------- */
  var heatClips = [], heatArmed = false;
  function heatSub(R) {
    var out = [], v = R.filter(function (x) { return x.s != null && x.dir !== 0; });
    if (v.length) {
      var vr = v.filter(function (x) { return x.runs && x.runs.length; });
      if (vr.length) { var lg = maxBy(vr, function (x) { return x.runs[0].n; }); out.push(Tn('现在持续最久的是') + lg.a.name + Tn('：') + durTxt(lg).replace(' · ', Tn('，')) + Tn('。')); }
    }
    var w = R.filter(function (x) { return x.s != null && x.s20 != null; });
    if (w.length) {
      var mv = maxBy(w, function (x) { return Math.abs(x.s - x.s20); }), a = lvl(mv.s20), b = lvl(mv.s);
      out.push(Tn('过去 4 周变化最大的是') + mv.a.name + (a === b
        ? Tn('，趋势度从 ') + fS(mv.s20) + (mv.s > mv.s20 ? Tn(' 升到 ') : Tn(' 降到 ')) + fS(mv.s) + Tn('，还在') + TXT.word[b] + Tn('。')
        : Tn('，从') + TXT.word[a] + Tn('变成') + TXT.word[b] + Tn('，趋势度从 ') + fS(mv.s20) + Tn(' 到 ') + fS(mv.s) + Tn('。')));
    }
    return out.join('');
  }
  var heatGroup = null;
  function renderHeatTabs() {
    var avail = GROUPS.filter(function (g) { return S.assets.some(function (a) { return a.g === g[0]; }); });
    if (!avail.length) return;
    if (!heatGroup) heatGroup = avail[0][0];
    $('heatTabs').innerHTML = avail.map(function (g) { return '<button class="fbtn" type="button" data-h="' + g[0] + '" aria-pressed="' + (g[0] === heatGroup) + '">' + esc(g[1]) + '</button>'; }).join('');
    $('heatTabs').querySelectorAll('.fbtn').forEach(function (b) {
      b.addEventListener('click', function () {
        heatGroup = b.getAttribute('data-h');
        $('heatTabs').querySelectorAll('.fbtn').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
        renderHeat(cur.R);
      });
    });
  }
  /* 热力图：一次看一组，每月一格 */
  function renderHeat(R) {
    var box = $('heat');
    box.innerHTML = '';
    var list = R.filter(function (x) { return x.a.g === heatGroup; });
    if (!list.length) return;
    $('heatSub').textContent=heatSub(list);
    var cols = MONTHS.length, top = 24, labW = 104, pad = 3;
    var W = Math.max(520, box.clientWidth), cw = (W - labW - 44) / cols;
    var rowH = Math.round(Math.max(20, Math.min(34, cw, (window.innerHeight - 430) / list.length)));
    var H = top + list.length * rowH + 2;
    var svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, height: H, role: 'img', 'aria-label': gName(heatGroup) + Tn('每月的趋势度') });
    var defs = svgEl('defs', {}), clip = svgEl('clipPath', { id: 'heatClip0' }), cr = svgEl('rect', { x: 0, y: 0, width: heatArmed ? 0 : W, height: H });
    clip.appendChild(cr); defs.appendChild(clip); svg.appendChild(defs); heatClips = [cr];
    var cells = svgEl('g', { 'clip-path': 'url(#heatClip0)' });
    list.forEach(function (x, ri) {
      var y = top + ri * rowH;
      svg.appendChild(txt('text', { x: labW - 14, y: y + rowH / 2 + 4.5, 'text-anchor': 'end', 'class': 'rl', 'data-k': x.a.k }, x.a.name));
      MONTHS.forEach(function (i, j) {
        var c = heatColor(x.ser[i]);
        if (c) cells.appendChild(svgEl('rect', { x: (labW + j * cw + pad / 2).toFixed(1), y: y + pad / 2, width: Math.max(2, cw - pad).toFixed(1), height: rowH - pad, rx: 4, fill: c }));
      });
    });
    svg.appendChild(cells);
    var lastY = '';
    MONTHS.forEach(function (i, j) {
      var yr = D[i].slice(0, 4);
      if (yr === lastY) return;
      var nextJ = j + 1; while (nextJ < cols && D[MONTHS[nextJ]].slice(0, 4) === yr) nextJ++;
      if (nextJ - j >= 2) svg.appendChild(txt('text', { x: (labW + j * cw + 2).toFixed(1), y: 14, 'class': 'yr' }, yr));
      lastY = yr;
    });
    svg.appendChild(txt('text', { x: (labW + cols * cw + 8).toFixed(1), y: top + rowH / 2 + 4.5, 'class': 'now' }, Tn('现在')));
    var hl = svgEl('rect', { 'class': 'hl', x: 0, y: 0, width: 0, height: 0, rx: 5, opacity: 0 });
    svg.appendChild(hl);
    svg.addEventListener('mousemove', function (e) {
      var r = svg.getBoundingClientRect(), mx = (e.clientX - r.left) * (W / r.width), my = (e.clientY - r.top) * (H / r.height);
      var j = Math.floor((mx - labW) / cw), ri = Math.floor((my - top) / rowH);
      if (j < 0 || j >= cols || ri < 0 || ri >= list.length) { hl.setAttribute('opacity', 0); hideTip(); return; }
      var x = list[ri], i = MONTHS[j], v = x.ser[i], lv = lvl(v);
      hl.setAttribute('x', labW + j * cw + 0.5); hl.setAttribute('y', top + ri * rowH + 0.5); hl.setAttribute('width', cw - 1); hl.setAttribute('height', rowH - 1); hl.setAttribute('opacity', 1);
      showTip('<div class="t">' + esc(x.a.name) + '<span class="s lv-' + lv + '">' + TXT.word[lv] + ' ' + fS(v) + '</span></div><div class="m">' + heatDate(i) + '</div>', e);
    });
    svg.addEventListener('mouseleave', function () { hl.setAttribute('opacity', 0); hideTip(); });
    box.appendChild(svg);
    var st = [];
    for (var v = -2.4; v <= 2.4001; v += 0.3) st.push(heatColor(v) + ' ' + ((v + 2.4) / 4.8 * 100).toFixed(1) + '%');
    $('heatGrad').innerHTML = '<span>' + TXT.heatGrad[0] + '</span><span class="bar" style="background:linear-gradient(90deg,' + st.join(',') + ')"></span><span>' + TXT.heatGrad[1] + '</span><span style="margin-left:10px">' + TXT.heatNote + '</span>';
  }
  function sweep(rect) {
    if (!rect) return;
    var W = +rect.ownerSVGElement.getAttribute('viewBox').split(' ')[2], t0 = null, dur = 1500;
    function step(t) {
      if (t0 === null) t0 = t;
      var p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3);
      rect.setAttribute('width', (W * e).toFixed(1));
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  /* ---------- 04 整体趋势度 ---------- */
  /* ---------- 05 方向分布和趋势强度：分开两块；方向分布可按标的、也可按大类等权，只改方向分布 ---------- */
  var distMode = 'n';
  function renderDist(R, M) {
    var el = $('dist');
    if (!el) return;
    const buckets = distMode !== 'g' ? GROUPS :
      GROUPS.flatMap(g=>g[0]==='A股' ? [['中国',gName('中国')]] : chinaGroups.includes(g[0]) ? [] : [g]);
    var rows = buckets.map(function (g) {
      var l = R.filter(function (x) { return inGroup(x.a,g[0]) && x.s != null; });
      if (!l.length) return null;
      var u = l.filter(function (x) { return x.dir === 1; }).length, d = l.filter(function (x) { return x.dir === -1; }).length;
      return { name: g[1], n: l.length, u: u, d: d, f: l.length - u - d };
    }).filter(Boolean);
    var ew = distMode === 'g', tot = rows.reduce(function (a, r) { return a + r.n; }, 0);
    var U = rows.reduce(function (a, r) { return a + r.u; }, 0), Dn = rows.reduce(function (a, r) { return a + r.d; }, 0), F = tot - U - Dn;
    var p = function (x) { return Math.round(x * 100); };
    var sh = ew && rows.length ? [rows.reduce(function (a, r) { return a + r.u / r.n; }, 0) / rows.length, rows.reduce(function (a, r) { return a + r.d / r.n; }, 0) / rows.length] : null;
    var pu = sh ? p(sh[0]) : null, pd = sh ? p(sh[1]) : null, pf = sh ? 100 - pu - pd : null;
    var bar = function (u, f, d) { return '<div class="sb">' + [['u', u], ['f', f], ['d', d]].map(function (z) { return z[1] > 0 ? '<i class="lv-' + z[0] + '" style="flex:' + z[1] + '"></i>' : ''; }).join('') + '</div>'; };
    var big = ew && sh ? [[Tn('向上','o2'), pu + '%'], [Tn('中性','o3'), pf + '%'], [Tn('向下','o4'), pd + '%']] : [[Tn('向上','o5'), U + Tn(' 类')], [Tn('中性','o6'), F + Tn(' 类')], [Tn('向下','o7'), Dn + Tn(' 类')]];
    var btn = function (k, t) { return '<button class="fbtn" type="button" data-dm="' + k + '" aria-pressed="' + (distMode === k) + '">' + t + '</button>'; };
    var grp = rows.map(function (r) {
      var txt2 = ew ? '↑ ' + p(r.u / r.n) + '% · — ' + (100 - p(r.u / r.n) - p(r.d / r.n)) + '% · ↓ ' + p(r.d / r.n) + '%' : '↑ ' + r.u + ' · — ' + r.f + ' · ↓ ' + r.d;
      return '<div class="dr"><span class="dn">' + esc(r.name) + '<small>' + r.n + Tn(' 类</small></span>') + bar(r.u, r.f, r.d) + '<span class="dv">' + txt2 + '</span></div>';
    }).join('');
    el.innerHTML = '<div class="dp"><div class="dh"><h3>' + TXT.distT + '</h3><div class="filters">' + btn('n', TXT.distN) + btn('g', TXT.distG) + '</div></div>' +
      (tot ? bar(ew && sh ? pu : U, ew && sh ? pf : F, ew && sh ? pd : Dn) + '<div class="dbig">' + big.map(function (b) { return '<div><span>' + b[0] + '</span><b>' + b[1] + '</b></div>'; }).join('') + '</div>' +
        '<div class="drs">' + grp + '</div>' : Tn('<p class="tp-e">暂无数据</p>')) +
      '<p class="dnote">' + esc(ew ? TXT.distNoteG(rows.length) : TXT.distNoteN) + '</p></div>' +
      '<div class="dp"><div class="dh"><h3>' + TXT.strT + '</h3></div>' + (M.now == null ? Tn('<p class="tp-e">暂无数据</p>') : '<div class="sbig"><b>' + M.now.toFixed(2) + '</b><span>' + (M.p == null ? '' : Tn('近 ') + M.years + Tn(' 年的 ') + M.p + Tn('% 分位')) + '</span></div>') +
      '<p class="dnote">' + esc(M.comparable ? TXT.strNote : sampleNote(M)) + '</p></div>';
  }
  function setupDist() {
    $('dist').addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('[data-dm]') : null;
      if (!b) return;
      distMode = b.getAttribute('data-dm') === 'g' ? 'g' : 'n';
      showClimate();
    });
  }
  function renderClim(R, M) {
    $('climHead').textContent = TXT.climHead(M);
    var sub = M.now == null ? '' : Tn('现在是 ') + M.now.toFixed(2) + Tn('。近 ') + M.years + Tn(' 年最高是 ') + D[M.hiI] + Tn(' 的 ') + M.T[M.hiI].toFixed(2) + Tn('，最低是 ') + D[M.loI] + Tn(' 的 ') + M.T[M.loI].toFixed(2) + Tn('。数越高，越多资产在走明确的方向；方向分布在下面单独看。');
    $('climSub').textContent = M.comparable ? sub : sampleNote(M);
    var box = $('clim');
    box.innerHTML = '';
    if (M.tot < 2) return;
    var W = Math.max(600, box.clientWidth), avail = Math.max(280, window.innerHeight - 330);
    var h1 = Math.round(Math.max(150, Math.min(270, avail * 0.58))), h2 = Math.round(Math.max(90, Math.min(150, avail * 0.3))), g = 34;
    var firstValid = M.T.findIndex(Number.isFinite);
    var Mg = { l: 40, r: 132, t: 22, b: 22 }, iw = W - Mg.l - Mg.r, H = Mg.t + h1 + g + h2 + Mg.b, n = N - firstValid;
    var X = function (i) { return Mg.l + (i - firstValid) / (n - 1) * iw; };
    var vals = M.T.slice(firstValid).filter(function (v) { return v != null; });
    var lo = Math.max(0, Math.floor(Math.min.apply(null, vals) * 10) / 10 - 0.1), hi = Math.ceil(Math.max.apply(null, vals) * 10) / 10 + 0.05;
    var Y = function (v) { return Mg.t + h1 - (v - lo) / (hi - lo) * h1; };
    var y2 = Mg.t + h1 + g, mid = y2 + h2 / 2, ew = distMode === 'g', cap = ew ? 1 : (R.length || 1), UU = ew ? M.EU : M.U, DD = ew ? M.ED : M.D, pc0 = function (v) { return Math.round((v || 0) * 100) + '%'; };
    var Yb = function (c) { return c / cap * (h2 / 2); };
    var svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, height: H, role: 'img', 'aria-label': Tn('整体趋势度') });
    svg.appendChild(txt('text', { x: Mg.l, y: 12, 'class': 'ttl' }, TXT.climTtl[0]));
    svg.appendChild(txt('text', { x: Mg.l, y: y2 - 10, 'class': 'ttl' }, TXT.climTtl2[ew ? 2 : 1]));
    for (var t = Math.ceil(lo * 5) / 5; t <= hi + 1e-9; t += 0.2) {
      svg.appendChild(svgEl('line', { x1: Mg.l, x2: Mg.l + iw, y1: Y(t), y2: Y(t), 'class': 'grid' }));
      svg.appendChild(txt('text', { x: Mg.l - 8, y: Y(t) + 4, 'text-anchor': 'end' }, t.toFixed(1)));
    }
    var lastYr = '';
    for (var i = firstValid; i < N; i++) {
      var yr = D[i].slice(0, 4);
      if (yr !== lastYr) {
        if (lastYr !== '') { svg.appendChild(svgEl('line', { x1: X(i), x2: X(i), y1: Mg.t, y2: y2 + h2, 'class': 'grid' })); svg.appendChild(txt('text', { x: X(i) + 4, y: H - 4 }, yr)); }
        lastYr = yr;
      }
    }
    var dL = '', dA = '';
    for (i = firstValid; i < N; i++) {
      if (M.T[i] == null) continue;
      var px = X(i).toFixed(1), py = Y(M.T[i]).toFixed(1);
      dL += (dL ? 'L' : 'M') + px + ' ' + py;
      dA += (dA ? 'L' : 'M' + px + ' ' + Y(lo).toFixed(1) + 'L') + px + ' ' + py;
    }
    dA += 'L' + X(N - 1).toFixed(1) + ' ' + Y(lo).toFixed(1) + 'Z';
    svg.appendChild(svgEl('path', { d: dA, fill: 'rgba(18,20,24,.05)' }));
    svg.appendChild(svgEl('path', { d: dL, fill: 'none', stroke: '#121418', 'stroke-width': 2, 'stroke-linejoin': 'round', 'class': 'draw', 'data-draw': '', pathLength: 1, style: 'stroke-dasharray:1;stroke-dashoffset:0' }));
    [[M.hiI, Tn('最高 ') + M.T[M.hiI].toFixed(2), -10], [M.loI, Tn('最低 ') + M.T[M.loI].toFixed(2), 18]].forEach(function (m) {
      if (m[0] < 0) return;
      svg.appendChild(svgEl('circle', { cx: X(m[0]), cy: Y(M.T[m[0]]), r: 4, fill: '#121418' }));
      var anchor = X(m[0]) > Mg.l + iw - 90 ? 'end' : 'middle';
      svg.appendChild(txt('text', { x: X(m[0]), y: Y(M.T[m[0]]) + m[2], 'text-anchor': anchor, 'class': 'lab' }, m[1]));
    });
    if (M.now != null) {
      svg.appendChild(svgEl('circle', { cx: X(N - 1), cy: Y(M.now), r: 5, fill: '#fff', stroke: '#121418', 'stroke-width': 2 }));
      svg.appendChild(txt('text', { x: X(N - 1) + 12, y: Y(M.now) + 4, 'class': 'lab' }, Tn('现在 ') + M.now.toFixed(2)));
    }
    var up = '', dn = '';
    for (i = firstValid; i < N; i++) { var xi = X(i).toFixed(1); up += (up ? 'L' : 'M' + xi + ' ' + mid + 'L') + xi + ' ' + (mid - Yb(UU[i] || 0)).toFixed(1); dn += (dn ? 'L' : 'M' + xi + ' ' + mid + 'L') + xi + ' ' + (mid + Yb(DD[i] || 0)).toFixed(1); }
    up += 'L' + X(N - 1).toFixed(1) + ' ' + mid + 'Z'; dn += 'L' + X(N - 1).toFixed(1) + ' ' + mid + 'Z';
    svg.appendChild(svgEl('path', { d: up, fill: '#ffd23f' }));
    svg.appendChild(svgEl('path', { d: dn, fill: '#9fb8e0' }));
    svg.appendChild(svgEl('line', { x1: Mg.l, x2: Mg.l + iw, y1: mid, y2: mid, 'class': 'axis' }));
    svg.appendChild(txt('text', { x: X(N - 1) + 12, y: mid - Yb(UU[N - 1] || 0) + 4, 'class': 'lab' }, Tn('向上 ') + (ew ? pc0(UU[N - 1]) : M.U[N - 1])));
    svg.appendChild(txt('text', { x: X(N - 1) + 12, y: mid + Yb(DD[N - 1] || 0) + 4, 'class': 'lab' }, Tn('向下 ') + (ew ? pc0(DD[N - 1]) : M.D[N - 1])));
    var cross = svgEl('line', { y1: Mg.t, y2: y2 + h2, 'class': 'cross', opacity: 0 });
    svg.appendChild(cross);
    var hit = svgEl('rect', { x: Mg.l, y: Mg.t, width: iw, height: y2 + h2 - Mg.t, fill: 'transparent' });
    svg.appendChild(hit);
    hit.addEventListener('mousemove', function (e) {
      var r = svg.getBoundingClientRect(), mx = (e.clientX - r.left) * (W / r.width);
      var k = Math.max(firstValid, Math.min(N - 1, Math.round(firstValid + (mx - Mg.l) / iw * (n - 1))));
      cross.setAttribute('x1', X(k)); cross.setAttribute('x2', X(k)); cross.setAttribute('opacity', 1);
      showTip('<div class="t">' + D[k] + Tn('</div><div>整体趋势度 <b class="num">') + (M.T[k] == null ? '—' : M.T[k].toFixed(2)) + '</b></div><div class="m">' + (ew ? Tn('按大类等权：向上 ') + pc0(M.EU[k]) + Tn(' · 中性 ') + pc0(M.EF[k]) + Tn(' · 向下 ') + pc0(M.ED[k]) : Tn('向上 ') + M.U[k] + Tn(' · 没有方向 ') + M.F[k] + Tn(' · 向下 ') + M.D[k]) + '</div>', e);
    });
    hit.addEventListener('mouseleave', function () { cross.setAttribute('opacity', 0); hideTip(); });
    box.appendChild(svg);
  }

  /* ---------- 原话、规则、尾页 ---------- */
  function callChips(calls, marks) {
    return [1, -1].map(function (d) {
      var nm = calls.filter(function (c) { return c.d === d; }).map(function (c) {
        var m = marks ? marks(c) : '';
        return '<span class="cl ' + (d > 0 ? 'up' : 'dn') + (c.k == null ? ' grp' : '') + '">' + esc(callName(c)) + (m ? '<i class="mk">' + m + '</i>' : '') + '</span>';
      });
      return nm.length ? '<span class="cg"><b>' + (d > 0 ? TXT.up : TXT.dn) + '</b>' + nm.join('') + '</span>' : '';
    }).join('');
  }
  function renderOpinion() {
    /* 我自己发的原话，7 天内优先显示；其余时候显示最新一条 */
    var mineRecent = VIEWS.filter(function (x) { return x.by === 'me' && days(x.date, S.asOf) <= 7; });
    var v = mineRecent.length ? mineRecent[mineRecent.length - 1] : VIEWS[VIEWS.length - 1];
    if (!v || days(v.date, S.asOf) > 14) return;
    var me = v.by === 'me';
    $('opEyebrow').textContent = me ? TXT.opMe : TXT.opDriven;
    $('s-op').setAttribute('data-name', me ? TXT.opMe : TXT.opDriven);
    $('opText').textContent = v.text;
    $('opText').classList.toggle('long', v.text.length > 60);
    $('opCalls').innerHTML = callChips(validCalls(v));
    $('opMeta').textContent = v.date + ' · ' + (me ? TXT.opByMe : TXT.opByDriven);
    $('s-op').hidden = false;
  }

  /* ---------- 规则回测 ---------- */
  var ruleHold = 5, LINE = ['#121418', '#eb6834', '#2a78d6'];
  function renderRuleBtns() {   /* 规则回测和拉长到 20 年两屏各有一组按钮，选的是同一个换仓频率 */
    ['ruleBtns', 'longBtns'].forEach(function (id) {
      $(id).innerHTML = TXT.holdBtn.map(function (b) { return '<button class="fbtn" type="button" data-hold="' + b[0] + '" aria-pressed="' + (+b[0] === ruleHold) + '">' + b[1] + '</button>'; }).join('');
    });
    var all = document.querySelectorAll('.fbtn[data-hold]');
    all.forEach(function (b) {
      b.addEventListener('click', function () {
        ruleHold = +b.getAttribute('data-hold');
        all.forEach(function (x) { x.setAttribute('aria-pressed', String(+x.getAttribute('data-hold') === ruleHold)); });
        renderRule(cur.chartRB); renderLong();
      });
    });
  }
  function lineLegend(desc) {
    return desc.map(function (d, i) { return '<span><svg width="22" height="8" aria-hidden="true"><line x1="1" x2="21" y1="4" y2="4" stroke="' + LINE[i] + '" stroke-width="2.5" stroke-linecap="round"/></svg>' + esc(d) + '</span>'; }).join('');
  }
  function renderRule(RB) {
    var C = RB.first == null ? null : RB.cv[ruleHold];
    if (!C || C.lines[0].pts.length < 3) { $('s-rule').hidden = true; return; }
    var L = C.lines, n = RB.size, names = TXT.stratName, best = null;
    [1, 2].forEach(function (i) { if (L[i].cum > L[0].cum && (best == null || L[i].cum > L[best].cum)) best = i; });
    $('ruleHead').textContent = TXT.ruleHead({ y: RB.years, n: n, best: best == null ? null : names[best] });
    $('ruleSub').textContent = TXT.ruleSub({ freq: ruleHold === 5 ? Tn('每周') : Tn('每月'), c0: pct(L[0].cum - 1, true), c1: pct(L[1].cum - 1, true), c2: pct(L[2].cum - 1, true),
      c0raw: L[0].cum, c1raw: L[1].cum, net: Math.round(C.net * 100), netRaw: C.net });
    $('ruleNote').textContent = (cnReady && RB.scope!=='base' ? deskText('A债按人民币计价，30 年国债 ETF 满 252 期收益后纳入。按各期有效标的换仓，休市沿用旧价，未模拟跨市场成交时差。','Local-currency returns; the 30Y CGB ETF enters after 252 returns. Holiday closes are carried forward. Execution lags across markets are not modeled. '):'')+TXT.ruleNote;
    var desc = TXT.stratDesc(n);
    $('ruleLegend').innerHTML = lineLegend(desc);
    var box = $('ruleChart');
    box.innerHTML = '';
    var W = Math.max(520, box.clientWidth), H = Math.round(Math.max(180, Math.min(340, window.innerHeight - 480)));
    var Mg = { l: 48, r: 118, t: 10, b: 22 }, iw = W - Mg.l - Mg.r, ih = H - Mg.t - Mg.b;
    var all = []; L.forEach(function (o) { o.pts.forEach(function (p) { all.push(p[1]); }); });
    var lo = Math.min(0, Math.min.apply(null, all)), hi = Math.max(0, Math.max.apply(null, all)), padv = (hi - lo) * 0.06 || 0.01;
    lo -= padv; hi += padv;
    var t0 = L[0].pts[0][0], t1 = L[0].pts[L[0].pts.length - 1][0];
    var X = function (tt) { return Mg.l + (tt - t0) / Math.max(1, t1 - t0) * iw; }, Y = function (v) { return Mg.t + (hi - v) / (hi - lo) * ih; };
    var svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, height: H, role: 'img', 'aria-label': Tn('三种做法的累计收益') });
    var step = (hi - lo) > 0.6 ? 0.2 : ((hi - lo) > 0.25 ? 0.1 : 0.05);
    for (var g = Math.ceil(lo / step) * step; g <= hi + 1e-9; g += step) {
      var zero = Math.abs(g) < 1e-9;
      svg.appendChild(svgEl('line', { x1: Mg.l, x2: Mg.l + iw, y1: Y(g), y2: Y(g), 'class': zero ? 'axis' : 'grid' }));
      svg.appendChild(txt('text', { x: Mg.l - 8, y: Y(g) + 4, 'text-anchor': 'end' }, zero ? '0' : pct(g, true, 0)));
    }
    var lastYr = '';
    L[0].pts.forEach(function (p) { var yr = D[p[0]].slice(0, 4); if (yr !== lastYr) { if (lastYr !== '') svg.appendChild(txt('text', { x: X(p[0]) + 2, y: H - 4 }, yr)); lastYr = yr; } });
    var ends = [];
    [0, 2, 1].forEach(function (i) {
      var d = '';
      L[i].pts.forEach(function (p, j) { d += (j ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1); });
      svg.appendChild(svgEl('path', { d: d, fill: 'none', stroke: LINE[i], 'stroke-width': i === 0 ? 2.2 : 2, 'stroke-linejoin': 'round', 'class': 'draw', 'data-draw': '', pathLength: 1, style: 'stroke-dasharray:1;stroke-dashoffset:0' }));
      ends.push({ i: i, y: Y(L[i].cum - 1), v: L[i].cum - 1 });
    });
    ends.sort(function (a, b) { return a.y - b.y; });
    for (var k = 1; k < ends.length; k++) if (ends[k].y - ends[k - 1].y < 16) ends[k].y = ends[k - 1].y + 16;
    ends.forEach(function (e) {
      svg.appendChild(svgEl('circle', { cx: X(t1), cy: Y(e.v), r: 3.5, fill: LINE[e.i] }));
      svg.appendChild(txt('text', { x: X(t1) + 10, y: e.y + 4, 'class': 'lab' }, names[e.i] + ' ' + pct(e.v, true)));
    });
    var cross = svgEl('line', { y1: Mg.t, y2: Mg.t + ih, 'class': 'cross', opacity: 0 });
    svg.appendChild(cross);
    var hit = svgEl('rect', { x: Mg.l, y: Mg.t, width: iw, height: ih, fill: 'transparent' });
    svg.appendChild(hit);
    hit.addEventListener('mousemove', function (e) {
      var r = svg.getBoundingClientRect(), mx = (e.clientX - r.left) * (W / r.width), j = 0;
      L[0].pts.forEach(function (p, jj) { if (Math.abs(X(p[0]) - mx) < Math.abs(X(L[0].pts[j][0]) - mx)) j = jj; });
      var tt = L[0].pts[j][0];
      cross.setAttribute('x1', X(tt)); cross.setAttribute('x2', X(tt)); cross.setAttribute('opacity', 1);
      showTip('<div class="t">' + D[tt] + '</div>' + [0, 1, 2].map(function (i) { return '<div><i class="sw" style="background:' + LINE[i] + '"></i>' + names[i] + ' <b class="num">' + pct(L[i].pts[j][1], true) + '</b></div>'; }).join(''), e);
    });
    hit.addEventListener('mouseleave', function () { cross.setAttribute('opacity', 0); hideTip(); });
    box.appendChild(svg);
    $('s-rule').hidden = false;
  }

  /* ---------- 拉长到 20 年：LONGBT 是提前算好的静态数据，不随快照和窗口选择变 ---------- */
  function renderLong() {
    var C = LONGBT && LONGBT.lines ? LONGBT.lines[ruleHold] : null;
    if (!C || !C.d || C.d.length < 30 || !LONGBT.stats || !LONGBT.yearly) { $('s-long').hidden = true; return; }
    $('s-long').hidden = false;   /* 先显示出来，下面才量得到宽度 */
    var KS = ['hold', 'dir', 'rank'], names = TXT.stratName, n = C.d.length;
    var st = LONGBT.stats[ruleHold], yr = LONGBT.yearly[ruleHold];
    var y = Math.round(days(C.d[0], LONGBT.asOf) / 365.25);
    /* 一直拿着每一段 3 年的年化，看最近这 3 年排在哪 */
    var r3 = [], j = 0;
    for (var i = 0; i < n; i++) {
      var cut = (+C.d[i].slice(0, 4) - 3) + C.d[i].slice(4);
      if (cut < C.d[0]) continue;
      while (C.d[j] < cut) j++;
      r3.push(Math.pow(C.hold[i] / C.hold[j], 365.25 / days(C.d[j], C.d[i])) - 1);
    }
    var last = r3[r3.length - 1], sorted = r3.slice().sort(function (a, b) { return a - b; }), med = sorted[Math.floor(sorted.length / 2)];
    var below = r3.filter(function (v) { return v < last; }).length / r3.length;
    $('longEyebrow').textContent = TXT.longEyebrow(y) + deskText(' · 历史基准：原 48 项，不含 A债',' · Original 48-asset baseline, excludes CNY bonds');
    $('longHead').textContent = TXT.longHead({ y: y, r3: pct(last), med: pct(med), above: last > med, top: last >= sorted[sorted.length - 1], tenth: Math.floor(below * 10) });
    var s0 = +st.hold.sharpe.toFixed(2), s1 = +st.dir.sharpe.toFixed(2);
    var h08 = yr.hold['2008'], d08 = yr.dir['2008'], h09 = yr.hold['2009'], d09 = yr.dir['2009'];
    $('longSub').textContent = TXT.longSub({
      y: y, ins: d08 != null && h08 != null && d08 > 0 && h08 < 0, prem: d09 != null && h09 != null && d09 < h09,
      d08: pct(d08, true), h08: pct(h08, true), d09: pct(d09, true), h09: pct(h09, true),
      a0: pct(st.hold.ann), a1: pct(st.dir.ann), a2: pct(st.rank.ann), m0: pct(st.hold.mdd, true), m1: pct(st.dir.mdd, true),
      s0: s0.toFixed(2), s1: s1.toFixed(2), sd: Math.round((s1 - s0) * 100) / 100, weak: st.rank.ann < st.hold.ann - 0.01
    });
    $('longNote').textContent = TXT.longNote({ start: LONGBT.start, asOf: LONGBT.asOf, y0: LONGBT.start.slice(0, 4), n0: LONGBT.n0, full: LONGBT.fullYear, nAll: LONGBT.nAll });
    $('longLegend').innerHTML = lineLegend(TXT.longDesc);
    var box = $('longChart');
    box.innerHTML = '';
    var W = Math.max(520, box.clientWidth), H = Math.round(Math.max(180, Math.min(340, window.innerHeight - 480)));
    var Mg = { l: 48, r: 132, t: 18, b: 22 }, iw = W - Mg.l - Mg.r, ih = H - Mg.t - Mg.b;
    var lo = 1, hi = 1;
    KS.forEach(function (k) { C[k].forEach(function (v) { if (v < lo) lo = v; if (v > hi) hi = v; }); });
    var span = Math.log(hi / lo), L0 = Math.log(lo) - span * 0.04, L1 = Math.log(hi) + span * 0.04;
    var X = function (jj) { return Mg.l + jj / (n - 1) * iw; }, Y = function (v) { return Mg.t + (L1 - Math.log(v)) / (L1 - L0) * ih; };
    var svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, height: H, role: 'img', 'aria-label': TXT.longAria(y) });
    TXT.longBands.forEach(function (b) {   /* 灰底：这一年里的涨跌，从上一年最后一个换仓日算起 */
      var j0 = -1, j1 = -1;
      C.d.forEach(function (d, jj) { if (d.slice(0, 4) === b[0]) { if (j0 < 0) j0 = jj; j1 = jj; } });
      if (j0 < 0) return;
      var x0 = X(Math.max(0, j0 - 1)), x1 = X(j1);
      svg.appendChild(svgEl('rect', { x: x0, y: Mg.t, width: Math.max(2, x1 - x0), height: ih, 'class': 'band' }));
      svg.appendChild(txt('text', { x: x0 + 3, y: Mg.t - 6, 'class': 'bandlab' }, b[1]));
    });
    [0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.25, 1.5, 2, 2.5, 3, 4, 5].forEach(function (g) {
      if (Math.log(g) < L0 || Math.log(g) > L1) return;
      svg.appendChild(svgEl('line', { x1: Mg.l, x2: Mg.l + iw, y1: Y(g), y2: Y(g), 'class': g === 1 ? 'axis' : 'grid' }));
      svg.appendChild(txt('text', { x: Mg.l - 8, y: Y(g) + 4, 'text-anchor': 'end' }, g === 1 ? '0' : pct(g - 1, true, 0)));
    });
    var lastYr = '';
    C.d.forEach(function (d, jj) { var yy = d.slice(0, 4); if (yy !== lastYr) { if (lastYr !== '' && +yy % 2 === 0) svg.appendChild(txt('text', { x: X(jj) + 2, y: H - 4 }, yy)); lastYr = yy; } });
    var ends = [];
    [0, 2, 1].forEach(function (i) {
      var k = KS[i], d = '';
      C[k].forEach(function (v, jj) { d += (jj ? 'L' : 'M') + X(jj).toFixed(1) + ' ' + Y(v).toFixed(1); });
      svg.appendChild(svgEl('path', { d: d, fill: 'none', stroke: LINE[i], 'stroke-width': i === 0 ? 2.2 : 2, 'stroke-linejoin': 'round', 'class': 'draw', 'data-draw': '', pathLength: 1, style: 'stroke-dasharray:1;stroke-dashoffset:0' }));
      ends.push({ i: i, y: Y(C[k][n - 1]), v: C[k][n - 1] });
    });
    ends.sort(function (a, b) { return a.y - b.y; });
    for (var k = 1; k < ends.length; k++) if (ends[k].y - ends[k - 1].y < 16) ends[k].y = ends[k - 1].y + 16;
    ends.forEach(function (e) {
      svg.appendChild(svgEl('circle', { cx: X(n - 1), cy: Y(e.v), r: 3.5, fill: LINE[e.i] }));
      svg.appendChild(txt('text', { x: X(n - 1) + 10, y: e.y + 4, 'class': 'lab' }, TXT.longEnd(names[e.i], pct(st[KS[e.i]].ann))));
    });
    var cross = svgEl('line', { y1: Mg.t, y2: Mg.t + ih, 'class': 'cross', opacity: 0 });
    svg.appendChild(cross);
    var hit = svgEl('rect', { x: Mg.l, y: Mg.t, width: iw, height: ih, fill: 'transparent' });
    svg.appendChild(hit);
    hit.addEventListener('mousemove', function (e) {
      var r = svg.getBoundingClientRect(), mx = (e.clientX - r.left) * (W / r.width);
      var jj = Math.max(0, Math.min(n - 1, Math.round((mx - Mg.l) / iw * (n - 1))));
      cross.setAttribute('x1', X(jj)); cross.setAttribute('x2', X(jj)); cross.setAttribute('opacity', 1);
      showTip('<div class="t">' + C.d[jj] + '</div>' + [0, 1, 2].map(function (i) { return '<div><i class="sw" style="background:' + LINE[i] + '"></i>' + names[i] + ' <b class="num">' + pct(C[KS[i]][jj] - 1, true) + '</b></div>'; }).join(''), e);
    });
    hit.addEventListener('mouseleave', function () { cross.setAttribute('opacity', 0); hideTip(); });
    box.appendChild(svg);
  }

  /* ---------- 观点准不准 ---------- */
  function renderTrack() {
    if (!TRACK.mine.length) return;   /* 还没有带明确判断的观点时，这一屏不出现 */
    var set = trackSet(trackMode), st = set.stat, seen = {};
    VIEWS.forEach(function (v) { seen[v.date] = 1; });
    var nAll = S.assets.length;
    $('trackHead').textContent = st[0].n ? TXT.trkHead(st[0].n, st[0].hits) : TXT.trkWait(set.d0);
    var rb = cur.RB && cur.RB.first != null ? cur.RB.calls : null;
    var pc = function (a, b) { return b ? Math.round(a / b * 100) + '%' : '—'; };
    var rp = function (hi, key) { return rb && rb[hi].n ? TXT.vsRule(pc(rb[hi][key], rb[hi].n)) + ' (' + ruleKeys.map(k => k.toUpperCase()).join('+') + ')' : ''; };
    var pend = function (hi) {
      var rs = set.rows.filter(function (r) { return !r.s[hi]; });
      if (!rs.length) return '';
      var i0 = Math.min.apply(null, rs.map(function (r) { return r.i0; }));
      return rs.length + Tn(' 条等待到期，最早还差 ') + Math.max(1, i0 + HZ[hi] - (N - 1)) + Tn(' 个交易日');
    };
    var rng = set.d0 === set.d1 ? Tn('全部发布于 ') + set.d0 : Tn('发布于 ') + set.d0 + Tn(' 至 ') + set.d1;
    $('trackSub').textContent = rng + Tn('。') + (trackMode === 'i' ? Tn('独立判断 ') + set.n + Tn(' 条；逐日记录共 ') + set.all + Tn(' 条，其中 ') + set.cont + Tn(' 条是维持原判，没有重复计算。') : Tn('逐日记录 ') + set.n + Tn(' 条，同一个判断连续几天写，每天各算一次。'));
    $('trackBtns').innerHTML = [['i', TXT.trkInd], ['a', TXT.trkAll]].map(function (o) { return '<button class="fbtn" type="button" data-tm="' + o[0] + '" aria-pressed="' + (trackMode === o[0]) + '">' + o[1] + '</button>'; }).join('');
    var tiles = [
      [Tn('一周后命中'), st[0].n ? st[0].hits + ' / ' + st[0].n : Tn('尚未到期'), st[0].n ? Tn('到期 ') + st[0].n + Tn(' 条，命中 ') + st[0].hits + Tn(' 条 · 命中率 ') + pc(st[0].hits, st[0].n) + (pend(0) ? ' · ' + pend(0) : '') + rp(0, 'hits') : (pend(0) || Tn('还没有到期的判断'))],
      [Tn('一周后跑赢平均'), st[0].n ? st[0].rel + ' / ' + st[0].n : Tn('尚未到期'), st[0].n ? Tn('跑赢率 ') + pc(st[0].rel, st[0].n) + ' · ' + TXT.relDef(nAll) + rp(0, 'rel') : TXT.relDef(nAll)],
      [Tn('一个月后命中'), st[1].n ? st[1].hits + ' / ' + st[1].n : Tn('尚未到期'), st[1].n ? Tn('到期 ') + st[1].n + Tn(' 条，命中率 ') + pc(st[1].hits, st[1].n) + Tn('，跑赢平均 ') + st[1].rel + Tn(' 条') + rp(1, 'hits') : (pend(1) || Tn('还没有到期的判断'))],
      [Tn('样本'), set.n + Tn(' 条'), (trackMode === 'i' ? Tn('独立判断') : Tn('逐日记录')) + ' · ' + Object.keys(seen).length + Tn(' 天有观点 · ') + rng]
    ];
    $('trackTiles').innerHTML = tiles.map(function (t) { return '<div class="tt"><div class="k">' + t[0] + '</div><div class="v">' + t[1] + '</div><div class="s">' + t[2] + '</div></div>'; }).join('');
    /* 上周回看：5 到 9 个交易日前写的判断，一周的结果已经出来了 */
    var lw = set.rows.filter(function (r) { return r.i0 >= N - 10 && r.i0 <= N - 6 && r.s[0]; }), grp = {}, order = [];
    lw.forEach(function (r) {
      var key = callKey(r.c) + '|' + r.c.d;
      if (!grp[key]) { grp[key] = { c: r.c, n: 0, hits: 0, sum: 0 }; order.push(key); }
      grp[key].n++; grp[key].sum += r.s[0].r; if (r.s[0].hit) grp[key].hits++;   /* 显示资产实际的涨跌，对错另算 */
    });
    var rv = REVIEWS[REVIEWS.length - 1];
    $('trackReview').innerHTML = rv ? '<p class="rv">' + esc(rv.text) + '<small>' + esc(rv.date) + Tn(' · Driven 写的回看</small></p>') : '';
    var small = window.innerHeight < 820;
    $('trackLW').innerHTML = order.length ? order.map(function (key) { return grp[key]; }).sort(function (a, b) { return b.n - a.n || b.hits / b.n - a.hits / a.n; }).slice(0, small ? 4 : 7).map(function (g) {
      var avg = g.sum / g.n;
      return '<div class="lw"><span class="cl ' + (g.c.d > 0 ? 'up' : 'dn') + '">' + (g.c.d > 0 ? TXT.up : TXT.dn) + '</span><span class="nm">' + esc(callName(g.c)) + '</span><span class="ct">' + g.n + Tn(' 次</span>') +
        '<span class="num ' + tone(avg) + '">' + pct(avg, true) + Tn('</span><span class="ok">对 ') + g.hits + '/' + g.n + '</span></div>';
    }).join('') : '<p class="rv">' + TXT.lwEmpty + '</p>';
    /* 最近的观点 */
    $('trackLog').innerHTML = VIEWS.slice(small ? -5 : -8).reverse().map(function (v) {
      var vi = VIEWS.indexOf(v), i0 = dateIdx(v.date);
      var marks = function (c) { var s = i0 >= 0 ? scoreCall(i0, c)[0] : null; return s ? (s.hit ? '✓' : '✗') : '·'; };
      return '<div class="lg" data-v="' + vi + '"><span class="dt">' + esc(v.date.slice(5)) + '</span><span class="who">' + (v.by === 'me' ? Tn('我') : 'Driven') + '</span><span class="cs">' + (callChips(validCalls(v), marks) || Tn('<span class="m">没有明确的看涨看跌</span>')) + '</span></div>';
    }).join('');
    $('trackNote').textContent = TXT.trackNote;
    $('s-track').hidden = false;
  }
  function setupTrack() {
    $('trackBtns').addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('[data-tm]') : null;
      if (!b) return;
      trackMode = b.getAttribute('data-tm') === 'a' ? 'a' : 'i';
      renderTrack();
    });
  }
  function trendFormula() {
    const single = deskText('观察期对数收益除以近 252 个交易日内日对数收益的样本标准差与根号 n 的乘积。',
      'Log return divided by the product of the 252-session sample standard deviation of daily log returns and the square root of n.');
    const blend = deskText('复合趋势度为所选 k 个周期趋势度的算术平均值。', 'The blend is the arithmetic mean of the k selected scores.');
    return `<span class="trend-equations">
      <math display="block" aria-label="${single}">
        <mi>T</mi><mo stretchy="false">(</mo><mi>n</mi><mo stretchy="false">)</mo><mo>=</mo>
        <mfrac>
          <mrow><mi>ln</mi><mo stretchy="false">(</mo><msub><mi>P</mi><mi>t</mi></msub><mo>/</mo><msub><mi>P</mi><mrow><mi>t</mi><mo>−</mo><mi>n</mi></mrow></msub><mo stretchy="false">)</mo></mrow>
          <mrow><msub><mtext>σ</mtext><mn>252</mn></msub><mo>×</mo><msqrt><mi>n</mi></msqrt></mrow>
        </mfrac>
      </math>
      <math display="block" aria-label="${blend}">
        <msub><mi>T</mi><mtext>${deskText('复合','blend')}</mtext></msub><mo>=</mo>
        <mfrac><mn>1</mn><mi>k</mi></mfrac>
        <munderover><mo>∑</mo><mrow><mi>i</mi><mo>=</mo><mn>1</mn></mrow><mi>k</mi></munderover>
        <mi>T</mi><mo stretchy="false">(</mo><msub><mi>n</mi><mi>i</mi></msub><mo stretchy="false">)</mo>
      </math>
    </span>` + deskText(
      '<var>P<sub>t</sub></var> 和 <var>P<sub>t−n</sub></var> 分别为期末、期初收盘价。σ<sub>252</sub> 为日对数收益的样本标准差，取最近 252 个交易日计算。' +
      '<br><var>n</var> 是观察期的交易日数。1 周、1/3/6/12 个月分别对应 5、21、63、126、252 天。单选看 <var>T(n)</var>，复合取所选 <var>k</var> 个周期的等权平均。' +
      '<br>年初至今以上年末收盘价为起点；指定日期取当日收盘价，遇休市顺延至下一交易日。',
      '<var>P<sub>t</sub></var> and <var>P<sub>t−n</sub></var> are the ending and starting closes. σ<sub>252</sub> is the sample standard deviation of daily log returns over the last 252 sessions.' +
      '<br>Single shows <var>T(n)</var>. Blend averages the <var>k</var> selected scores equally. For 1W, 1M, 3M, 6M and 12M, <var>n</var> is 5, 21, 63, 126 and 252 sessions, respectively.' +
      '<br>YTD starts at the previous year’s final close. Since uses the close on the chosen date or the next trading day.'
    );
  }
  function renderRules() {
    const items=TXT.rules(S.assets.length);
    if(cnReady) items.push([deskText('A债','CNY bonds'),deskText('Wind WSD · 8 只境内 ETF 按人民币后复权收盘价计收益。沿主表日期取当日或此前最近值，休市不增加状态期数。满 252 期收益后才计入信号、分布、排名和规则回测；大类等权时与海外债分开。利率卡使用 Wind EDB，利差按同日相减，不作为价格信号。','Wind WSD · Adjusted CNY ETF closes on or before board dates. Holidays do not advance state counts. Signals, distributions, rankings and rule tests require 252 returns. CNY bonds have their own group weight. Yield cards use Wind EDB, not ETF returns.')]);
    $('rules').innerHTML = items.map(function (r, i) {
      return '<div class="rule" data-reveal style="--d:' + (i * 0.05).toFixed(2) + 's"><div class="i">' + (i + 1) + '</div><div><h3>' + r[0] + '</h3><p>' + r[1] + '</p></div></div>';
    }).join('');
  }
  function renderFoot() {
    var parts = extSrcParts();
    var lines = [VERSION + deskText(' · 默认观察 3 个月，可切换单周期、自定义或等权复合。规则回测独立选窗。',' · 3M by default. Switch to another window, custom period or blend. Backtest windows are independent.'), TXT.updates[0], parts.length ? TXT.srcLine([TXT.srcNames.px].concat(parts)) : TXT.updates[1]];
    $('updates').innerHTML = lines.concat(S.updates || []).map(function (u) { return '<p>' + esc(u) + '</p>'; }).join('');
    $('last').textContent = TXT.last;
  }

  /* ---------- 小部件：切换按钮、区间条、分位条 ---------- */
  /* 这几屏的按钮每次刷新都整排重画（哪些组、哪些指标有数据，要看选中的指标和这一版快照），
     所以在容器上挂一个监听、按钮值放在 data-o 里，不像 renderFilters 那样每个按钮各绑一次（重画后就得重绑） */
  function btnHtml(opts, on) {
    return opts.map(function (o) { return '<button class="fbtn" type="button" data-o="' + esc(o[0]) + '" aria-pressed="' + (o[0] === on) + '">' + esc(o[1]) + '</button>'; }).join('');
  }
  function btnRow(id, opts, on) { $(id).innerHTML = btnHtml(opts, on); }
  function onBtn(id, fn) {
    var box = $(id);
    box.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('.fbtn[data-o]') : null;
      if (b && box.contains(b)) fn(b.getAttribute('data-o'));
    });
  }
  function rangeBar(h, v, lv) {
    var lo = Math.min(h[0], v), hi = Math.max(h[4], v), sp = (hi - lo) || 1, F = function (x) { return (x - lo) / sp * 100; };
    return '<span class="rb"><i class="wh" style="left:' + F(h[0]).toFixed(1) + '%;width:' + (F(h[4]) - F(h[0])).toFixed(1) + '%"></i>' +
      '<i class="bx" style="left:' + F(h[1]).toFixed(1) + '%;width:' + (F(h[3]) - F(h[1])).toFixed(1) + '%"></i>' +
      '<i class="md" style="left:' + F(h[2]).toFixed(1) + '%"></i><i class="cv lv-' + lv + '" style="left:' + F(v).toFixed(1) + '%"></i></span>';
  }
  function pTrack(p, lv) { return '<span class="pt"><i class="lv-' + lv + '" style="left:' + p + '%"></i></span>'; }
  function grpLv(g) { return lvl(avg(cur.R.filter(function (x) { return inGroup(x.a,g); }))); }
  function streakTxt(x) { return x.dir == null ? '' : durTxt(x); }
  function vol1y(x) { var s = x.x.sd[N - 1]; return s ? s * Math.sqrt(252) : null; }
  function ma200(x) {
    var c = x.x.c, t = 0, n = 0;
    for (var i = N - 200; i < N; i++) if (i >= 0 && c[i] != null) { t += c[i]; n++; }
    return n >= 150 && c[N - 1] != null ? c[N - 1] / (t / n) - 1 : null;
  }
  function rvOf(x) {   /* 过去 21 个交易日的年化波动，单位是百分数 */
    var c = x.x.c, s1 = 0, s2 = 0, n = 0;
    for (var i = N - 21; i < N; i++) {
      if (i < 1 || !(c[i] > 0) || !(c[i - 1] > 0)) continue;
      var r = Math.log(c[i] / c[i - 1]); s1 += r; s2 += r * r; n++;
    }
    if (n < 15) return null;
    var m = s1 / n;
    return Math.sqrt(Math.max(0, (s2 - n * m * m) / (n - 1)) * 252) * 100;
  }
  function srcHtml(src) {
    if (!src.length) return '';
    return '<div class="ns">' + src.map(function (s) {
      var lab = esc(s.pub + (s.d ? ' · ' + mmdd(s.d) : ''));
      return s.u ? '<a href="' + esc(s.u) + '" target="_blank" rel="noopener noreferrer" title="' + esc(s.t) + '">' + lab + '</a>' : '<span title="' + esc(s.t) + '">' + lab + '</span>';
    }).join('') + '</div>';
  }

  /* ---------- 首屏底下一排关键数据 ---------- */
  function renderKeys() {
    var ks = MAC.filter(function (m) { return m.key; }).slice(0, 6);
    if (ks.length < 3) return;
    $('keys').style.gridTemplateColumns = 'repeat(' + ks.length + ',minmax(0,1fr))';
    $('keys').innerHTML = ks.map(function (m) {
      return '<div class="ky" data-mac="' + esc(m.id) + '"><div class="kn">' + esc(m.short) + '</div><div class="kv">' + esc(macVal(m, m.v[m.L])) + '</div>' +
        '<div class="kc">' + esc(macChg(m, m.v[m.L - 1], m.v[m.L]) + ' · ' + macDate(m, m.d[m.L])) + '</div></div>';
    }).join('');
    $('keys').hidden = false;
  }

  /* ---------- 发生了什么 ---------- */
  function renderNews(R) {
    if (!NEWS) return;
    $('s-news').hidden = false;
    var grid = $('newsGrid'), c4 = grid.clientWidth >= 1080;
    grid.classList.toggle('c4', c4);
    $('newsEyebrow').textContent = TXT.newsEyebrow(NEWS.date);   /* 标的是新闻那天，"5 日"也算到那天 */
    $('newsHead').textContent = NEWS.head || TXT.newsHead;
    $('newsHead').classList.toggle('long', NEWS.head.length > 30);
    grid.innerHTML = NEWS.items.slice(0, DESK ? NEWS.items.length : (c4 ? 8 : 6)).map(function (it) {
      var lv, nm, r5, open, who, i1 = NEWS.i1;
      if (it.isG) { lv = grpLv(it.g); nm = gName(it.g) + Tn('整组'); r5 = grpRet(it.g, i1 - 5, i1); who = ' data-grp="' + esc(it.g) + '"'; open = ' data-ogrp="' + esc(it.g) + '"'; }
      else { var x = RK[it.k]; lv = x.lv; nm = x.a.name; r5 = retOf(KIDX[it.k], i1 - 5, i1); who = ' data-k="' + esc(it.k) + '"'; open = ' data-open="' + esc(it.k) + '"'; }
      return '<article class="nc"' + open + '><div class="nh"><b' + who + '>' + esc(nm) + '</b><span class="chip lv-' + lv + '">' + TXT.word[lv] + '</span>' +
        '<span class="r5 ' + tone(r5) + '">' + TXT.r5 + ' ' + pct(r5, true) + '</span></div><p title="' + esc(it.text) + '">' + esc(it.text) + '</p>' + srcHtml(it.src) + '</article>';
    }).join('');
    $('newsNote').textContent = TXT.newsNote;
  }

  /* ---------- 利率和宏观 ---------- */
  var macGrp = null;
  function macSpark(m, W, H) {
    var v = m.v, n = v.length, lo = Math.min.apply(null, v), hi = Math.max.apply(null, v), r = (hi - lo) || 1, pts = [];
    for (var i = 0; i < n; i++) pts.push([(1 + i / (n - 1) * (W - 6)).toFixed(1), (H - 4 - (v[i] - lo) / r * (H - 9)).toFixed(1)]);
    var line = pts.map(function (p) { return p.join(','); }).join(' '), e = pts[n - 1];
    return '<svg width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true"><polygon points="' + pts[0][0] + ',' + H + ' ' + line + ' ' + e[0] + ',' + H + '" fill="rgba(18,20,24,.05)"/>' +
      '<polyline points="' + line + '" fill="none" stroke="#121418" stroke-width="1.3" stroke-linejoin="round"/><circle cx="' + e[0] + '" cy="' + e[1] + '" r="3" fill="#121418"/></svg>';
  }
  function macMovers() {   /* 过去 1 个月变化最大的几项：变化除以这段历史里同样长度变化的标准差 */
    return MAC.filter(function (m) { return (m.freq === 'd' || m.freq === 'w') && m.back < m.L; }).map(function (m) {
      var h = m.L - m.back, f = m.cu === '%' ? function (a, b) { return a > 0 && b > 0 ? Math.log(b / a) : null; } : function (a, b) { return b - a; };
      var ch = [], i;
      for (i = h; i <= m.L; i++) { var c = f(m.v[i - h], m.v[i]); if (c != null) ch.push(c); }
      var mu = ch.reduce(function (t, x) { return t + x; }, 0) / (ch.length || 1);
      var sd = Math.sqrt(ch.reduce(function (t, x) { return t + (x - mu) * (x - mu); }, 0) / Math.max(1, ch.length - 1)), now = f(m.v[m.back], m.v[m.L]);
      return { m: m, z: ch.length > 30 && sd > 0 && now != null ? now / sd : 0 };
    }).filter(function (o) { return Math.abs(o.z) >= 1; }).sort(function (a, b) { return Math.abs(b.z) - Math.abs(a.z); }).slice(0, 3);
  }
  function renderMacro() {
    if (!MAC.length) return;
    $('s-macro').hidden = false;
    var gs = [];
    MAC.forEach(function (m) { if (gs.indexOf(m.grp) < 0) gs.push(m.grp); });
    if (gs.indexOf(macGrp) < 0) macGrp = gs[0];
    btnRow('macTabs', gs.map(g=>[g,LANG==='en'?(DL[g]||Tn(g)):g]), macGrp);
    $('macTabs').hidden = gs.length < 2;
    var lg = MAC.filter(function (m) { return days(m.d[0], m.d[m.L]) >= 330; });
    if (lg.length) {
      var hi = maxBy(lg, function (m) { return m.below / m.v.length; }), lo = maxBy(lg, function (m) { return -m.below / m.v.length; });
      $('macHead').textContent = TXT.macHead(lo === hi ? [hi] : [hi, lo]);
    } else $('macHead').textContent = TXT.macHead0;
    const us=MACID.us10y, cn=MACID.cn10y;
    if (macGrp==='利率' && us && cn && us.d[us.L]===cn.d[cn.L]) {
      const spread=sgnFmt((cn.v[cn.L]-us.v[us.L])*100,0)+' bp';
      $('macHead').textContent=deskText('10 年期国债：中国 '+macVal(cn,cn.v[cn.L])+'，美国 '+macVal(us,us.v[us.L])+'，中美利差 '+spread,
        '10Y yields: China '+macVal(cn,cn.v[cn.L])+', US '+macVal(us,us.v[us.L])+' · China − US '+spread);
    }
    $('macSub').textContent = TXT.macSub(macMovers());
    var list = MAC.filter(function (m) { return m.grp === macGrp; }), grid = $('macGrid');
    grid.innerHTML = list.map(function (m) {
      var pos = Math.max(0, Math.min(100, m.below / (m.v.length - 1) * 100));
      return '<div class="mc" data-mac="' + esc(m.id) + '"><div class="mn"><b>' + esc(m.name) + '</b><span>' + esc(macDate(m, m.d[m.L])) + '</span></div>' +
        '<div class="mv">' + esc(numFmt(m.v[m.L], m.dec)) + (m.unit ? '<small>' + esc(m.unit) + '</small>' : '') + '</div>' +
        '<div class="mch">' + esc(chgLab(m) + ' ' + macChg(m, m.v[m.back], m.v[m.L])) + '</div><div class="msp"></div>' +
        '<div class="mp"><span class="tk"><i style="left:' + pos.toFixed(1) + '%"></i></span><span>' + esc(macPos(m)) + '</span></div></div>';
    }).join('');
    grid.classList.toggle('rates-grid',macGrp==='利率' && cnReady);
    const cnFirst=grid.querySelector('[data-mac="cn1y"]');
    if(cnFirst) {
      const groupTitle=title=>'<h3 class="rate-title">'+title+'</h3>';
      if(cnFirst!==grid.firstElementChild)grid.insertAdjacentHTML('afterbegin',groupTitle(deskText('美国利率','US rates')));
      cnFirst.insertAdjacentHTML('beforebegin',groupTitle(deskText('中债 · 到期收益率与利差','China · yields and spreads')));
    }
    var sh = 64, spark = function () { grid.querySelectorAll('.msp').forEach(function (el, i) { el.innerHTML = macSpark(list[i], Math.max(80, Math.floor(el.clientWidth)), sh); }); };
    spark();
    var srcs = [];
    MAC.forEach(function (m) { if (m.src && srcs.indexOf(m.src) < 0) srcs.push(m.src); });
    $('macNote').textContent = TXT.macNote(srcs.join(Tn('、')));
    while (!DESK && sh > 30 && $('s-macro').getBoundingClientRect().height > window.innerHeight + 1) { sh = Math.max(30, sh - 6); spark(); }   /* 走势图先画到最高，一屏放不下就压矮 */
  }
  function macTip(m) {
    var rows = [];
    for (var i = m.L; i >= Math.max(0, m.L - 4); i--) rows.push('<tr><td class="m">' + esc(macDate(m, m.d[i])) + '</td><td class="num">' + esc(macVal(m, m.v[i])) + '</td></tr>');
    return '<div class="t">' + esc(m.name) + '</div><div class="m">' + esc(chgLab(m) + ' ' + macChg(m, m.v[m.back], m.v[m.L]) + ' · ' + macPos(m)) + '</div><table>' + rows.join('') + '</table>' +
      (m.note ? '<div class="m">' + esc(m.note) + '</div>' : '') + (m.src ? '<div class="m">' + TXT.srcPre + esc(m.src) + '</div>' : '');
  }

  /* ---------- 估值 ---------- */
  var valM = null, valG = null;
  function valX(d, k) { var r = d.vals[k]; return r && r.p != null ? (d.inv ? 100 - r.p : r.p) : null; }   /* 贵的程度：0 是自己历史上最便宜，100 是最贵 */
  function renderVal(R) {
    var defs = MD.defs.filter(function (d) { return d.sec === '估值' && d.n >= 3; }).slice(0, 7);   /* 和体检表一样，每类最多 7 项 */
    if (!defs.length) return;
    $('s-val').hidden = false;
    if (defs.indexOf(MD.byId[valM]) < 0) valM = defs[0].id;
    var d = MD.byId[valM], has = R.filter(function (x) { return d.vals[x.a.k]; });
    var gs = GROUPS.filter(function (g) { return has.some(function (x) { return x.a.g === g[0]; }); });
    if (!gs.some(function (g) { return g[0] === valG; })) valG = gs[0][0];
    btnRow('valGroups', gs, valG);
    btnRow('valMetrics', defs.map(function (x) { return [x.id, x.short]; }), valM);
    $('valMetrics').hidden = defs.length < 2;
    var xp = function (x) { return valX(d, x.a.k); }, wp = has.filter(function (x) { return xp(x) != null; });
    if (wp.length >= 2) {
      $('valHead').textContent = TXT.valHead(d, maxBy(wp, xp), maxBy(wp, function (x) { return -xp(x); }));
      $('valSub').textContent = TXT.valSub(wp.filter(function (x) { return xp(x) >= 70 && x.dir === 1; }).sort(function (a, b) { return xp(b) - xp(a); }),
        wp.filter(function (x) { return xp(x) <= 30 && x.dir === -1; }).sort(function (a, b) { return xp(a) - xp(b); }));
    } else {
      var vv = function (x) { return d.vals[x.a.k].v; };
      $('valHead').textContent = TXT.valHead0(d, maxBy(has, vv), maxBy(has, function (x) { return -vv(x); }));
      $('valSub').textContent = '';
    }
    var list = has.filter(function (x) { return x.a.g === valG; }).sort(function (a, b) {
      var pa = xp(a), pb = xp(b), va = d.vals[a.a.k].v, vb = d.vals[b.a.k].v;
      if ((pa == null) !== (pb == null)) return pa == null ? 1 : -1;
      return pa != null ? pb - pa : (d.inv ? va - vb : vb - va);
    });
    var anyH = list.some(function (x) { return d.vals[x.a.k].h; }), mx = 0;
    list.forEach(function (x) { mx = Math.max(mx, Math.abs(d.vals[x.a.k].v)); });
    $('valList').innerHTML = '<div class="vrow vh"><span>' + esc(gName(valG)) + '</span><span>' + esc(anyH ? TXT.valRange(d.lb) : '') + '</span><span>' + TXT.valNow + '</span><span>' + TXT.valP + '</span></div>' + list.map(function (x) {
      var r = d.vals[x.a.k];
      var bar = r.h ? rangeBar(r.h, r.v, x.lv) : (r.p != null ? pTrack(r.p, x.lv) : '<span class="sbar"><i style="width:' + (mx ? Math.abs(r.v) / mx * 100 : 0).toFixed(1) + '%"></i></span>');
      return '<div class="vrow" data-k="' + esc(x.a.k) + '"><span class="nm">' + esc(x.a.name) + '</span>' + bar + '<span class="v">' + esc(mVal(d, r.v)) + '</span><span class="p">' + (r.p != null ? pShort(r.p) : '—') + '</span></div>';
    }).join('');
    $('valGrid').classList.toggle('one', wp.length < 5);
    $('valChart').innerHTML = '';
    $('valNote').textContent = TXT.valNote(d);
    if (wp.length >= 5) {
      valScatter($('valChart'), wp, xp, 0);
      var over = DESK ? 0 : $('s-val').getBoundingClientRect().height - window.innerHeight;
      if (over > 1) { $('valChart').innerHTML = ''; valScatter($('valChart'), wp, xp, Math.ceil(over) + 2); }   /* 标题、名单长的时候把散点图压矮，保证一屏放得下 */
    }
  }
  function valScatter(box, P, xp, cut) {
    var W = Math.max(300, box.clientWidth), H = Math.max(200, Math.round(Math.max(230, Math.min(430, window.innerHeight - 400))) - cut);
    var M = { l: 30, r: 8, t: 12, b: 38 }, iw = W - M.l - M.r, ih = H - M.t - M.b, lim = 2;
    P.forEach(function (x) { if (x.s != null) lim = Math.max(lim, Math.abs(x.s)); });
    lim = Math.ceil((lim + 0.3) * 2) / 2;
    var X = function (v) { return M.l + v / 100 * iw; }, Y = function (v) { return M.t + (lim - v) / (2 * lim) * ih; };
    var svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, height: H, role: 'img', 'aria-label': TXT.valAria });
    svg.appendChild(svgEl('rect', { x: M.l, y: Y(LV_U), width: iw, height: Y(-LV_U) - Y(LV_U), fill: 'rgba(18,20,24,.035)' }));
    [0, 25, 50, 75, 100].forEach(function (t) {
      svg.appendChild(svgEl('line', { x1: X(t), x2: X(t), y1: M.t, y2: M.t + ih, 'class': t === 50 ? 'axis' : 'grid' }));
      svg.appendChild(txt('text', { x: X(t), y: M.t + ih + 15, 'text-anchor': t === 0 ? 'start' : (t === 100 ? 'end' : 'middle') }, String(t)));
    });
    for (var t = -Math.floor(lim); t <= Math.floor(lim); t++) {
      svg.appendChild(svgEl('line', { x1: M.l, x2: M.l + iw, y1: Y(t), y2: Y(t), 'class': t === 0 ? 'axis' : 'grid' }));
      svg.appendChild(txt('text', { x: M.l - 7, y: Y(t) + 4, 'text-anchor': 'end' }, fT(t)));
    }
    svg.appendChild(txt('text', { x: M.l + iw / 2, y: H - 3, 'text-anchor': 'middle' }, TXT.valAxis));
    [[M.l + 8, M.t + 16, 'start', 0], [M.l + iw - 8, M.t + 16, 'end', 1], [M.l + 8, M.t + ih - 10, 'start', 2], [M.l + iw - 8, M.t + ih - 10, 'end', 3]].forEach(function (c) {
      svg.appendChild(txt('text', { x: c[0], y: c[1], 'text-anchor': c[2], 'class': 'qcorner' }, TXT.valCorners[c[3]]));
    });
    var on = function (x) { return x.a.g === valG; }, gD = svgEl('g', {'clip-path':'url(#quadClip)'}), gL = svgEl('g', {}), pts = [];
    P.filter(function (x) { return x.s != null; }).sort(function (a, b) { return (on(a) ? 1 : 0) - (on(b) ? 1 : 0); }).forEach(function (x) {
      var cx = X(xp(x)), cy = Y(Math.max(-lim, Math.min(lim, x.s)));
      gD.appendChild(svgEl('circle', { cx: cx.toFixed(1), cy: cy.toFixed(1), r: on(x) ? 6.5 : 5, fill: DOT[x.lv], 'class': 'qdot' + (on(x) ? '' : ' dim'), 'data-k': x.a.k }));
      if (on(x)) pts.push({ x: cx, y: cy, name: x.a.name, k: x.a.k, d: Math.hypot((xp(x) - 50) / 50, x.s / lim) });
    });
    placeLabels(gL, pts.sort(function (p1, p2) { return p2.d - p1.d; }), [M.l, M.t, M.l + iw, M.t + ih]);
    svg.appendChild(gD); svg.appendChild(gL);
    box.appendChild(svg);
  }

  /* ---------- 期权和资金 ---------- */
  var sentG = null, flowW = null;
  function optHtml(og, pcr) {
    var w5 = pcr ? ' w5' : '', iv = MD.byId.iv, tt = function (d) { return d && d.note ? ' title="' + esc(d.note) + '"' : ''; };
    var head = '<h3 class="th"><span>' + TXT.optTitle + '</span></h3><div class="orow oh' + w5 + '"><span></span><span class="lg2"><i class="d1"></i>' + TXT.optIv + '<i class="d0"></i>' + TXT.optRv + '</span>' +
      '<span' + tt(iv) + '>' + TXT.optIvS + '</span><span>' + TXT.optDf + '</span>' + (pcr ? '<span' + tt(pcr) + '>' + TXT.optPcr + '</span>' : '') + '</div>';
    if (!og.length) return head + '<p class="rv">' + TXT.noneInGroup + '</p>';
    var mx = 0;
    og.forEach(function (o) { mx = Math.max(mx, o.iv, o.rv); });
    mx = Math.ceil(mx / 5) * 5 || 5;
    var F = function (v) { return Math.max(0, Math.min(100, v / mx * 100)); };
    return head + og.map(function (o) {
      var a = F(Math.min(o.iv, o.rv)), b = F(Math.max(o.iv, o.rv)), pc = pcr && pcr.vals[o.x.a.k];
      return '<div class="orow' + w5 + '" data-k="' + esc(o.x.a.k) + '"><span class="nm">' + esc(o.x.a.name) + '</span>' +
        '<span class="db"><i class="ln" style="left:' + a.toFixed(1) + '%;width:' + (b - a).toFixed(1) + '%"></i><i class="rvd" style="left:' + F(o.rv).toFixed(1) + '%"></i><i class="iv" style="left:' + F(o.iv).toFixed(1) + '%"></i></span>' +
        '<span class="v">' + o.iv.toFixed(1) + '</span><span class="v">' + sgnFmt(o.df, 1) + '</span>' + (pcr ? '<span class="v">' + (pc ? pc.v.toFixed(2) : '—') + '</span>' : '') + '</div>';
    }).join('');
  }
  function flowHtml(fg, fl, fd) {
    var btns = fl.length > 1 ? '<span class="filters">' + btnHtml(fl.map(function (d) { return [d.id, FLOW[d.id][0]]; }), fd.id) + '</span>' : '';
    var head = '<h3 class="th"><span>' + TXT.flowTitle + '</span>' + btns + '</h3>';
    if (!fg.length) return head + '<p class="rv">' + TXT.noneInGroup + '</p>';
    var mx = 0.5;
    fg.forEach(function (o) { mx = Math.max(mx, Math.abs(o.f)); });
    return head + fg.map(function (o, i) {
      return '<div class="br fw" data-k="' + esc(o.x.a.k) + '"><span class="nm">' + esc(o.x.a.name) + '</span><span class="tr"><i class="fl ' + (o.f < 0 ? 'n fn' : 'p fp') + '" style="width:' + Math.min(50, Math.abs(o.f) / mx * 50).toFixed(2) + '%;--d:' + (0.025 * i).toFixed(3) + 's"></i></span>' +
        '<span class="v">' + esc(mVal(fd, o.f)) + '</span></div>';
    }).join('');
  }
  function renderSent(R) {
    var iv = MD.byId.iv && MD.byId.iv.n >= 3 ? MD.byId.iv : null, pcr = MD.byId.pcr || null;
    var fl = ['f5', 'f21', 'f63'].map(function (id) { return MD.byId[id]; }).filter(function (d) { return d && d.n >= 3; });
    if (!iv && !fl.length) return;
    if (!fl.some(function (d) { return d.id === flowW; })) flowW = fl.length ? (fl.some(function (d) { return d.id === 'f21'; }) ? 'f21' : fl[0].id) : null;
    var fd = flowW ? MD.byId[flowW] : null;
    var O = iv ? R.filter(function (x) { return iv.vals[x.a.k]; }).map(function (x) { var rv = rvOf(x), v = iv.vals[x.a.k].v; return { x: x, iv: v, rv: rv, df: rv == null ? null : v - rv }; }).filter(function (o) { return o.rv != null; }) : [];
    var F = fd ? R.filter(function (x) { return fd.vals[x.a.k]; }).map(function (x) { return { x: x, f: fd.vals[x.a.k].v }; }) : [];
    var gs = GROUPS.filter(function (g) { return O.some(function (o) { return o.x.a.g === g[0]; }) || F.some(function (o) { return o.x.a.g === g[0]; }); });
    if (!gs.length) return;
    $('s-sent').hidden = false;
    if (!gs.some(function (g) { return g[0] === sentG; })) sentG = gs[0][0];
    btnRow('sentTabs', gs, sentG);
    $('sentHead').textContent = O.length ? TXT.optLine(O) : TXT.flowLine(F, fd);
    $('sentSub').textContent = O.length && F.length ? TXT.flowLine(F, fd) : (O.length ? TXT.optHint : TXT.flowHint);
    $('optBox').hidden = !O.length; $('flowBox').hidden = !F.length;
    $('sentGrid').classList.toggle('one', !O.length || !F.length);
    $('optBox').innerHTML = O.length ? optHtml(O.filter(function (o) { return o.x.a.g === sentG; }).sort(function (a, b) { return b.df - a.df; }), pcr) : '';
    $('flowBox').innerHTML = F.length ? flowHtml(F.filter(function (o) { return o.x.a.g === sentG; }).sort(function (a, b) { return b.f - a.f; }), fl, fd) : '';
    $('sentNote').textContent = TXT.sentNote(O.length ? iv : null, F.length ? fd : null);
  }

  /* ---------- 体检表 ---------- */
  var tblG = null, tblSet = '价格', tblSort = null;
  function tblCols() {
    if (tblSet === '价格') {
      var cols = [{ id: 's', name: TXT.colTrend, get: function (x) { return x.s; }, cell: function (x) { return '<span class="chip lv-' + x.lv + '">' + fS(x.s) + '</span>'; } }];
      if (isCustom()) cols.push({ id:'rcustom', name:custom.label, get:x => customReturn(x.x),
        cell:x => '<span class="' + tone(customReturn(x.x)) + '">' + pct(customReturn(x.x), true) + '</span>' });
      WINS.forEach(function (w) {
        cols.push({ id: 'r' + w.key, name: w.label, get: function (x) { return x.x.st.r[w.key]; }, cell: function (x) { var r = x.x.st.r[w.key]; return '<span class="' + tone(r) + '">' + pct(r, true) + '</span>'; } });
      });
      cols.push({ id: 'vol', name: TXT.colVol, get: vol1y, cell: function (x) { return pct(vol1y(x)); } });
      cols.push({ id: 'dd', name: TXT.colDd, get: function (x) { return x.x.st.dd; }, cell: function (x) { return pct(x.x.st.dd); } });
      cols.push({ id: 'ma', name: TXT.colMa, get: ma200, cell: function (x) { var v = ma200(x); return '<span class="' + tone(v) + '">' + pct(v, true) + '</span>'; } });
      return cols;
    }
    return MD.defs.filter(function (d) { return d.sec === tblSet; }).slice(0, 7).map(function (d) {
      var anyBar = Object.keys(d.vals).some(function (k) { return d.vals[k].h || d.vals[k].p != null; });
      return { id: d.id, name: d.short, sub: [d.unit, d.asOf ? mmdd(d.asOf) : ''].filter(Boolean).join(' · '), def: d,
        get: function (x) { return d.vals[x.a.k] ? d.vals[x.a.k].v : null; },
        cell: function (x) {
          var r = d.vals[x.a.k];
          if (!r) return '<span class="na">—</span>' + (anyBar ? '<span class="mini"></span>' : '');
          return '<span class="tv">' + esc(mNum(d, r.v)) + '</span>' + (anyBar ? '<span class="mini">' + (r.h ? rangeBar(r.h, r.v, x.lv) : (r.p != null ? pTrack(r.p, x.lv) : '')) + '</span>' : '');
        } };
    });
  }
  function renderTable(R) {
    var sets = ['价格'].concat(SECS.filter(function (s) { return MD.defs.some(function (d) { return d.sec === s; }); }));
    if (tblG==='A债') sets=['价格'];
    if (sets.indexOf(tblSet) < 0) tblSet = '价格';
    var gs = GROUPS.filter(function (g) { return R.some(function (x) { return x.a.g === g[0]; }); });
    if (!gs.some(function (g) { return g[0] === tblG; })) tblG = gs[0][0];
    btnRow('tblGroups', gs, tblG);
    btnRow('tblSets', sets.map(function (s) { return [s, s]; }), tblSet);
    $('tblSets').hidden = sets.length < 2;
    // A blend is a score, not an investable holding period. Use score leaders there.
    const blend = sel.length > 1;
    const metric = blend ? x => x.s : isCustom() ? x => customReturn(x.x) : x => x.x.st.r[sel[0]];
    const rr = R.filter(x => (tblG!=='A债'||x.a.cnBond) && metric(x) != null);
    $('tblHead').textContent = winLabel(sel);
    if (rr.length >= 2) {
      const best = maxBy(rr, metric), worst = maxBy(rr, x => -metric(x));
      $('tblHead').textContent = blend
        ? deskText('复合趋势度最高：','Highest blended score: ') + best.a.name + ' ' + fS(best.s) +
          deskText('，最低：',', lowest: ') + worst.a.name + ' ' + fS(worst.s)
        : TXT.tblHead(winLabel(sel), best, worst, metric(best), metric(worst));
    }
    var cnt = {};
    MD.defs.forEach(function (d) { cnt[d.sec] = (cnt[d.sec] || 0) + 1; });
    $('tblSub').textContent = tblG==='A债'?deskText('A债 · 境内 ETF 后复权收益，按人民币计。','CNY bonds · Adjusted domestic ETF returns in CNY.'):TXT.tblSub(cnt);
    var cols = tblCols(), sc = tblSort ? cols.filter(function (c) { return c.id === tblSort.c; })[0] : null, dir = sc ? tblSort.d : -1;
    var get = sc ? sc.get : function (x) { return x.s; };
    var rows = R.filter(function (x) { return x.a.g === tblG; }).sort(function (p, q) {
      var a = get(p), c = get(q);
      if (a == null || c == null) return a == null ? (c == null ? 0 : 1) : -1;
      return dir < 0 ? c - a : a - c;
    });
    $('tblBox').innerHTML = '<table class="xt"><thead><tr><th>' + esc(gName(tblG)) + '<small>&nbsp;</small></th>' + cols.map(function (c) {
      var on = sc && c.id === sc.id;
      return '<th data-c="' + esc(c.id) + '"' + (on ? ' class="on"' : '') + '>' + esc(c.name) + (on ? (dir < 0 ? ' ↓' : ' ↑') : '') + '<small>' + (c.sub ? esc(c.sub) : '&nbsp;') + '</small></th>';
    }).join('') + '</tr></thead><tbody>' + rows.map(function (x) {
      return '<tr data-k="' + esc(x.a.k) + '"><td>' + esc(x.a.name) + '</td>' + cols.map(function (c) { return '<td>' + c.cell(x) + '</td>'; }).join('') + '</tr>';
    }).join('') + '</tbody></table>';
    $('tblNote').textContent = tblSet === '价格' ? TXT.tblNotePrice : TXT.tblNote(cols.map(function (c) { return c.def; }));
  }

  /* ---------- 接下来两周 ---------- */
  function evChips(e, cap) {
    var out = e.ks.slice(0, cap).map(function (k) { var x = RK[k]; return '<i class="ec lv-' + x.lv + '" data-k="' + esc(k) + '">' + esc(x.a.name) + '</i>'; });
    e.gs.slice(0, Math.max(0, cap - out.length)).forEach(function (g) { out.push('<i class="ec grp lv-' + grpLv(g) + '" data-grp="' + esc(g) + '">' + esc(gName(g)) + '</i>'); });
    return out.join('');
  }
  function renderCal() {
    if (DESK) { dkCal(); return; }   /* 电脑端：按打开时刻分过去/接下来，全量可展开 */
    var sp = calSplit();
    if (!sp) return;
    var small = window.innerHeight < 820, past = sp.past.filter(function (e) { return e.imp >= 2; });
    if (!past.length && !sp.next.length) return;   /* 只有不重要的旧事件，这屏不出 */
    $('s-cal').hidden = false;
    past = past.slice(0, small ? 5 : 7);
    $('calHead').textContent = TXT.calHead(sp.next.filter(function (e) { return e.imp === 3; }).slice(0, 3));
    $('calSub').textContent = TXT.calSub;
    $('calPastT').textContent = TXT.calPast;
    $('calNextT').textContent = TXT.calNext;
    $('calPast').innerHTML = past.length ? past.map(function (e) {
      var bits = [];
      if (e.act) bits.push(TXT.evAct + ' ' + e.act);
      if (e.cons) bits.push(TXT.evCons + ' ' + e.cons);
      if (e.prev) bits.push(TXT.evPrev + ' ' + e.prev);
      return '<div class="evp"><div class="eh"><span class="dt">' + mmdd(e.d) + '</span><span class="en" title="' + esc(e.name) + '">' + esc(e.name) + '</span></div>' + (bits.length ? '<div class="ea">' + esc(bits.join(' · ')) + '</div>' : '') + '</div>';
    }).join('') : '<p class="rv">' + TXT.calNoPast + '</p>';
    var byImp = sp.next.slice().sort(function (a, b) { return b.imp - a.imp || (evKey(a) < evKey(b) ? -1 : 1); });
    var chipCap = $('calNext').clientWidth < 720 ? 1 : 2, n = Math.min(byImp.length, small ? 14 : 20), pick = [];
    var draw = function () {
      pick = byImp.slice(0, n).sort(function (a, b) { return evKey(a) < evKey(b) ? -1 : (evKey(a) > evKey(b) ? 1 : 0); });
      var html = '', last = '';
      pick.forEach(function (e) {
        if (e.d !== last) { html += (last ? '</div>' : '') + '<div class="cday"><h4>' + mmdd(e.d) + ' ' + wday(e.d) + '</h4>'; last = e.d; }
      var reg = e.reg && e.name.charAt(0) !== e.reg.charAt(0) ? '<em>' + esc(e.reg) + '</em>' : '';
      html += '<div class="ev i' + e.imp + '"><span class="tm">' + esc(e.t) + '</span><span class="en" title="' + esc(e.name) + '">' + reg + esc(e.name) + '</span><span class="eks">' + evChips(e, chipCap) + '</span></div>';
      });
      $('calNext').innerHTML = pick.length ? html + '</div>' : '<p class="rv">' + TXT.calNoNext + '</p>';
      $('calNote').textContent = TXT.calNote(CAL.src, sp.next.length - pick.length);
    };
    draw();
    while (!DESK && n > 4 && $('s-cal').getBoundingClientRect().height > window.innerHeight + 1) { n--; draw(); }   /* 跨的天数多时日期标题也占地方，放不下就少列几件 */
  }

  /* ---------- 资产详情：点任何一类资产，从右边滑出 ---------- */
  var drK = null, drOpenT = 0;
  function openDrawer(k) {
    var x = hasOwn(RK, k) ? RK[k] : null, bref = !x && BXD && hasOwn(BXD.by, k) && BXD.by[k].ref;
    if (!x && !bref) return;
    var same = drK === k;
    drK = k;
    if(DESK)$('drawer').classList.toggle('has-ba',!!(x&&(BA_MAP[k]||CNY?.by[k])));
    $('dbody').innerHTML = x ? drawerHtml(x) : bondRefHtml(k);
    if (!$('drawer').classList.contains('on')) drOpenT = Date.now();
    $('drawer').classList.add('on'); $('drawer').setAttribute('aria-hidden', 'false'); $('scrim').classList.add('on');
    if (!same) $('drawer').scrollTop = 0;
    if (x) drawDChart(x);
    var history = $('dbody').querySelector('.ba-history');
    if (history) history.addEventListener('toggle', function () { if (history.open) drawBondCharts(k); });
    else if (BXD && hasOwn(BXD.by, k)) drawBondCharts(k);
    dkDrawerBA(k);
    var ba=$('dbody').querySelector('.ba-dr');
    if(ba)$('dbody').querySelector('.dname').after(ba);
    $('drawer').classList.toggle('has-ba',!!ba);
    if(!same)$('drawer').scrollTop=0;
    tipK = null; hideTip(); setHL(null);
  }
  function closeDrawer() {
    if (!drK) return;
    hideBondTip();
    drK = null;
    if (dk.homeTrigger) {
      dk.homeTrigger.focus({preventScroll:true});
      dk.homeTrigger = null;
    }
    $('drawer').classList.remove('on'); $('drawer').setAttribute('aria-hidden', 'true'); $('scrim').classList.remove('on');
  }
  function drawerHtml(x) {
    var a = x.a, st = x.x.st, out = [];
    out.push('<p class="dg">' + esc(gName(a.g)) + ' · ' + esc(a.rep) + '</p><h3 class="dname">' + esc(a.name) + '</h3>');
    out.push('<div class="dlv"><span class="chip lv-' + x.lv + '">' + TXT.word[x.lv] + ' ' + fS(x.s) + '</span><span>' + esc(streakTxt(x)) + '</span></div><div class="dcy"><b>' + esc(cycText(x)) + '</b>' + (x.tag ? '<i class="tg tg-' + x.tag + '">' + (x.tag === 'div' ? TXT.tagDiv : TXT.tagWeak) + '</i>' : '') + '</div><div class="dchart" id="dchart"></div>');
    if (isCustom()) out.push('<p class="window-return">'+esc(custom.label)+' · '+TXT.dRow[0]+' <b>'+pct(customReturn(x.x),true)+'</b></p>');
    out.push(chgHtml(x));
    out.push('<div class="dsec"><h4>' + TXT.dRet + '</h4><table class="dtab"><tr><th></th>' + WINS.map(function (w) { return '<th' + (sel.indexOf(w.key) < 0 ? ' class="off"' : '') + '>' + esc(wTiny(w)) + '</th>'; }).join('') + '</tr>' +
      '<tr><td>' + TXT.dRow[0] + '</td>' + WINS.map(function (w) { var r = st.r[w.key]; return '<td class="' + tone(r) + '">' + pct(r, true) + '</td>'; }).join('') + '</tr>' +
      '<tr><td>' + TXT.dRow[1] + '</td>' + WINS.map(function (w) { return '<td>' + fS(x.x.z[w.key][N - 1]) + '</td>'; }).join('') + '</tr></table>' +
      '<div class="dfacts">' + [[TXT.colVol, pct(vol1y(x))], [TXT.colDd, pct(st.dd)], [TXT.colMa, pct(ma200(x), true)], [TXT.dR2, st.r2 == null ? '—' : Math.round(st.r2 * 100) + '%']].map(function (f) {
        return '<div><span>' + f[0] + '</span><b>' + f[1] + '</b></div>';
      }).join('') + '</div></div>');
    SECS.forEach(function (sec) {
      var ds = MD.defs.filter(function (d) { return d.sec === sec && d.vals[a.k]; });
      if (!ds.length) return;
      var rows = ds.map(function (d) {
        var r = d.vals[a.k];
        return '<div class="dm"><span class="nm" title="' + esc(d.name + (d.note ? Tn('：') + d.note : '')) + '">' + esc(d.short) + '</span><span class="v">' + esc(mVal(d, r.v)) + '</span>' + (r.h ? rangeBar(r.h, r.v, x.lv) : (r.p != null ? pTrack(r.p, x.lv) : '<span></span>')) +
          '<span class="p">' + (r.p != null ? pLong(r.p) : '') + '</span></div>';
      });
      var ii = ds.indexOf(MD.byId.iv), rv = ii >= 0 ? rvOf(x) : null;
      if (rv != null) rows.splice(ii + 1, 0, '<div class="dm"><span class="nm" title="' + TXT.dRvT + '">' + TXT.dRv + '</span><span class="v">' + rv.toFixed(1) + '</span><span></span><span class="p"></span></div>');
      out.push('<div class="dsec"><h4>' + esc(sec) + '</h4>' + rows.join('') + '</div>');
    });
    var nw = NEWS ? NEWS.items.filter(function (it) { return it.isG ? inGroup(a,it.g) : it.k === a.k; }) : [];
    if (nw.length) out.push('<div class="dsec"><h4>' + esc(TXT.newsEyebrow(NEWS.date)) + '</h4>' + nw.map(function (it) { return '<p class="dp">' + (it.isG ? '<b>' + esc(gName(it.g)) + Tn('整组：</b>') : '') + esc(it.text) + '</p>' + srcHtml(it.src); }).join('') + '</div>');
    var sp = calSplit(), ev = sp ? sp.next.filter(function (e) { return e.ks.indexOf(a.k) >= 0 || e.gs.some(g=>inGroup(a,g)); }).slice(0, 6) : [];
    if (ev.length) out.push('<div class="dsec"><h4>' + TXT.calNext + '</h4>' + ev.map(function (e) { return '<div class="dev"><span class="dt">' + mmdd(e.d) + ' ' + wday(e.d) + (e.t ? ' ' + e.t : (DESK?' '+DKT.tbd:'')) + '</span><span>' + esc(DESK?(dkEv(e).cty+' '+dkEv(e).name):e.name) + '</span></div>'; }).join('') + '</div>');
    var vs = [];
    VIEWS.forEach(function (v) { validCalls(v).forEach(function (c) { if (c.k === a.k || (c.k == null && inGroup(a,c.g))) vs.push({ v: v, c: c }); }); });
    if (vs.length) out.push('<div class="dsec"><h4>' + TXT.dViews + '</h4>' + vs.slice(-6).reverse().map(function (o) {
      var i0 = dateIdx(o.v.date), s = i0 >= 0 ? scoreCall(i0, o.c)[0] : null;
      return '<div class="dev"><span class="dt">' + esc(o.v.date.slice(5)) + ' · ' + (o.v.by === 'me' ? Tn('我') : 'Driven') + '</span><span class="cl ' + (o.c.d > 0 ? 'up' : 'dn') + (o.c.k == null ? ' grp' : '') + '">' +
        (o.c.d > 0 ? TXT.up : TXT.dn) + (o.c.k == null ? ' ' + esc(gName(o.c.g)) + Tn('整组') : '') + '</span><span class="m">' + (s ? TXT.dScore(s) : TXT.dWait) + '</span></div>';
    }).join('') + '</div>');
    if (CNY?.by[a.k] || (BXD && hasOwn(BXD.by, a.k))) out.push('<details class="bmeth ba-history"><summary>' +
      bt('趋势度与历史信号', 'Trend scores and past signals') + '</summary>' + bondDrawerHtml(a.k) + '</details>');
    if (a.cnBond) out.push('<p class="dnote">'+deskText('Wind WSD · 人民币 ETF 后复权收盘价，走势从首个有效收盘归一为 100。计入全球信号和规则回测。','Wind WSD · CNY ETF adjusted close, rebased to 100. Included in global signals and rule backtests.')+'</p>');
    if (a.supplement) out.push('<p class="dnote">'+deskText('Wind · 走势按首日 100 归一化。补充观察，不计入全球统计与回测。','Wind · Rebased to 100. Supplement only, outside global totals and tests.')+'</p>');
    out.push('<p class="dnote">' + TXT.dNote + '</p>');
    return out.join('');
  }
  function pxFmt(v) { var a = Math.abs(v); return numFmt(v, a >= 1000 ? 0 : (a >= 100 ? 1 : (a >= 1 ? 2 : 4))); }
  function drawDChart(x) {
    var box = $('dchart');
    if (!box || !x) return;
    box.innerHTML = '';
    var c = x.x.c, i0 = Math.max(0, N - 252), W = Math.max(260, box.clientWidth), H = 156, M = { l: 2, r: 60, t: 20, b: 20 };
    var iw = W - M.l - M.r, ih = H - M.t - M.b, P = [], MA = [], lo = Infinity, hi = -Infinity, i, j;
    for (i = i0; i < N; i++) {
      var t = 0, n = 0;
      for (j = i - 199; j <= i; j++) if (j >= 0 && c[j] != null) { t += c[j]; n++; }
      var ma = n >= 150 ? t / n : null;
      P.push(c[i]); MA.push(ma);
      [c[i], ma].forEach(function (v) { if (v != null) { lo = Math.min(lo, v); hi = Math.max(hi, v); } });
    }
    if (!(hi > lo)) return;
    var pad = (hi - lo) * 0.06, y0 = lo - pad, y1 = hi + pad, last = P.length - 1;
    var X = function (k) { return M.l + k / last * iw; }, Y = function (v) { return M.t + (y1 - v) / (y1 - y0) * ih; };
    var path = function (arr) { var d = ''; arr.forEach(function (v, k) { if (v != null) d += (d ? 'L' : 'M') + X(k).toFixed(1) + ' ' + Y(v).toFixed(1); }); return d; };
    var svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, height: H, role: 'img', 'aria-label': x.a.name + TXT.dChartAria });
    [lo, (lo + hi) / 2, hi].forEach(function (v) {
      svg.appendChild(svgEl('line', { x1: M.l, x2: M.l + iw, y1: Y(v).toFixed(1), y2: Y(v).toFixed(1), stroke: '#e3e5ea' }));
      svg.appendChild(txt('text', { x: M.l + iw + 6, y: (Y(v) + 4).toFixed(1) }, pxFmt(v)));
    });
    svg.appendChild(svgEl('path', { d: path(MA), fill: 'none', stroke: '#a2a7b0', 'stroke-width': 1.3, 'stroke-dasharray': '4 3' }));
    svg.appendChild(svgEl('path', { d: path(P), fill: 'none', stroke: '#121418', 'stroke-width': 1.6, 'stroke-linejoin': 'round' }));
    if (P[last] != null) svg.appendChild(svgEl('circle', { cx: X(last).toFixed(1), cy: Y(P[last]).toFixed(1), r: 3.5, fill: '#121418' }));
    svg.appendChild(txt('text', { x: M.l, y: 11 }, x.a.inv ? TXT.dLegendInv : TXT.dLegend));
    svg.appendChild(txt('text', { x: M.l, y: H - 4 }, D[i0].slice(0, 7)));
    svg.appendChild(txt('text', { x: M.l + iw, y: H - 4, 'text-anchor': 'end' }, D[N - 1]));
    var rd = txt('text', { x: M.l + iw, y: 11, 'text-anchor': 'end', style: 'fill:#121418;font-weight:600' }, '');
    var cross = svgEl('line', { y1: M.t, y2: M.t + ih, stroke: '#9aa0aa', 'stroke-width': 1, opacity: 0 });
    var hit = svgEl('rect', { x: M.l, y: M.t, width: iw, height: ih, fill: 'transparent' });
    svg.appendChild(cross); svg.appendChild(rd); svg.appendChild(hit);
    hit.addEventListener('mousemove', function (e) {
      var r = svg.getBoundingClientRect(), k = Math.max(0, Math.min(last, Math.round(((e.clientX - r.left) * (W / r.width) - M.l) / iw * last)));
      cross.setAttribute('x1', X(k)); cross.setAttribute('x2', X(k)); cross.setAttribute('opacity', 1);
      rd.textContent = D[i0 + k] + ' · ' + (P[k] == null ? '—' : pxFmt(P[k]));
    });
    hit.addEventListener('mouseleave', function () { cross.setAttribute('opacity', 0); rd.textContent = ''; });
    box.appendChild(svg);
  }
  function setupExt() {
    onBtn('macTabs', function (v) { macGrp = v; renderMacro(); });
    onBtn('valGroups', function (v) { valG = v; renderVal(cur.R); });
    onBtn('valMetrics', function (v) { valM = v; renderVal(cur.R); });
    onBtn('sentTabs', function (v) { sentG = v; renderSent(cur.R); });
    onBtn('flowBox', function (v) { flowW = v; renderSent(cur.R); });
    onBtn('tblGroups', function (v) { tblG = v; renderTable(cur.R); });
    onBtn('tblSets', function (v) { if (v !== tblSet) { tblSet = v; tblSort = null; renderTable(cur.R); } });
    $('tblBox').addEventListener('click', function (e) {
      var th = e.target && e.target.closest ? e.target.closest('th[data-c]') : null;
      if (!th) return;
      var c = th.getAttribute('data-c');
      tblSort = tblSort && tblSort.c === c ? { c: c, d: -tblSort.d } : { c: c, d: -1 };
      renderTable(cur.R);
    });
    $('dclose').addEventListener('click', closeDrawer);
    $('scrim').addEventListener('click', function () { if (Date.now() - drOpenT > 400) closeDrawer(); });   /* 双击资产时，第二下会落在刚出现的遮罩上 */
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeDrawer(); });
  }

  /* ---------- 浮层 ---------- */
  var tipEl = $('tip'), tipK = null, RK = {};
  function moveTip(e) {
    var w = tipEl.offsetWidth, h = tipEl.offsetHeight, x = e.clientX + 16, y = e.clientY + 16;
    if (x + w > window.innerWidth - 10) x = e.clientX - w - 16;
    if (y + h > window.innerHeight - 10) y = e.clientY - h - 16;
    tipEl.style.transform = 'translate(' + Math.max(6, x) + 'px,' + Math.max(6, y) + 'px)';
  }
  function showTip(html, e) { tipEl.innerHTML = html; tipEl.classList.add('on'); moveTip(e); }
  function hideTip() { tipEl.classList.remove('on'); }
  function setHL(k) {
    if (DESK) document.querySelectorAll('.dash-main [data-k]').forEach(b => b.classList.toggle('linked',b.dataset.k === k));
    document.querySelectorAll('.tail.hl').forEach(function (t) { t.classList.remove('hl'); });
    if (!k) return;
    document.querySelectorAll('.tail').forEach(function (t) { if (t.getAttribute('data-tail') === k) t.classList.add('hl'); });
  }
  function sparkSvg(v) {
    var p = v.filter(function (x) { return x != null; });
    if (p.length < 2) return '';
    var lo = Math.min.apply(null, p), hi = Math.max.apply(null, p), W = 260, H = 42, pts = [];
    v.forEach(function (x, j) { if (x != null) pts.push((j / (v.length - 1) * W).toFixed(1) + ',' + (H - 3 - (x - lo) / ((hi - lo) || 1) * (H - 6)).toFixed(1)); });
    return '<svg width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true"><polyline points="' + pts.join(' ') + Tn('" fill="none" stroke="#121418" stroke-width="1.4" stroke-linejoin="round"/></svg><div class="m">过去一年的价格</div>');
  }
  function assetTip(x) {
    var st = x.x.st, extra = [];
    var ex = MD.defs.filter(function (d) { return d.vals[x.a.k]; }).slice(0, 4).map(function (d) { var r = d.vals[x.a.k]; return esc(d.short) + ' ' + esc(mVal(d, r.v)) + (r.p != null ? Tn('（') + pLong(r.p) + Tn('）') : ''); });
    var rows = WINS.map(function (w) {
      var r = st.r[w.key], zz = x.x.z[w.key][N - 1];
      return '<tr' + (sel.indexOf(w.key) < 0 ? ' class="off"' : '') + '><td class="m">' + esc(w.label) + '</td><td class="num ' + tone(r) + '">' + pct(r, true) + Tn('</td><td class="m">趋势度</td><td class="num">') + fS(zz) + '</td></tr>';
    }).join('');
    if (st.dd != null) extra.push(Tn('离一年高点 ') + pct(st.dd));
    if (st.r2 != null) extra.push(Tn('半年直线度 ') + Math.round(st.r2 * 100) + '%');
    return '<div class="t">' + esc(x.a.name) + '<span class="s lv-' + x.lv + '">' + TXT.word[x.lv] + ' ' + fS(x.s) + '</span></div>' +
      '<div class="m">' + esc(x.a.rep) + '</div><table>' + rows + '</table>' +
      (extra.length ? '<div class="m">' + extra.join(' · ') + '</div>' : '') +
      (x.dir != null ? '<div class="m">' + streakTxt(x) + '</div>' : '') +
      (ex.length ? '<div class="m">' + ex.join(' · ') + '</div>' : '') + sparkSvg(st.spark) + '<div class="m">' + TXT.clickHint + '</div>';
  }
  function groupTip(g) {
    var list = cur.R.filter(function (x) { return inGroup(x.a,g); }).sort(function (a, b) { return (b.s == null ? -99 : b.s) - (a.s == null ? -99 : a.s); });
    var u = list.filter(function (x) { return x.dir === 1; }).length, d = list.filter(function (x) { return x.dir === -1; }).length;
    return '<div class="t">' + esc(gName(g)) + Tn('</div><div class="m">向上 ') + u + Tn(' · 没有方向 ') + (list.length - u - d) + Tn(' · 向下 ') + d + '</div><table>' + list.map(function (x) { return '<tr><td><i class="sw lv-' + x.lv + '"></i>' + esc(x.a.name) + '</td><td class="num">' + fS(x.s) + '</td></tr>'; }).join('') + '</table>';
  }
  function setupTips() {
    document.addEventListener('mouseover', function (e) {
      var t = e.target && e.target.closest ? e.target.closest('[data-k],[data-grp],[data-v],[data-mac]') : null;
      if (!t) { if (tipK) { tipK = null; hideTip(); setHL(null); } return; }
      var mc = t.getAttribute('data-mac');
      if (mc != null) { if (tipK !== 'm:' + mc && hasOwn(MACID, mc)) { tipK = 'm:' + mc; showTip(macTip(MACID[mc]), e); setHL(null); } return; }
      var vv = t.getAttribute('data-v');
      if (vv != null) { if (tipK !== 'v:' + vv) { tipK = 'v:' + vv; var v = VIEWS[+vv]; showTip('<div class="t">' + esc(v.date) + ' · ' + (v.by === 'me' ? Tn('我') : 'Driven') + '</div><div class="vt">' + esc(v.text) + '</div>', e); setHL(null); } return; }
      var g = t.getAttribute('data-grp'), k = g ? 'grp:' + g : t.getAttribute('data-k');
      if (t.dataset.change) {
        if (tipK === 'move:'+k) return;
        tipK = 'move:'+k;
        showTip('<div class="t">'+esc(RK[k].a.name)+'</div><div class="m">'+esc(t.dataset.change)+'</div>', e);
        setHL(k);
        return;
      }
      if (k === tipK) return;
      if (g) { tipK = k; showTip(groupTip(g), e); setHL(null); return; }
      if (!RK[k]) return;
      tipK = k; showTip(assetTip(RK[k]), e); setHL(k);
    });
    document.addEventListener('click', function (e) {
      var el = e.target && e.target.closest ? e.target : null;
      if (!el || el.closest('a,button,#drawer,.ctrl')) return;
      var t = el.closest('[data-grp],[data-ogrp]');
      if (t) {
        var g = t.getAttribute('data-grp') || t.getAttribute('data-ogrp');
        closeDrawer();
        if(g==='中国'){if(DESK)dkGo('s-china');else $('s-china').scrollIntoView();return;}
        if(DESK){
          var gi=GROUPS.findIndex(function(x){return x[0]===g});
          if(gi>=0){var sub=document.querySelector('#dkToc .dk-sub');if(sub.getAttribute('aria-expanded')!=='true')sub.click();dkGo('dk-g-'+gi)}
          return;
        }
        $(COLS1.some(function (c) { return c.indexOf(g) >= 0; }) ? 's-groups' : 's-groups2').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' });
        return;
      }
      var o = el.closest('[data-open],[data-k]');
      if (o) openDrawer(o.getAttribute('data-open') || o.getAttribute('data-k'));
    });
    document.addEventListener('keydown', function (e) {
      var t = e.target;
      if ((e.key === 'Enter' || e.key === ' ') && t && t.getAttribute && t.getAttribute('role') === 'button' && t.getAttribute('data-k')) { e.preventDefault(); openDrawer(t.getAttribute('data-k')); }
    });
    document.addEventListener('mousemove', function (e) { if (tipK) moveTip(e); });
    window.addEventListener('scroll', function () { if (tipK) { tipK = null; hideTip(); setHL(null); } }, { passive: true });
  }

  /* ---------- 动效 ---------- */
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function reveal(el) {
    el.classList.remove('pre');
    el.querySelectorAll('[data-draw]').forEach(function (p) { p.style.strokeDashoffset = '0'; });
  }
  function setupReveal() {
    if (DESK || reduce || !('IntersectionObserver' in window)) return;
    var vh = window.innerHeight;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        io.unobserve(e.target); reveal(e.target);
        e.target.querySelectorAll('.pre').forEach(function (d) { io.unobserve(d); reveal(d); });
        if (heatArmed && e.target.contains($('heat'))) { heatArmed = false; heatClips.forEach(sweep); }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    document.querySelectorAll('[data-reveal]').forEach(function (el) {
      if (el.getBoundingClientRect().top < vh * 0.9) return;
      el.classList.add('pre');
      el.querySelectorAll('[data-draw]').forEach(function (p) { p.style.strokeDashoffset = '1'; });
      if (el.contains($('heat')) && heatClips.length) { heatArmed = true; heatClips.forEach(function (c) { c.setAttribute('width', 0); }); }
      io.observe(el);
    });
  }
  function setupScroll() {
    var hero = $('heroWrap'), bar = $('bar'), ticking = false;
    function onScroll() {
      ticking = false;
      var y = window.scrollY || document.documentElement.scrollTop, h = window.innerHeight, docH = document.documentElement.scrollHeight - h;
      bar.style.transform = 'scaleX(' + (docH > 0 ? Math.min(1, y / docH) : 0) + ')';
      if (!reduce && !DESK) { var p = Math.max(0, Math.min(1, y / h)); hero.style.transform = 'translate3d(0,' + (-p * 9).toFixed(2) + 'vh,0) scale(' + (1 - p * 0.05).toFixed(4) + ')'; hero.style.opacity = (1 - p * 0.9).toFixed(3); }
    }
    window.addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
    onScroll();
  }
  function setupDots() {
    if (DESK) return;   /* 电脑端用左侧目录，不要圆点 */
    var screens = Array.prototype.slice.call(document.querySelectorAll('[data-screen]')).filter(function (s) { return !s.hidden; });
    var nav = $('dots');
    nav.innerHTML = screens.map(function (s, i) { return '<button type="button" aria-label="' + esc(s.getAttribute('data-name')) + '" data-i="' + i + '"></button>'; }).join('');
    var btns = nav.querySelectorAll('button');
    btns.forEach(function (b) { b.addEventListener('click', function () { screens[+b.getAttribute('data-i')].scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' }); }); });
    if (!('IntersectionObserver' in window)) return;
    var io = new IntersectionObserver(function (entries) { entries.forEach(function (e) { if (e.isIntersecting) { var i = screens.indexOf(e.target); btns.forEach(function (b, j) { b.classList.toggle('on', j === i); }); } }); }, { threshold: 0.5 });
    screens.forEach(function (s) { io.observe(s); });
    if (btns[0]) btns[0].classList.add('on');
  }
  function paintBg() {
    var i = 0;
    document.querySelectorAll('[data-screen]').forEach(function (s) {
      s.classList.remove('bg-paper', 'bg-mist');
      if (!s.hidden) s.classList.add(i++ % 2 ? 'bg-mist' : 'bg-paper');
    });
  }
  function setupCtrl() {
    var bar = document.querySelector('.ctrl'), more = $('ctrlMore');
    if (!bar) return;
    function measure() { var r = bar.getBoundingClientRect(); document.documentElement.style.setProperty('--ctrlh', Math.ceil(r.bottom) + 'px'); }
    function shut() { if (bar.classList.contains('open')) { bar.classList.remove('open'); if (more) more.setAttribute('aria-expanded', 'false'); } }
    if (more) {
      more.addEventListener('click', function () { var o = bar.classList.toggle('open'); more.setAttribute('aria-expanded', String(o)); });
      document.addEventListener('click', function (e) { if (bar.classList.contains('open') && !(bar.contains && bar.contains(e.target))) shut(); });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape') shut(); });
    }
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('load', measure);
    if (window.ResizeObserver) new window.ResizeObserver(measure).observe(bar);
    if (document.fonts && document.fonts.ready && document.fonts.ready.then) document.fonts.ready.then(measure);
    window.__ctrlMeasure = measure;
  }
  function setupTone() {
    var btn = $('tone'), KEY = 'gtm-tone';
    function apply(us) { document.body.classList.toggle('tone-us', us); btn.textContent = us ? Tn('绿涨红跌') : Tn('红涨绿跌'); btn.setAttribute('aria-pressed', us ? 'true' : 'false'); }
    var us = false;
    try { us = window.localStorage.getItem(KEY) === 'us'; } catch (e) { us = false; }
    apply(us);
    btn.addEventListener('click', function () { us = !us; apply(us); try { window.localStorage.setItem(KEY, us ? 'us' : 'cn'); } catch (e) { /* 存不了就算了 */ } });
  }

  /* ---------- 债券的三种趋势：总收益、超额收益（相对现金）、利率驱动（久期 × 收益率变化）。S.bx 有数据才出现 ----------
     趋势度算法和上面 A[] 完全一致（对数涨跌 ÷ 过去 252 日波动 × √窗口天数，选中的窗口取平均），只是换了三条净值序列。 */
  var BXMAP = {"SHY":{"y":["DGS2"],"T":2},"IEI":{"y":["DGS5"],"T":5},"IEF":{"y":["DGS7","DGS10"],"T":8.5},"TLT":{"y":["DGS20","DGS30"],"T":25},"TIP":{"y":["DFII5","DFII10"],"T":7},"LQD":{"y":["DGS10"],"T":10,"oas":"BAMLC0A0CM"},"HYG":{"y":["DGS3"],"T":3,"oas":"BAMLH0A0HYM2"},"EMB":{"y":["DGS7"],"T":7,"oas":"BAMLEMCBPIOAS"}};
  var BONDVAL = {"reg":{"低利率":{"SHY":{"n":2561,"trUp":57,"rtUp":23,"coupon":0,"agTR":55,"agRT":76},"IEI":{"n":2561,"trUp":46,"rtUp":26,"coupon":0,"agTR":81,"agRT":86},"IEF":{"n":2561,"trUp":42,"rtUp":26,"coupon":0,"agTR":84,"agRT":90},"TLT":{"n":2561,"trUp":35,"rtUp":25,"coupon":0,"agTR":88,"agRT":94}},"持续加息":{"SHY":{"n":1102,"trUp":39,"rtUp":0,"coupon":26,"agTR":37,"agRT":75},"IEI":{"n":582,"trUp":6,"rtUp":1,"coupon":0,"agTR":76,"agRT":87},"IEF":{"n":1102,"trUp":18,"rtUp":2,"coupon":0,"agTR":67,"agRT":90},"TLT":{"n":1102,"trUp":22,"rtUp":12,"coupon":0,"agTR":83,"agRT":93}},"持续降息":{"SHY":{"n":794,"trUp":98,"rtUp":66,"coupon":0,"agTR":52,"agRT":84},"IEI":{"n":678,"trUp":78,"rtUp":47,"coupon":0,"agTR":68,"agRT":95},"IEF":{"n":794,"trUp":71,"rtUp":49,"coupon":0,"agTR":78,"agRT":95},"TLT":{"n":794,"trUp":49,"rtUp":35,"coupon":0,"agTR":88,"agRT":94}},"高利率横盘":{"SHY":{"n":568,"trUp":98,"rtUp":18,"coupon":20,"agTR":14,"agRT":82},"IEI":{"n":396,"trUp":46,"rtUp":11,"coupon":0,"agTR":48,"agRT":89},"IEF":{"n":568,"trUp":36,"rtUp":11,"coupon":0,"agTR":59,"agRT":93},"TLT":{"n":568,"trUp":20,"rtUp":7,"coupon":0,"agTR":76,"agRT":93}},"收益率曲线倒挂":{"SHY":{"n":784,"trUp":62,"rtUp":10,"coupon":12,"agTR":40,"agRT":81},"IEI":{"n":546,"trUp":22,"rtUp":8,"coupon":0,"agTR":76,"agRT":87},"IEF":{"n":784,"trUp":25,"rtUp":10,"coupon":0,"agTR":73,"agRT":91},"TLT":{"n":784,"trUp":17,"rtUp":8,"coupon":0,"agTR":86,"agRT":94}},"政策预期反转":{"SHY":{"n":223,"trUp":76,"rtUp":33,"coupon":4,"agTR":40,"agRT":80},"IEI":{"n":191,"trUp":43,"rtUp":13,"coupon":0,"agTR":61,"agRT":84},"IEF":{"n":223,"trUp":35,"rtUp":16,"coupon":0,"agTR":68,"agRT":95},"TLT":{"n":223,"trUp":25,"rtUp":13,"coupon":0,"agTR":81,"agRT":94}}},"lead":{"start":"2003-07-30","end":"2026-12-11","cashBil":"0.13","cashSg":"0.10","cashAgree":"98%–100%"},"dur":[{"k":"SHY","b":"1.62","d":"1.95","ag":77,"agT":44},{"k":"IEI","b":"4.12","d":"4.70","ag":87,"agT":74},{"k":"IEF","b":"7.07","d":"7.46","ag":91,"agT":76},{"k":"TLT","b":"15.96","d":"16.36","ag":94,"agT":84}]};
  var BTXT_ZH = {
    eyebrow: '债券的三种趋势',
    btns: [['all', '三套并排'], ['tr', '总收益'], ['er', '超额收益'], ['rt', '利率驱动']],
    lens: { tr: '总收益趋势', er: '超额收益趋势', rt: '利率驱动趋势', os: '利差驱动趋势' },
    lensShort: { tr: '总收益', er: '超额收益', rt: '利率驱动', os: '利差驱动' },
    lensDesc: { tr: '复权价格，含票息和分红再投资', er: '相对 SGOV 的净值，扣掉现金收益', rt: '−久期 × 收益率变化，不含票息', os: '−久期 × 信用利差变化' },
    colAsset: '资产', colState: '综合状态', ref: '参考，不计入主样本', na: '数据不足',
    states: { bull: ['全面债券牛市', '总收益、超额收益、利率驱动都向上'], coupon: ['票息支撑型上涨', '总收益向上，但利率驱动向下，靠票息撑着'], short: ['久期收益不足', '总收益为正，但跑不赢现金'], improve: ['利率环境改善', '利率驱动向上，总收益或超额收益还没跟上'], bear: ['全面债券熊市', '三套趋势都向下'], mixed: ['趋势分化或震荡', '没有形成共振'] },
    head: function (c) {
      var s = '债券的趋势要拆开看：' + c.n + ' 只里，总收益向上 ' + c.tr + ' 只，超额收益向上 ' + c.er + ' 只，利率驱动向上 ' + c.rt + ' 只。';
      if (c.coupon.length) s += c.coupon.join('、') + '是票息支撑型上涨：总收益向上，利率驱动向下。';
      else if (c.bear.length) s += c.bear.join('、') + '三套趋势都向下。';
      else if (c.bull.length) s += c.bull.join('、') + '三套趋势都向上。';
      return s;
    },
    sub: function (lab, yd) { return '按 ' + lab + '算，和上面各屏同一套趋势度。超额收益 = 债券 ETF 相对 SGOV 的净值；利率驱动 = −久期 × 国债收益率变化，只反映利率变动的价格影响，不含票息。收益率最新一期是 ' + yd + '。'; },
    colAux: ['近 20 日', '近 60 日', '近 120 日', '近 250 日'], colMom: '波动调整动量', colMa: '均线排列', colR2: '半年直线度', colChg: '方向和近期变化',
    maName: { bull: '多头排列', bear: '空头排列', mix: '缠绕' }, slope: '斜率',
    since: function (d, n, from) { return '自 ' + d.slice(5) + ' 起 ' + n + ' 期' + (from ? '，此前' + from : ''); },
    sinceOpen: function (n) { return '至少 ' + n + ' 期'; }, justTurned: '刚换方向',
    ycap: '收益率变化', pxEff: '价格影响',
    auxNote: '近 20、60、120、250 个交易日：总收益、超额收益看净值涨跌；利率驱动看收益率变化（bp）和按久期折算的价格影响。波动调整动量 = 近 120 日对数涨跌 ÷（近 120 日日波动 × √120）。均线用 20、60、120 日，现价 > 20 日 > 60 日 > 120 日为多头排列，反过来为空头排列，其余为缠绕，斜率是 60 日均线 20 日的变化。半年直线度是近 126 日对数净值对时间回归的 R²。',
    dSec: '债券三套趋势', dWin: '各周期趋势度', dNow: '现在', dAgo: '60 日前', dSel: '选中窗口',
    dAux: '辅助指标', dCharts: '走势', cA: 'ETF 与现金（起点 = 1）', cB: '相对现金的超额收益净值', cC: '对应期限国债收益率（%）', cC2: '信用利差 OAS（%）', cD: '三套趋势度（选中窗口）',
    legETF: 'ETF 复权价格', legCash: '现金 SGOV', legER: '超额收益净值', legY: '收益率', legOAS: 'OAS', legTR: '总收益', legRT: '利率驱动', legOS: '利差驱动', legER2: '超额收益',
    dDiv: '三套趋势出现分歧的区间', dDivNone: '这段历史里没有持续 5 个交易日以上的分歧（一套向上、另一套向下）。', dDivDays: function (n, tot) { return '分歧的交易日占 ' + n + ' / ' + tot + '；下面是持续 5 日以上的区间，组合是区间最后一天的方向（总收益 / 超额 / 利率驱动）。'; },
    dChg: '综合状态的变化', dChgNone: '这段历史里综合状态没有变化。',
    refG: '债券 · 参考，不计入主样本', refNote: 'IEI 只用于债券三口径对照，不在主样本里，其他屏和观点打分都不包含它。',
    dir: { '1': '↑', '0': '—', '-1': '↓' },
    mapTxt: { SHY: '2 年期', IEI: '5 年期', IEF: '7 年期与 10 年期的平均', TLT: '20 年期与 30 年期的平均', TIP: '5 年期与 10 年期实际收益率的平均', LQD: '10 年期', HYG: '3 年期', EMB: '7 年期' },
    oasTxt: { LQD: 'ICE BofA 美国投资级企业债 OAS', HYG: 'ICE BofA 美国高收益债 OAS', EMB: 'ICE BofA 新兴市场企业债 OAS（代理，不是 EMB 的实际基准）' },
    methodT: '计算口径、数据来源和历史验证',
    method: function (asOf) {
      return [
        ['三套净值', '总收益：ETF 复权收盘价（Driven，复权含分红再投资），和各屏用的是同一批数据。超额收益：NAV_ER = NAV_债券ETF ÷ NAV_现金，两条净值取同一起始日标准化为 1；现金用 SGOV 的复权价格（0—3 个月美债 ETF，2020-05-28 上市，覆盖看板的全部历史）。利率驱动：每天的价格影响 = −前一天久期 × 当天收益率变化，连乘成模拟净值，只反映利率变动，不含票息；久期用平价债券（半年付息）的修正久期，按对应期限和前一天的收益率现算，没有 ETF 的历史有效久期，所以是近似。'],
        ['期限映射', 'SHY：2 年期；IEI：5 年期；IEF：7 年期与 10 年期收益率的平均（按 8.5 年算久期）；TLT：20 年期与 30 年期的平均（按 25 年算久期）；TIP：5 年期与 10 年期实际收益率的平均（按 7 年）；LQD：10 年期；HYG：3 年期；EMB：7 年期。收益率是美国财政部固定期限国债收益率（FRED H.15 / Driven 国债收益率曲线，两个来源在重叠日完全一致）。久期的绝对大小不影响趋势度（趋势度是对数涨跌除以自己的波动，同比例放大缩小会抵消），影响的只是价格影响的百分数。'],
        ['信用债的利差', 'LQD、HYG、EMB 另外有「利差驱动趋势」：−久期 × OAS 变化。OAS 是 ICE BofA 指数的期权调整利差（FRED），FRED 只提供近 3 年，所以更早的日子没有这一列；EMB 用的是新兴市场企业债指数的 OAS，不是 EMB（主权为主）的实际基准，只是代理。'],
        ['趋势度和状态', '趋势度 = 对数涨跌 ÷（过去 252 个日对数收益的样本标准差 × √窗口天数），按顶部观察周期计算，复合模式等权，和各屏完全一样；±0.5 内中性，±1.25 外强势。综合状态只看三套趋势的方向，优先级从上到下：全面牛市（三套都向上）、全面熊市（三套都向下）、票息支撑型上涨（总收益向上且利率驱动向下）、久期收益不足（总收益向上且超额收益向下）、利率环境改善（利率驱动向上，但不是三套都向上）、其余是分化或震荡。不是因为价格涨了就判牛市。'],
        ['数据覆盖和缺失值', '每个数据日 ' + asOf + '。ETF 在上市前是空值；国债收益率在债市休市日沿用前一个值，最新一天的收益率如果当天还没公布，沿用上一个观察值并在上方标明日期；OAS 同样沿用。任何一条需要的序列在某一天缺失，那一天的趋势度是空，页面显示「—」，不拿别的数补。所有信号只用计算当天已经有的数据，窗口只向前看。'],
        ['还没做的', '没有取到 ETF 的历史有效久期和完整收益率曲线，所以没有做关键利率久期；利率驱动用的是单一期限收益率的久期近似。信用债的利差部分只有近 3 年的数据。']
      ];
    },
    valT: '历史验证（预先算好，不每天更新）',
    valLead: function (v) { return '用 ' + v.start + ' 至 ' + v.end + ' 的真实数据，对 SHY、IEI、IEF、TLT 比较三套趋势。现金在这段历史里用 3 个月国库券（FRED DTB3）累计指数代理：它和 BIL 年化差 ' + v.cashBil + ' 个百分点、和 SGOV 差 ' + v.cashSg + ' 个百分点，用 SGOV 或用这个代理算出的超额趋势方向有 ' + v.cashAgree + ' 一致。'; },
    valDur: function (v) { return '久期近似检验：不复权价格的日涨跌对收益率变化的回归斜率是 ' + v.map(function (r) { return r.k + ' ' + r.b + '（平价久期均值 ' + r.d + '）'; }).join('、') + '，利率驱动净值的趋势和不复权价格的趋势在全样本里方向一致 ' + v.map(function (r) { return r.k + ' ' + r.ag + '%'; }).join('、') + '，总收益只有 ' + v.map(function (r) { return r.k + ' ' + r.agT + '%'; }).join('、') + '。'; },
    valCols: ['环境', '资产', '天数', '总收益向上', '利率驱动向上', '总收益向上而利率驱动向下', '与不复权价格趋势一致（总收益 → 利率驱动）'],
    valNote: '「一致」指趋势度三档方向（向上、中性、向下）和不复权价格的趋势度相同；不复权价格只含价格变动、不含分红，近似资本利得。环境按 3 个月国库券利率和国债收益率划分：低利率 = 利率低于 0.5%；持续加息 / 降息 = 近 126 日变化 ≥ +0.5 / ≤ −0.5 个百分点；高利率横盘 = 利率 ≥ 3% 且近 126 日变化不到 0.25 个百分点；曲线倒挂 = 10 年期低于 2 年期；政策预期反转 = 2 年期收益率前后两个 63 日变化方向相反且各不小于 0.4 个百分点。同一天可以属于几个环境。',
    regNames: { '低利率': '低利率', '持续加息': '持续加息', '持续降息': '持续降息', '高利率横盘': '高利率横盘', '收益率曲线倒挂': '收益率曲线倒挂', '政策预期反转': '政策预期反转' },
    srcLine: '数据：ETF 价格 Driven；国债收益率、实际收益率、OAS：美国财政部 / ICE BofA，经 FRED（St. Louis Fed）；SGOV 现金：Driven。'
  };
  var BTXT_EN = {
    eyebrow: 'Three trend lenses for bonds',
    btns: [['all', 'All three'], ['tr', 'Total return'], ['er', 'Excess return'], ['rt', 'Rate-driven']],
    lens: { tr: 'Total-return trend', er: 'Excess-return trend', rt: 'Rate-driven trend', os: 'Spread-driven trend' },
    lensShort: { tr: 'Total return', er: 'Excess return', rt: 'Rate-driven', os: 'Spread-driven' },
    lensDesc: { tr: 'Adjusted price, includes coupons and reinvested distributions', er: 'Net value relative to SGOV, cash return removed', rt: '−duration × yield change, excludes coupons', os: '−duration × credit-spread change' },
    colAsset: 'Asset', colState: 'Combined state', ref: 'Reference, outside the main universe', na: 'Not enough data',
    states: { bull: ['Broad bond bull market', 'Total return, excess return and rate-driven trends all up'], coupon: ['Carry-supported gain', 'Total return up while the rate-driven trend is down: coupons are carrying it'], short: ['Duration payoff lacking', 'Total return is positive but it is not beating cash'], improve: ['Rate backdrop improving', 'Rate-driven trend up; total or excess return has not followed yet'], bear: ['Broad bond bear market', 'All three trends are down'], mixed: ['Divergent or range-bound', 'No agreement among the three'] },
    head: function (c) {
      var s = 'Bond trends need to be split: of ' + c.n + ' bond funds, total return is up for ' + c.tr + ', excess return for ' + c.er + ', and the rate-driven trend for ' + c.rt + '. ';
      if (c.coupon.length) s += c.coupon.join(', ') + (c.coupon.length > 1 ? ' are' : ' is') + ' a carry-supported gain: total return up, rate-driven trend down.';
      else if (c.bear.length) s += c.bear.join(', ') + ': all three trends are down.';
      else if (c.bull.length) s += c.bull.join(', ') + ': all three trends are up.';
      return s;
    },
    sub: function (lab, yd) { return 'Windows: ' + lab + ', the same trend strength as every other screen. Excess return = the bond ETF relative to SGOV; rate-driven = −duration × change in the Treasury yield, the price effect of rates only, no coupons. Latest yield observation: ' + yd + '.'; },
    colAux: ['20 days', '60 days', '120 days', '250 days'], colMom: 'Vol-adjusted momentum', colMa: 'Moving averages', colR2: 'Half-year straightness', colChg: 'Direction and recent change',
    maName: { bull: 'Bullish stack', bear: 'Bearish stack', mix: 'Tangled' }, slope: 'slope',
    since: function (d, n, from) { return 'since ' + d.slice(5) + ', ' + n + ' period(s)' + (from ? '; before that ' + from : ''); },
    sinceOpen: function (n) { return 'at least ' + n + ' period(s)'; }, justTurned: 'Just turned',
    ycap: 'Yield change', pxEff: 'price effect',
    auxNote: 'Over the past 20, 60, 120 and 250 trading days: total and excess return use the change in net value; rate-driven uses the yield change (bp) and the price effect implied by duration. Vol-adjusted momentum = 120-day log change ÷ (120-day daily volatility × √120). Moving averages are 20, 60 and 120 days: price > 20-day > 60-day > 120-day is a bullish stack, the reverse is bearish, anything else is tangled; the slope is the 20-day change of the 60-day average. Half-year straightness is the R² of log net value against time over the last 126 days.',
    dSec: 'Three bond trends', dWin: 'Trend strength by window', dNow: 'Now', dAgo: '60 days ago', dSel: 'Selected windows',
    dAux: 'Supporting indicators', dCharts: 'Charts', cA: 'ETF and cash (start = 1)', cB: 'Excess-return net value relative to cash', cC: 'Matching Treasury yield (%)', cC2: 'Credit spread OAS (%)', cD: 'Three trend strengths (selected windows)',
    legETF: 'ETF adjusted price', legCash: 'Cash SGOV', legER: 'Excess-return net value', legY: 'Yield', legOAS: 'OAS', legTR: 'Total return', legRT: 'Rate-driven', legOS: 'Spread-driven', legER2: 'Excess return',
    dDiv: 'Periods when the three trends disagree', dDivNone: 'No disagreement (one trend up, another down) lasted 5 trading days or more in this history.', dDivDays: function (n, tot) { return 'Disagreement on ' + n + ' of ' + tot + ' days; below are the stretches of 5 days or more, with the directions on the last day (total / excess / rate-driven).'; },
    dChg: 'Changes in the combined state', dChgNone: 'The combined state has not changed in this history.',
    refG: 'Bonds · reference, outside the main universe', refNote: 'IEI is used only for the three-lens comparison; it is not in the main universe and no other screen or view scoring includes it.',
    dir: { '1': '↑', '0': '—', '-1': '↓' },
    mapTxt: { SHY: '2-year', IEI: '5-year', IEF: 'average of 7-year and 10-year', TLT: 'average of 20-year and 30-year', TIP: 'average of 5-year and 10-year real yields', LQD: '10-year', HYG: '3-year', EMB: '7-year' },
    oasTxt: { LQD: 'ICE BofA US corporate OAS', HYG: 'ICE BofA US high yield OAS', EMB: 'ICE BofA emerging-markets corporate OAS (a proxy, not the actual EMB benchmark)' },
    methodT: 'Method, data sources and historical validation',
    method: function (asOf) {
      return [
        ['Three net values', 'Total return: the ETF’s adjusted close (Driven; adjusted for reinvested distributions), the same data every screen uses. Excess return: NAV_ER = NAV_bond ETF ÷ NAV_cash, both standardized to 1 on the same start date; cash is the adjusted price of SGOV (0–3 month Treasury ETF, listed 2020-05-28, covering the whole history on this board). Rate-driven: each day’s price effect = −previous day’s duration × that day’s yield change, compounded into a simulated net value that reflects rate moves only, with no coupons; duration is the modified duration of a par bond (semi-annual coupons) at the matching maturity and the previous day’s yield. There is no historical effective duration for the ETFs, so this is an approximation.'],
        ['Maturity mapping', 'SHY: 2-year; IEI: 5-year; IEF: average of the 7-year and 10-year yields (8.5-year duration basis); TLT: average of the 20-year and 30-year (25-year basis); TIP: average of the 5-year and 10-year real yields (7-year); LQD: 10-year; HYG: 3-year; EMB: 7-year. Yields are US Treasury constant-maturity yields (FRED H.15 / Driven yield curve, identical on overlapping days). The size of the duration does not change trend strength (it is a log change divided by its own volatility, so scaling cancels); it only changes the percentage price effect.'],
        ['Credit spreads', 'LQD, HYG and EMB also get a spread-driven trend: −duration × change in OAS. OAS is the ICE BofA option-adjusted spread from FRED, which only provides the last 3 years, so earlier days have no such column; EMB uses the emerging-markets corporate index OAS, not the actual EMB benchmark (mostly sovereign), as a proxy only.'],
        ['Trend strength and states', 'Trend strength = log change ÷ (sample standard deviation of the last 252 daily log returns × √window days), using the observation period at the top (equal weights in Blend mode), exactly as on every other screen; within ±0.5 is neutral, beyond ±1.25 is strong. The combined state uses only the directions of the three trends, in this priority: broad bull (all three up), broad bear (all three down), carry-supported gain (total return up and rate-driven down), duration payoff lacking (total return up and excess return down), rate backdrop improving (rate-driven up but not all three up), otherwise divergent or range-bound. A rising price alone is never called a bull market.'],
        ['Coverage and missing values', 'Data date ' + asOf + '. ETFs are empty before they list; Treasury yields carry the previous value on bond-market holidays, and if the latest day’s yield is not published yet the last observation is carried and its date is shown above; OAS is carried the same way. If any needed series is missing on a day, that day’s trend strength is empty and the page shows “—”; nothing is filled in from other numbers. Every signal uses only data available on the calculation day; windows look backward only.'],
        ['Not done', 'Historical effective durations and the full yield curve are not available, so there are no key-rate durations; the rate-driven trend uses a duration approximation from a single maturity. The credit-spread part has only 3 years of data.']
      ];
    },
    valT: 'Historical validation (precomputed, not updated daily)',
    valLead: function (v) { return 'Real data from ' + v.start + ' to ' + v.end + ', comparing the three trends for SHY, IEI, IEF and TLT. Over this history cash is proxied by an accrual index of the 3-month T-bill rate (FRED DTB3): it differs from BIL by ' + v.cashBil + ' percentage points a year and from SGOV by ' + v.cashSg + ', and the excess-return direction computed with SGOV or with the proxy agrees ' + v.cashAgree + ' of the time.'; },
    valDur: function (v) { return 'Duration check: regressing the daily change of the unadjusted price on the yield change gives a slope of ' + v.map(function (r) { return r.k + ' ' + r.b + ' (mean par-bond duration ' + r.d + ')'; }).join(', ') + '. Over the full sample the rate-driven trend points the same way as the unadjusted-price trend on ' + v.map(function (r) { return r.k + ' ' + r.ag + '%'; }).join(', ') + ' of days; total return only ' + v.map(function (r) { return r.k + ' ' + r.agT + '%'; }).join(', ') + '.'; },
    valCols: ['Regime', 'Asset', 'Days', 'Total return up', 'Rate-driven up', 'Total up while rate-driven down', 'Agreement with unadjusted-price trend (total return → rate-driven)'],
    valNote: '“Agreement” means the three-level direction (up, neutral, down) of the trend strength equals that of the unadjusted price, which has price changes only and no distributions, so it approximates capital gains. Regimes use the 3-month T-bill rate and Treasury yields: low rates = rate below 0.5%; hiking / cutting = 126-day change ≥ +0.5 / ≤ −0.5 points; high-rate plateau = rate ≥ 3% and 126-day change under 0.25 points; inverted curve = 10-year below 2-year; policy-expectation reversal = the two consecutive 63-day changes in the 2-year yield have opposite signs and each at least 0.4 points. A day can belong to several regimes.',
    regNames: { '低利率': 'Low rates', '持续加息': 'Sustained hikes', '持续降息': 'Sustained cuts', '高利率横盘': 'High-rate plateau', '收益率曲线倒挂': 'Inverted curve', '政策预期反转': 'Policy-expectation reversal' },
    srcLine: 'Data: ETF prices from Driven; Treasury yields, real yields and OAS: US Treasury / ICE BofA via FRED (St. Louis Fed); SGOV cash: Driven.'
  };
  var BT = LANG === 'en' ? BTXT_EN : BTXT_ZH;
  var bxMode = 'all', BXD = null;
  function bxLogs(c) { var n = c.length, lp = new Array(n), last = null, i; for (i = 0; i < n; i++) { var v = c[i]; if (v != null && v > 0) last = Math.log(v); lp[i] = last; } return lp; }
  function bxSd(lp) {
    var n = lp.length, rr = new Array(n), sd = new Array(n), i, s1 = 0, s2 = 0, cnt = 0; rr[0] = null;
    for (i = 1; i < n; i++) rr[i] = (lp[i] != null && lp[i - 1] != null) ? lp[i] - lp[i - 1] : null;
    for (i = 0; i < n; i++) {
      sd[i] = null;
      if (rr[i] != null) { s1 += rr[i]; s2 += rr[i] * rr[i]; cnt++; }
      var j = i - VOLN; if (j >= 1 && rr[j] != null) { s1 -= rr[j]; s2 -= rr[j] * rr[j]; cnt--; }
      if (i >= VOLN && cnt >= VOLN * 0.8) { var m = s1 / cnt; sd[i] = Math.sqrt(Math.max((s2 - cnt * m * m) / (cnt - 1), 1e-12)); }
    }
    return sd;
  }
  function bxZ(c) {
    var lp = bxLogs(c), sd = bxSd(lp), z = {};
    WINS.forEach(function (w) { var arr = new Array(N); for (var t = 0; t < N; t++) arr[t] = (t >= START && lp[t] != null && lp[t - w.n] != null && sd[t]) ? (lp[t] - lp[t - w.n]) / (sd[t] * Math.sqrt(w.n)) : null; z[w.key] = arr; });
    return { lp: lp, sd: sd, z: z };
  }
  function bxDur(yPct, T) { var y = yPct / 100; if (!(y > 1e-4)) return T; return (1 - Math.pow(1 + y / 2, -2 * T)) / y; }
  function bxNav(yArr, T) {
    var n = yArr.length, nav = new Array(n), i, cur = null;
    for (i = 0; i < n; i++) {
      if (yArr[i] == null) { nav[i] = cur; continue; }
      if (cur == null) { cur = 1; nav[i] = cur; continue; }
      if (yArr[i - 1] == null) { nav[i] = cur; continue; }
      cur = cur * (1 - bxDur(yArr[i - 1], T) * (yArr[i] - yArr[i - 1]) / 100); nav[i] = cur;
    }
    return nav;
  }
  function bxNavS(oas, yArr, T) {
    var n = oas.length, nav = new Array(n), i, cur = null;
    for (i = 0; i < n; i++) {
      if (oas[i] == null) { nav[i] = cur; continue; }
      if (cur == null) { cur = 1; nav[i] = cur; continue; }
      if (oas[i - 1] == null || yArr[i - 1] == null) { nav[i] = cur; continue; }
      cur = cur * (1 - bxDur(yArr[i - 1], T) * (oas[i] - oas[i - 1]) / 100); nav[i] = cur;
    }
    return nav;
  }
  function bxRatio(a, b) { var n = a.length, out = new Array(n), base = null, i; for (i = 0; i < n; i++) { if (a[i] != null && b[i] != null && b[i] > 0) { if (base == null) base = a[i] / b[i]; out[i] = (a[i] / b[i]) / base; } else out[i] = null; } return out; }
  function bxAvgY(arrs) { var n = arrs[0].length, out = new Array(n), i, k; for (i = 0; i < n; i++) { var t = 0, ok = true; for (k = 0; k < arrs.length; k++) { if (arrs[k][i] == null) { ok = false; break; } t += arrs[k][i]; } out[i] = ok ? t / arrs.length : null; } return out; }
  function bxState(a, b, c) {
    if (a === 1 && b === 1 && c === 1) return 'bull';
    if (a === -1 && b === -1 && c === -1) return 'bear';
    if (a === 1 && c === -1) return 'coupon';
    if (a === 1 && b === -1) return 'short';
    if (c === 1) return 'improve';
    return 'mixed';
  }
  function bxPrep() {
    var X = S.bx; if (!X || !X.cash || !X.cash.c || X.cash.c.length !== N || !X.y) return null;
    var out = { by: {}, order: [], last: X.last || {} };
    ['SHY', 'IEF', 'TLT', 'TIP', 'LQD', 'HYG', 'EMB', 'IEI'].forEach(function (k) {
      var m = BXMAP[k], tr = k === 'IEI' ? (X.etf && X.etf.IEI) : CL[k]; if (!m || !tr || tr.length !== N) return;
      var ys = m.y.map(function (id) { return X.y[id]; }); if (ys.some(function (a) { return !a || a.length !== N; })) return;
      var yy = bxAvgY(ys), er = bxRatio(tr, X.cash.c), rt = bxNav(yy, m.T), oas = (m.oas && X.oas && X.oas[m.oas] && X.oas[m.oas].length === N) ? X.oas[m.oas] : null, os = oas ? bxNavS(oas, yy, m.T) : null;
      var ref = k === 'IEI', nm = ref ? (LANG === 'en' ? 'Intermediate-short Treasuries' : '美债中短端') : RK0(k);
      out.by[k] = { k: k, name: nm, ref: ref, m: m, tr: tr, cash: X.cash.c, er: er, yy: yy, rt: rt, oas: oas, os: os, z: { tr: bxZ(tr), er: bxZ(er), rt: bxZ(rt), os: os ? bxZ(os) : null } };
      out.order.push(k);
    });
    return out.order.length ? out : null;
  }
  function RK0(k) { var i = KIDX[k]; return i == null ? k : A[i].a.name; }
  function bxCalc(book=BXD) {
    return book.order.map(function (k) {
      var o = book.by[k], L = {}, i;
      ['tr', 'er', 'rt', 'os'].forEach(function (id) { if (!o.z[id]) return; var ser = windowSeries(o.z[id],sel), s = ser[N - 1]; L[id] = { ser: ser, s: s, dir: dir3(s), lv: lvl(s) }; });
      var st = new Array(N), dv = new Array(N);
      for (i = 0; i < N; i++) {
        var a = dir3(L.tr.ser[i]), b = dir3(L.er.ser[i]), c = L.rt ? dir3(L.rt.ser[i]) : null;
        if (a == null || b == null || c == null) { st[i] = null; dv[i] = false; } else { st[i] = bxState(a, b, c); dv[i] = Math.max(a, b, c) === 1 && Math.min(a, b, c) === -1; }
      }
      return { o: o, L: L, st: st, dv: dv, state: st[N - 1] };
    });
  }
  function bxChg(nav, n) { var a = nav[N - 1], b = nav[N - 1 - n]; return (a != null && b != null && b > 0) ? a / b - 1 : null; }
  function bxAux(row, id) {
    var o = row.o, nav = id === 'tr' ? o.tr : id === 'er' ? o.er : id === 'rt' ? o.rt : o.os, ys = id === 'os' ? o.oas : o.yy, ch = [20, 60, 120, 250].map(function (n) {
      var bp = (id === 'rt' || id === 'os') && ys && ys[N - 1] != null && ys[N - 1 - n] != null ? (ys[N - 1] - ys[N - 1 - n]) * 100 : null;
      return { r: bxChg(nav, n), bp: bp };
    });
    var lp = bxLogs(nav), t = N - 1, s1 = 0, s2 = 0, k = 0, i, mom = null;
    for (i = t - 119; i <= t; i++) { if (i < 1 || lp[i] == null || lp[i - 1] == null) continue; var r = lp[i] - lp[i - 1]; s1 += r; s2 += r * r; k++; }
    if (k >= 96 && lp[t - 120] != null) { var mu = s1 / k, sdv = Math.sqrt(Math.max((s2 - k * mu * mu) / (k - 1), 1e-12)); mom = (lp[t] - lp[t - 120]) / (sdv * Math.sqrt(120)); }
    function ma(n, at) { var tt = 0, c = 0, j; for (j = at - n + 1; j <= at; j++) { if (j < 0 || nav[j] == null) return null; tt += nav[j]; c++; } return c === n ? tt / n : null; }
    var m20 = ma(20, t), m60 = ma(60, t), m120 = ma(120, t), m60p = ma(60, t - 20), px = nav[t], maS = null;
    if (m20 != null && m60 != null && m120 != null && px != null) maS = (px > m20 && m20 > m60 && m60 > m120) ? 'bull' : ((px < m20 && m20 < m60 && m60 < m120) ? 'bear' : 'mix');
    var x0 = t - 125, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, kk = 0;
    for (i = Math.max(0, x0); i <= t; i++) { if (lp[i] == null) continue; var xx = i - x0, yy = lp[i]; sx += xx; sy += yy; sxx += xx * xx; syy += yy * yy; sxy += xx * yy; kk++; }
    var cxx = sxx - sx * sx / kk, cyy = syy - sy * sy / kk, cxy = sxy - sx * sy / kk, r2 = (kk > 60 && cxx > 0 && cyy > 0) ? (cxy * cxy) / (cxx * cyy) : null;
    var ser = row.L[id].ser, d0 = dir3(ser[t]), n = 0, j2 = t;
    while (j2 >= START && ser[j2] != null && dir3(ser[j2]) === d0) { if(!o.cn || cnData.fresh[o.cn][j2]==='1') n++; j2--; }
    var from = (j2 >= START && ser[j2] != null) ? dir3(ser[j2]) : null;
    return { ch: ch, mom: mom, maS: maS, slope: (m60 != null && m60p != null && m60p > 0) ? m60 / m60p - 1 : null, r2: r2, n: n, since: D[j2 + 1], open: j2 < START, from: from };
  }
  function bxPill(l) { return (!l || l.s == null) ? '<span class="m">—</span>' : '<span class="chip lv-' + l.lv + '">' + TXT.word[l.lv] + '</span> <span class="bs">' + fS(l.s) + '</span>'; }
  function bxStatePill(row) {
    if (row.o.cn && row.state==='coupon') return '<span class="chip lv-f">'+cnStateName(row.o,row.state)+'</span>';
    if (row.o.cn && !row.L.rt) return '<span class="m">'+bt('含转股权','Equity option')+'</span>';
    if (!row.state) return '<span class="m">' + BT.na + '</span>';
    var s = BT.states[row.state], cl = row.state === 'bull' || row.state === 'improve' ? 'lv-u' : (row.state === 'bear' ? 'lv-d' : 'lv-f');
    return '<span class="chip ' + cl + '" title="' + esc(s[1]) + '">' + esc(s[0]) + '</span><small class="bsd">' + esc(s[1]) + '</small>';
  }
  function bxFrom(d) { return d == null ? '' : TXT.dir3[String(d)]; }
  function bxAuxCells(row, id) {
    var a = bxAux(row, id), cells = a.ch.map(function (c) {
      if (c.r == null) return '<td class="num">—</td>';
      var bp = c.bp != null ? '<i>' + fSd(c.bp, 0) + 'bp</i>' : '';
      return '<td class="num ' + tone(c.r) + '">' + pct(c.r, true) + bp + '</td>';
    });
    var ma = a.maS ? BT.maName[a.maS] + (a.slope != null ? ' · ' + BT.slope + ' ' + pct(a.slope, true) : '') : '—';
    var chg = a.since ? (a.open ? BT.sinceOpen(a.n) : BT.since(a.since, a.n, bxFrom(a.from))) : '—';
    return cells.join('') + '<td class="num">' + (a.mom == null ? '—' : fS(a.mom)) + '</td><td>' + esc(ma) + '</td><td class="num">' + (a.r2 == null ? '—' : Math.round(a.r2 * 100) + '%') + '</td><td>' + esc(chg) + '</td>';
  }
  function renderBond(R) {
    if (CNY) cur.cnyRows=bxCalc(CNY);
    var sec = DESK ? $('deskBondTools') : $('s-bond'); if (!sec) { if (BXD) cur.BX = bxCalc(); return; }   /* 电脑端没有债券独立页，归因在详情里 */
    if (!BXD && !CNY) { sec.hidden = true; return; }
    sec.hidden = false;
    if(!DESK)renderBA();
    var local=!!CNY?.by[DESK?drK:screenState.k];
    cur.BX = BXD?bxCalc():[];
    var rows = local ? cur.cnyRows : cur.BX;
    if(local) cnTrendHeading(rows);
    else {
      var main = rows.filter(function (r) { return !r.o.ref; }), c = { n: main.length, tr: 0, er: 0, rt: 0, coupon: [], bear: [], bull: [] };
      main.forEach(function (r) { if (r.L.tr.dir === 1) c.tr++; if (r.L.er.dir === 1) c.er++; if (r.L.rt.dir === 1) c.rt++; if (r.state === 'coupon') c.coupon.push(r.o.name); if (r.state === 'bear') c.bear.push(r.o.name); if (r.state === 'bull') c.bull.push(r.o.name); });
      $('bondHead').textContent = BT.head(c);
      var lab = winLabel(sel), yd = BXD.last.DGS2 || '—';
      $('bondSub').textContent = BT.sub(lab, yd);
      var lg = BXD.last.DFII5 || BXD.last.BAMLC0A0CM; if (lg && lg !== yd) $('bondSub').textContent += (LANG === 'en' ? ' TIPS real yields and credit spreads are as of ' + lg + '.' : ' 实际收益率和信用利差最新一期是 ' + lg + '。');
    }
    $('bondBtns').innerHTML = BT.btns.map(function (b) { return '<button class="fbtn" type="button" data-m="' + b[0] + '" aria-pressed="' + (bxMode === b[0]) + '">' + esc(b[1]) + '</button>'; }).join('');
    var h = [];
    if (bxMode === 'all') {
      h.push('<table class="btab"><thead><tr><th>' + BT.colAsset + '</th><th>' + BT.lens.tr + '</th><th>' + BT.lens.er + '</th><th>' + BT.lens.rt + '</th><th>' + BT.lens.os + '</th><th>' + BT.colState + '</th></tr></thead><tbody>');
      rows.forEach(function (r) {
        h.push('<tr class="bx-r" data-k="' + esc(r.o.k) + '"><td class="bx-n"><b>' + esc(r.o.name) + '</b><i>' + esc(r.o.k) + (r.o.ref ? ' · ' + esc(BT.ref) : '') + '</i></td><td>' + bxPill(r.L.tr) + '</td><td>' + bxPill(r.L.er) + '</td><td>' + bxPill(r.L.rt) + '</td><td>' + (r.L.os ? bxPill(r.L.os) : '<span class="m">—</span>') + '</td><td class="bx-s">' + bxStatePill(r) + '</td></tr>');
      });
      h.push('</tbody></table>');
    } else {
      h.push('<table class="btab"><thead><tr><th>' + BT.colAsset + '</th><th>' + BT.lens[bxMode] + '</th>' + BT.colAux.map(function (t) { return '<th>' + t + '</th>'; }).join('') + '<th>' + BT.colMom + '</th><th>' + BT.colMa + '</th><th>' + BT.colR2 + '</th><th>' + BT.colChg + '</th></tr></thead><tbody>');
      rows.forEach(function (r) { h.push('<tr class="bx-r" data-k="' + esc(r.o.k) + '"><td class="bx-n"><b>' + esc(r.o.name) + '</b><i>' + esc(r.o.k) + (r.o.ref ? ' · ' + esc(BT.ref) : '') + '</i></td><td>' + bxPill(r.L[bxMode]) + '</td>' + (r.L[bxMode]?bxAuxCells(r, bxMode):'<td colspan="8">—</td>') + '</tr>'); });
      h.push('</tbody></table><p class="foot-note">' + esc(BT.auxNote) + (bxMode === 'rt' ? '' : '') + '</p>');
    }
    $('bondBox').innerHTML = '<div class="btw">' + h.join('') + '</div>';
    if(local) { $('bondNote').textContent=cnTrendNote(); return; }
    var ms = BT.method(S.asOf).map(function (p) { return '<h5>' + esc(p[0]) + '</h5><p>' + esc(p[1]) + '</p>'; }).join('');
    var maps = '<h5>' + (LANG === 'en' ? 'Maturity and spread mapping' : '期限和利差对应') + '</h5><p>' + BXD.order.map(function (k) { var m = BXMAP[k]; return k + ' → ' + BT.mapTxt[k] + (m.oas ? (LANG === 'en' ? ', spread: ' : '，利差：') + BT.oasTxt[k] : ''); }).join(LANG === 'en' ? '; ' : '；').replace(/；/g, LANG === 'en' ? '; ' : '；') + '</p>';
    $('bondNote').innerHTML = '<details class="bmeth"><summary>' + esc(BT.methodT) + '</summary>' + ms + maps + bxValHtml() + '<p class="m">' + esc(BT.srcLine) + '</p></details>';
  }
  function bxValHtml() {
    var v = BONDVAL; if (!v) return '';
    var rows = [];
    Object.keys(v.reg).forEach(function (g) { Object.keys(v.reg[g]).forEach(function (k, i) { var r = v.reg[g][k]; if (!r) return; rows.push('<tr><td>' + (i === 0 ? esc(BT.regNames[g] || g) : '') + '</td><td>' + k + '</td><td class="num">' + r.n + '</td><td class="num">' + r.trUp + '%</td><td class="num">' + r.rtUp + '%</td><td class="num">' + r.coupon + '%</td><td class="num">' + r.agTR + '% → ' + r.agRT + '%</td></tr>'); }); });
    return '<h5>' + esc(BT.valT) + '</h5><p>' + esc(BT.valLead(v.lead)) + '</p><p>' + esc(BT.valDur(v.dur)) + '</p><div class="btw"><table class="btab bval"><thead><tr>' + BT.valCols.map(function (t) { return '<th>' + esc(t) + '</th>'; }).join('') + '</tr></thead><tbody>' + rows.join('') + '</tbody></table></div><p class="m">' + esc(BT.valNote) + '</p>';
  }
  /* ---- 资产详情里的债券部分 ---- */
  function bxRow(k) { if(CNY?.by[k])return cur.cnyRows?.find(r=>r.o.k===k); if (!cur.BX) return null; for (var i = 0; i < cur.BX.length; i++) if (cur.BX[i].o.k === k) return cur.BX[i]; return null; }
  function bxIntervals(flags) { var out = [], i = 0; while (i < N) { if (flags[i]) { var j = i; while (j + 1 < N && flags[j + 1]) j++; if (j - i + 1 >= 5) out.push([i, j]); i = j + 1; } else i++; } return out; }
  function bondDrawerHtml(k) {
    var r = bxRow(k); if (!r) return '';
    var o = r.o, ids = Object.keys(r.L), h = [];
    h.push('<div class="dsec"><h4>' + (o.cn?bt('中债趋势','CNY bond trends'):BT.dSec) + '</h4><div class="dlv">' + bxStatePill(r) + '</div>');
    h.push('<table class="dtab"><tr><th></th>' + WINS.map(function (w) { return '<th' + (sel.indexOf(w.key) < 0 ? ' class="off"' : '') + '>' + esc(wTiny(w)) + '</th>'; }).join('') + '<th>' + BT.dSel + '</th><th>' + BT.dAgo + '</th></tr>' +
      ids.map(function (id) { var z = o.z[id], ser = r.L[id].ser; return '<tr><td>' + BT.lensShort[id] + '</td>' + WINS.map(function (w) { return '<td>' + fS(z.z[w.key][N - 1]) + '</td>'; }).join('') + '<td><b>' + fS(r.L[id].s) + '</b></td><td>' + fS(ser[N - 61]) + '</td></tr>'; }).join('') + '</table>');
    h.push('<p class="dp m">' + ids.map(function (id) { return BT.lensShort[id] + '：' + (o.cn && id==='er'?bt('相对 DR001 的净值','NAV vs DR001'):BT.lensDesc[id]); }).join('；') + '</p></div>');
    h.push('<div class="dsec"><h4>' + BT.dAux + '</h4><div class="btw"><table class="dtab bax"><tr><th></th>' + BT.colAux.map(function (t) { return '<th>' + t + '</th>'; }).join('') + '<th>' + BT.colMom + '</th><th>' + BT.colMa + '</th><th>' + BT.colR2 + '</th><th>' + BT.colChg + '</th></tr>' +
      ids.map(function (id) { return '<tr><td>' + BT.lensShort[id] + '</td>' + bxAuxCells(r, id) + '</tr>'; }).join('') + '</table></div><p class="dnote">' + esc(BT.auxNote) + '</p></div>');
    h.push('<div class="dsec">' +
      (o.ref ? '<p class="bch-t">' + BT.cA + '</p><div class="bch" id="bchA"></div><div class="bleg" id="blegA"></div>' +
      '<p class="bch-t">' + BT.cB + '</p><div class="bch" id="bchB"></div>' +
      '<p class="bch-t">' + BT.cC + '</p><div class="bch" id="bchC"></div>' : '') +
      '<p class="bch-t">' + (o.cn?bt('选中窗口的趋势度','Selected trend scores'):BT.cD) + '</p><div class="bch" id="bchD"></div><div class="bleg" id="blegD"></div></div>');
    if(!r.L.rt)return h.join('');
    var iv = bxIntervals(r.dv), nd = r.dv.filter(function (v) { return v; }).length, tot = r.st.filter(function (v) { return v != null; }).length;
    h.push('<div class="dsec"><h4>' + BT.dDiv + '</h4><p class="dp m">' + BT.dDivDays(nd, tot) + '</p>' + (iv.length ? iv.slice(-8).reverse().map(function (p) {
      var e = p[1], dd = [dir3(r.L.tr.ser[e]), dir3(r.L.er.ser[e]), dir3(r.L.rt.ser[e])].map(function (d) { return BT.dir[String(d)]; }).join(' ');
      return '<div class="dev"><span class="dt">' + esc(D[p[0]].slice(2)) + ' → ' + esc(D[e].slice(2)) + '</span><span>' + (e - p[0] + 1) + (LANG === 'en' ? ' days' : ' 日') + '</span><span class="m">' + dd + '</span></div>';
    }).join('') : '<p class="dp">' + BT.dDivNone + '</p>') + '</div>');
    var ch = [], prev = null, i;
    for (i = 0; i < N; i++) { var s = r.st[i]; if (s == null) continue; if (prev != null && s !== prev) ch.push([i, prev, s]); prev = s; }
    h.push('<div class="dsec"><h4>' + BT.dChg + '</h4>' + (ch.length ? ch.slice(-6).reverse().map(function (c2) { return '<div class="dev"><span class="dt">' + esc(D[c2[0]].slice(2)) + '</span><span>' + esc(cnStateName(o,c2[1])) + ' → ' + esc(cnStateName(o,c2[2])) + '</span></div>'; }).join('') : '<p class="dp">' + BT.dChgNone + '</p>') + '</div>');
    return h.join('');
  }
  function bxLine(boxId, spec) {
    var box = $(boxId); if (!box) return; box.innerHTML = '';
    var W = Math.max(260, box.clientWidth), H = spec.H || 132, M = { l: 2, r: 46, t: 8, b: 18 }, iw = W - M.l - M.r, ih = H - M.t - M.b, i0 = spec.i0 || 0, lo = Infinity, hi = -Infinity, i;
    spec.series.forEach(function (s) { for (i = i0; i < N; i++) if (s.a[i] != null) { lo = Math.min(lo, s.a[i]); hi = Math.max(hi, s.a[i]); } });
    (spec.bands || []).forEach(function (b) { lo = Math.min(lo, b); hi = Math.max(hi, b); });
    if (!(hi > lo)) return;
    var pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
    var X = function (k) { return M.l + (k - i0) / Math.max(1, N - 1 - i0) * iw; }, Y = function (v) { return M.t + (hi - v) / (hi - lo) * ih; };
    var svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, height: H, role: 'img', 'aria-label': spec.aria || '' });
    [lo + (hi - lo) * 0.06, (lo + hi) / 2, hi - (hi - lo) * 0.06].forEach(function (v) {
      svg.appendChild(svgEl('line', { x1: M.l, x2: M.l + iw, y1: Y(v).toFixed(1), y2: Y(v).toFixed(1), stroke: '#e3e5ea' }));
      var t = svgEl('text', { x: W - 2, y: (Y(v) + 3).toFixed(1), 'text-anchor': 'end', 'font-size': 10, fill: '#7b8290' }); t.textContent = spec.fmt ? spec.fmt(v) : v.toFixed(2); svg.appendChild(t);
    });
    (spec.bands || []).forEach(function (b) { svg.appendChild(svgEl('line', { x1: M.l, x2: M.l + iw, y1: Y(b).toFixed(1), y2: Y(b).toFixed(1), stroke: '#b9bec8', 'stroke-dasharray': '3 3' })); });
    spec.series.forEach(function (s) {
      var d = ''; for (i = i0; i < N; i++) if (s.a[i] != null) d += (d ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(s.a[i]).toFixed(1);
      svg.appendChild(svgEl('path', { d: d, fill: 'none', stroke: s.col, 'stroke-width': s.w || 1.5, 'stroke-linejoin': 'round' }));
    });
    [i0, Math.round((i0 + N - 1) / 2), N - 1].forEach(function (k, j) { var t = svgEl('text', { x: j === 0 ? M.l : (j === 2 ? M.l + iw : X(k)), y: H - 4, 'text-anchor': j === 0 ? 'start' : (j === 2 ? 'end' : 'middle'), 'font-size': 10, fill: '#7b8290' }); t.textContent = D[k].slice(0, 7); svg.appendChild(t); });
    box.appendChild(svg);
  }
  function bxLegend(id, items) { var e = $(id); if (e) e.innerHTML = items.map(function (it) { return '<span><i style="background:' + it[1] + '"></i>' + esc(it[0]) + '</span>'; }).join(''); }
  function drawBondCharts(k) {
    var r = bxRow(k); if (!r) return; var o = r.o, i, nm=o.name;
    if (o.ref) {
    var c0 = 0; for (i = 0; i < N; i++) if (o.tr[i] != null && o.cash[i] != null) { c0 = i; break; }
    var nT = o.tr.map(function (v) { return (v != null && o.tr[c0]) ? v / o.tr[c0] : null; }), nC = o.cash.map(function (v) { return (v != null && o.cash[c0]) ? v / o.cash[c0] : null; });
    bxLine('bchA', { series: [{ a: nT, col: '#121418' }, { a: nC, col: '#9aa1ad' }], aria: nm + BT.cA });
    bxLegend('blegA', [[BT.legETF, '#121418'], [BT.legCash, '#9aa1ad']]);
    bxLine('bchB', { series: [{ a: o.er, col: '#3f6fb5' }], aria: nm + BT.cB, bands: [1] });
    bxLine('bchC', { series: [{ a: o.yy, col: '#ec7a08' }], aria: nm + BT.cC, fmt: function (v) { return v.toFixed(2) + '%'; } });
    }
    var ser = [{ a: r.L.tr.ser, col: '#121418' }, { a: r.L.er.ser, col: '#3f6fb5' }], lg = [[BT.legTR, '#121418'], [BT.legER2, '#3f6fb5']];
    if (r.L.rt) { ser.push({ a: r.L.rt.ser, col: '#ec7a08' }); lg.push([BT.legRT, '#ec7a08']); }
    if (r.L.os) { ser.push({ a: r.L.os.ser, col: '#8a63d2' }); lg.push([BT.legOS, '#8a63d2']); }
    bxLine('bchD', { series: ser, i0: observationStart(), bands: [LV_U, -LV_U], aria: nm + BT.cD, H: 150 });
    bxLegend('blegD', lg);
  }
  function bondRefHtml(k) {
    var r = bxRow(k); if (!r) return '';
    return '<p class="dg">' + esc(BT.refG) + ' · ' + esc(k) + '</p><h3 class="dname">' + esc(r.o.name) + '</h3>' + bondDrawerHtml(k) + '<p class="dnote">' + esc(BT.refNote) + '</p>';
  }
/* ==== BA_LIB_BEGIN 债券收益归因引擎（页面 app.js、对账脚本 research/bond_attr/verify.js 用同一段，改的时候一起改；ES5 写法） ====
   输入快照 S：px.dates、px.close（复权收盘）、bx.cash.c（SGOV 复权）、bx.y / bx.oas（收益率、利差，对齐 px.dates）、bx.last（各序列最新观察日）、bx.raw（不复权收盘）。
   可观测层：每日 总收益 R = 价格收益 p（不复权收盘）+ 分配及再投资 d（= R − p）。
   模型估算层：每日 R = 持有计提（估算）+ 利率 + 利差 + 残差；只算到所需序列都有真实观察的那一天（M），之后不算，不让滞后数据落进残差。TIP 缺通胀计提，不算估算层。
   区间链接：贡献_j = Σ V_{t−1} · c_{j,t}，V 为区间起点等于 1 的累计净值；各项相加 = 区间总收益（不另列复利差）。
   趋势度归因：与首页同一算法（对数收益、所选窗口等权、总收益 252 日波动做分母），只把分子按日拆开：视角一 现金基准 + 超现金；视角二 计提 + 利率 + 利差 + 残差。 */
var BA_WINS = [21, 63, 126, 252, 756, 0]; // 0 = full history
var BA_MAP = {
  SHY: { y: ['DGS2'], T: 2, kind: 'ust' }, IEF: { y: ['DGS7', 'DGS10'], T: 8.5, kind: 'ust' }, TLT: { y: ['DGS20', 'DGS30'], T: 25, kind: 'ust' },
  TIP: { y: ['DFII5', 'DFII10'], T: 7, kind: 'tips' },
  LQD: { y: ['DGS10'], T: 10, oas: 'BAMLC0A0CM', kind: 'credit' }, HYG: { y: ['DGS3'], T: 3, oas: 'BAMLH0A0HYM2', kind: 'credit' }, EMB: { y: ['DGS7'], T: 7, oas: 'BAMLEMCBPIOAS', kind: 'em' }
};
var BA_ORDER = ['SHY', 'IEF', 'TLT', 'TIP', 'LQD', 'HYG', 'EMB'];
function baDur(yp, T) { var y = yp / 100; return y > 1e-4 ? (1 - Math.pow(1 + y / 2, -2 * T)) / y : T; }
function baIdx(D, d) { for (var i = D.length - 1; i >= 0; i--) if (D[i] <= d) return i; return -1; }
function baSd(lp, t) { /* 首页口径：t 往前 252 个日对数收益（t−251..t），至少 80% 有效，样本标准差 */
  if (t < 252) return null; var s1 = 0, s2 = 0, c = 0; for (var i = t - 251; i <= t; i++) { var r = lp[i] - lp[i - 1]; if (!isNaN(r)) { s1 += r; s2 += r * r; c++; } }
  if (c < 252 * 0.8) return null; var m = s1 / c; return Math.sqrt(Math.max((s2 - c * m * m) / (c - 1), 1e-12)); }
function baTrend(lp, t, wins, parts) { /* 返回 {S, parts:{名:贡献}}；各部分的分子之和 = lp[t] − lp[t−n] */
  var sd = baSd(lp, t); if (sd == null) return null; var S = 0, out = {}, keys = Object.keys(parts), w = 1 / wins.length;
  keys.forEach(function (k) { out[k] = 0; });
  for (var q = 0; q < wins.length; q++) { var n = wins[q], den = sd * Math.sqrt(n); if (n < 1 || isNaN(lp[t - n]) || isNaN(lp[t])) return null; S += w * (lp[t] - lp[t - n]) / den;
    for (var j = 0; j < keys.length; j++) { var a = parts[keys[j]], s = 0; for (var i = t - n + 1; i <= t; i++) { if (isNaN(a[i])) return null; s += a[i]; } out[keys[j]] += w * s / den; } }
  return { S: S, sd: sd, parts: out }; }
function baLink(a, b, R, comps) { /* 前一日累计净值加权链接；任何一天缺数就返回 null */
  if (a < 0 || b <= a) return null; var V = 1, res = {}, keys = Object.keys(comps); keys.forEach(function (k) { res[k] = 0; });
  for (var t = a + 1; t <= b; t++) { if (isNaN(R[t])) return null; for (var j = 0; j < keys.length; j++) { var c = comps[keys[j]][t]; if (isNaN(c)) return null; res[keys[j]] += V * c; } V *= 1 + R[t]; }
  res.total = V - 1; res.a = a; res.b = b; return res; }
function baCum(a, b, R, comps) { /* 累计贡献走势：每天的各项累计贡献和累计总收益 */
  var V = 1, keys = Object.keys(comps), cur = {}, out = { t: [a], total: [0] }; keys.forEach(function (k) { cur[k] = 0; out[k] = [0]; });
  for (var t = a + 1; t <= b; t++) { keys.forEach(function (k) { cur[k] += V * comps[k][t]; out[k].push(cur[k]); }); V *= 1 + R[t]; out.total.push(V - 1); out.t.push(t); }
  return out; }
function baGrade(m, r2) { /* 质量：同时看残差绝对值、残差占各项绝对值之和的比例，以及近 252 日日度解释度 */
  var ar = Math.abs(m.resid), gross = Math.abs(m.carry) + Math.abs(m.rate) + Math.abs(m.spread) + ar, ratio = gross > 0 ? ar / gross : 0, g;
  if (ar <= 0.0025 || ratio <= 0.10) g = 'good'; else if (ar > 0.01 && ratio > 0.25) g = 'weak'; else g = 'fair';
  if (g === 'good' && r2 != null && r2 < 0.7) g = 'fair';
  return { grade: g, absResid: ar, gross: gross, residShareGross: ratio, residShareTotal: Math.abs(m.total) > 0 ? ar / Math.abs(m.total) : null }; }
function baCompute(SN, universe) {
  var D = SN.px.dates, N = D.length, bx = SN.bx; if (!bx || !bx.raw || !bx.cash) return null;
  var CP = bx.cash.c, out = { asOf: SN.asOf, e: {} };
  (universe ? universe.order : BA_ORDER).forEach(function (k) {
    var m = universe ? universe.by[k].m : BA_MAP[k], P = SN.px.close[k], RW = bx.raw[k];
    if (!P || !RW) return;
    // Onshore distributions are already linked from local sessions, including
    // those that fall on a US holiday. The first available close may be post-IPO.
    var first = universe ? P.findIndex(function(v){return v>0;}) : 0;
    var L = N - 1; while (L > 0 && !(P[L] > 0)) L--;
    /* 可观测层截止 Lo：不复权价格的真实截止日（bx.rawLast）与复权价取较早的一天；复权价也只用到 Lo，不让旧的不复权价格和新的复权价格混算 */
    var Lo = L, rl = bx.rawLast && bx.rawLast[k]; if (rl) Lo = Math.min(Lo, baIdx(D, rl)); while (!universe && Lo > 0 && !(RW[Lo] > 0)) Lo--;
    var lp = [], last = NaN, i; for (i = 0; i < N; i++) { if (P[i] > 0) last = Math.log(P[i]); lp.push(i <= L ? last : NaN); }
    var R = [NaN], price = [NaN], dist = [NaN], cashLog = [NaN], exLog = [NaN];
    for (i = 1; i < N; i++) { var r = P[i] > 0 && P[i - 1] > 0 ? P[i] / P[i - 1] - 1 : NaN, p = universe ? r - (RW[D[i]] || 0) : RW[i] > 0 && RW[i - 1] > 0 ? RW[i] / RW[i - 1] - 1 : NaN;
      R.push(r); price.push(p); dist.push(r - p); var cl = CP[i] > 0 && CP[i - 1] > 0 ? Math.log(CP[i] / CP[i - 1]) : NaN; cashLog.push(cl); exLog.push((lp[i] - lp[i - 1]) - cl); }
    /* 估算层截止：所需序列真实观察的最早“最新日” */
    var need = m.y.slice(); if (m.oas) need.push(m.oas); var mEnd = null; need.forEach(function (id) { var d = bx.last && bx.last[id]; if (!d) mEnd = ''; else if (mEnd !== '' && (mEnd == null || d < mEnd)) mEnd = d; });
    var model = m.kind !== 'tips' && m.kind !== 'convert' && mEnd, M = model ? Math.min(baIdx(D, mEnd), L) : -1;
    var carry = [NaN], rate = [NaN], spread = [NaN], resid = [NaN], logB = { carry: [NaN], rate: [NaN], spread: [NaN], resid: [NaN] };
    for (i = 1; i < N; i++) {
      var ok = model && i <= M, y0 = null, y1 = null, o0 = 0, o1 = 0;
      if (ok) { var a0 = m.y.map(function (id) { return bx.y[id][i - 1]; }), a1 = m.y.map(function (id) { return bx.y[id][i]; });
        if (a0.concat(a1).some(function (x) { return x == null; })) ok = false; else { y0 = (a0[0] + a0[a0.length - 1]) / 2; y1 = (a1[0] + a1[a1.length - 1]) / 2; } }
      if (ok && m.oas) { o0 = bx.oas[m.oas][i - 1]; o1 = bx.oas[m.oas][i]; if (o0 == null || o1 == null) ok = false; }
      if (!ok || isNaN(R[i])) { carry.push(NaN); rate.push(NaN); spread.push(NaN); resid.push(NaN); ['carry', 'rate', 'spread', 'resid'].forEach(function (q) { logB[q].push(NaN); }); continue; }
      var dd = baDur(y0, m.T), dt = (Date.parse(D[i]) - Date.parse(D[i - 1])) / 864e5;
      var c1 = (y0 + o0) / 100 * dt / 365, c2 = -dd * (y1 - y0) / 100, c3 = m.oas ? -dd * (o1 - o0) / 100 : 0, c4 = R[i] - c1 - c2 - c3;
      carry.push(c1); rate.push(c2); spread.push(c3); resid.push(c4);
      var kf = Math.abs(R[i]) > 1e-12 ? (lp[i] - lp[i - 1]) / R[i] : 1; logB.carry.push(kf * c1); logB.rate.push(kf * c2); logB.spread.push(kf * c3); logB.resid.push(kf * c4);
    }
    var r2 = null; if (M > 252) { var rr = [], re = []; for (i = M - 251; i <= M; i++) { if (!isNaN(resid[i])) { rr.push(R[i]); re.push(resid[i]); } }
      if (rr.length > 200) { var vr = function (a) { var mu = a.reduce(function (s, x) { return s + x; }, 0) / a.length; return a.reduce(function (s, x) { return s + (x - mu) * (x - mu); }, 0); }; r2 = 1 - vr(re) / vr(rr); } }
    var e = { k: k, kind: m.kind, L: L, Lo: Lo, M: M, obsEnd: D[Lo], trendEnd: D[L], modelEnd: M > 0 ? D[M] : null, r2: r2, R: R, obs: { price: price, dist: dist }, mod: { carry: carry, rate: rate, spread: spread, resid: resid }, lp: lp, logA: { cash: cashLog, excess: exLog }, logB: logB, win: {} };
    (universe ? universe.windows : BA_WINS).forEach(function (q) {
      var start = q ? Lo - q : first, ma = q ? M - q : first;
      var o = baLink(start, Lo, R, e.obs), md = baLink(ma, M, R, e.mod);
      var cash = CP[Lo] > 0 && CP[start] > 0 ? CP[Lo] / CP[start] - 1 : NaN;
      if (o && !universe) o.priceChg = RW[Lo] / RW[start] - 1;
      e.win[q] = { obs: o, mod: md, cash: cash, diff: o ? o.total - cash : NaN, qc: md ? baGrade(md, r2) : null };
    });
    if (universe) e.cn = universe.by[k];
    out.e[k] = e;
  });
  return out; }
function baTrendViews(e) { /* 视角一在 L（观测截止），视角二在 M（估算截止） */
  var A = baTrend(e.lp, e.L, lookbacks(e.L), e.logA), B = e.M > 0 ? baTrend(e.lp, e.M, lookbacks(e.M), e.logB) : null; return { A: A, B: B }; }
/* ==== BA_LIB_END ==== */
  /* ==== BA_UI_BEGIN ==== */
  var BAT_ZH = {
    eyebrow: '债券的收益来源', adv: '债券 ETF 趋势对比',
    names: { SHY: '美债短端', IEF: '美债中端', TLT: '美债长端', TIP: '通胀保值', LQD: '投资级债', HYG: '高收益债', EMB: '新兴市场债' },
    win: { 21: '1个月', 63: '3个月', 126: '6个月', 252: '1年', 756: '3年', 0: '全部' },
    pchg: function (v, a, b) { return '实际价格涨跌幅（不复权收盘价 ' + a + ' 至 ' + b + '）' + baPct(v) + '：仅供参考，不参与加总；它和价格贡献不同，因为价格贡献按前一日累计净值加权。'; },
    total: '区间总收益', price: '价格贡献', dist: '分配及再投资', carry: '持有计提（估算）', rate: '利率变动', spread: '信用利差变动', resid: '残差',
    q: { good: '解释力良好', fair: '解释力一般', weak: '解释力弱', na: '未建模' },
    qTip: function (g) { return '残差 ' + baPct(g.absResid) + '，占各项绝对值之和 ' + (g.residShareGross * 100).toFixed(0) + '%'; },
    trT: '趋势度归因', trM: function (lab) { return '与首页同一算法：对数收益，窗口 ' + lab + '，各窗口等权，用总收益的 252 日波动做分母；只把分子按日拆开，所以各项相加正好等于同一天的趋势度。'; },
    trA: '视角一：现金基准 + 超现金', trB: '视角二：计提 + 利率 + 利差 + 残差', trCash: '现金基准贡献', trEx: '超现金贡献',
    trNow: function (d) { return '当前趋势度\n' + d + ''; }, trLast: function (d) { return '可归因趋势度\n' + d + ''; },
    trGap: function (dL, sL, dM, sM) { return '首页当前趋势度（' + dL + '）是 ' + baNum(sL) + '，由视角一拆分；视角二只能拆到 ' + dM + '，那一天的趋势度是 ' + baNum(sM) + '。视角二解释的是 ' + dM + ' 的分数，不解释 ' + dL + ' 的分数。'; },
    trNoB: 'TIP 不做视角二（缺通胀计提）。',
    methT: '方法、口径和质量规则',
    meth: [
      ['两层分开', '可观测层只用价格数据：价格贡献来自不复权收盘价，分配及再投资 = 复权总收益 − 价格贡献，包含分红和分红再投资的效果。模型估算层是另一种拆法：持有计提（按“对应期限国债收益率 + 信用利差”每天计提，是估算值，不是实际票息）、利率变动（−久期 × 国债收益率变化）、信用利差变动（−久期 × 利差变化，只用于信用债）、残差（总收益减去前三项）。两层各自加总到区间总收益，不能相加。'],
      ['价格贡献和实际价格涨跌幅', '实际价格涨跌幅是不复权收盘价从区间起点到终点的变化；价格贡献是每天的价格涨跌乘以前一日的累计净值（含已发生的分配再投资）后相加。两者口径不同，数值不同；只有价格贡献参与加总。'],
      ['区间链接', '每日贡献按前一日累计净值加权后相加（区间起点净值为 1），各项相加正好等于区间总收益，不另列复利差。'],
      ['相对现金', '收益率之差 = 债券区间收益 − SGOV 区间收益；相对净值涨跌 = 债券净值 ÷ SGOV 净值 − 1。两者不是一回事，区间越长差得越多。'],
      ['趋势度归因', '与首页趋势度同一算法和同一分母（总收益日对数收益的 252 日波动）。视角一把每天的对数收益拆成 SGOV 的对数收益和超出部分，对应首页当前日期；视角二按当天各估算项占总收益的比例拆分对数收益，只拆到估算层截止日，并与那一天的趋势度对账。两种视角各自加总到同一天的趋势度。不拿各自标准化后的趋势度相减。'],
      ['质量规则', '同时看三样：残差绝对值、残差占各项绝对值之和的比例、近 252 个交易日的日度解释度。残差不超过 0.25 个百分点或占比不超过 10% 记“良好”；残差超过 1 个百分点且占比超过 25% 记“弱”；其余记“一般”；日度解释度低于 0.7 时最高只记“一般”。'],
      ['滞后和缺失数据', '估算层只算到所需收益率、利差都有真实观察的那一天，之后不做估算，也不并进残差。不复权价格取不到时，沿用上一版并保留它的真实截止日；可观测层只算到那一天，复权价也截到同一天，不把旧的不复权价格和新的复权价格混在一起算。每块都标注截止日。'],
      ['近似和缺口', '久期按代表期限的平价债券估算（SHY 2 年、IEF 7 年和 10 年平均、TLT 20 年和 30 年平均、LQD 10 年、HYG 3 年、EMB 7 年），不是基金公布的有效久期；没有持仓票面利率、到期收益率和凸性数据。高收益债的违约损失、骑乘收益、费用都在残差里。EMB 的利差是新兴市场公司债利差，与其主权债持仓不匹配。TIP 缺通胀计提，只展示可观测层。'],
      ['数据', '复权和不复权收盘价、SGOV（Driven）；国债收益率（美国财政部 / FRED，Driven 补最近几天）；实际收益率和 ICE BofA 信用利差（FRED，通常滞后几天，信用利差只有近 3 年）。']
    ]
  };
  var BAT_EN = {
    eyebrow: 'Where bond returns come from', adv: 'Compare bond ETF trends',
    names: { SHY: 'Short Treasuries', IEF: 'Intermediate Treasuries', TLT: 'Long Treasuries', TIP: 'TIPS', LQD: 'Investment-grade credit', HYG: 'High yield', EMB: 'EM bonds' },
    win: { 21: '1M', 63: '3M', 126: '6M', 252: '1Y', 756: '3Y', 0: 'All' },
    pchg: function (v, a, b) { return 'Actual price change (unadjusted close, ' + a + ' to ' + b + '): ' + baPct(v) + '. Reference only, not part of the sum; it differs from the price contribution, which is weighted by the previous day’s cumulative NAV.'; },
    total: 'Total return', price: 'Price contribution', dist: 'Distributions & reinvestment', carry: 'Carry (estimate)', rate: 'Rate change', spread: 'Credit spread change', resid: 'Residual',
    q: { good: 'Good fit', fair: 'Fair fit', weak: 'Weak fit', na: 'Not modelled' },
    qTip: function (g) { return 'Residual ' + baPct(g.absResid) + ', ' + (g.residShareGross * 100).toFixed(0) + '% of the sum of absolute components'; },
    trT: 'Trend-strength attribution', trM: function (lab) { return 'Same algorithm as the front page: log returns, windows ' + lab + ', equal weights, with the 252-day volatility of total return as the denominator. Only the numerator is split day by day, so the parts add up exactly to the trend strength on the same day.'; },
    trA: 'View 1: cash benchmark + excess over cash', trB: 'View 2: carry + rates + spread + residual', trCash: 'Cash benchmark', trEx: 'Excess over cash',
    trNow: function (d) { return 'Current trend\n' + d + ''; }, trLast: function (d) { return 'Attributable trend\n' + d + ''; },
    trGap: function (dL, sL, dM, sM) { return 'Front-page trend strength now (' + dL + ') is ' + baNum(sL) + ', split by View 1. View 2 can only be split up to ' + dM + ', when trend strength was ' + baNum(sM) + '. View 2 explains the ' + dM + ' score, not the ' + dL + ' score.'; },
    trNoB: 'No View 2 for TIP (inflation accrual missing).',
    methT: 'Method, definitions and fit rules',
    meth: [
      ['Two separate layers', 'The observed layer uses prices only: the price contribution comes from unadjusted closes, and distributions and reinvestment = adjusted total return − price contribution, covering distributions and their reinvestment. The model-estimate layer is a different split: carry (accrued daily at the matching Treasury yield plus credit spread; an estimate, not the actual coupon), rate change (−duration × change in Treasury yield), credit spread change (−duration × change in spread, credit funds only) and a residual (total return minus the first three). Each layer adds up to the total return on its own; the two must not be added together.'],
      ['Price contribution vs actual price change', 'The actual price change is the change in the unadjusted close from the start to the end of the period. The price contribution sums each day’s price change multiplied by the previous day’s cumulative NAV (including distributions already reinvested). They are different measures with different values; only the price contribution is part of the sum.'],
      ['Linking periods', 'Daily contributions are weighted by the previous day’s cumulative NAV (1 at the start of the period) and summed, so the parts add up exactly to the period’s total return; no separate compounding term.'],
      ['Versus cash', 'Return difference = bond period return − SGOV period return; relative NAV change = bond NAV ÷ SGOV NAV − 1. They are not the same, and they diverge more over longer periods.'],
      ['Trend-strength attribution', 'Same algorithm and denominator as the front page (252-day volatility of daily log total returns). View 1 splits each day’s log return into SGOV’s log return and the excess, at the front page’s current date. View 2 splits it in proportion to that day’s estimated components, only up to the estimate layer’s cut-off, and is reconciled with the trend strength on that day. Each view adds up to the trend strength on its own date. Separately standardized trend scores are never subtracted.'],
      ['Fit rules', 'Three checks together: absolute residual, residual as a share of the sum of absolute components, and daily explanatory power over the last 252 trading days. Residual ≤ 0.25 percentage points or share ≤ 10% is “good”; residual > 1 percentage point and share > 25% is “weak”; otherwise “fair”; daily explanatory power below 0.7 caps the rating at “fair”.'],
      ['Lagged and missing data', 'The estimate layer runs only to the last day on which every yield and spread it needs has a real observation; later days are not estimated and do not go into the residual. If unadjusted prices cannot be fetched, the previous ones are kept with their real cut-off date; the observed layer stops on that date and adjusted prices are cut there too, so old unadjusted prices are never mixed with newer adjusted prices. Every block shows its cut-off date.'],
      ['Approximations and gaps', 'Duration is estimated for a par bond at a representative maturity (SHY 2y, IEF average of 7y and 10y, TLT average of 20y and 30y, LQD 10y, HYG 3y, EMB 7y), not the fund’s published effective duration; holdings coupon, yield to maturity and convexity are not available. High-yield default losses, roll-down and fees sit in the residual. The EMB spread is an EM corporate spread, mismatched with its sovereign holdings. TIP lacks inflation accrual and shows the observed layer only.'],
      ['Data', 'Adjusted and unadjusted closes, SGOV (Driven); Treasury yields (US Treasury / FRED, latest days from Driven); real yields and ICE BofA credit spreads (FRED, usually a few days behind; credit spreads cover the last 3 years only).']
    ]
  };
  var BAT = LANG === 'en' ? BAT_EN : BAT_ZH;
  var BAR = null;
  function baPct(v) { if (v == null || !isFinite(v)) return '—'; var s = (v * 100).toFixed(2); if (s === '-0.00') s = '0.00'; return (v > 0 && s !== '0.00' ? '+' : '') + s.replace('-', '−') + '%'; }
  function baNum(v) { if (v == null || !isFinite(v)) return '—'; var s = v.toFixed(2); if (s === '-0.00') s = '0.00'; return (v > 0 && s !== '0.00' ? '+' : '') + s.replace('-', '−'); }
  function baWf(items, fmt) {
    var run = 0, lo = 0, hi = 0, segs = items.map(function (it) { var s, e; if (it.total) { s = 0; e = it.v; } else { s = run; e = run + it.v; run = e; } lo = Math.min(lo, s, e); hi = Math.max(hi, s, e); return { it: it, s: s, e: e }; });
    var span = hi - lo || 1, pos = function (x) { return (x - lo) / span * 100; };
    return '<div class="ba-wf">' + segs.map(function (g) { var a = Math.min(g.s, g.e), b = Math.max(g.s, g.e), cls = g.it.total ? 'tot' : (g.it.v >= 0 ? 'pos' : 'neg');
      return '<div class="ba-row' + (g.it.total ? ' ba-tot' : '') + '"><span class="ba-lab">' + esc(g.it.lab) + '</span><span class="ba-track"><i class="ba-zero" style="left:' + pos(0).toFixed(2) + '%"></i><b class="ba-bar ' + cls + '" style="left:' + pos(a).toFixed(2) + '%;width:' + Math.max(pos(b) - pos(a), 0.6).toFixed(2) + '%"></b></span><span class="ba-val">' + fmt(g.it.v) + '</span></div>'; }).join('') + '</div>'; }
  function baBadge(qc) { var g = qc ? qc.grade : 'na'; return '<span class="ba-badge ' + g + '"' + (qc ? ' title="' + esc(BAT.qTip(qc)) + '"' : '') + '>' + esc(BAT.q[g]) + '</span>'; }
  function baModItems(e, m) { var it = [{ lab: BAT.carry, v: m.carry }, { lab: BAT.rate, v: m.rate }]; if (e.kind === 'credit' || e.kind === 'em') it.push({ lab: BAT.spread, v: m.spread }); it.push({ lab: BAT.resid, v: m.resid }); it.push({ lab: BAT.total, v: m.total, total: true }); return it; }
    // Compiled into the board's closure. The two mobile surfaces have independent selections.
  const fedBook = {"through": "2026-12-21", "checked": "2026-12-22", "coverageCheck": "https://fred.stlouisfed.org/graph/fredgraph.csv?id=DFEDTARU,DFEDTARL", "source": "https://www.federalreserve.gov/monetarypolicy/openmarket.htm", "calendar": "https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm", "note": "https://www.federalreserve.gov/newsevents/pressreleases/monetaryYYYYMMDDa1.htm", "columns": ["decision", "effective", "lower_pct", "upper_pct"], "rows": [["2022-09-21", "2022-09-22", 3.0, 3.25], ["2022-11-02", "2022-11-03", 3.75, 4.0], ["2022-12-14", "2022-12-15", 4.25, 4.5], ["2023-02-01", "2023-02-02", 4.5, 4.75], ["2023-03-22", "2023-03-23", 4.75, 5.0], ["2023-05-03", "2023-05-04", 5.0, 5.25], ["2023-06-14", "2023-06-15", 5.0, 5.25], ["2023-07-26", "2023-07-27", 5.25, 5.5], ["2023-09-20", "2023-09-21", 5.25, 5.5], ["2023-11-01", "2023-11-02", 5.25, 5.5], ["2023-12-13", "2023-12-14", 5.25, 5.5], ["2024-01-31", "2024-02-01", 5.25, 5.5], ["2024-03-20", "2024-03-21", 5.25, 5.5], ["2024-05-01", "2024-05-02", 5.25, 5.5], ["2024-06-12", "2024-06-13", 5.25, 5.5], ["2024-07-31", "2024-08-01", 5.25, 5.5], ["2024-09-18", "2024-09-19", 4.75, 5.0], ["2024-11-07", "2024-11-08", 4.5, 4.75], ["2024-12-18", "2024-12-19", 4.25, 4.5], ["2025-01-29", "2025-01-30", 4.25, 4.5], ["2025-03-19", "2025-03-20", 4.25, 4.5], ["2025-05-07", "2025-05-08", 4.25, 4.5], ["2025-06-18", "2025-06-20", 4.25, 4.5], ["2025-07-30", "2025-07-31", 4.25, 4.5], ["2025-09-17", "2025-09-18", 4.0, 4.25], ["2025-10-29", "2025-10-30", 3.75, 4.0], ["2025-12-10", "2025-12-11", 3.5, 3.75], ["2026-01-28", "2026-01-29", 3.5, 3.75], ["2026-03-18", "2026-03-19", 3.5, 3.75], ["2026-04-29", "2026-04-30", 3.5, 3.75], ["2026-06-17", "2026-06-18", 3.5, 3.75], ["2026-07-29", "2026-07-30", 3.5, 3.75], ["2026-09-16", "2026-09-17", 3.75, 4.0], ["2026-10-28", "2026-10-29", 3.75, 4.0], ["2026-12-09", "2026-12-10", 4.0, 4.25]]};
  const bt = (zh, en) => LANG === 'en' ? en : zh;
  const baState = k => ({ k, n:252, cash:false, horizon:0, gap:false, shade:true });
  const drawerState = baState('SHY'), cnDrawerState=baState(''), screenState = baState('TLT');
  const baNames = {
    total:bt('总收益','Total return'), dist:bt('分红贡献','Distributions'), price:bt('价格贡献','Price'),
    cash:bt('现金 · SGOV','Cash · SGOV'), gap:bt('相对现金','Vs cash'),
    fed:bt('联邦基金目标上限','Fed target ceiling'), spread:bt('信用利差','Credit spread')
  };
  const baColors = {total:'#191d27', dist:'#d87918', price:'#376fbe', cash:'#7b8597',
    gap:'#376fbe', yield:'#376fbe', fed:'#b85b28', funding:'#b85b28', spread:'#7b57ac'};
  const baFinite = Number.isFinite;
  const baPts = v => baFinite(v) ? baNum(v * 100) + bt(' 个百分点',' pp') : '—';
  const baRate = v => baFinite(v) ? v.toFixed(2) + '%' : '—';
  const baBp = v => baFinite(v) ? Math.round(v * 100) + ' bp' : '—';
  const baDot = key => '<i class="bv-dot" style="--c:'+baColors[key]+'"></i>';
  const baRow = (label, val, key) => '<div>'+(key ? baDot(key) : '')+esc(label)+'<b>'+esc(val)+'</b></div>';
  const baBtn = (key, value, name, active, off=false) => '<button type="button" class="fbtn" data-bv="'+key+
    '" data-value="'+value+'" aria-pressed="'+active+'"'+(off?' disabled':'')+'>'+esc(name)+'</button>';
  const baCheck = (key, name, checked) => '<label class="bv-check"><input type="checkbox" data-bv="'+key+'"'+
    (checked?' checked':'')+'>'+esc(name)+'</label>';
  const baPhase = {up:bt('加息','Hike'),down:bt('降息','Cut'),flat:bt('维持','Hold'),missing:bt('暂无数据','Unavailable')};
  const baPolicy = D.map(date => {
    if (date > fedBook.through) return null;
    const rows = fedBook.rows;
    let j = rows.length-1;
    while (j >= 0 && rows[j][1] > date) --j;
    if (j < 0) return null;
    const [decision, effective, low, high] = rows[j];
    const delta = j ? (high - rows[j-1][3])*100 : null;
    return {decision, effective, low, high, delta, phase:delta===null?'missing':delta>0?'up':delta<0?'down':'flat'};
  });

  // Draw only valid consecutive observations. SVG paths stretch; text and hit targets do not.
  function baPlot(title, dates, series, fmt, phases, zero, highlight) {
    let lo = zero ? 0 : Infinity, hi = zero ? 0 : -Infinity, valid = false;
    for (const s of series) for (const v of s.values) if (baFinite(v)) {
      lo=Math.min(lo,v); hi=Math.max(hi,v); valid=true;
    }
    if (!valid) return '<p class="m">'+esc(title)+' · '+baPhase.missing+'</p>';
    const range = (hi-lo)||Math.max(0.01, Math.abs(hi)*0.05);
    lo-=range*.06; hi+=range*.06;
    const last = dates.length-1, x = i => (1000*i/last).toFixed(2), y = v => (180*(hi-v)/(hi-lo)).toFixed(2);
    let svg = '', labels = '';
    if (phases) {
      for (let i=0, next; i<=last; i=next) {
        const phase = phases[i];
        next=i+1;
        while (next<=last && phases[next]===phase) next++;
        if (phase!=='flat') svg+='<rect class="bv-'+phase+'" x="'+x(i)+'" width="'+
          Math.max(0, x(Math.min(next,last))-x(i))+'" height="180"/>';
      }
    }
    for (const v of [hi,(hi+lo)/2,lo]) {
      svg+='<path class="bv-grid" d="M0 '+y(v)+'h1000"/>';
      labels+='<span style="top:'+y(v)/1.8+'%">'+fmt(v)+'</span>';
    }
    if (zero) svg+='<path class="bv-base" d="M0 '+y(0)+'h1000"/>';
    let legend = '';
    for (const s of series) {
      let path='', prev=false;
      s.values.forEach((v,i) => {
        if (baFinite(v)) path+=(!prev?'M'+x(i)+' ':s.key==='fed'?'H'+x(i)+'V':'L'+x(i)+' ')+y(v);
        prev=baFinite(v);
      });
      const color=baColors[s.key];
      svg+='<path class="bv-line bv-'+s.key+'" stroke="'+color+'" d="'+path+'"/>';
      legend+='<span>'+baDot(s.key)+esc(s.label)+'</span>';
    }
    // Optional comparison marker. Coordinates share the plot's price scale.
    const marked=highlight>0 && highlight<last && series.every(s=>baFinite(s.values[highlight]));
    if(marked){
      const xx=x(highlight);
      svg+='<path class="bv-base" d="M'+xx+' 0V180"/>';
      for (const s of series) labels+='<i class="cn-pin" style="background:'+baColors[s.key]+';left:'+xx/10+'%;top:'+y(s.values[highlight])/1.8+'%"></i>';
    }
    const middle=marked && highlight/last>.22 && highlight/last<.78 ? highlight : Math.floor(last/2);
    const ticks=[0,middle,last].map((i,j)=>marked && j===1 ?
      '<span class="cn-tick" style="left:'+x(i)/10+'%">'+dates[i]+'</span>':'<span>'+dates[i]+'</span>').join('');
    return '<div class="bv-legend">'+legend+'</div><div class="bv-plot" tabindex="0" role="img" aria-label="'+
      esc(title+bt('，左右键查看每日数据',', use arrow keys for daily values'))+'">'+
      '<svg viewBox="0 0 1000 180" preserveAspectRatio="none" aria-hidden="true">'+svg+'</svg>'+
      '<div class="bv-values">'+labels+'</div><div class="bv-cursor" hidden></div><div class="bv-dates">'+ticks+'</div></div>';
  }

  let bondTip, activeGroup;
  function hideBondTip() {
    if (bondTip) bondTip.hidden=true;
    if (activeGroup) activeGroup.querySelectorAll('.bv-cursor').forEach(c=>c.hidden=true);
    activeGroup=null;
  }
  function baTrack(group, dates, readout) {
    let at=dates.length-1;
    function display(i, x, y, touch) {
      if (activeGroup!==group) hideBondTip();
      activeGroup=group;
      at=Math.max(0,Math.min(dates.length-1,i));
      group.querySelectorAll('.bv-cursor').forEach(c=>{
        c.style.left=(100*at/(dates.length-1))+'%'; c.hidden=false;
      });
      bondTip.innerHTML='<strong>'+dates[at]+'</strong>'+readout(at);
      bondTip.hidden=false;
      const w=bondTip.offsetWidth, h=bondTip.offsetHeight;
      const compact=touch || innerWidth<550;
      const left=compact ? x-w/2 : x+w+24>innerWidth ? x-w-14 : x+14;
      const top=compact ? (y>h+40 ? y-h-32 : y+30) : y-h/2;
      bondTip.style.left=Math.max(6,Math.min(innerWidth-w-6,left))+'px';
      bondTip.style.top=Math.max(6,Math.min(innerHeight-h-6,top))+'px';
    }
    group.querySelectorAll('.bv-plot').forEach(plot=>{
      function inspect(ev) {
        const r=plot.getBoundingClientRect();
        const pos = ev.clientX-r.left;
        const idx = pos<3 ? 0 : pos>=r.width-3 ? dates.length-1 : Math.round(pos/r.width*(dates.length-1));
        display(idx,ev.clientX,ev.clientY,ev.pointerType==='touch');
      }
      plot.onpointerdown=ev=>{ if(ev.pointerType==='touch') plot.setPointerCapture(ev.pointerId); inspect(ev); };
      plot.onpointermove=inspect;
      plot.onpointerleave=ev=>{if(ev.pointerType!=='touch') hideBondTip();};
      plot.onpointercancel=plot.onblur=hideBondTip;
      plot.onkeydown=ev=>{
        const keys={ArrowLeft:at-1,ArrowRight:at+1,Home:0,End:dates.length-1};
        if (!Object.hasOwn(keys,ev.key)) return;
        ev.preventDefault();
        const r=plot.getBoundingClientRect();
        display(keys[ev.key],r.left+r.width/2,r.top+r.height/2,false);
      };
    });
  }

  function baCash(cp, a, b) {
    return cp.slice(a,b+1).map(v=>v>0 && cp[a]>0 ? v/cp[a]-1 : NaN);
  }
  function baSummaryChart(box, e, o, st) {
    const c=baCum(o.a,o.b,e.R,e.obs), dates=D.slice(o.a,o.b+1);
    const cashName=e.cn?cnCashName:baNames.cash;
    c.cash=baCash(e.cn?e.cn.cash:S.bx.cash.c,o.a,o.b);
    const keys=['total','dist','price'];
    const series=(st.cash?keys.concat('cash'):keys).map(key=>({key,label:key==='cash'?cashName:baNames[key],values:c[key]}));
    const title=bt('累计收益拆解','Cumulative return breakdown');
    box.innerHTML='<div class="bv-top"><h4>'+title+'</h4>'+baCheck('cash',bt('对比现金','Show cash'),st.cash)+'</div>'+
      baPlot(title,dates,series,baPct,null,true);
    baTrack(box,dates,i=>keys.map(key=>baRow(baNames[key],baPct(c[key][i]),key)).join('')+
      '<hr>'+baRow(cashName,baPct(c.cash[i]),'cash')+baRow(baNames.gap,baPts(c.total[i]-c.cash[i])));
  }

  function baEnvironment(box,e,st) {
    const o=e.cn || BXD?.by[e.k]; if (!o) { box.hidden=true; return; }
    const local=!!e.cn, start=local?o.tr.findIndex(v=>v>0):0;
    const b=e.Lo, a=Math.max(start,st.horizon?b-st.horizon:start), dates=D.slice(a,b+1);
    if (a>=b) { box.hidden=true; return; }
    const total=baCash(o.tr,a,b), cash=baCash(o.cash,a,b), gap=total.map((v,i)=>v-cash[i]);
    const cashName=local?cnCashName:baNames.cash;
    const policy=local?null:baPolicy.slice(a,b+1);
    const upper=local?CNY.dr.slice(a,b+1):policy.map(p=>p?p.high:null);
    const phases=!st.shade?null:local?dates.map((d,i)=>{
      const j=a+i;
      if(j<21)return 'missing';
      const bp=Math.round((CNY.dr[j]-CNY.dr[j-21])*1e6)/1e4;
      return bp>=10?'up':bp<=-10?'down':'flat';
    }):policy.map(p=>p?p.phase:'missing');
    const phaseLabels=local?bt({up:'上行',down:'下行',flat:'平稳',missing:'历史不足'},
      {up:'Rising',down:'Falling',flat:'Stable',missing:'Short history'}):baPhase;
    const thru=ids=>local?S.asOf:ids.map(id=>BXD.last[id]||'').sort()[0];
    const cut=(values,end)=>values.slice(a,b+1).map((v,i)=>dates[i]<=end?v:null);
    const yEnd=thru(o.m.y), yields=cut(o.yy,yEnd);
    const spEnd=o.oas && thru([o.m.oas]), spreads=o.oas && cut(o.oas,spEnd);
    const tenor=local?o.m.T:o.m.y.map(id=>id.replace(/\D/g,'')).join('/');
    const rateLabel=local?tenor+bt(' 年国债收益率','Y CGB yield'):tenor+bt('年美债','Y UST')+(e.kind==='tips'?bt('实际收益率',' real yield'):bt('收益率',' yield'))+
      (o.m.y.length>1?bt('均值',' avg'):'');
    const spLabel=local?bt('3 年 AAA 企业债 − 国债（代理）','3Y AAA − CGB (proxy)'):
      e.k==='EMB'?bt('新兴市场企业债利差（代理）','EM corporate OAS (proxy)'):baNames.spread+' · OAS';
    const funding=local?'DR007':baNames.fed;
    const series=(key,values,label=baNames[key])=>({key,values,label});
    let h='<div class="bv-top"><h4>'+bt('利率环境与债券表现','Rates and bond returns')+'</h4><div class="bv-options">'+
      [252,756,0].map(n=>baBtn('horizon',n,BAT.win[n],st.horizon===n,n>b-start)).join('')+'</div></div>'+
      '<div class="bv-top bv-controls"><div class="bv-options">'+baBtn('gap',0,bt('累计收益','Returns'),!st.gap)+
      baBtn('gap',1,baNames.gap,st.gap)+'</div>'+baCheck('shade',local?bt('资金利率变化','Funding shifts'):bt('美联储政策阶段','Fed shading'),st.shade)+'</div>';
    if (phases) h+='<div class="bv-phases">'+['up','down','flat','missing'].filter(p=>p!=='missing'||phases.includes(p))
      .map(p=>'<span><i class="bv-'+p+'"></i>'+phaseLabels[p]+'</span>').join('')+'</div>';
    if (!local && (dates.at(-1)>fedBook.through || dates[0]<fedBook.rows[0][1])) h+='<p class="m">'+
      bt('政策数据覆盖 ','Fed coverage: ')+fedBook.rows[0][1]+' – '+fedBook.through+'</p>';
    h+=baPlot(e.k,dates,st.gap?[series('gap',gap)]:[series('total',total,e.k),series('cash',cash,cashName)],
      st.gap?v=>baNum(v*100)+' pp':baPct,phases,true);
    h+=baPlot(rateLabel,dates,[series('yield',yields,rateLabel),series(local?'funding':'fed',upper,funding)],baRate,phases,false);
    if(yEnd && yEnd<dates.at(-1)) h+='<p class="m">'+bt('美债数据截至 ','Yield through ')+yEnd+'</p>';
    if(spreads) {
      h+=baPlot(spLabel,dates,[series('spread',spreads,spLabel)],baBp,phases,false);
      if(spEnd && !local) h+='<p class="m">'+bt('利差数据截至 ','Spread through ')+spEnd+
        (e.k==='EMB'?bt('，企业债利差不代表 EMB 主权债持仓。','; corporate spreads do not reflect EMB’s sovereign holdings.'):'')+'</p>';
    }
    if(local) h+='<p class="bv-foot">'+bt('底色按 DR007 较 21 期前的变化划分，升降至少 10 bp 着色，并非央行加降息。','Shading marks DR007 moves of at least 10 bp over 21 sessions, not policy actions.')+
      (spreads?bt('利差仅作市场参照，不代表基金持仓。',' Spread is a market proxy, not a portfolio measure.'):'')+
      (e.kind==='convert'?cnNoDrivers(e):'')+'</p>';
    else h+='<p class="bv-foot">'+bt('按美联储每次决议的生效日分段，维持利率时留白。','Shading runs from each Fed effective date to the next. Holds are unshaded.')+'</p>';
    box.innerHTML=h;
    baTrack(box,dates,i=>{
      const p=policy?.[i];
      return baRow(e.k,baPct(total[i]),'total')+baRow(cashName,baPct(cash[i]),'cash')+
        baRow(baNames.gap,baPts(gap[i]))+'<hr>'+baRow(rateLabel,baRate(yields[i]),'yield')+
        baRow(funding,baRate(upper[i]),local?'funding':'fed')+(spreads?baRow(baNames.spread,baBp(spreads[i]),'spread'):'')+
        (p?'<hr>'+baRow(p.effective,baPhase[p.phase]+(p.delta?' '+(p.delta>0?'+':'')+p.delta+' bp':'')):'');
    });
  }

  const baWindows=e=>e.cn?CNY.windows:BA_WINS;
  const baWindowName=n=>BAT.win[n] || (n===5?bt('1周','1W'):bt('年初至今','YTD'));
  function baTable(e,n) {
    const headers=bt(['周期','总收益','分红','价格','现金','超额¹'],['Period','Return','Dist.','Price','Cash','Gap¹']);
    return '<section class="ba-card bv-table"><h4>'+bt('各周期收益表现','Returns by period')+'</h4><div class="btw"><table class="ba-tab"><thead><tr>'+
      headers.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+
      baWindows(e).map(q=>{
        const w=e.win[q], o=w.obs;
        if (!o) return '';
        return '<tr'+(q===n?' class="on"':'')+'><td>'+baWindowName(q)+'</td>'+
          [o.total,o.dist,o.price,w.cash].map(v=>'<td>'+baPct(v)+'</td>').join('')+
          '<td>'+baNum(w.diff*100)+'</td></tr>';
      }).join('')+'</tbody></table></div><p class="bv-foot">'+
      bt('¹ 超额 = 总收益 − 现金收益，单位为百分点。','¹ Gap = return minus cash return, in percentage points.')+'</p></section>';
  }
  function baMethod(o) {
    return '<details class="bmeth bv-method"><summary>'+bt('数据与计算说明','Data and definitions')+'</summary><p>'+
      bt('分红贡献包含分红再投资，按复权总收益减去价格贡献计算，不是债券票息。现金用 SGOV 的复权收益表示。差额用未取整数据计算。',
         'Distributions include reinvestment, calculated as total return less price contribution, not coupon income. Cash uses SGOV total return. Differences use unrounded figures.')+
      '</p><p>'+esc(BAT.pchg(o.priceChg,D[o.a],D[o.b]))+'</p><p>'+
      bt('1、3、6 个月及 1、3 年分别取 21、63、126、252、756 个交易日。全部从快照首日算起。行情来自看板快照。政策利率为联邦基金目标区间上限，按生效日绘制，不是月均有效利率。来源：',
      'Windows use 21, 63, 126, 252 and 756 trading days. All starts on the first snapshot date. Market data: board snapshot. Policy uses the effective date of the Fed target ceiling, not the monthly effective rate. Sources: ')+
      '<a target="_blank" rel="noopener" href="'+esc(fedBook.source)+'">'+bt('美联储公开市场操作','Fed open market operations')+'</a> · '+
      '<a target="_blank" rel="noopener" href="'+esc(fedBook.calendar)+'">'+bt('FOMC 实施说明','FOMC implementation notes')+'</a> · '+fedBook.through+'</p></details>';
  }
  function renderPanel(panel,st) {
    hideBondTip();
    const e=CNY?.e[st.k] || BAR?.e[st.k];
    if(!e) {panel.textContent=baPhase.missing;return;}
    if (!e.win[st.n]?.obs) st.n=BA_WINS.find(q=>e.win[q].obs);
    if (st.n==null) {panel.textContent=baPhase.missing;return;}
    const w=e.win[st.n], o=w.obs;
    const gap=Math.abs(w.diff*100).toFixed(2);
    const verdict=!baFinite(w.diff)?bt('现金数据缺失','Cash unavailable'):
      gap==='0.00'?bt('与现金持平','In line with cash'):
      bt((w.diff>0?'跑赢':'跑输')+'现金 '+gap+' 个百分点',gap+' pp '+(w.diff>0?'ahead of':'behind')+' cash');
    const period=st.n?(st.n===N-1-ytdBase && e.cn && !BAT.win[st.n] && st.n!==5?bt('年初至今','YTD'):bt('近','')+baWindowName(st.n)):bt('全区间','All');
    const title=bt(period+'收益 '+baPct(o.total)+'，'+verdict,period+' return '+baPct(o.total)+' · '+verdict);
    const hint=e.cn?bt('已调整份额折算，分红含再投资，不等于票息。现金为 DR001 隔夜滚存。','Share conversions excluded. Distributions include reinvestment, not coupons. Cash compounds DR001 overnight.'):bt('分红包含再投资，不等于底层债券票息。价格贡献按前一日净值加权。现金以 SGOV 为基准。',
      'Distributions include reinvestment, not bond coupons. Price contribution uses prior NAV weights. Cash proxy: SGOV.');
    panel.classList.toggle('cny-panel',!!e.cn);
    panel.innerHTML='<div class="bv-top"><div class="bv-options">'+baWindows(e).map(q=>baBtn('n',q,baWindowName(q),q===st.n,!e.win[q].obs)).join('')+
      '</div><span class="bv-range">'+D[o.a]+' – '+D[o.b]+'</span></div>'+
      '<h3 class="bv-title">'+title+'</h3><div class="bv-metrics">'+
      ['total','dist','price'].map(key=>'<div>'+baDot(key)+baNames[key]+'<b>'+baPct(o[key])+'</b></div>').join('')+'</div>'+
      '<div class="bv-caption">'+(e.cn?bt('同期现金收益（DR001 滚存）','Cash (DR001 accrued) '):bt('同期现金收益（SGOV）','Cash return (SGOV) '))+baPct(w.cash)+
      ' <button type="button" aria-label="'+bt('查看口径','Definitions')+'" class="bv-info" aria-expanded="false">i<span>'+hint+'</span></button></div>'+
      '<section class="ba-card bv-breakdown"></section>'+baTable(e,st.n)+'<section class="ba-card bv-environment"></section>'+
      '<details class="bmeth bv-advanced"><summary>'+bt('高级分析 · 收益驱动与趋势度','Advanced · drivers and trend scores')+'</summary>'+
      baAdvanced(e,w)+'</details>'+(e.cn?cnMethod(e):baMethod(o));
    const summary=panel.querySelector('.bv-breakdown'), env=panel.querySelector('.bv-environment');
    baSummaryChart(summary,e,o,st);
    baEnvironment(env,e,st);
    panel.onclick=ev=>{
      const info=ev.target.closest('.bv-info');
      if (info) {info.setAttribute('aria-expanded',String(info.getAttribute('aria-expanded')!=='true'));return;}
      const b=ev.target.closest('button[data-bv]');
      if(!b) return;
      const {bv,value}=b.dataset;
      st[bv]=bv==='gap'?!!+value:+value;
      hideBondTip();
      if (bv==='n') renderPanel(panel,st); else baEnvironment(env,e,st);
      panel.querySelector('[data-bv="'+bv+'"][data-value="'+value+'"]').focus({preventScroll:true});
    };
    panel.onchange=ev=>{
      const key=ev.target.dataset.bv;
      if (key!=='cash' && key!=='shade') return;
      st[key]=ev.target.checked;
      hideBondTip();
      if(key==='cash') baSummaryChart(summary,e,o,st); else baEnvironment(env,e,st);
      panel.querySelector('[data-bv="'+key+'"]').focus({preventScroll:true});
    };
  }
  function renderBA() {
    const box=$('baBox'); if(!box) return;
    if(!BAR) BAR=baCompute(S);
    if(!BAR && !CNY) return;
    if(!BAR && !CNY.by[screenState.k])screenState.k=CNY.order[0];
    const local=!!CNY?.by[screenState.k], ks=local?CNY.order:BA_ORDER.filter(k=>BAR.e[k]);
    if(!ks.length) return;
    if(!ks.includes(screenState.k)) screenState.k=ks[0];
    const title=k=>(local?CNY.by[k].name:BAT.names[k])+' '+k;
    $('baEyebrow').textContent=BAT.eyebrow;
    $('baHead').textContent=title(screenState.k);
    $('baAdvT').textContent=local?cnAdvTitle():BAT.adv;
    if(CNY && BAR){
      $('baMarket').hidden=false;
      $('baMarket').innerHTML=baBtn('market','TLT',bt('海外债','Global bonds'),!local)+
        baBtn('market',cnData.wsd.cgb,bt('中债','CNY bonds'),local);
    }
    $('baEtf').innerHTML=ks.map(k=>baBtn('k',k,title(k),k===screenState.k)).join('');
    $('baMarket').onclick=$('baEtf').onclick=ev=>{
      const b=ev.target.closest('button[data-bv]');
      if(b){
        if(b.dataset.bv==='market' && !BA_WINS.includes(screenState.n))screenState.n=252;
        screenState.k=b.dataset.value;renderBond(cur.R);
      }
    };
    box.classList.add('ba-panel');
    renderPanel(box,screenState);
  }
  function baSetup() {
    bondTip=document.createElement('div');
    bondTip.className='bv-tooltip';
    bondTip.setAttribute('role','tooltip');
    bondTip.hidden=true;
    document.body.appendChild(bondTip);
    document.addEventListener('scroll',hideBondTip,true);
    document.addEventListener('pointerdown',ev=>{
      if (!ev.target.closest('.bv-plot')) hideBondTip();
      document.querySelectorAll('.bv-info[aria-expanded=true]').forEach(b=>{
        if(!b.contains(ev.target)) b.setAttribute('aria-expanded','false');
      });
    },true);
  }

    // CNY and USD books share the attribution and trend engines, never a cash series.
  const cnBook = S.china ? S.china.bonds : {"asOf": "2026-12-21", "checked": "2026-12-22T13:51:09+08:00", "boardChecked": "2026-12-22T13:51:09+08:00", "cash": [100.0, 100.0032876712, 100.0065754506, 100.0143841832, 100.0176723273, 100.0209605795, 100.0226047597, 100.0238379151, 100.028322588, 100.0298572692, 100.0308164596, 100.0318578763, 100.0559751461, 100.0586615805, 100.061677047, 100.0631848257, 100.0714091971, 100.0730542066, 100.0775232224, 100.0812795568, 100.084295705, 100.1052730203, 100.1093320834, 100.1132816023, 100.1176701297, 100.1176701297, 100.1176701297, 100.1176701297, 100.1176701297, 100.1176701297, 100.1640259824, 100.1679502169, 100.1734388717, 100.1776928122, 100.1813980146, 100.1937491458, 100.1988274591, 100.2056903925, 100.2111811153, 100.2161779468, 100.2289452133, 100.2326523113, 100.2364968514, 100.2418244898, 100.2478664628, 100.2673675002, 100.2720374872, 100.2762956148, 100.2802791937, 100.2921479829, 100.2972038063, 100.3021499697, 100.3068215767, 100.3099819286, 100.3206999815, 100.3241356219, 100.3276538382, 100.3314745351, 100.3355977464, 100.3512665932, 100.3562154228, 100.3608895479, 100.366663736, 100.3716133249, 100.3902576958, 100.3957585319, 100.4011496466, 100.4056608215, 100.4092369136, 100.4191402903, 100.4213137457, 100.424202578, 100.426266089, 100.4273666509, 100.4384274184, 100.4407939128, 100.4407939128, 100.4471230587, 100.461763977, 100.4645163541, 100.4672688066, 100.4704342137, 100.4740126127, 100.4847481921, 100.4897036044, 100.4966965865, 100.5020655881, 100.5068841803, 100.5215884751, 100.5251686961, 100.528446092, 100.5309248756, 100.5331282931, 100.5331282931, 100.5331282931, 100.5331282931, 100.5602309228, 100.5635370125, 100.5736209179, 100.5772029921, 100.5800687535, 100.5842021809, 100.5866823394, 100.5961898477, 100.5994419985, 100.6026115699, 100.6056434295, 100.6083997485, 100.6183227687, 100.6210794351, 100.6242496883, 100.6275578828, 100.6305353557, 100.6437141412, 100.6467472395, 100.6512970239, 100.6557091356, 100.665636822, 100.6686705809, 100.6719802358, 100.6758140455, 100.6793997594, 100.6922260391, 100.695674403, 100.699122885, 100.7027094291, 100.7069582557, 100.7267968776, 100.7319022084, 100.7319022084, 100.7319022084, 100.7574301563, 100.7593624905, 100.7619849945, 100.7650216571, 100.7669541369, 100.7785492385, 100.7836020304, 100.7866393444, 100.7899528778, 100.7994795993, 100.8025173919, 100.8052514876, 100.8085656328, 100.8125703567, 100.82350783, 100.8268225755, 100.8304136678, 100.8342811357, 100.838148752, 100.8516583012, 100.8557476288, 100.8594502781, 100.8629043689, 100.8663585779, 100.8754780021, 100.8800381265, 100.8830783468, 100.8860910196, 100.8889655822, 100.9014039478, 100.9054123597, 100.9089233152, 100.9126279167, 100.9160838286, 100.9273643114, 100.9320373867, 100.937014857, 100.9414394933, 100.9462791513, 100.9595542784, 100.9645331058, 100.9686823332, 100.9733849841, 100.9778388786, 100.9911181561, 100.99609854, 101.0004704259, 101.004455102, 101.0109581286, 101.0281167008, 101.0317149625, 101.0364205492, 101.0412924424, 101.0562410171, 101.0605324465, 101.0642703019, 101.0684790057, 101.072078705, 101.0874471991, 101.0927092854, 101.0975561961, 101.10184938, 101.1068352247, 101.1226245113, 101.1273343321, 101.1321829029, 101.1368812548, 101.1368812548, 101.1368812548, 101.1368812548, 101.1368812548, 101.1368812548, 101.1368812548, 101.2039363925, 101.208788636, 101.2124765179, 101.2170518764, 101.2217660953, 101.2359094106, 101.2406245077, 101.2454785103, 101.2505546534, 101.2557142707, 101.2698623294, 101.275411363, 101.2794346328, 101.2834858101, 101.2876481452, 101.3009681647, 101.3049924497, 101.3123197149, 101.3159003421, 101.3186761202, 101.3324165982, 101.3368863294, 101.3413284943, 101.3453543827, 101.3489639433, 101.3632083319, 101.3673739432, 101.3713175506, 101.3758167708, 101.3797607066, 101.3955092886, 101.4005096151, 101.405649093, 101.415817695, 101.4298214134, 101.4334617714, 101.4381860696, 101.4415210237, 101.4456898533, 101.4591140363, 101.4638395293, 101.4685652424, 101.4730131795, 101.4777671207, 101.4911121421, 101.4952830097, 101.4993150141, 101.5048766204, 101.509465197, 101.5212291707, 101.5251231356, 101.5284609479, 101.5317988699, 101.5355541556, 101.5518002417, 101.5548607069, 101.5580603806, 101.561677517, 101.5783725872, 101.5828253378, 101.5869999745, 101.5914531032, 101.6048130752, 101.6095453541, 101.6139994712, 101.618425944, 101.6230196537, 101.6429273496, 101.6478006407, 101.6521171911, 101.6564339248, 101.6708886342, 101.6757911209, 101.6796631579, 101.6855132207, 101.6901099631, 101.7047366227, 101.7093063698, 101.7138205911, 101.7173039411, 101.7213447655, 101.7338857532, 101.7380665978, 101.7447562241, 101.7494671457, 101.7494671457, 101.7494671457, 101.7494671457, 101.7494671457, 101.7494671457, 101.7494671457, 101.7997863012, 101.8046671129, 101.8094644835, 101.8146246892, 101.8283487427, 101.8333146184, 101.8377785445, 101.8411545366, 101.8457025115, 101.8599330069, 101.8641190315, 101.8684447681, 101.8734684174, 101.8782969407, 101.8933693463, 101.897752157, 101.9021909906, 101.9071046305, 101.9118509888, 101.9244154635, 101.9292743261, 101.9341892719, 101.9391044547, 101.943991946, 101.9588227021, 101.9641301477, 101.9685998082, 101.9725109326, 101.9892181982, 101.9929904021, 101.9973216113, 101.9973216113, 101.9973216113, 102.021773024, 102.0261054555, 102.0302983091, 102.0350504052, 102.0400822707, 102.0545076632, 102.0595404882, 102.0643498693, 102.0692433655, 102.0735778128, 102.0882596288, 102.0924550368, 102.0973498805, 102.1019372683, 102.107112298, 102.1204561589, 102.1250725631, 102.1250725631, 102.1250725631, 102.1250725631, 102.1569691611, 102.1608875106, 102.1655057425, 102.1694244195, 102.1740430373, 102.1892431757, 102.1933027484, 102.197642464, 102.2024023542, 102.2073584707, 102.221807511, 102.2266245386, 102.2308256328, 102.2354470263, 102.239648483, 102.2593408365, 102.2633751777, 102.2677178689, 102.272284893, 102.2878358843, 102.2934406972, 102.2976445373, 102.3026893526, 102.3074541354, 102.3074541354, 102.3268505075, 102.3315883809, 102.3357937886, 102.3404199272, 102.3555607017, 102.360327947, 102.3707044622, 102.3760333482, 102.3903379446, 102.3956678526, 102.4004369659, 102.404645203, 102.4091341738, 102.4222649888, 102.426193514, 102.4306834294, 102.4396638497, 102.4545667159, 102.4593385724, 102.4641106512, 102.4680407815, 102.4725325312, 102.4867663871, 102.4922417075, 102.4972961194, 102.5026315951, 102.508135846, 102.5237226995, 102.5284696883, 102.5333854369, 102.5384137865, 102.5429086211, 102.5571522525, 102.5616479085, 102.5662561578, 102.5707522129, 102.5752484651, 102.5884005791, 102.5926165408, 102.5971418589, 102.6017798119, 102.6068396257, 102.6220198157, 102.6276991713, 102.6323385057, 102.6376247741, 102.6424051566, 102.6580124264, 102.6633562681, 102.6685597533, 102.6733415767, 102.6782642711, 102.6936238142, 102.6978441001, 102.7017831955, 102.7060038167, 102.7101964728, 102.7284034904, 102.7325970609, 102.7369315321, 102.7412661862, 102.7560440395, 102.7609706992, 102.7655879044, 102.7702334721, 102.7750200309, 102.7750200309, 102.7750200309, 102.7985315766, 102.8041643729, 102.8090933396, 102.8247259552, 102.8297967636, 102.8340226457, 102.8386149596, 102.8427566791, 102.8541679987, 102.8541679987, 102.8541679987, 102.8541679987, 102.8541679987, 102.8541679987, 102.8846015607, 102.8888015075, 102.8924660401, 102.8965535491, 102.9083937004, 102.9120589309, 102.9160626329, 102.920574022, 102.9246062527, 102.9381415433, 102.9416668222, 102.945953708, 102.9499023199, 102.9537946724, 102.966487606, 102.9701549056, 102.9738223357, 102.9774898965, 102.9808754578, 102.9939949392, 102.9973810432, 103.0010494431, 103.004802632, 103.009317911, 103.0221870203, 103.0267030614, 103.0309370355, 103.0357357367, 103.0396877923, 103.0525606957, 103.0567110317, 103.0606638919, 103.0647580826, 103.068880673, 103.0841292197, 103.0882808271, 103.0916135441, 103.0988724512, 103.1098884951, 103.1135326528, 103.1174029416, 103.1213298783, 103.1255677412, 103.1382818523, 103.1425204118, 103.1463352722, 103.1504328663, 103.1543893213, 103.1658352193, 103.169933588, 103.173890791, 103.1775089439, 103.1818904545, 103.1903711578, 103.1940464313, 103.2013690977, 103.2051861346, 103.2187583235, 103.2225760036, 103.2324740588, 103.2366882064, 103.2485674965, 103.2529520247, 103.2569124119, 103.2653428738, 103.280196108, 103.2854308577, 103.2896754644, 103.2949106946, 103.3005706897, 103.3175521288, 103.3223641792, 103.3276010661, 103.3318474059, 103.3445869487, 103.3445869487, 103.3445869487, 103.3445869487, 103.3445869487, 103.3445869487, 103.3445869487, 103.3879067345, 103.3927220616, 103.3969710776, 103.4122681637, 103.416517983, 103.4207679769, 103.4255848346, 103.4309686321, 103.45148559, 103.456162164, 103.461122391, 103.4666384278, 103.4793945887, 103.484214177, 103.4893175081, 103.4938540261, 103.499099605, 103.5127104455, 103.5164539189, 103.5202826096, 103.524820485, 103.5287913001, 103.542831506, 103.5472285304, 103.5519945398, 103.5568175094, 103.5618676775, 103.5767635625, 103.5821268525, 103.5871782548, 103.5914352622, 103.5959762566, 103.6108770477, 103.6158446925, 103.6201028779, 103.6241057367, 103.628619773, 103.6430993884, 103.6473586939, 103.6516181744, 103.6560198184, 103.6560198184, 103.6753310769, 103.680443833, 103.6851307571, 103.6889656866, 103.693226877, 103.7066927919, 103.7109547108, 103.7157850841, 103.720189453, 103.7385471261, 103.7430945692, 103.7473579841, 103.7517636938, 103.7560274649, 103.7702690457, 103.7743914262, 103.7786561272, 103.7786561272, 103.7786561272, 103.7786561272, 103.8090220463, 103.8137147829, 103.8182655211, 103.822674242, 103.8350476292, 103.8388881036, 103.8431554551, 103.8469962294, 103.8508371457, 103.8634699598, 103.8678236888, 103.8718076602, 103.8757917843, 103.8800037342, 103.8964827219, 103.9006101164, 103.9044530156, 103.908381458, 103.908381458, 103.9266010098, 103.9306157086, 103.9346590367, 103.9386455716, 103.9505202059, 103.9543079919, 103.9582098386, 103.9621687951, 103.9660994195, 103.9784898999, 103.9824211414, 103.9863525316, 103.9942157578, 104.005754842, 104.0096016302, 104.0135625438, 104.0176090989, 104.0216843093, 104.0327134578, 104.0381288593, 104.0418058233, 104.0457394587, 104.0605628093, 104.0645256636, 104.0682320714, 104.0720811704, 104.0757878472, 104.0873359826, 104.0915850273, 104.0952923988, 104.099399172, 104.1033635053, 104.1153425224, 104.1189081163, 104.122616461, 104.1265816785, 104.1312887705, 104.1445548114, 104.1485493971, 104.1522587975, 104.1561110043, 104.1595353148, 104.1702366369, 104.1740609689, 104.1779139821, 104.1816244284, 104.1851922922, 104.196238777, 104.1999498759, 104.203661107, 104.2074581171, 104.2112267156, 104.2233037975, 104.2274441753, 104.2315847176, 104.2357254244, 104.2397806225, 104.2522037196, 104.2560024986, 104.2594300932, 104.2632862639, 104.2671425772, 104.2817689221, 104.2854544969, 104.2891687734, 104.2928831821, 104.3040268053, 104.3077417432, 104.3114568135, 104.3153149085, 104.3191445666, 104.3312341551, 104.3353788206, 104.3395522357, 104.3436972317, 104.3478423922, 104.3606214294, 104.3646243025, 104.3686273292, 104.3724589446, 104.3761763198, 104.3868998996, 104.3906177892, 104.3906177892, 104.3906177892, 104.3906177892, 104.3906177892, 104.3906177892, 104.3906177892, 104.4253669948, 104.4290862545, 104.4405877593, 104.4442503333, 104.4479702655, 104.4516617143, 104.4553819105, 104.4669721652, 104.4706929067, 104.4744137807, 104.4781347872, 104.4809972019, 104.4928479232, 104.4965695863, 104.5002913819, 104.5041278309, 104.507878527, 104.5194746067, 104.5231972181, 104.5268913257, 104.5307573888, 104.5343372092, 104.5459362247, 104.5500894194, 104.5540995599, 104.5580812091, 104.5618051956, 104.5738369649, 104.5781345199, 104.5822889937, 104.5863003692, 104.5900253607, 104.6012007333, 104.6049262555, 104.6086232515, 104.6159603138, 104.626966486, 104.6306355961, 104.6343048348, 104.6379742022, 104.6419877135, 104.6532546454, 104.6566953003, 104.6603654529, 104.663949712, 104.6675340939, 104.6787177482, 104.6828762178, 104.6866333292, 104.6902184879, 104.6938037694, 104.7041297336, 104.7082892127, 104.712018549, 104.7186169444, 104.7280846549, 104.7319581594, 104.735487483, 104.735487483, 104.7545694279, 104.7581569132, 104.7621750343, 104.7659062898, 104.7696376783, 104.7806600182, 104.7846215884, 104.7884110596, 104.7928609785, 104.7967368788, 104.8117258013, 104.815581437, 104.8194762691, 104.8235590595, 104.8357639681, 104.8398853061, 104.8438146475, 104.8477306358, 104.8515134845, 104.8628908791, 104.8668107402, 104.8706051949, 104.8743986376, 104.878048554, 104.8890116145, 104.8928640586, 104.8967246907, 104.9006285732, 104.904407295, 104.904407295, 104.904407295, 104.904407295, 104.904407295, 104.904407295, 104.9439260786, 104.9479547753, 104.9518772411, 104.9557849014, 104.9669450081, 104.9706579622, 104.9742459455, 104.9779091153, 104.9815859306, 104.9928825245, 104.9967163468, 105.0004962286, 105.0044085759, 105.0082105985, 105.0198233558, 105.0236046449, 105.0273595984, 105.0311143985, 105.0348817063, 105.0461702223, 105.0499452651, 105.0537109459, 105.0575202222, 105.0612804179, 105.0725260047, 105.0761664079, 105.0797764219, 105.0834015303, 105.0870068986, 105.1010062154, 105.1044826111, 105.1079571061, 105.1114556173, 105.1221536597, 105.1256975723, 105.1291883215, 105.1327022286, 105.1361724718, 105.146626752, 105.1501230934, 105.1536293458, 105.1571126678, 105.1605817001, 105.1712311538, 105.1748248404, 105.1783872413, 105.1819644591, 105.1819644591, 105.1819644591, 105.1819644591, 105.2046111447, 105.2082990707, 105.2118551112, 105.2222434127, 105.2257194944, 105.2293173491, 105.2329306068, 105.2365494663, 105.2474055534, 105.2510246225, 105.2546504482, 105.2583435887, 105.2620870368, 105.2773066184, 105.2810717964, 105.2848319171, 105.288578038, 105.3001681469, 105.3039953032, 105.3077325853, 105.3115040447, 105.3152640981, 105.3270268033, 105.331000085, 105.3349639935, 105.3389990441, 105.3430449275, 105.3552228721, 105.3593819499, 105.3634141834, 105.3675386559, 105.3840291087, 105.3882020275, 105.3922746319, 105.3963294914, 105.400348701, 105.4120784603, 105.41590824, 105.4198519502, 105.423931554, 105.4395442602, 105.443448701, 105.4473766861, 105.4513004841, 105.4552088271, 105.4669888962, 105.4709637014, 105.4749658188, 105.4790175024, 105.4830592271, 105.4952498898, 105.4992954159, 105.5032046706, 105.5071152264, 105.5110640831, 105.5231521822, 105.5272545754, 105.5313701383, 105.5354777662, 105.5394829099, 105.5515334948, 105.5555140889, 105.5594164618, 105.5633221602, 105.5672092042, 105.578882913, 105.5827933812, 105.5866973412, 105.5906329768, 105.5945846701, 105.6062648777, 105.6101798321, 105.6140810432, 105.6180506859, 105.6220847167, 105.6342975235, 105.6383700874, 105.6424124192, 105.6464300146, 105.6502975423, 105.6618258712, 105.6659061546, 105.6697961074, 105.673664201, 105.677539674, 105.6932023911, 105.6971014568, 105.7010985447, 105.7050100645, 105.7172767689, 105.7213658553, 105.7254443828, 105.7296539934, 105.7338417568, 105.7460414143, 105.7500012414, 105.7539247113, 105.7578975821, 105.7578975821, 105.773533525, 105.7774028078, 105.7811496463, 105.7811496463, 105.7811496463, 105.7811496463, 105.7811496463, 105.7811496463, 105.8128318251, 105.8166767446, 105.8279049087, 105.8316819501, 105.8353370574, 105.8389896814, 105.8426259031, 105.8535610412, 105.8571957335, 105.8608111193, 105.8644678127, 105.8681342038, 105.8793130086, 105.8830303878, 105.8867296218, 105.8904440702, 105.8941595193, 105.905345424, 105.9090988255, 105.9127299117, 105.916375631, 105.9200885078, 105.9314042555, 105.9352032749, 105.9389676026, 105.9428313273, 105.9466763265, 105.9578312053, 105.9616509125, 105.965401955, 105.9690671966, 105.9726585318, 105.9837525627, 105.987450089, 105.9911384523, 105.998540538, 106.0097313702, 106.0135439448, 106.0171469531, 106.0207323659, 106.0243382326, 106.0349993429, 106.0385301632, 106.0421253051, 106.0457260889, 106.049338326, 106.0601666898, 106.0637428061, 106.0673274701, 106.0710032115, 106.0747313893, 106.0859721141], "dist": {"cgb5": {"2025-09-23": 0.0102383212195, "2025-12-26": 0.0046444455567, "2026-03-25": 0.0040573114406, "2026-06-25": 0.0057557693463, "2026-09-18": 0.004390491418}, "cgb": {"2025-09-23": 0.010012412465, "2025-12-26": 0.0061607978797, "2026-03-25": 0.0049761865208, "2026-06-25": 0.00934358982, "2026-09-18": 0.0093799498548}, "cgb30": {"2024-04-24": 0.0128147880908, "2024-08-21": 0.012818020316, "2024-10-28": 0.012914306715, "2025-04-21": 0.0119537554915, "2025-12-01": 0.0126964752307}, "cdb": {"2026-05-28": 0.0050379090489, "2026-11-27": 0.0046074243776}, "local": {"2022-12-16": 0.0088190001163, "2023-03-24": 0.0068426339676, "2023-06-21": 0.007739333743, "2023-09-26": 0.0068115638081, "2023-12-22": 0.0058256393105, "2024-03-28": 0.0066892658054, "2024-06-27": 0.0056924897529, "2024-09-26": 0.0037391865784, "2024-12-26": 0.00646505014, "2025-03-14": 0.004691295872, "2025-06-20": 0.0055875725063, "2025-09-18": 0.0056211307336, "2025-12-30": 0.0047197278434, "2026-12-17": 0.0167128707259}, "corp": {"2023-07-05": 0.0237755075348, "2024-06-12": 0.0099215516776, "2024-12-24": 0.0098851501108}, "lgfv": {"2022-12-16": 0.007758404354, "2023-03-27": 0.0053830670317, "2023-06-21": 0.0044647929243, "2024-04-11": 0.0063545108004, "2024-09-26": 0.0096823831564, "2025-03-14": 0.0145659620588, "2025-09-18": 0.0145644572144, "2026-12-17": 0.0178544330258}, "convert": {}}, "shifts": [[125.21, 124.1, 127.47, 122.7, 125.2, 125.2, 121.93, 118.91, 121.1, 122.27, 114.47, 108.11, 105.4, 102.37, 100.47, 105.0, 105.9, 107.18, 108.7, 104.98, 104.2, 106.81, 108.86, 112.45, 109.9, 109.9, 109.9, 109.9, 109.9, 109.9, 111.2, 110.19, 109.4, 109.37, 108.41, 110.91, 111.91, 112.41, 110.0, 110.9, 111.7, 111.99, 110.96, 112.82, 115.2, 121.5, 118.2, 118.45, 122.53, 125.9, 127.77, 125.17, 127.84, 125.96, 124.01, 122.51, 123.44, 121.2, 120.8, 121.91, 121.5, 121.33, 120.93, 120.2, 118.46, 118.77, 119.93, 122.54, 123.77, 122.51, 123.03, 122.41, 121.98, 121.48, 118.67, 118.51, 118.51, 117.43, 117.94, 116.08, 116.0, 116.34, 116.5, 116.2, 115.64, 114.1, 113.63, 113.76, 112.92, 111.93, 111.84, 110.83, 108.93, 108.93, 108.93, 108.93, 108.31, 107.2, 107.73, 106.87, 104.42, 99.2, 99.0, 100.31, 101.61, 102.2, 102.8, 100.76, 97.0, 93.52, 93.56, 93.53, 92.46, 92.93, 92.71, 91.53, 91.63, 90.2, 86.48, 84.73, 84.07, 81.5, 80.8, 80.1, 78.9, 79.88, 86.7, 86.4, 85.51, 85.51, 85.51, 86.67, 87.73, 89.79, 87.9, 83.0, 79.4, 76.53, 76.53, 77.5, 76.76, 77.36, 77.91, 78.03, 79.04, 76.49, 69.27, 71.01, 70.04, 69.67, 68.97, 75.3, 74.27, 73.02, 76.7, 75.93, 74.35, 71.21, 69.46, 69.89, 70.14, 70.69, 73.93, 76.38, 77.94, 77.25, 74.9, 77.95, 79.7, 79.93, 78.68, 85.0, 85.85, 83.59, 84.55, 91.02, 94.5, 89.8, 85.5, 89.46, 93.16, 97.7, 104.96, 105.69, 107.19, 107.47, 105.03, 105.1, 106.53, 111.7, 114.51, 114.74, 114.13, 113.9, 117.71, 121.16, 117.22, 107.63, 107.63, 107.63, 107.63, 107.63, 107.63, 107.63, 109.83, 114.07, 121.7, 116.37, 111.72, 116.0, 117.5, 120.18, 123.49, 126.77, 124.99, 127.9, 122.38, 124.27, 123.83, 118.42, 116.22, 119.47, 117.44, 116.7, 117.94, 119.53, 120.23, 119.0, 118.73, 116.7, 112.41, 111.18, 109.08, 108.76, 109.03, 112.7, 125.94, 128.34, 133.42, 131.82, 130.59, 128.6, 129.79, 130.93, 133.85, 134.12, 133.34, 132.96, 133.22, 133.61, 130.21, 126.72, 124.96, 123.71, 125.21, 125.46, 124.5, 122.75, 112.95, 111.53, 106.87, 106.54, 104.01, 107.01, 110.11, 107.7, 105.7, 106.6, 104.9, 104.96, 104.86, 105.86, 106.86, 105.37, 103.86, 101.86, 103.58, 103.36, 98.36, 96.12, 94.04, 83.01, 84.45, 83.32, 83.47, 82.48, 85.94, 87.14, 87.34, 87.34, 87.34, 87.34, 87.34, 87.34, 87.34, 85.56, 78.44, 76.08, 70.96, 71.64, 71.36, 73.24, 72.3, 73.91, 71.48, 71.34, 71.67, 71.23, 71.42, 70.32, 71.65, 76.68, 80.57, 79.01, 76.03, 72.22, 72.06, 72.92, 71.92, 70.96, 73.28, 72.63, 68.39, 69.19, 68.23, 67.51, 67.51, 67.51, 66.77, 64.69, 64.7, 64.4, 63.98, 65.47, 67.4, 68.26, 64.29, 63.77, 63.58, 64.45, 62.77, 59.16, 58.77, 72.53, 64.26, 64.26, 64.26, 64.26, 64.73, 65.06, 65.73, 67.16, 65.5, 61.48, 57.37, 56.18, 57.39, 56.3, 55.68, 56.18, 55.99, 54.97, 57.8, 60.37, 60.42, 60.32, 59.51, 59.1, 59.46, 58.07, 56.79, 55.5, 55.5, 54.6, 54.6, 55.12, 54.65, 55.1, 55.19, 54.6, 55.49, 54.07, 51.1, 49.35, 47.98, 49.1, 50.35, 49.24, 46.59, 48.1, 51.35, 51.74, 50.1, 49.98, 49.18, 48.98, 47.87, 47.74, 47.4, 47.52, 45.48, 42.0, 41.0, 41.75, 41.01, 41.55, 37.95, 36.95, 35.96, 33.96, 33.96, 35.97, 35.48, 37.1, 41.54, 42.8, 47.95, 47.03, 46.73, 48.06, 48.86, 50.01, 49.82, 46.88, 45.06, 44.68, 45.37, 44.93, 44.33, 43.82, 40.45, 40.71, 39.7, 38.45, 36.47, 31.22, 25.85, 27.68, 27.76, 27.76, 27.76, 29.55, 34.47, 34.81, 34.2, 36.2, 34.74, 35.24, 35.67, 38.2, 38.2, 38.2, 38.2, 38.2, 38.2, 32.02, 34.24, 33.79, 37.74, 39.49, 39.73, 39.57, 37.49, 38.41, 38.41, 39.24, 37.94, 35.82, 35.97, 35.39, 38.45, 39.12, 37.6, 35.55, 35.35, 35.64, 35.97, 35.23, 35.67, 35.27, 35.07, 35.0, 33.98, 33.8, 32.2, 30.73, 29.99, 29.5, 29.99, 30.99, 33.48, 33.26, 32.22, 29.43, 29.95, 29.36, 29.3, 29.24, 29.8, 25.27, 23.82, 15.81, 12.37, 6.97, 5.77, 2.76, -1.77, -16.5, -8.15, -16.98, -0.95, -2.73, 5.14, 4.29, 0.44, -3.12, 0.63, 1.44, 5.86, 13.45, 19.56, 17.6, 15.71, 17.36, 19.62, 23.95, 23.45, 25.95, 28.95, 23.01, 23.01, 23.01, 23.01, 23.01, 23.01, 23.01, 23.3, 15.75, 16.83, 19.96, 21.77, 21.62, 23.16, 32.96, 40.85, 40.75, 42.39, 42.78, 43.17, 43.47, 40.66, 43.32, 41.69, 38.22, 38.92, 39.42, 41.92, 50.42, 49.92, 52.17, 50.68, 52.74, 52.04, 52.24, 53.74, 53.67, 51.09, 50.24, 48.99, 49.24, 47.69, 47.49, 47.28, 49.07, 49.34, 48.87, 43.31, 43.31, 38.41, 42.54, 38.44, 36.48, 35.23, 36.23, 36.94, 36.48, 37.95, 39.7, 39.25, 40.02, 40.33, 40.27, 39.96, 40.46, 40.95, 40.95, 40.95, 40.95, 41.19, 39.69, 36.44, 36.74, 37.14, 36.52, 37.01, 38.73, 39.8, 39.53, 38.99, 39.83, 39.91, 39.9, 41.51, 41.44, 42.48, 40.98, 40.98, 41.22, 40.22, 38.47, 36.47, 35.97, 35.72, 35.52, 35.47, 34.97, 34.87, 32.03, 30.97, 30.47, 30.47, 31.22, 31.47, 31.22, 29.47, 29.19, 28.72, 28.57, 28.67, 28.97, 30.47, 30.97, 31.97, 31.98, 32.76, 31.47, 30.37, 30.28, 29.68, 30.19, 30.85, 32.35, 34.86, 33.76, 32.22, 35.95, 35.06, 33.02, 32.27, 31.79, 31.92, 31.52, 31.09, 30.28, 31.01, 31.62, 31.09, 31.6, 31.6, 33.6, 34.1, 33.7, 33.3, 32.93, 31.02, 30.78, 31.17, 31.77, 31.87, 31.41, 31.74, 32.14, 34.72, 35.29, 34.95, 36.45, 34.95, 34.95, 34.95, 35.1, 34.45, 33.7, 33.95, 33.2, 33.45, 33.95, 34.2, 33.9, 34.1, 31.95, 31.95, 31.95, 31.95, 31.95, 31.95, 31.95, 29.98, 32.41, 32.36, 35.36, 36.61, 36.61, 41.95, 39.39, 42.2, 42.82, 42.59, 42.59, 41.11, 39.06, 34.06, 33.13, 33.26, 33.71, 34.37, 35.21, 35.1, 35.06, 34.9, 35.39, 35.93, 35.85, 35.85, 35.79, 35.69, 35.31, 35.27, 35.35, 35.28, 35.44, 35.82, 35.13, 35.12, 35.76, 36.11, 36.61, 35.04, 35.11, 35.09, 34.14, 33.96, 33.74, 33.49, 33.17, 32.92, 32.42, 30.67, 30.42, 29.17, 28.67, 23.67, 27.69, 28.17, 28.67, 28.67, 28.39, 30.9, 30.88, 29.31, 26.38, 20.82, 20.57, 22.07, 20.97, 19.61, 22.29, 23.33, 23.49, 23.08, 24.08, 25.18, 25.49, 24.98, 25.03, 25.44, 25.68, 25.68, 26.23, 26.99, 26.52, 26.48, 26.46, 26.61, 26.59, 26.6, 26.6, 26.6, 26.6, 26.6, 25.88, 27.2, 27.64, 26.92, 26.13, 25.13, 24.13, 24.13, 23.53, 23.63, 23.13, 22.63, 21.38, 22.63, 22.63, 21.88, 21.38, 20.18, 20.63, 20.63, 21.13, 21.63, 20.63, 19.88, 17.19, 15.57, 17.57, 18.97, 18.62, 17.12, 16.58, 15.48, 15.8, 14.96, 14.3, 12.31, 9.52, 11.08, 10.58, 10.46, 9.83, 10.02, 9.77, 10.37, 9.71, 9.94, 11.36, 11.36, 11.36, 11.36, 12.4, 13.02, 13.59, 13.63, 14.17, 16.4, 15.42, 15.51, 15.11, 14.27, 12.69, 12.55, 12.13, 12.42, 11.67, 10.27, 10.73, 10.23, 10.58, 10.33, 10.97, 12.83, 12.7, 12.85, 13.72, 14.62, 14.87, 15.57, 15.07, 13.87, 12.12, 11.62, 11.6, 11.37, 10.73, 8.48, 5.41, 7.13, 8.09, 8.02, 8.32, 6.43, 5.93, 5.92, 5.98, 5.48, 6.68, 6.82, 6.97, 9.2, 9.3, 9.14, 8.75, 8.65, 8.65, 8.82, 9.54, 10.09, 10.57, 9.68, 10.8, 11.2, 11.46, 11.5, 15.31, 15.63, 16.46, 16.4, 15.82, 15.72, 15.5, 14.93, 14.78, 14.8, 14.93, 15.28, 15.14, 15.23, 16.64, 16.54, 17.27, 17.47, 17.27, 17.17, 18.32, 18.52, 18.4, 17.97, 17.87, 18.02, 18.02, 17.98, 17.97, 17.93, 17.78, 18.07, 18.42, 18.22, 18.22, 17.22, 17.0, 17.14, 17.14, 17.14, 17.14, 17.14, 17.14, 16.97, 17.02, 16.67, 14.82, 14.02, 13.17, 12.89, 13.2, 12.58, 12.85, 12.88, 12.84, 12.84, 12.95, 11.94, 11.38, 11.44, 12.49, 11.7, 11.81, 11.95, 11.8, 11.63, 12.52, 13.0, 12.83, 12.59, 12.12, 12.12, 12.5, 12.46, 12.31, 12.68, 12.77, 13.08, 12.87, 12.83, 12.03, 11.63, 11.31, 10.79, 10.07, 9.71, 9.53, 7.47, 6.2, 5.49, 3.29, 0.99, -0.76, -0.36, 0.0], [143.28, 141.3, 143.7, 140.27, 140.73, 140.53, 138.5, 136.27, 139.73, 138.21, 134.8, 132.77, 130.18, 129.33, 131.4, 133.7, 135.68, 139.91, 141.7, 140.5, 141.5, 144.67, 144.06, 144.9, 144.5, 144.5, 144.5, 144.5, 144.5, 144.5, 144.28, 143.61, 144.5, 143.5, 140.43, 143.71, 144.31, 145.69, 144.7, 143.81, 144.88, 143.41, 142.9, 144.1, 143.9, 146.8, 146.14, 146.63, 147.0, 147.33, 147.53, 147.11, 148.06, 146.5, 145.7, 145.5, 144.14, 144.43, 143.13, 143.64, 142.9, 143.53, 142.57, 143.27, 141.23, 141.74, 142.43, 143.7, 143.73, 143.52, 143.8, 143.04, 142.3, 141.0, 142.5, 142.3, 142.3, 141.96, 141.12, 139.91, 139.48, 139.78, 140.19, 141.1, 140.41, 139.86, 139.6, 139.57, 139.5, 139.37, 138.88, 135.6, 134.5, 134.5, 134.5, 134.5, 134.0, 131.47, 133.06, 131.86, 129.6, 126.24, 127.0, 127.11, 129.53, 127.27, 128.0, 127.08, 124.43, 121.2, 121.56, 123.04, 123.34, 119.17, 117.6, 114.31, 115.91, 115.96, 114.2, 112.47, 114.17, 113.52, 114.0, 112.37, 112.87, 115.17, 119.31, 121.01, 118.78, 118.78, 118.78, 118.17, 120.27, 119.73, 116.91, 112.66, 113.67, 114.93, 114.68, 114.93, 115.2, 115.01, 115.8, 116.51, 116.14, 114.31, 112.86, 112.77, 112.5, 111.39, 111.4, 117.29, 116.1, 113.66, 115.14, 116.48, 115.91, 114.76, 113.91, 114.19, 115.39, 115.79, 115.9, 116.98, 116.23, 115.4, 113.16, 112.15, 112.3, 110.83, 110.13, 110.5, 111.5, 110.59, 112.5, 115.14, 117.5, 115.2, 112.25, 115.15, 117.02, 121.67, 124.43, 124.33, 125.5, 125.0, 122.6, 123.5, 125.54, 128.63, 130.24, 129.61, 127.63, 129.43, 131.56, 131.74, 132.27, 127.23, 127.23, 127.23, 127.23, 127.23, 127.23, 127.23, 128.84, 133.5, 139.5, 138.5, 136.43, 137.02, 140.01, 140.83, 145.67, 141.61, 138.26, 141.23, 135.27, 136.4, 136.2, 134.5, 131.88, 134.78, 132.33, 132.53, 133.31, 135.04, 133.48, 134.17, 134.8, 133.94, 133.84, 132.26, 130.26, 129.75, 130.88, 133.88, 136.0, 138.75, 141.69, 139.39, 139.25, 137.88, 138.23, 139.38, 139.5, 141.74, 139.13, 138.38, 136.88, 137.38, 133.95, 132.0, 129.0, 129.4, 130.88, 133.43, 129.9, 128.6, 120.63, 118.2, 118.74, 120.64, 123.2, 124.0, 124.11, 121.2, 121.06, 120.58, 120.7, 119.98, 120.37, 122.33, 121.5, 121.25, 119.72, 119.01, 120.38, 118.5, 114.5, 114.58, 111.91, 109.73, 109.36, 111.5, 111.07, 109.59, 113.92, 111.51, 109.89, 109.89, 109.89, 109.89, 109.89, 109.89, 109.89, 108.73, 106.79, 106.86, 102.59, 102.83, 102.81, 101.75, 100.25, 105.37, 103.0, 102.0, 98.25, 98.0, 99.75, 101.75, 105.25, 105.75, 106.3, 103.98, 99.0, 97.5, 98.5, 99.28, 97.82, 98.43, 98.2, 96.68, 95.73, 96.43, 96.68, 95.03, 95.03, 95.03, 92.76, 91.07, 92.83, 92.37, 90.14, 91.5, 93.1, 92.32, 90.61, 90.54, 88.56, 88.0, 88.87, 85.88, 90.68, 97.17, 89.72, 89.72, 89.72, 89.72, 89.61, 86.92, 88.0, 90.93, 90.59, 86.4, 85.67, 85.4, 86.21, 85.7, 83.8, 85.4, 84.45, 83.97, 85.02, 84.65, 83.66, 83.45, 83.43, 82.69, 83.0, 80.72, 80.19, 79.72, 79.72, 79.82, 80.23, 81.01, 80.49, 81.58, 81.09, 78.51, 79.98, 79.19, 76.6, 74.6, 71.72, 70.53, 73.1, 70.4, 69.11, 72.76, 77.38, 78.33, 74.47, 73.95, 72.59, 72.58, 72.29, 72.25, 72.7, 71.28, 67.29, 65.32, 64.64, 64.5, 64.25, 64.99, 63.49, 61.35, 59.62, 58.14, 57.58, 59.28, 58.76, 60.0, 63.62, 64.7, 69.24, 67.17, 68.6, 69.23, 67.75, 68.36, 67.4, 63.93, 59.95, 58.49, 60.11, 57.95, 58.45, 57.25, 48.39, 47.87, 45.76, 46.7, 44.33, 39.43, 36.66, 37.08, 37.03, 36.51, 36.51, 36.3, 40.8, 40.64, 40.38, 42.43, 40.58, 41.73, 42.62, 45.75, 45.75, 45.75, 45.75, 45.75, 45.75, 53.61, 58.72, 58.1, 54.1, 56.65, 56.19, 55.1, 50.94, 52.14, 54.08, 57.72, 59.51, 58.98, 56.92, 54.54, 52.65, 51.48, 49.4, 46.85, 45.72, 45.21, 43.44, 40.61, 40.31, 40.9, 40.81, 40.41, 39.31, 38.39, 38.56, 36.25, 36.06, 35.08, 35.45, 35.57, 35.71, 35.8, 32.18, 28.92, 28.75, 28.76, 29.01, 29.1, 29.1, 24.66, 24.22, 21.21, 15.78, 12.02, 12.2, 10.69, 8.34, 2.22, -0.26, -0.26, 4.67, 5.34, 7.56, 9.4, 7.47, 1.84, 2.47, 6.21, 9.33, 16.87, 21.02, 17.74, 16.82, 18.83, 18.28, 19.01, 18.02, 22.72, 24.78, 21.57, 21.57, 21.57, 21.57, 21.57, 21.57, 21.57, 21.41, 19.4, 19.96, 21.83, 21.67, 21.42, 22.16, 26.58, 32.64, 33.09, 37.1, 39.32, 42.14, 42.81, 40.91, 44.25, 42.79, 39.07, 40.39, 40.9, 44.41, 50.93, 51.75, 57.98, 55.02, 52.9, 52.22, 58.89, 57.46, 56.76, 52.57, 54.38, 54.6, 54.12, 52.14, 50.65, 49.43, 51.76, 53.35, 50.68, 43.35, 43.35, 37.38, 41.39, 37.62, 34.39, 33.88, 36.5, 37.05, 36.71, 38.43, 40.17, 39.7, 40.66, 42.68, 42.63, 42.55, 40.52, 38.98, 38.98, 38.98, 38.98, 39.91, 39.14, 35.7, 37.24, 37.33, 35.86, 38.08, 40.77, 41.73, 40.7, 41.23, 40.66, 40.32, 40.23, 40.64, 40.75, 42.32, 38.53, 38.53, 39.52, 37.77, 35.78, 34.3, 34.29, 35.79, 34.59, 34.85, 33.33, 31.33, 28.79, 29.58, 30.7, 31.0, 32.03, 32.08, 31.08, 30.62, 30.46, 30.59, 29.85, 28.6, 28.81, 29.63, 30.29, 31.52, 32.18, 33.39, 32.02, 31.83, 31.86, 31.2, 32.68, 33.27, 35.29, 38.42, 37.69, 36.77, 38.75, 36.93, 34.33, 35.3, 34.76, 34.4, 33.67, 32.95, 32.44, 33.84, 33.46, 31.82, 32.17, 31.79, 35.41, 39.75, 41.32, 41.84, 41.37, 40.89, 40.47, 39.98, 40.5, 38.52, 38.26, 38.01, 38.01, 39.01, 40.51, 40.75, 40.75, 40.23, 40.23, 40.5, 40.73, 40.58, 41.28, 42.28, 41.99, 42.49, 43.45, 44.6, 44.66, 44.29, 42.74, 42.74, 42.74, 42.74, 42.74, 42.74, 42.74, 42.04, 42.94, 41.89, 41.79, 42.52, 42.68, 42.18, 44.15, 43.85, 44.11, 43.92, 43.65, 43.04, 37.69, 33.3, 32.29, 32.07, 32.71, 34.11, 34.86, 35.52, 35.29, 34.99, 34.99, 34.54, 34.6, 34.8, 34.36, 34.56, 34.61, 34.31, 34.31, 34.23, 34.13, 35.08, 34.26, 34.26, 34.43, 34.04, 34.29, 32.82, 32.3, 32.05, 31.81, 31.84, 32.34, 32.86, 32.89, 32.13, 30.61, 30.11, 30.16, 29.26, 28.51, 27.07, 28.27, 28.62, 28.65, 28.65, 29.67, 34.63, 38.31, 36.75, 36.76, 36.81, 36.76, 36.78, 35.11, 33.6, 32.7, 32.96, 33.68, 32.99, 32.93, 33.1, 32.26, 31.4, 30.63, 30.89, 29.71, 29.71, 28.46, 28.71, 28.59, 28.63, 28.63, 28.38, 28.34, 28.34, 28.34, 28.34, 28.34, 28.34, 27.47, 28.82, 29.84, 29.0, 28.01, 27.02, 26.53, 27.05, 27.04, 28.04, 28.4, 28.53, 28.31, 27.79, 28.6, 26.71, 25.91, 24.96, 25.46, 26.26, 26.38, 25.06, 24.28, 23.31, 20.03, 21.56, 23.88, 24.01, 24.21, 24.89, 26.8, 26.8, 26.72, 26.44, 25.94, 25.05, 24.72, 23.22, 23.25, 22.59, 20.99, 20.06, 18.01, 20.29, 20.59, 18.61, 18.7, 18.7, 18.7, 18.7, 20.02, 19.47, 20.15, 20.04, 19.82, 19.35, 20.11, 19.97, 19.9, 19.6, 19.44, 20.07, 20.74, 20.5, 18.75, 16.78, 17.78, 18.5, 18.34, 19.12, 18.88, 19.19, 20.09, 20.92, 21.43, 21.91, 22.16, 22.66, 21.31, 20.38, 18.96, 19.54, 20.63, 20.69, 20.12, 19.61, 18.15, 19.84, 21.48, 20.28, 19.05, 19.77, 19.53, 19.49, 20.04, 20.14, 20.34, 19.95, 19.81, 19.52, 19.58, 19.41, 19.29, 19.39, 19.28, 18.75, 19.09, 19.16, 18.81, 18.63, 19.08, 18.3, 18.14, 17.6, 17.52, 17.18, 17.37, 17.26, 17.02, 16.73, 16.47, 15.7, 15.01, 15.8, 16.2, 16.34, 16.08, 16.23, 17.25, 16.76, 17.0, 16.21, 16.03, 15.28, 15.78, 15.78, 15.8, 15.68, 16.06, 15.8, 15.41, 15.91, 16.47, 16.79, 19.25, 19.26, 19.66, 19.69, 19.69, 19.53, 19.2, 19.05, 19.05, 19.05, 19.05, 19.05, 19.05, 19.43, 18.76, 18.25, 18.24, 17.98, 17.98, 17.99, 17.79, 16.89, 17.73, 16.93, 16.77, 16.59, 16.33, 15.6, 14.59, 17.17, 16.17, 15.17, 14.45, 14.6, 13.72, 13.76, 14.42, 14.57, 14.6, 15.39, 15.74, 15.83, 15.5, 14.77, 15.02, 14.83, 14.8, 13.95, 12.52, 11.29, 9.38, 9.12, 9.45, 9.19, 8.5, 8.25, 7.09, 5.14, 4.2, 2.83, 2.35, -0.49, -1.25, 0.06, 0.0], [141.16, 140.82, 141.81, 138.42, 138.23, 138.73, 137.02, 134.35, 138.83, 140.22, 136.52, 135.82, 135.72, 132.79, 134.22, 136.82, 138.22, 141.05, 143.42, 141.26, 142.22, 146.26, 144.27, 144.27, 144.89, 144.89, 144.89, 144.89, 144.89, 144.89, 144.06, 142.59, 142.95, 142.28, 141.05, 142.09, 141.86, 142.13, 141.58, 141.56, 141.45, 140.61, 141.15, 141.2, 141.19, 145.88, 144.79, 145.15, 145.88, 146.05, 145.82, 144.76, 146.36, 145.82, 144.2, 142.4, 142.68, 142.86, 141.77, 141.92, 141.04, 141.9, 139.5, 140.35, 139.32, 138.75, 140.75, 141.25, 142.26, 141.52, 141.62, 142.12, 140.82, 140.32, 140.88, 142.26, 142.26, 142.12, 140.63, 140.12, 140.02, 139.92, 140.83, 141.68, 140.92, 139.42, 139.65, 138.95, 138.05, 138.25, 137.12, 132.95, 133.52, 133.52, 133.52, 133.52, 131.95, 128.69, 130.16, 129.72, 127.13, 124.15, 124.96, 125.59, 125.79, 126.89, 127.23, 124.15, 121.38, 118.96, 119.09, 120.82, 121.73, 119.93, 119.92, 114.5, 117.5, 117.13, 116.38, 115.19, 117.25, 115.26, 114.95, 112.82, 111.12, 115.12, 118.46, 120.76, 119.23, 119.23, 119.23, 118.72, 120.48, 119.09, 117.85, 114.69, 115.72, 116.76, 115.12, 115.02, 115.69, 115.89, 115.95, 116.71, 117.22, 116.08, 114.62, 113.22, 112.92, 111.65, 110.9, 118.64, 115.96, 114.4, 115.12, 117.78, 117.16, 117.12, 114.16, 114.52, 114.2, 114.74, 114.05, 114.65, 114.74, 112.91, 109.5, 108.82, 109.23, 108.74, 106.25, 107.75, 108.54, 108.69, 110.59, 113.13, 114.77, 112.55, 111.53, 116.61, 118.39, 120.83, 123.16, 121.75, 121.95, 120.76, 119.46, 118.22, 120.32, 124.22, 124.55, 124.39, 122.69, 125.26, 127.06, 128.21, 127.22, 122.52, 122.52, 122.52, 122.52, 122.52, 122.52, 122.52, 125.15, 126.85, 131.8, 130.52, 129.02, 128.4, 129.78, 131.9, 134.82, 131.52, 130.02, 131.52, 126.82, 129.02, 128.15, 127.65, 125.02, 125.4, 122.9, 123.9, 123.59, 124.82, 124.9, 124.03, 122.9, 121.65, 122.42, 122.27, 122.02, 122.22, 124.02, 125.9, 128.22, 130.65, 133.58, 130.7, 129.8, 129.57, 128.86, 130.38, 130.97, 130.71, 129.63, 128.83, 126.16, 127.64, 123.49, 122.62, 121.45, 121.31, 122.27, 123.5, 121.77, 119.58, 111.88, 111.0, 112.13, 112.12, 114.85, 115.01, 114.52, 111.36, 113.02, 111.57, 112.48, 112.22, 114.02, 116.33, 113.02, 112.27, 110.02, 109.77, 110.61, 109.52, 106.02, 106.16, 104.93, 100.74, 101.01, 101.22, 102.02, 100.55, 105.18, 102.56, 102.85, 102.85, 102.85, 102.85, 102.85, 102.85, 102.85, 99.27, 99.71, 95.77, 96.77, 94.52, 95.77, 93.77, 93.77, 98.27, 96.02, 94.27, 89.27, 91.27, 92.27, 94.52, 98.02, 96.27, 97.27, 95.57, 92.77, 91.77, 93.27, 91.52, 92.27, 93.02, 93.52, 91.27, 91.77, 92.27, 90.27, 89.52, 89.52, 89.52, 87.27, 85.77, 86.02, 84.77, 81.52, 83.27, 83.27, 83.27, 80.27, 80.02, 79.79, 77.72, 81.77, 79.27, 84.52, 90.77, 86.77, 86.77, 86.77, 86.77, 84.52, 81.77, 82.52, 84.77, 84.77, 81.27, 80.77, 80.77, 82.02, 80.77, 81.27, 82.6, 81.8, 81.11, 82.11, 81.13, 80.68, 80.75, 80.44, 79.27, 79.51, 77.9, 78.15, 77.97, 77.97, 77.75, 78.57, 78.81, 78.22, 78.85, 77.96, 74.78, 76.16, 74.77, 73.47, 72.81, 69.89, 69.71, 74.09, 71.24, 68.77, 71.93, 75.72, 71.27, 73.51, 73.09, 72.07, 71.16, 70.93, 68.02, 68.56, 67.59, 63.61, 61.68, 61.7, 61.27, 61.77, 61.53, 60.6, 57.18, 55.12, 54.14, 52.9, 54.46, 51.72, 55.62, 59.01, 65.27, 62.35, 60.88, 62.85, 61.85, 60.53, 60.86, 61.11, 59.38, 57.53, 56.14, 58.74, 57.57, 58.29, 57.73, 50.62, 49.8, 49.52, 50.13, 49.17, 47.81, 43.79, 44.51, 44.12, 42.48, 42.48, 43.64, 46.31, 45.71, 45.27, 47.47, 42.48, 44.72, 52.27, 53.27, 53.27, 53.27, 53.27, 53.27, 53.27, 62.29, 61.96, 57.09, 54.63, 55.02, 53.04, 53.91, 50.27, 50.82, 51.59, 55.4, 56.68, 57.45, 56.48, 55.55, 54.13, 55.43, 51.72, 48.99, 50.01, 49.13, 49.68, 47.75, 46.29, 46.24, 43.61, 44.07, 42.88, 43.17, 44.26, 43.42, 42.99, 42.01, 42.54, 41.58, 42.13, 42.4, 38.19, 33.25, 34.77, 32.84, 32.53, 33.38, 30.88, 25.02, 26.76, 22.77, 15.71, 14.8, 16.28, 17.19, 15.42, 9.39, 11.39, 13.51, 17.43, 13.57, 16.61, 14.15, 12.29, 5.46, 7.13, 10.92, 11.7, 16.06, 20.19, 14.19, 14.34, 14.84, 15.34, 13.84, 14.84, 17.84, 18.84, 12.92, 12.92, 12.92, 12.92, 12.92, 12.92, 12.92, 11.01, 10.26, 11.18, 15.82, 14.79, 16.06, 17.07, 20.07, 25.62, 22.62, 25.06, 31.56, 36.72, 34.53, 32.74, 36.67, 32.87, 28.18, 28.67, 27.66, 31.79, 38.32, 39.24, 45.96, 39.2, 39.45, 36.69, 43.45, 42.0, 42.26, 39.68, 42.03, 41.58, 40.04, 37.75, 37.94, 38.06, 37.64, 39.0, 35.96, 28.45, 28.45, 21.93, 26.69, 24.54, 21.43, 21.18, 22.72, 22.45, 21.32, 22.73, 25.17, 24.1, 25.76, 27.06, 26.62, 26.2, 23.95, 24.04, 24.04, 24.04, 24.04, 24.8, 24.45, 22.08, 22.62, 25.79, 26.46, 28.48, 29.99, 29.99, 28.97, 28.99, 28.74, 28.74, 28.76, 29.3, 29.8, 31.3, 28.55, 28.55, 30.17, 28.74, 28.07, 26.82, 26.61, 26.89, 26.48, 26.63, 26.64, 26.14, 23.28, 23.13, 22.55, 22.52, 23.54, 24.31, 23.66, 22.86, 23.47, 23.06, 21.77, 21.52, 21.56, 21.77, 23.34, 24.68, 25.13, 25.96, 24.1, 24.98, 24.75, 25.25, 26.33, 28.32, 28.86, 31.76, 31.27, 30.75, 33.27, 30.84, 29.36, 29.12, 29.88, 29.45, 28.46, 27.22, 26.73, 28.51, 28.06, 28.6, 28.64, 31.65, 35.75, 35.25, 35.98, 35.26, 35.47, 34.76, 34.39, 34.82, 36.61, 35.19, 33.76, 31.6, 31.93, 33.44, 34.23, 35.06, 37.1, 34.69, 33.72, 33.16, 31.89, 29.43, 31.15, 34.23, 33.13, 34.68, 37.15, 36.29, 34.75, 35.15, 32.77, 32.77, 32.77, 32.77, 32.77, 32.77, 32.77, 31.63, 32.42, 31.96, 31.35, 31.77, 32.01, 31.02, 33.16, 32.61, 32.55, 32.79, 33.88, 32.81, 29.51, 30.02, 28.6, 29.11, 29.89, 30.2, 30.22, 30.81, 30.98, 30.5, 29.82, 29.21, 30.07, 30.4, 30.38, 31.23, 31.96, 30.8, 31.29, 31.64, 32.41, 34.21, 34.06, 33.3, 33.88, 34.17, 36.73, 35.62, 35.64, 35.25, 34.91, 34.03, 35.0, 36.06, 35.93, 34.69, 34.18, 32.53, 32.98, 31.6, 32.09, 31.75, 33.8, 35.2, 35.3, 35.3, 36.49, 38.8, 39.78, 38.34, 37.62, 36.58, 36.54, 35.2, 34.95, 33.22, 32.4, 32.71, 33.7, 31.99, 32.32, 32.42, 31.42, 30.38, 29.82, 29.88, 29.45, 29.73, 29.0, 27.78, 27.54, 27.1, 26.39, 26.12, 26.64, 26.65, 26.65, 26.65, 26.65, 26.65, 26.1, 26.52, 28.22, 27.28, 26.02, 26.36, 25.3, 25.38, 25.64, 28.13, 27.83, 28.29, 27.6, 28.33, 30.06, 30.1, 28.32, 28.68, 28.52, 29.37, 29.72, 29.44, 28.72, 27.5, 25.04, 26.07, 27.65, 27.12, 26.63, 27.09, 27.65, 28.01, 27.72, 27.5, 27.17, 25.39, 24.65, 22.07, 22.32, 21.69, 20.41, 20.14, 20.27, 22.01, 20.88, 19.34, 20.12, 20.12, 20.12, 20.12, 21.15, 20.9, 20.82, 20.6, 20.15, 19.67, 19.63, 18.93, 18.0, 16.57, 15.95, 16.71, 18.01, 17.2, 16.12, 14.67, 14.47, 13.91, 14.71, 14.97, 14.12, 14.68, 15.49, 17.05, 18.35, 19.93, 20.01, 20.53, 18.09, 17.25, 16.21, 16.84, 16.61, 17.39, 16.68, 15.82, 13.77, 14.88, 18.23, 16.8, 16.2, 16.28, 16.24, 16.35, 16.67, 16.95, 17.04, 16.54, 16.53, 16.93, 17.13, 16.63, 15.63, 16.28, 16.08, 16.78, 17.33, 15.77, 14.6, 13.36, 13.87, 13.44, 13.2, 13.75, 12.99, 12.5, 13.05, 12.98, 12.3, 11.61, 11.12, 10.67, 11.44, 11.26, 11.47, 10.78, 10.93, 12.09, 13.86, 12.92, 13.26, 12.33, 12.61, 12.17, 11.91, 12.94, 13.24, 13.49, 14.53, 14.08, 13.91, 13.32, 13.4, 13.08, 12.92, 12.79, 13.0, 12.85, 12.85, 13.2, 12.29, 13.05, 13.05, 13.05, 13.05, 13.05, 13.05, 13.37, 13.2, 11.27, 12.27, 11.97, 11.28, 10.4, 10.67, 8.47, 7.62, 7.91, 7.74, 7.43, 7.03, 6.43, 5.07, 8.17, 6.24, 5.38, 4.8, 4.71, 3.43, 3.21, 3.59, 4.1, 5.13, 5.42, 7.14, 6.76, 5.72, 4.92, 5.14, 4.92, 4.79, 5.45, 5.27, 4.24, 2.89, 2.77, 3.14, 3.2, 2.38, 2.07, 0.9, -0.24, -1.45, -3.48, -4.08, -3.93, -5.29, -2.75, 0.0], [135.78, 136.31, 137.45, 135.58, 136.05, 134.7, 133.07, 131.99, 134.82, 135.45, 132.08, 131.58, 130.98, 129.47, 131.11, 132.24, 132.24, 134.92, 135.58, 135.55, 137.77, 139.34, 140.21, 139.71, 140.21, 140.21, 140.21, 140.21, 140.21, 140.21, 139.54, 138.31, 139.38, 138.44, 138.18, 138.48, 137.82, 138.61, 137.52, 138.34, 138.34, 138.57, 138.63, 137.08, 137.58, 140.54, 139.97, 140.21, 140.44, 139.77, 139.58, 138.18, 139.12, 139.04, 137.84, 137.04, 136.41, 135.97, 135.39, 135.74, 134.86, 135.41, 133.87, 134.54, 133.87, 134.27, 134.25, 134.84, 135.87, 133.92, 134.15, 133.94, 134.39, 133.74, 134.44, 134.44, 134.44, 134.65, 133.09, 130.85, 130.35, 131.18, 131.35, 132.68, 131.74, 131.54, 131.77, 131.24, 130.44, 130.27, 129.71, 126.79, 126.64, 126.64, 126.64, 126.64, 124.85, 121.42, 123.01, 122.54, 120.78, 118.65, 119.15, 120.31, 120.08, 120.38, 120.28, 120.01, 119.94, 118.22, 118.57, 119.19, 120.34, 118.41, 117.34, 116.57, 118.34, 117.85, 117.37, 116.38, 116.85, 114.97, 115.47, 111.38, 109.84, 113.02, 115.57, 115.94, 115.07, 115.07, 115.07, 114.98, 116.04, 114.61, 114.38, 111.61, 112.55, 112.6, 112.51, 112.37, 112.44, 111.93, 112.1, 112.46, 112.98, 112.03, 111.01, 110.98, 110.32, 109.55, 108.41, 114.84, 112.88, 111.82, 113.37, 114.95, 113.96, 113.9, 112.53, 112.98, 112.86, 112.95, 112.84, 113.13, 112.82, 110.87, 106.32, 104.69, 105.3, 104.61, 102.57, 103.56, 103.54, 103.69, 105.18, 107.53, 106.04, 103.59, 104.21, 107.09, 109.71, 114.42, 112.99, 112.46, 111.84, 110.94, 110.39, 108.64, 111.79, 114.01, 114.39, 115.14, 114.19, 116.03, 117.71, 118.1, 117.73, 115.46, 115.46, 115.46, 115.46, 115.46, 115.46, 115.46, 115.28, 116.12, 118.44, 118.31, 117.09, 115.97, 117.44, 118.71, 120.62, 119.09, 118.44, 120.06, 118.39, 119.81, 120.01, 119.86, 117.71, 117.24, 114.47, 114.54, 114.14, 114.37, 113.34, 113.46, 112.85, 113.06, 114.34, 114.87, 114.01, 113.66, 114.24, 115.01, 116.36, 118.41, 120.19, 118.0, 116.36, 115.36, 115.14, 115.49, 115.04, 115.36, 114.81, 115.71, 112.86, 113.16, 110.49, 111.84, 110.96, 109.66, 110.21, 110.21, 108.21, 107.61, 105.84, 105.43, 104.91, 104.25, 104.21, 104.11, 102.91, 100.14, 100.11, 96.96, 98.21, 98.06, 100.16, 100.88, 99.21, 99.26, 98.51, 97.86, 99.11, 98.71, 98.06, 98.41, 97.76, 94.61, 91.21, 91.81, 91.11, 88.46, 93.46, 89.71, 92.21, 91.52, 91.52, 91.52, 91.52, 91.52, 91.52, 89.71, 89.66, 88.66, 88.46, 86.66, 86.06, 84.21, 82.21, 85.71, 83.06, 80.71, 75.46, 76.46, 76.71, 78.46, 82.96, 81.71, 82.71, 80.46, 77.76, 76.21, 78.46, 77.06, 78.36, 79.71, 80.21, 77.76, 78.46, 79.46, 77.86, 76.81, 76.81, 76.81, 76.46, 76.21, 77.96, 77.86, 76.66, 76.21, 75.66, 75.21, 73.81, 73.86, 72.96, 70.46, 75.56, 74.96, 78.46, 82.96, 78.46, 78.46, 78.46, 78.46, 78.96, 77.26, 77.76, 79.96, 79.67, 77.57, 77.61, 78.49, 79.96, 80.03, 79.43, 79.66, 79.92, 79.04, 79.79, 78.5, 76.21, 76.72, 77.71, 76.97, 77.49, 76.5, 76.74, 76.74, 76.74, 76.34, 76.17, 75.26, 74.04, 74.64, 73.8, 72.75, 74.11, 72.87, 72.02, 71.01, 69.21, 68.77, 72.79, 71.97, 72.7, 75.98, 77.5, 74.96, 75.54, 74.98, 74.49, 73.85, 74.42, 74.44, 75.19, 74.59, 72.95, 71.67, 72.18, 69.46, 67.06, 64.55, 63.35, 63.21, 61.4, 61.43, 61.98, 64.42, 61.27, 65.2, 67.82, 71.96, 70.79, 67.26, 67.87, 67.96, 66.74, 66.32, 66.06, 64.41, 64.03, 64.53, 67.24, 64.96, 65.89, 65.48, 62.78, 61.53, 61.46, 62.55, 61.24, 59.76, 59.17, 58.65, 55.64, 53.1, 53.1, 51.71, 52.29, 52.46, 52.52, 55.27, 52.87, 55.6, 66.46, 63.46, 63.46, 63.46, 63.46, 63.46, 63.46, 67.97, 65.24, 63.04, 62.79, 62.34, 61.39, 61.38, 59.19, 60.3, 60.55, 62.52, 63.91, 64.55, 64.2, 64.73, 64.47, 64.45, 62.93, 62.47, 61.77, 59.91, 60.02, 59.8, 58.37, 57.71, 55.81, 57.26, 56.74, 57.39, 59.44, 58.51, 58.48, 57.31, 56.69, 55.39, 55.03, 53.96, 50.5, 46.27, 47.31, 44.57, 43.08, 43.58, 40.1, 33.14, 30.64, 30.14, 26.18, 20.67, 20.86, 23.58, 22.6, 18.46, 18.64, 20.15, 20.11, 17.18, 19.75, 16.24, 9.48, 8.73, 8.12, 9.37, 9.14, 11.89, 14.34, 13.13, 11.82, 12.36, 13.9, 13.43, 13.92, 14.98, 14.41, 11.33, 11.33, 11.33, 11.33, 11.33, 11.33, 11.33, 10.98, 8.28, 8.79, 11.67, 11.08, 11.85, 11.97, 13.82, 18.8, 14.71, 16.97, 19.96, 25.46, 21.21, 20.71, 24.22, 20.72, 18.23, 18.96, 19.25, 22.79, 28.26, 29.48, 36.49, 32.49, 33.55, 31.68, 37.71, 37.03, 36.16, 31.54, 33.05, 32.49, 30.84, 28.04, 29.09, 29.68, 29.47, 29.65, 27.21, 20.23, 20.23, 11.76, 14.89, 13.79, 13.04, 13.9, 14.14, 14.2, 12.79, 13.56, 15.09, 13.55, 14.6, 14.87, 14.66, 13.53, 10.79, 10.71, 10.71, 10.71, 10.71, 11.39, 12.74, 11.54, 11.97, 17.22, 15.36, 15.75, 16.42, 16.39, 17.36, 18.14, 19.5, 20.21, 20.47, 20.82, 16.76, 17.28, 15.48, 15.48, 16.2, 15.5, 15.93, 14.17, 13.88, 14.1, 12.93, 13.14, 12.96, 12.86, 11.98, 12.35, 12.46, 12.52, 13.24, 13.86, 13.2, 13.08, 13.28, 12.8, 12.29, 12.52, 12.64, 12.87, 12.85, 14.47, 14.92, 15.56, 14.3, 14.53, 14.68, 15.06, 16.18, 17.57, 18.81, 22.12, 21.85, 20.0, 23.2, 20.44, 18.91, 19.1, 19.25, 18.79, 18.5, 17.7, 17.22, 20.12, 21.49, 20.67, 21.93, 23.02, 27.21, 25.78, 26.71, 25.26, 26.58, 25.14, 24.39, 31.96, 33.21, 32.24, 30.13, 28.53, 29.05, 31.06, 33.56, 35.1, 38.12, 36.03, 35.14, 35.66, 34.0, 31.73, 33.95, 35.92, 34.9, 36.18, 38.66, 36.94, 36.21, 37.02, 34.16, 34.16, 34.16, 34.16, 34.16, 34.16, 34.16, 32.76, 32.71, 32.57, 32.04, 32.99, 32.4, 31.03, 32.76, 32.19, 31.53, 32.49, 33.17, 32.52, 30.24, 30.35, 29.49, 28.04, 27.45, 28.2, 28.1, 29.3, 29.96, 29.78, 29.75, 29.25, 29.67, 29.87, 29.47, 29.7, 30.06, 29.8, 30.11, 30.52, 31.44, 33.07, 32.68, 32.08, 32.87, 33.63, 35.65, 33.24, 33.41, 32.75, 32.91, 32.48, 32.35, 33.37, 33.24, 31.84, 32.01, 31.52, 32.59, 32.01, 32.08, 32.32, 34.27, 34.0, 33.23, 33.23, 34.28, 36.7, 38.6, 37.3, 36.36, 34.48, 33.66, 33.45, 34.1, 32.65, 31.69, 31.52, 32.68, 31.41, 30.94, 31.43, 30.37, 30.15, 29.5, 30.43, 30.16, 30.28, 30.14, 29.5, 29.48, 29.4, 28.48, 27.4, 27.79, 27.77, 27.77, 27.77, 27.77, 27.77, 27.4, 30.05, 31.34, 26.96, 26.04, 26.52, 26.13, 26.24, 26.55, 28.96, 28.7, 29.21, 28.96, 29.88, 31.54, 31.43, 30.2, 30.96, 31.43, 31.5, 31.22, 30.78, 30.39, 30.2, 29.03, 29.99, 30.82, 30.6, 30.41, 30.03, 29.77, 30.42, 29.73, 27.99, 26.64, 26.5, 26.65, 24.68, 24.68, 23.63, 22.26, 23.9, 24.44, 25.47, 24.98, 23.09, 23.1, 23.1, 23.1, 23.1, 24.94, 24.75, 24.92, 24.66, 24.38, 23.48, 24.2, 24.94, 24.24, 21.51, 22.26, 22.93, 23.54, 22.5, 20.61, 20.12, 19.54, 18.66, 18.85, 19.71, 19.21, 20.47, 21.18, 22.21, 23.12, 23.22, 22.71, 22.81, 21.67, 21.16, 21.21, 22.15, 22.71, 22.98, 22.1, 21.68, 20.0, 21.46, 22.86, 22.24, 22.14, 22.5, 22.17, 22.26, 22.32, 22.74, 22.49, 22.43, 22.82, 22.43, 22.9, 22.94, 21.51, 21.63, 21.26, 21.83, 21.98, 21.72, 20.4, 19.72, 20.17, 19.67, 19.77, 19.88, 19.59, 19.15, 19.95, 19.77, 18.87, 18.08, 17.7, 17.0, 16.46, 16.76, 17.03, 16.4, 16.6, 17.11, 18.33, 17.94, 17.25, 16.84, 17.0, 16.52, 16.49, 16.59, 16.61, 16.42, 17.43, 17.3, 17.09, 17.01, 17.0, 16.63, 16.74, 16.2, 16.47, 15.83, 15.83, 16.29, 15.21, 16.76, 16.76, 16.76, 16.76, 16.76, 16.76, 17.33, 17.08, 15.75, 14.93, 13.8, 14.37, 13.32, 13.26, 11.88, 12.6, 12.48, 12.45, 12.21, 11.17, 11.14, 10.76, 13.44, 13.17, 10.49, 9.41, 8.73, 7.09, 7.34, 8.05, 8.86, 8.85, 9.68, 11.44, 8.91, 7.26, 6.43, 6.76, 6.96, 6.97, 7.59, 8.08, 5.93, 5.18, 3.57, 4.25, 4.25, 3.26, 3.05, 2.12, 1.09, 0.06, -0.76, -1.82, -0.74, -3.36, -0.96, 0.0], [129.16, 130.5, 130.12, 127.86, 127.5, 127.33, 125.9, 124.48, 124.77, 124.2, 123.16, 122.46, 122.27, 122.47, 123.7, 124.4, 124.47, 127.0, 127.07, 126.6, 127.46, 128.83, 130.2, 130.3, 130.3, 130.3, 130.3, 130.3, 130.3, 130.3, 130.56, 130.94, 131.87, 131.83, 131.9, 131.8, 131.3, 131.2, 130.7, 131.46, 131.53, 132.08, 132.07, 130.9, 131.06, 133.17, 132.93, 132.83, 133.41, 133.47, 133.43, 133.53, 133.64, 134.06, 133.34, 132.08, 131.8, 131.54, 130.54, 130.67, 129.87, 129.95, 127.98, 126.6, 125.48, 125.63, 125.86, 126.37, 127.63, 126.13, 126.4, 125.84, 125.45, 125.95, 126.98, 127.23, 127.23, 127.54, 126.43, 124.9, 122.63, 123.3, 123.37, 124.3, 123.38, 121.93, 120.73, 120.33, 119.11, 118.86, 118.86, 116.73, 117.45, 117.45, 117.45, 117.45, 114.68, 111.7, 113.33, 112.92, 111.27, 109.5, 110.16, 109.4, 109.56, 110.78, 110.97, 110.93, 110.6, 109.58, 110.2, 110.51, 111.93, 111.43, 110.51, 109.8, 111.27, 110.96, 110.13, 109.23, 109.58, 107.6, 106.73, 104.13, 102.2, 105.33, 107.46, 107.53, 106.46, 106.46, 106.46, 105.88, 106.83, 105.56, 104.94, 103.41, 104.11, 104.67, 104.6, 104.07, 103.84, 103.08, 102.9, 103.53, 104.32, 103.66, 102.73, 102.8, 102.46, 100.9, 99.44, 104.28, 103.1, 102.0, 103.25, 104.07, 103.73, 102.68, 101.97, 102.18, 101.85, 101.87, 101.67, 101.97, 101.87, 100.33, 96.16, 95.44, 95.83, 95.05, 91.73, 92.26, 91.21, 90.82, 91.72, 92.52, 93.2, 93.21, 93.19, 95.54, 99.48, 100.4, 102.22, 101.21, 101.5, 101.4, 100.63, 97.81, 100.23, 101.89, 101.29, 102.12, 100.96, 102.51, 103.72, 104.23, 103.66, 102.23, 102.23, 102.23, 102.23, 102.23, 102.23, 102.23, 102.6, 102.89, 104.3, 104.53, 103.58, 102.6, 103.35, 103.02, 104.08, 102.67, 101.58, 102.63, 103.08, 103.58, 104.2, 103.94, 102.4, 102.39, 99.95, 100.95, 99.7, 100.06, 99.2, 98.69, 97.7, 97.08, 97.28, 97.77, 97.33, 96.29, 96.1, 96.46, 97.69, 99.74, 100.7, 99.0, 98.08, 97.18, 97.58, 97.83, 97.7, 97.85, 97.33, 97.56, 95.45, 96.5, 94.33, 94.8, 92.98, 91.85, 92.05, 91.43, 88.48, 86.7, 84.98, 84.85, 85.35, 85.7, 86.03, 87.2, 85.32, 83.2, 82.95, 79.6, 80.2, 80.23, 82.2, 81.25, 80.45, 79.75, 78.55, 75.05, 75.85, 75.72, 76.25, 76.2, 75.41, 72.17, 67.06, 67.57, 67.57, 63.01, 68.6, 65.49, 67.24, 67.24, 67.24, 67.24, 67.24, 67.24, 67.24, 64.02, 63.19, 62.83, 60.73, 58.04, 55.45, 53.01, 48.79, 53.51, 50.29, 51.13, 47.09, 46.34, 46.4, 50.2, 57.02, 55.77, 56.5, 53.88, 51.59, 48.33, 48.82, 50.07, 49.58, 52.16, 52.49, 50.37, 49.46, 51.33, 50.73, 49.31, 49.31, 49.31, 49.41, 49.01, 50.84, 52.56, 51.62, 51.52, 50.22, 48.62, 47.02, 47.1, 46.31, 43.87, 50.1, 51.68, 55.09, 60.02, 57.28, 57.28, 57.28, 57.28, 58.78, 57.6, 57.78, 60.13, 60.5, 59.2, 58.97, 59.87, 61.41, 62.12, 62.41, 62.31, 60.18, 57.55, 58.11, 55.97, 55.22, 56.17, 58.47, 57.47, 57.83, 56.68, 56.73, 55.88, 55.88, 54.78, 55.4, 54.6, 53.0, 53.35, 51.62, 49.77, 51.03, 49.02, 47.87, 47.37, 45.82, 45.62, 50.52, 49.67, 50.32, 53.93, 54.8, 53.1, 53.67, 53.28, 52.2, 50.81, 50.87, 51.11, 51.97, 51.26, 50.07, 49.87, 49.46, 46.55, 45.15, 42.3, 40.75, 41.15, 39.65, 37.71, 35.92, 38.95, 35.65, 39.45, 40.95, 46.7, 42.95, 40.45, 41.95, 41.95, 39.95, 38.95, 39.7, 37.71, 37.16, 37.46, 40.7, 38.95, 39.45, 39.45, 36.85, 35.05, 33.95, 33.95, 31.95, 30.23, 29.2, 27.95, 24.71, 21.26, 21.26, 19.2, 19.2, 18.2, 16.8, 21.2, 18.95, 23.95, 37.45, 41.45, 41.45, 41.45, 41.45, 41.45, 41.45, 41.95, 38.45, 33.95, 32.7, 34.2, 34.2, 35.45, 32.2, 33.45, 33.7, 36.7, 38.45, 38.7, 38.95, 40.65, 39.95, 39.05, 36.45, 34.61, 33.7, 31.25, 31.7, 30.9, 29.45, 29.15, 26.65, 28.45, 29.0, 30.7, 34.7, 32.2, 33.05, 30.55, 29.05, 27.1, 27.45, 28.2, 23.45, 19.35, 19.55, 16.75, 17.2, 18.7, 14.7, 8.21, 6.96, 7.21, 3.45, -1.8, -1.29, 2.46, 2.21, -1.64, -1.79, 2.11, 0.2, -2.65, -2.28, -5.79, -13.09, -12.93, -13.79, -11.03, -10.63, -9.03, -7.23, -10.54, -10.78, -10.28, -5.8, -7.8, -8.05, -6.55, -8.05, -10.3, -10.3, -10.3, -10.3, -10.3, -10.3, -10.3, -13.0, -15.48, -15.5, -14.5, -16.65, -16.15, -17.0, -15.3, -10.75, -12.8, -10.3, -7.05, -2.3, -5.55, -6.3, -4.05, -6.55, -8.05, -7.05, -7.8, -3.8, 0.45, 1.7, 6.2, 4.85, 6.45, 6.95, 13.7, 14.45, 13.56, 8.96, 9.71, 8.21, 5.56, 2.96, 3.96, 5.46, 5.26, 5.21, 0.96, -6.54, -6.54, -14.53, -11.28, -11.54, -11.03, -11.03, -11.03, -11.13, -10.53, -7.03, -5.03, -6.53, -4.53, -3.76, -4.43, -6.4, -9.5, -14.65, -14.65, -14.65, -14.65, -14.35, -12.3, -13.35, -12.8, -6.3, -9.05, -9.3, -8.75, -9.3, -10.8, -9.8, -8.65, -8.4, -8.05, -7.05, -6.55, -5.35, -7.75, -7.75, -7.45, -8.05, -7.35, -9.15, -10.05, -10.15, -11.9, -12.25, -12.05, -11.95, -12.8, -12.45, -13.3, -13.25, -12.04, -10.79, -12.04, -12.04, -10.94, -11.99, -12.39, -12.19, -11.84, -10.99, -11.29, -9.79, -9.54, -8.84, -10.94, -10.54, -8.85, -8.25, -5.85, -3.65, -3.15, 0.95, 0.45, -1.65, 2.65, -0.95, -2.3, -2.25, -1.55, -1.55, -1.45, -1.85, -1.35, 2.25, 4.9, 4.4, 5.95, 7.7, 13.95, 12.6, 13.65, 11.05, 10.7, 8.2, 6.25, 15.15, 16.95, 16.7, 13.05, 10.85, 11.45, 14.05, 17.45, 20.2, 23.8, 23.5, 21.35, 21.95, 19.95, 17.95, 19.65, 23.01, 21.96, 24.45, 28.2, 25.71, 24.85, 26.95, 25.95, 25.95, 25.95, 25.95, 25.95, 25.95, 25.95, 29.2, 31.35, 30.13, 29.49, 29.08, 26.88, 22.99, 24.55, 21.67, 21.26, 22.46, 24.06, 23.2, 20.01, 20.7, 19.05, 17.3, 16.27, 17.06, 16.66, 18.71, 18.86, 17.71, 18.26, 17.37, 17.81, 17.76, 16.86, 16.86, 18.01, 18.36, 18.71, 18.81, 20.46, 22.46, 21.51, 21.86, 23.46, 26.76, 30.56, 28.76, 28.76, 28.07, 27.17, 25.57, 27.87, 30.72, 30.87, 27.27, 28.07, 25.67, 26.87, 25.27, 24.97, 25.32, 28.48, 29.18, 29.48, 29.48, 31.19, 33.78, 36.39, 34.5, 33.4, 32.09, 32.2, 33.26, 33.73, 33.28, 36.75, 33.21, 33.96, 31.56, 29.96, 31.45, 30.85, 30.95, 31.75, 31.05, 31.05, 31.25, 30.2, 27.75, 27.75, 27.65, 27.47, 27.55, 27.35, 27.35, 27.35, 27.35, 27.35, 27.35, 27.2, 28.46, 32.45, 31.7, 29.81, 31.21, 30.47, 30.22, 30.97, 35.87, 36.22, 37.78, 36.98, 39.49, 42.25, 41.32, 39.01, 41.72, 41.75, 40.36, 37.5, 37.52, 37.82, 38.03, 35.82, 38.01, 39.56, 40.17, 40.08, 38.8, 36.62, 36.82, 33.73, 31.1, 30.56, 30.8, 31.29, 28.05, 28.55, 26.76, 24.5, 26.42, 27.83, 28.66, 27.12, 27.05, 24.75, 24.75, 24.75, 24.75, 27.0, 27.05, 27.45, 26.6, 26.25, 26.35, 26.95, 28.25, 27.55, 24.95, 26.15, 26.05, 26.35, 25.05, 23.75, 23.95, 23.65, 22.0, 22.15, 23.4, 22.05, 23.45, 24.15, 24.95, 26.45, 26.67, 25.2, 25.05, 24.75, 24.8, 24.86, 25.06, 25.76, 26.06, 25.06, 24.91, 23.7, 26.55, 28.3, 28.75, 28.4, 29.0, 28.45, 28.1, 28.25, 29.15, 28.55, 27.55, 28.1, 27.35, 27.9, 27.73, 24.25, 23.45, 21.45, 22.25, 22.45, 23.55, 21.35, 21.65, 21.86, 21.16, 21.71, 21.7, 20.73, 18.71, 19.86, 20.26, 18.96, 19.26, 19.19, 17.99, 17.2, 16.15, 16.15, 15.2, 15.55, 16.35, 17.55, 17.75, 17.85, 16.75, 17.4, 16.15, 16.35, 16.8, 16.71, 16.85, 17.55, 18.05, 16.95, 16.75, 16.9, 15.6, 14.95, 13.8, 13.95, 11.1, 11.1, 12.66, 10.15, 12.85, 12.85, 12.85, 12.85, 12.85, 12.85, 13.45, 12.05, 9.8, 9.75, 8.75, 9.8, 9.05, 9.15, 8.05, 9.2, 9.4, 9.75, 9.25, 6.97, 7.45, 7.65, 11.35, 9.45, 8.25, 7.2, 7.2, 5.7, 5.7, 7.0, 8.13, 8.65, 9.7, 10.65, 8.65, 8.45, 7.66, 7.25, 7.65, 7.69, 9.2, 10.22, 9.27, 8.26, 6.66, 7.03, 7.31, 4.98, 5.3, 3.55, 2.24, 0.68, -1.72, -3.22, -0.6, -1.72, -0.3, 0.0], [191.17, 186.56, 182.62, 180.28, 176.95, 175.58, 172.07, 165.44, 160.17, 160.65, 158.85, 154.25, 149.09, 143.64, 136.93, 137.7, 138.54, 142.44, 146.51, 146.73, 147.95, 151.5, 151.51, 152.05, 151.35, 151.35, 151.35, 151.35, 151.35, 151.35, 155.32, 155.19, 156.33, 156.52, 156.18, 154.86, 154.04, 152.2, 149.18, 147.82, 146.74, 146.0, 145.14, 143.59, 142.73, 145.14, 147.88, 147.38, 147.57, 150.95, 152.19, 153.2, 153.95, 154.25, 154.09, 151.49, 149.41, 148.11, 145.32, 144.53, 144.85, 145.85, 145.57, 145.91, 143.79, 142.2, 142.11, 142.25, 144.21, 145.0, 145.58, 143.68, 143.46, 142.31, 141.09, 140.84, 140.84, 140.91, 140.66, 139.77, 138.56, 137.97, 137.16, 136.96, 137.93, 136.65, 137.82, 136.93, 136.12, 135.25, 134.63, 132.68, 131.55, 131.55, 131.55, 131.55, 130.52, 129.22, 128.51, 127.47, 126.05, 122.82, 123.66, 124.66, 125.23, 125.75, 125.59, 125.89, 125.06, 123.5, 122.35, 123.33, 122.75, 122.95, 122.2, 121.44, 119.13, 118.82, 117.8, 115.5, 114.89, 113.09, 111.51, 108.89, 106.09, 106.4, 111.17, 116.62, 116.68, 116.68, 116.68, 116.23, 116.4, 116.6, 117.3, 114.2, 113.43, 109.22, 108.04, 106.92, 105.49, 104.43, 104.0, 104.68, 103.89, 104.09, 104.41, 103.68, 101.91, 101.03, 100.12, 103.22, 106.72, 106.85, 107.61, 109.49, 109.92, 109.23, 109.92, 109.17, 107.95, 107.59, 105.92, 105.22, 104.98, 103.36, 100.37, 99.24, 99.75, 100.3, 99.51, 98.2, 98.61, 98.66, 100.08, 101.09, 103.06, 105.53, 104.64, 106.06, 111.94, 113.53, 118.1, 125.2, 128.74, 128.91, 125.02, 120.82, 118.18, 120.16, 121.24, 120.02, 117.68, 120.31, 117.13, 119.28, 122.18, 121.91, 121.91, 121.91, 121.91, 121.91, 121.91, 121.91, 118.97, 120.98, 121.68, 123.7, 123.15, 122.54, 123.52, 123.53, 126.88, 130.21, 128.47, 129.36, 130.17, 127.58, 126.37, 124.97, 122.97, 123.86, 122.43, 120.42, 119.66, 119.43, 118.96, 119.07, 119.41, 118.14, 120.54, 119.95, 118.98, 119.01, 118.8, 118.52, 119.75, 123.77, 125.23, 126.49, 126.89, 126.25, 126.47, 127.34, 127.7, 129.27, 129.81, 129.55, 129.45, 129.0, 128.14, 125.4, 122.16, 121.48, 120.6, 118.73, 118.52, 116.63, 115.54, 113.0, 110.25, 107.73, 107.31, 109.81, 109.87, 108.16, 106.67, 104.15, 102.46, 104.22, 104.73, 106.05, 106.46, 106.53, 105.77, 105.22, 104.45, 103.21, 102.11, 100.97, 101.99, 99.0, 96.23, 95.11, 94.39, 91.38, 92.91, 93.11, 92.56, 92.56, 92.56, 92.56, 92.56, 92.56, 92.56, 92.08, 91.7, 89.57, 87.19, 85.28, 83.01, 81.44, 80.81, 80.96, 82.61, 83.26, 83.25, 82.0, 81.02, 82.05, 83.37, 88.27, 89.47, 90.54, 89.05, 88.34, 87.31, 86.25, 85.99, 86.88, 87.97, 88.07, 87.71, 85.85, 84.17, 82.49, 82.49, 82.49, 81.0, 78.37, 76.06, 73.36, 70.46, 68.34, 68.72, 67.24, 64.99, 63.1, 61.65, 58.75, 59.25, 62.97, 64.92, 74.66, 76.9, 76.9, 76.9, 76.9, 72.75, 68.44, 66.37, 64.91, 66.87, 67.08, 65.37, 63.66, 62.72, 64.56, 63.8, 64.08, 63.63, 61.53, 61.83, 61.75, 58.95, 58.6, 59.05, 57.07, 56.27, 54.73, 54.09, 53.1, 53.1, 52.69, 51.8, 52.12, 51.38, 51.15, 51.61, 51.9, 51.54, 51.21, 50.63, 50.99, 50.58, 50.04, 49.88, 50.58, 48.72, 47.95, 51.28, 50.73, 49.84, 50.05, 48.76, 47.76, 46.69, 45.9, 46.12, 45.75, 43.55, 41.66, 40.46, 38.83, 38.1, 36.87, 36.06, 35.13, 35.24, 34.03, 33.25, 34.76, 34.18, 35.77, 38.9, 44.1, 44.77, 40.94, 40.03, 40.29, 40.58, 40.6, 42.06, 43.65, 45.01, 45.45, 51.41, 53.43, 50.47, 50.3, 45.02, 43.63, 42.92, 43.36, 43.13, 43.91, 43.47, 43.29, 41.81, 41.81, 41.81, 41.68, 41.18, 42.87, 43.17, 42.16, 40.74, 39.82, 46.66, 64.85, 64.85, 64.85, 64.85, 64.85, 64.85, 72.6, 82.98, 78.38, 66.54, 52.99, 51.01, 50.63, 50.3, 49.68, 50.76, 53.33, 58.24, 57.85, 59.8, 61.96, 63.39, 63.04, 61.85, 58.07, 56.45, 55.86, 53.71, 51.22, 49.48, 49.05, 47.22, 47.13, 48.2, 47.79, 48.31, 49.35, 49.84, 48.96, 46.97, 45.57, 44.06, 42.31, 40.45, 33.09, 31.66, 31.03, 28.49, 28.34, 28.17, 24.01, 24.03, 21.38, 18.01, 15.24, 16.5, 17.53, 20.18, 18.46, 15.64, 15.48, 18.17, 15.65, 15.07, 11.15, 5.64, 2.26, 3.66, 3.4, 5.46, 11.08, 14.04, 16.82, 14.66, 17.12, 18.27, 21.58, 19.57, 20.27, 20.88, 19.14, 19.14, 19.14, 19.14, 19.14, 19.14, 19.14, 18.35, 16.47, 14.43, 15.6, 17.09, 18.27, 18.09, 20.42, 26.03, 26.71, 28.17, 33.12, 37.13, 40.06, 40.49, 41.37, 42.69, 42.02, 39.54, 38.85, 39.83, 45.59, 48.03, 50.54, 50.98, 45.77, 43.55, 44.97, 44.46, 42.56, 39.01, 36.4, 37.91, 35.61, 35.75, 35.41, 35.0, 34.82, 35.72, 34.75, 29.6, 29.6, 20.94, 23.1, 23.11, 24.59, 22.55, 22.84, 22.51, 22.47, 22.57, 24.05, 24.09, 26.02, 26.94, 27.98, 28.08, 27.27, 25.49, 25.49, 25.49, 25.49, 24.82, 24.53, 22.61, 19.38, 18.28, 18.76, 17.78, 17.28, 17.89, 18.13, 19.4, 17.21, 16.34, 16.26, 15.08, 16.33, 19.31, 18.39, 18.39, 18.1, 18.56, 18.84, 18.11, 17.13, 15.6, 15.19, 14.89, 14.7, 15.79, 15.63, 14.73, 14.49, 13.42, 13.65, 14.5, 16.02, 16.42, 16.79, 16.51, 14.1, 12.43, 10.31, 11.53, 11.55, 12.02, 13.52, 14.99, 14.28, 12.57, 11.79, 11.36, 12.59, 13.43, 15.85, 19.0, 21.8, 20.75, 20.87, 23.65, 20.23, 19.2, 18.3, 17.09, 15.79, 14.66, 15.48, 15.78, 17.18, 17.48, 18.22, 18.88, 23.76, 27.07, 26.7, 27.03, 26.34, 25.02, 25.03, 23.95, 23.76, 22.98, 24.47, 24.04, 22.74, 22.8, 24.06, 25.03, 24.58, 26.84, 27.73, 26.22, 28.04, 27.48, 28.24, 28.97, 28.76, 30.25, 31.72, 36.34, 36.83, 36.34, 34.29, 34.29, 34.29, 34.29, 34.29, 34.29, 34.29, 33.76, 32.8, 30.32, 30.95, 31.09, 29.46, 28.38, 28.02, 28.19, 27.52, 26.25, 25.73, 24.8, 23.52, 23.04, 20.98, 20.24, 19.94, 20.11, 19.73, 20.23, 21.31, 22.4, 22.36, 22.83, 23.05, 21.72, 20.82, 20.13, 19.64, 20.62, 19.75, 20.02, 20.56, 23.13, 25.24, 25.68, 26.19, 26.66, 27.45, 27.94, 28.22, 28.0, 27.08, 25.7, 23.73, 24.91, 25.36, 23.86, 22.74, 21.1, 20.88, 21.15, 19.68, 18.64, 19.12, 20.62, 20.8, 20.8, 20.5, 21.19, 21.46, 21.98, 22.02, 21.81, 21.38, 21.45, 21.24, 21.79, 20.08, 18.97, 18.19, 17.67, 17.75, 17.66, 17.97, 17.11, 17.3, 17.67, 17.65, 17.87, 18.13, 17.23, 16.53, 16.21, 15.72, 14.12, 14.66, 14.66, 14.66, 14.66, 14.66, 14.66, 14.25, 14.32, 15.09, 15.8, 15.4, 14.64, 13.97, 13.62, 13.26, 13.71, 14.75, 14.41, 14.38, 13.99, 13.99, 14.1, 13.48, 12.92, 12.2, 11.91, 12.17, 11.37, 10.46, 9.89, 9.04, 8.72, 8.2, 8.26, 7.02, 5.86, 5.02, 4.62, 4.85, 5.09, 5.5, 5.76, 5.78, 6.28, 5.86, 5.46, 5.0, 5.14, 5.34, 5.91, 6.13, 6.15, 5.92, 5.92, 5.92, 5.92, 5.74, 6.53, 6.29, 5.72, 5.72, 4.8, 3.88, 3.36, 2.92, 2.58, 1.63, 1.7, 0.81, -0.02, -0.81, -1.73, -2.81, -3.82, -3.63, -4.6, -4.15, -5.2, -4.79, -3.44, -2.33, 0.02, 2.29, 2.77, 2.2, 2.19, 0.74, -0.71, -0.4, -0.67, -1.67, -1.82, -2.53, -3.64, -3.12, -1.53, -2.22, -2.51, -1.48, -1.33, -2.18, -1.42, -1.1, -1.16, -2.01, -1.07, 0.89, 0.38, 0.29, -0.36, -1.84, -0.59, 0.39, 0.53, 1.35, 2.24, 1.74, 1.64, 0.97, -0.01, -0.45, 0.29, 0.08, 1.06, 0.7, 0.67, 0.95, -0.78, -2.34, -1.97, -1.57, -1.05, -2.08, -2.79, -2.32, -1.79, -0.9, -1.27, -1.92, -2.02, -2.39, -3.24, -3.75, -4.29, -3.89, -3.88, -1.18, -1.09, -0.9, -2.68, -3.4, -4.41, -3.9, -4.7, -4.7, -5.05, -5.91, -5.82, -5.82, -5.82, -5.82, -5.82, -5.82, -5.17, -5.8, -4.95, -6.16, -6.73, -7.8, -7.93, -8.47, -9.01, -8.71, -9.29, -10.58, -10.53, -10.79, -10.84, -10.89, -7.03, -2.39, -4.31, -5.66, -7.14, -8.09, -9.39, -8.99, -6.96, -3.94, 2.01, 2.52, 5.25, 2.38, 1.28, 0.32, 0.38, 0.65, 1.6, 6.95, 7.77, 6.56, 2.88, -0.54, -0.69, -4.14, -4.91, -4.9, -6.28, -6.64, -6.94, -8.05, -7.16, -5.61, -2.47, 0.0]], "drEnd": 1.3378, "drBp": [-3.78, 15.22, 41.22, 36.22, 41.22, 36.22, -63.78, -13.78, -73.78, -33.78, 136.22, 156.22, 16.22, 8.22, -13.78, 26.22, 36.22, -13.78, 11.22, 66.22, 66.22, 61.22, 116.22, 121.22, 61.22, 61.22, 61.22, 61.22, 61.22, 61.22, 61.22, 81.22, 71.22, 41.22, 48.22, 61.22, 116.22, 90.68, 56.22, 61.22, 56.22, 62.22, 68.22, 166.22, 76.22, 82.22, 46.22, 84.22, 106.22, 116.22, 111.22, 66.22, 65.94, 51.22, 16.22, 61.22, 56.22, 56.22, 56.22, 63.22, 74.22, 79.22, 96.22, 76.22, 71.22, 89.22, 61.22, 64.22, 36.22, 76.22, 126.22, 81.22, 106.22, 86.22, 9.22, 56.22, 56.22, 63.22, 66.22, 8.22, 61.22, 68.22, 71.22, 69.22, 77.22, 80.22, 86.22, 76.22, 111.22, 71.22, 16.22, 91.22, 56.22, 56.22, 56.22, 56.22, 56.22, 6.22, 31.22, 51.22, 51.22, 26.22, 47.22, 26.22, 31.22, 36.22, 44.22, 53.22, 2.22, 43.22, 41.22, 36.22, 76.22, 73.22, 71.22, 26.22, 51.22, 1.22, 46.22, 51.22, 26.22, 66.22, 46.22, 46.22, 41.22, 46.22, 59.22, 76.22, 16.22, 16.22, 16.22, 76.22, -3.78, 54.22, 51.22, 56.22, -3.78, 44.22, 38.22, 6.22, 36.22, 26.22, 41.22, 46.22, 48.22, 53.22, 36.22, 41.22, 21.22, 41.22, 36.22, 31.22, 31.22, 26.22, -3.78, 71.22, 6.22, 39.22, 26.22, 36.22, 51.22, 28.22, 41.22, 39.22, 36.22, 46.22, 41.22, 56.22, 51.22, 59.22, 56.22, 49.22, 46.22, 43.22, 49.22, 71.22, 96.22, 96.22, 126.22, 16.22, 46.22, 60.22, 61.22, 56.22, 61.22, 51.22, 56.22, 64.22, 61.22, 62.22, 64.22, 71.22, 76.22, 56.22, 66.22, 86.22, 61.22, 116.22, 116.22, 116.22, 116.22, 116.22, 116.22, 116.22, 46.22, 52.22, 46.22, 61.22, 54.22, 46.22, 53.22, 51.22, 146.22, 97.22, 116.22, 76.22, 73.22, 74.22, 76.22, 81.22, 146.22, 46.22, 49.22, 56.22, 36.22, 51.22, 56.22, 49.22, 51.22, 54.22, 70.22, 61.22, 71.22, 66.22, 59.22, 61.22, 70.22, 126.22, 145.22, 76.22, 82.22, 46.22, 46.22, 44.22, 50.22, 56.22, 48.61, 61.22, 56.22, 55.22, 41.22, 56.22, 86.22, 36.22, 36.22, 56.22, 66.22, 6.22, 52.22, 166.22, 146.22, 32.22, 46.22, 29.22, 41.22, 41.22, 51.22, 36.22, 48.22, 51.22, 26.22, 91.22, 51.22, 56.22, 53.22, 55.22, 52.22, 66.22, 76.22, 66.22, 76.22, 66.22, 36.22, 50.22, 46.22, 71.22, 101.22, 81.22, 56.22, 56.22, 56.22, 56.22, 56.22, 56.22, 56.22, 61.22, 52.22, 50.22, 56.22, 56.22, 35.22, 36.22, 36.22, 56.22, 48.22, 54.22, 46.22, 50.22, 50.22, 51.22, 51.22, 56.22, 56.22, 56.22, 51.22, 55.22, 56.22, 54.22, 53.22, 55.22, 64.22, 46.22, 63.22, 53.22, 56.22, 46.22, 46.22, 46.22, 46.22, 31.22, 51.22, 46.22, 49.22, 41.22, 47.22, 51.22, 52.22, 61.22, 51.22, 51.22, 53.22, 61.22, 41.22, 86.22, 56.22, 56.22, 56.22, 56.22, 54.22, 53.22, 56.22, 54.22, 49.22, 51.22, 46.22, 48.22, 48.22, 47.22, 47.22, 54.22, 26.22, 47.22, 46.22, 61.22, 61.22, 57.99, 53.22, 51.22, 41.22, 46.22, 49.22, 47.22, 47.22, 26.22, 44.22, 48.22, 53.22, 54.22, 51.22, 58.22, 51.22, 86.22, 73.22, 63.22, 84.22, 83.22, 41.22, 46.22, 41.22, 44.22, 42.22, 36.22, 36.22, 36.22, 56.22, 51.22, 57.22, 54.22, 53.22, 46.22, 41.22, 44.22, 41.22, 56.22, 59.22, 58.22, 41.22, 46.22, 37.22, 36.22, 26.22, 38.22, 42.22, 46.22, 48.22, 58.22, 53.22, 54.22, 49.22, 49.22, 44.22, 54.22, 54.22, 46.22, 49.22, 36.22, 26.22, 59.22, 51.22, 26.22, 36.22, 37.22, 54.22, 46.22, 56.22, 50.22, 48.22, 49.22, 48.22, 48.22, 48.22, 54.22, 61.22, 63.22, 51.22, 66.22, 31.22, 36.22, 81.22, 96.22, 96.22, 96.22, 96.22, 96.22, 96.22, 42.22, 56.22, 31.22, 36.22, 46.22, 16.22, 31.22, 27.15, 27.22, 14.22, 51.22, 32.22, 46.22, 36.22, 56.22, 46.22, 26.22, 36.66, 21.22, 6.22, 36.22, 21.22, 36.22, 44.22, 44.22, 41.22, 38.22, 39.22, 46.22, 39.22, 46.22, 38.22, 56.22, 30.22, 45.22, 51.22, 16.22, 26.22, 11.22, 23.22, 10.22, 38.22, 46.22, 61.22, 48.22, 41.22, 26.22, 36.22, 86.22, 56.22, 47.22, 34.22, 23.35, 16.22, 15.22, 96.22, 45.22, 116.22, 41.22, 33.22, 34.22, 16.22, 16.22, 28.22, 41.22, 112.22, 96.22, 91.22, 100.22, 66.22, 66.22, 86.22, 97.22, 16.22, 56.22, 56.22, 56.22, 56.22, 56.22, 56.22, 56.22, 46.22, 50.22, 26.22, 46.22, 54.22, 46.22, 56.22, 66.22, 76.22, 76.22, 72.44, 41.22, 73.22, 76.22, 96.22, 96.22, 56.22, 51.22, 34.22, 44.22, 46.22, 46.22, 48.22, 46.22, 46.22, 46.22, 50.22, 58.22, 56.22, 76.22, 51.22, 42.22, 43.22, 49.22, 66.22, 81.22, 56.22, 115.22, 46.22, 41.22, 36.22, 36.22, 41.22, 49.22, 49.22, 36.22, 31.22, 36.22, 37.22, 38.22, 36.22, 38.22, 31.22, 31.22, 29.22, 31.22, 25.22, 41.22, 61.22, 61.22, 61.22, 61.22, 36.22, 34.22, 29.22, 20.22, 21.22, 18.22, 11.22, 21.22, 26.22, 26.22, 25.22, 26.22, 24.22, 25.22, 36.22, 16.22, 36.22, 41.22, 41.22, 22.22, 16.22, 26.22, 19.22, 11.22, 21.22, 21.22, 20.22, 16.22, 21.22, 16.22, 19.22, 16.22, 16.22, 21.22, 35.22, 38.22, 36.22, 96.22, 21.22, 7.22, 10.22, 13.22, 16.22, 14.22, 21.22, 16.22, 21.22, 23.22, 21.22, 19.22, 17.22, 16.22, 11.22, 26.22, 24.22, 30.22, 26.22, 26.22, 19.22, 21.22, 9.22, 16.22, 10.67, 16.22, 11.22, 11.22, 11.22, 14.22, 14.22, 17.22, 15.22, 19.22, 21.22, 23.22, 17.22, 11.22, 21.22, 26.22, 11.22, 20.22, 19.22, 2.22, 11.22, 11.22, 11.22, 14.22, 11.22, 11.22, 14.22, 11.22, 11.22, 16.22, 20.22, 22.22, 19.22, 14.22, 18.22, 25.22, 26.22, 16.22, 56.22, 11.22, 11.22, 11.22, 11.22, 11.22, 11.22, 11.22, 18.22, 3.22, 12.22, 6.22, 9.22, 11.22, 7.07, 6.22, 10.22, 6.22, 11.22, 0.22, 16.22, 14.22, 16.22, 14.22, 12.22, 9.22, 11.22, 10.22, 9.22, 7.22, 16.22, 17.22, 14.22, 12.22, 13.22, 18.22, 21.22, 17.22, 16.22, 11.22, 11.22, 11.22, 16.22, 16.22, 6.22, 14.22, 6.22, 6.22, 6.22, 12.22, 13.22, 12.22, 11.22, 12.22, 14.22, 14.22, 14.22, 12.22, 10.22, 1.22, -0.78, 4.22, 2.22, 21.22, 32.22, 46.22, 46.22, 10.22, 14.22, 16.22, 6.22, 16.22, 11.22, 21.22, 18.22, 16.22, 6.22, 15.8, 16.36, 17.85, 16.21, 24.41, 21.26, 21.19, 25.93, 26.13, 15.14, 14.83, 16.29, 14.86, 13.23, 23.79, 22.79, 22.23, 21.06, 7.12, 7.12, 7.12, 7.12, 7.12, 7.12, 18.27, 15.43, 13.55, 13.94, 12.13, 10.46, 8.42, 8.94, 9.52, 11.17, 9.55, 13.28, 14.39, 13.43, 11.93, 10.21, 10.19, 9.16, 9.4, 8.93, 8.64, 12.34, 11.52, 10.92, 10.8, 1.35, 6.38, 7.28, -0.54, -0.11, -1.93, -0.43, -0.18, 4.98, 3.05, 2.47, -0.97, -0.06, -0.26, -0.6, -1.5, -1.47, 0.82, 3.23, 3.44, 4.43, 5.07, 5.07, 5.07, 5.07, 4.71, 2.67, -4.17, -0.52, -3.59, -4.42, -4.88, -1.68, -1.33, -1.85, -0.91, 0.44, 3.37, 3.3, 3.1, 2.3, 4.98, 2.69, 0.35, 1.15, 1.35, 4.2, 6.4, 7.26, 7.69, 12.0, 11.55, 14.2, 14.29, 12.5, 12.72, 12.68, 13.86, 20.26, 14.93, 12.54, 11.82, 11.81, 11.68, 6.81, 5.49, 4.25, 4.34, 4.37, 5.08, 7.06, 8.14, 9.7, 10.79, 10.67, 6.37, 4.61, 6.1, 5.84, 7.12, 9.35, 12.78, 16.25, 10.69, 11.96, 5.94, 4.18, 3.67, 5.15, 5.38, 4.45, 5.24, 4.71, 4.48, 5.27, 4.24, 2.55, 4.71, 5.53, 10.3, 9.99, 10.7, 8.99, 6.09, 4.28, 7.68, 3.34, 3.31, 5.2, 3.67, 5.39, 5.28, 7.38, 8.94, 7.78, 8.86, 10.03, 11.21, 11.06, 5.6, 3.96, 4.57, 5.32, 5.32, 5.05, 4.52, 3.22, 3.22, 3.22, 3.22, 3.22, 3.22, 4.43, -0.63, 0.01, -0.03, 1.45, -1.42, -1.52, -0.73, -1.56, -0.22, -1.31, -1.17, 4.33, 1.22, 3.01, 0.91, 4.65, 2.73, 0.54, -1.21, -1.61, 0.39, 1.87, 0.87, 5.48, 6.14, 4.01, 4.7, 7.13, 3.85, 2.32, 3.17, 2.66, 6.22, 4.57, 5.17, 9.02, 3.79, -4.13, -4.81, -6.04, -5.53, -5.52, -6.25, -5.94, -6.0, -5.67, -6.13, -5.38, -4.64, 0.15, 0.0]};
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

  function baAdvanced(e, w) {
    var h = [], md = w.mod, sp = e.kind === 'credit' || e.kind === 'em';
    if (md) h.push('<div class="ba-card ba-wide"><h4>' + bt('收益驱动估算','Estimated return drivers') +
      baBadge(w.qc) + '</h4><p class="m">' + D[md.a] + ' – ' + D[md.b] + ' · ' +
      bt('单独估算，不与上方贡献相加。', 'Separate estimate. Do not add to the figures above.') +
      (e.cn ? bt('利率参照：'+e.cn.m.T+' 年国债。',' Rates: '+e.cn.m.T+'Y CGB.') +
        (sp ? bt('利差参照：3 年 AAA 企业债减国债，非基金实际利差。',' Spread: 3Y AAA minus CGB, not portfolio spread.') : '') : '') + '</p>' +
      baWf(baModItems(e, md), baPct) + '</div>');
    else if (e.kind !== 'tips' && e.kind !== 'convert') h.push('<p>' + bt('该区间缺少完整的估算数据。','Incomplete data for this estimate.') + '</p>');
    /* 4 趋势度归因：视角一在首页当前日期，视角二在估算截止日，各自与同一天的趋势度对账 */
    var wl = winLabel(sel), tv = baTrendViews(e), gap = tv.B && e.M < e.L;
    h.push('<div class="ba-card ba-wide"><h4>' + esc(BAT.trT) + '</h4><p class="m">' + esc(BAT.trM(wl)) + '</p>');
    if (gap && tv.A) h.push('<p class="ba-gap">' + esc(BAT.trGap(e.trendEnd, tv.A.S, e.modelEnd, tv.B.S)) + '</p>');
    h.push('<div class="ba-grid ba-in">');
    if (tv.A) h.push('<div><h5>' + esc(BAT.trA) + '</h5>' + baWf([{ lab: BAT.trCash, v: tv.A.parts.cash }, { lab: BAT.trEx, v: tv.A.parts.excess }, { lab: BAT.trNow(e.trendEnd), v: tv.A.S, total: true }], baNum) + '</div>');
    if (tv.B) { var it = [{ lab: BAT.carry, v: tv.B.parts.carry }, { lab: BAT.rate, v: tv.B.parts.rate }]; if (sp) it.push({ lab: BAT.spread, v: tv.B.parts.spread }); it.push({ lab: BAT.resid, v: tv.B.parts.resid }); it.push({ lab: gap ? BAT.trLast(e.modelEnd) : BAT.trNow(e.modelEnd), v: tv.B.S, total: true });
      h.push('<div><h5>' + esc(BAT.trB) + '</h5>' + baWf(it, baNum) + '</div>'); }
    else h.push('<div><h5>' + esc(BAT.trB) + '</h5><p class="m">' + esc(e.cn ? cnNoDrivers(e) : BAT.trNoB) + '</p></div>');
    h.push('</div></div>');
    if (!e.cn) h.push('<details class="bmeth"><summary>' + esc(BAT.methT) + '</summary>' + BAT.meth.map(function (p) { return '<h5>' + esc(p[0]) + '</h5><p>' + esc(p[1]) + '</p>'; }).join('') + '</details>');
    return h.join('');
  }
  /* ==== BA_UI_END ==== */
  /* ==== DK_BEGIN 电脑端：左侧常驻目录 + 右侧连续长页（scripts/desk_assemble.js 生成；只在 html.desk 下生效，手机端不变） ==== */
  var DESK = document.documentElement.classList.contains('desk');
  var DKT_ZH = {
    brand: '全球趋势地图', toc: '目录', tocHide: '收起目录', tocShow: '展开目录', sub: '展开分类',
    groups: [['今日速览', [['市场总览', 's-hero'], ['最新观点', 'dk-a-views'], ['新闻与日历', 'dk-a-news'], ['A股、港股与中债','s-china']]],
      ['资产趋势', [['全球资产', 's-matrix'], ['整体趋势度', 's-climate'], ['趋势象限', 's-quad'], ['三年热力图', 's-heat'], ['资产体检表', 's-table']]],
      ['市场环境', [['利率和宏观', 's-macro'], ['估值', 's-val'], ['期权和资金', 's-sent']]],
      ['观点与验证', [['Driven 怎么看', 's-op'], ['观点准不准', 's-track'], ['规则回测', 's-rule'], ['20 年历史', 's-long']]],
      ['方法与记录', [['计算方法', 's-rules'], ['更新记录', 's-foot']]]],
    strength: '趋势强度', pctl: function (y) { return '近 ' + y + ' 年分位'; }, chg: '较上一可比交易日', dist: '方向分布',
    byAsset: '按标的等权', byGroup: '按大类等权', up: '向上', flat: '中性', dn: '向下',
    asof: function (w, et, bj) { return '窗口 ' + w + ' · 美东 ' + et + ' 收盘 · 北京 ' + bj; }, more: '展开解读',
    viewsT: '最近五期观点', goTrack: '完整验证 →',
    viewsNote: '变化只和同一作者的上一期比，按单个资产或整组分别匹配：新增 = 之前的记录里没提过；再提 = 上一期没提、更早提过；反向 = 与上一期方向相反；没有标签 = 延续。本期未再提及只是这次没写，不等于转向或平仓。✓ / ✗ 是 5 个交易日后是否命中，· 是还没到期。',
    sumL: function (c) { return '新增 ' + c.nw + ' · 再提 ' + c.re + ' · 反向 ' + c.flip + ' · 本期未再提及 ' + c.drop; },
    first: '首条记录', vs: function (d) { return '对比 ' + d; }, me: '我', drop: '本期未再提及', tag: { nw: '新增', re: '再提', flip: '反向' }, orig: '原文', none: '没有明确的看涨看跌',
    mxT: '全球资产', mxHead: function (n, u, f, d) { return n + ' 类资产：向上 ' + u + '、中性 ' + f + '、向下 ' + d; },
    mxSub: '单选看当期趋势度，复合取等权平均；1 周和 1、3、6、12 个月列是各窗口自己的方向（同一套 ±0.5 判定，缺数据不当成中性）。点任一行在右侧看详情，按 Esc 关闭后回到原位。',
    colA: '资产', colS: '趋势度', colT: '标记', sortD: '默认顺序', sortH: '趋势度 ↓', sortL: '趋势度 ↑',
    f: [['all', '全部'], ['up', '向上'], ['flat', '中性'], ['dn', '向下'], ['chg', '今日换向']],
    stale: '今日无新价（休市或缺数）', miss: '缺数', chgT: '换向', noRow: '当前筛选下没有资产', cnt: function (n) { return n + ' 类'; },
    baLine: function (n, lose, nm, k, pc, dist, d) { return '近 1 年（截至 ' + d + '）：' + n + ' 只债券 ETF 中 ' + lose + ' 只跑输现金 SGOV；价格贡献最弱的是' + nm + '（' + k + '，' + baPct(pc) + '），同期分红贡献 ' + baPct(dist) + '。点任一债券看完整拆解。'; },
    baSec: '收益来源',
    nextT: '下一件重要事件', tbd: '时间待定', nowBJ: function (n) { return '按北京时间 ' + n + ' 打开时计算'; }, snap: function (s) { return '日历快照 ' + s; },
    defT: '接下来两周的重要事件', allT: function (n) { return '展开接下来 14 天全部 ' + n + ' 条'; }, pastT: '过去 7 天', pastAll: function (n) { return '展开过去 7 天全部 ' + n + ' 条'; },
    noAct: '实际值未取到', noNext: '接下来 14 天没有记录的事件', act: '实际', cons: '预期', prev: '前值', bj: '北京时间',
    calNote: function (src, all) { return '来源：' + src + '。快照里共 ' + all + ' 条（快照日往前 7 天、往后 16 天）。时间是北京时间；时间待定的不填具体时刻；时间已过不代表已经公布，实际值只显示数据源已返回的。'; }
  };
  var DKT_EN = {
    brand: 'Global Trend Map', toc: 'Contents', tocHide: 'Hide contents', tocShow: 'Show contents', sub: 'Show groups',
    groups: [['Today', [['Market overview', 's-hero'], ['Latest views', 'dk-a-views'], ['News & calendar', 'dk-a-news'], ['China markets','s-china']]],
      ['Asset trends', [['Global assets', 's-matrix'], ['Overall trend', 's-climate'], ['Trend quadrant', 's-quad'], ['3-year heatmap', 's-heat'], ['Asset check-up', 's-table']]],
      ['Market backdrop', [['Rates & macro', 's-macro'], ['Valuation', 's-val'], ['Options & flows', 's-sent']]],
      ['Views & validation', [["Driven's view", 's-op'], ['Track record', 's-track'], ['Rule backtest', 's-rule'], ['20-year history', 's-long']]],
      ['Method & log', [['Methodology', 's-rules'], ['Update log', 's-foot']]]],
    strength: 'Trend strength', pctl: function (y) { return 'Percentile, past ' + y + 'y'; }, chg: 'vs previous comparable day', dist: 'Direction split',
    byAsset: 'Equal-weight by asset', byGroup: 'Equal-weight by group', up: 'Up', flat: 'Neutral', dn: 'Down',
    asof: function (w, et, bj) { return 'Window ' + w + ' · US close ' + et + ' · Beijing ' + bj; }, more: 'Show readings',
    viewsT: 'Last five views', goTrack: 'Full track record →',
    viewsNote: 'Changes compare each author with their own previous view, matched per asset or whole group: New = never mentioned in earlier records; Again = not in the previous view but mentioned earlier; Reversed = opposite to the previous view; no tag = unchanged. Not mentioned this time is not a reversal or an exit. ✓ / ✗ shows whether a call was right after 5 trading days; · means not yet due.',
    sumL: function (c) { return c.nw + ' new · ' + c.re + ' again · ' + c.flip + ' reversed · ' + c.drop + ' not mentioned'; },
    first: 'First record', vs: function (d) { return 'vs ' + d; }, me: 'Me', drop: 'Not mentioned this time', tag: { nw: 'New', re: 'Again', flip: 'Reversed' }, orig: 'Original text', none: 'No explicit bullish or bearish call',
    mxT: 'Global assets', mxHead: function (n, u, f, d) { return n + ' assets: ' + u + ' up, ' + f + ' neutral, ' + d + ' down'; },
    mxSub: 'Score follows the selected period or equal-weight blend. The 1W and 1, 3, 6 and 12-month columns show each window on its own (same ±0.5 rule; missing data is not treated as neutral). Click a row for details; Esc returns you to the same place.',
    colA: 'Asset', colS: 'Score', colT: 'Flags', sortD: 'Default order', sortH: 'Score ↓', sortL: 'Score ↑',
    f: [['all', 'All'], ['up', 'Up'], ['flat', 'Neutral'], ['dn', 'Down'], ['chg', 'Turned today']],
    stale: 'No new price today (holiday or missing)', miss: 'No data', chgT: 'Turned', noRow: 'No assets match this filter', cnt: function (n) { return n + ' assets'; },
    baLine: function (n, lose, nm, k, pc, dist, d) { return 'Past year (as of ' + d + '): ' + lose + ' of ' + n + ' bond ETFs trailed cash (SGOV); the weakest price contribution was ' + nm + ' (' + k + ', ' + baPct(pc) + '), with a distribution contribution of ' + baPct(dist) + '. Click any bond for the full breakdown.'; },
    baSec: 'Where returns came from',
    nextT: 'Next key event', tbd: 'Time TBD', nowBJ: function (n) { return 'As of opening at ' + n + ' Beijing time'; }, snap: function (s) { return 'Calendar snapshot ' + s; },
    defT: 'Key events in the next two weeks', allT: function (n) { return 'Show all ' + n + ' events in the next 14 days'; }, pastT: 'Past 7 days', pastAll: function (n) { return 'Show all ' + n + ' events'; },
    noAct: 'Actual not yet available', noNext: 'No events recorded for the next 14 days', act: 'Actual', cons: 'Forecast', prev: 'Previous', bj: 'Beijing time',
    calNote: function (src, all) { return 'Source: ' + src + '. The snapshot holds ' + all + ' events (7 days before to 16 days after the snapshot date). Times are Beijing time; TBD events get no made-up time; a passed time does not mean the figure is out, and actuals are shown only when the source has them.'; }
  };
  var DKT = LANG === 'en' ? DKT_EN : DKT_ZH;
  /* 日历事件名里残留的英文：只换显示，不改数据（数据源头 ext_build.js 也有同一份对照） */
  var DK_EVZH = [['Jobless Claims 4-Week Average', '初请失业金四周均值'], ['Continuing Jobless Claims', '续请失业金人数'], ['Cleveland CPI MoM', '克利夫兰联储 CPI 环比'], ['Unemployment Rate', '失业率'],
    ['ZEW Economic Sentiment Index', 'ZEW 经济景气指数'], ['Producer Price Index MoM', 'PPI 环比'], ['NY Empire State Manufacturing Index', '纽约联储制造业指数'], ['Goods Trade Balance', '商品贸易差额'], ['Balance of Trade', '贸易差额'],
    ['G20 Meeting', 'G20 会议'], ['Retail Sales Ex Gas/Autos MoM', '零售销售（除汽油和汽车）环比'], ['Retail Sales Ex Autos MoM', '零售销售（除汽车）环比'], ['Retail Sales Control Group MoM', '零售销售控制组环比'], ['Retail Sales YoY', '零售销售同比'],
    ['S&P Global Manufacturing PMI', '标普全球制造业 PMI'], ['S&P Global Services PMI', '标普全球服务业 PMI'], ['Ifo Business Climate', 'Ifo 商业景气指数'], ['CPI s.a', 'CPI（季调）'], ['Core CPI', '核心 CPI'], ['Building Permits', '营建许可'],
    ['Inflation Rate YoY', 'CPI 同比'], ['Consumer Confidence', '消费者信心'], ['Core PCE Price Index MoM', '核心 PCE 物价指数环比'], ['Durable Goods Orders Ex Transp MoM', '耐用品订单（除运输）环比'], ['Durable Goods Orders Ex Defense MoM', '耐用品订单（除国防）环比'],
    ['Durable Goods Orders MoM', '耐用品订单环比'], ['Personal Spending MoM', '个人支出环比'], ['Personal Income MoM', '个人收入环比'], ['New Home Sales MoM', '新屋销售环比'], ['New Home Sales', '新屋销售'], ['FOMC Minutes', 'FOMC 会议纪要']]
    .sort(function (a, b) { return b[0].length - a[0].length; });
  var DK_ICON = ['<path d="M3 12h4l2-6 4 12 2-6h6"/>', '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 4v16"/>', '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 010 18M12 3a14 14 0 000 18"/>', '<path d="M4 12l5 5L20 6"/>', '<path d="M6 3h9l4 4v14H6z"/><path d="M9 12h7M9 16h7"/>']
    .map(function (p) { return '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>'; });
  var dk = { sort: 'h', f: 'all', clicked: null, clickT: 0, active: null, lastRow: null };
  function dkBarH() { var b = $('dkBar'); return b ? b.getBoundingClientRect().height : 0; }
  function dkMk(tag, id, cls, html) { var e = document.createElement(tag); if (id) e.id = id; if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function dkBuild() {
    var hero = $('s-hero'), hw = $('heroWrap'), par = hero.parentNode;
    var sb = $('s-bond'); if(sb){dk.advanced=sb.querySelector('.ba-adv');sb.parentNode.removeChild(sb);}   /* 债券归因不再是长页里的独立一节，只在债券详情里 */
    ['s-groups', 's-groups2'].forEach(function (id) { if ($(id)) $(id).classList.add('dk-off'); });   /* 资产卡改由下面的矩阵承担 */
    hw.appendChild(dashboardShell());
    $('dkBreadth').appendChild($('h1'));
    var hg = hw.querySelector('.hero-grid'); if (hg) { while (hg.firstElementChild) $('dkMoreBox').appendChild(hg.firstElementChild); hg.parentNode.removeChild(hg); }
    $('dkTodayBox').appendChild($('today'));
    $('dkNewsBox').appendChild($('s-news')); $('dkCalBox').appendChild($('s-cal'));
    var mx = dkMk('section', 's-matrix', 'screen', '<div class="wrap"><p class="eyebrow">' + esc(DKT.mxT) + '</p><h2 class="h2 h2m" id="mxHead"></h2><p class="sub" id="mxSub"></p><div id="mxStates"></div><div class="mx-ctl" id="mxCtl"></div><div class="mx" id="mxBox"></div></div>');
    mx.setAttribute('data-screen', ''); mx.setAttribute('data-name', DKT.mxT);
    par.insertBefore(mx, $('s-china').nextSibling);
    var hgr = hw.querySelector('.hero-groups'); if (hgr) $('mxStates').appendChild(hgr);
    ['s-climate', 's-quad', 's-heat', 's-table', 's-macro', 's-val', 's-sent', 's-op', 's-track', 's-rule', 's-long', 's-rules', 's-foot'].forEach(function (id) { var s = $(id); if (s) par.appendChild(s); });
    /* 目录和顶栏 */
    var toc = dkMk('nav', 'dkToc', null, '<div class="dk-tt">' + esc(DKT.toc) + '</div>' + DKT.groups.map(function (g, gi) {
      return '<div class="dk-grp" data-gi="' + gi + '"><button class="dk-gh" type="button" aria-expanded="true">' + DK_ICON[gi] + '<span>' + esc(g[0]) + '</span><i class="dk-car" aria-hidden="true"></i></button><ul class="dk-ul">' +
        g[1].map(function (it) {
          return '<li data-t="' + it[1] + '"><div class="dk-row"><a class="dk-it" href="#' + it[1] + '" data-t="' + it[1] + '">' + esc(it[0]) + '</a>' + (it[1] === 's-matrix' ? '<button class="dk-sub" type="button" aria-expanded="false" aria-label="' + esc(DKT.sub) + '"><i class="dk-car" aria-hidden="true"></i></button>' : '') + '</div>' +
            (it[1] === 's-matrix' ? '<ul class="dk-subl" hidden>' + cnMatrixGroups.map(function (gg, ii) { return '<li><a class="dk-it dk-si" href="#dk-g-' + ii + '" data-t="dk-g-' + ii + '">' + esc(gName(gg[0])) + '</a></li>'; }).join('') + '</ul>' : '') + '</li>';
        }).join('') + '</ul></div>'; }).join(''));
    toc.setAttribute('aria-label', DKT.toc);
    var bar = dkMk('div', 'dkBar', null, '<button class="dk-tog" id="dkTog" type="button" aria-expanded="true" aria-controls="dkToc" aria-label="' + esc(DKT.tocHide) + '"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg></button>' +
      '<span class="dk-crumb"><b id="dkCrG"></b><i aria-hidden="true">›</i><span id="dkCrS"></span></span><span class="dk-sp"></span>');
    var ctrl = document.querySelector('.ctrl'); if (ctrl) bar.appendChild(ctrl);
    document.body.appendChild(toc); document.body.appendChild(bar);
    try { if (window.localStorage.getItem('gtm-toc') === 'off') document.documentElement.classList.add('dk-toc-off'); } catch (e) { /* ignore */ }
    dkTogSync();
    dkWire();
  }
  function dkTogSync() { var off = document.documentElement.classList.contains('dk-toc-off'), b = $('dkTog'); if (!b) return; b.setAttribute('aria-expanded', String(!off)); b.setAttribute('aria-label', off ? DKT.tocShow : DKT.tocHide); b.title = off ? DKT.tocShow : DKT.tocHide; }
  function dkTarget(a) { return a ? document.getElementById(a.getAttribute('data-t')) : null; }
  function dkItems() { return Array.prototype.slice.call(document.querySelectorAll('#dkToc a.dk-it:not(.dk-si)')).filter(function (a) { return !a.parentNode.parentNode.hidden; }); }
  function dkGo(id, a) {
    var el = document.getElementById(id); if (!el) return;
    if (id === 'dk-a-views') el.open = true;
    if (id === 'dk-a-news') el.querySelectorAll('details.dash-fold:not([hidden])').forEach(item => item.open = true);
    var off = dkBarH() + 10, th = 0;
    if (/^dk-g-/.test(id)) { var hd = document.querySelector('#mxBox thead'); th = hd ? hd.getBoundingClientRect().height : 0; }
    var y = el.getBoundingClientRect().top + (window.scrollY || document.documentElement.scrollTop) - off - th;
    dk.clicked = a || document.querySelector('#dkToc a[data-t="' + id + '"]'); dk.clickT = Date.now();
    window.scrollTo({ top: Math.max(0, y), behavior: reduce ? 'auto' : 'smooth' });
    if (/^dk-g-/.test(id)) { el.classList.remove('mx-hit'); void el.offsetWidth; el.classList.add('mx-hit'); setTimeout(function () { el.classList.remove('mx-hit'); }, 2200); }
    dkSetActive(dk.clicked);
  }
  function dkSetActive(a) {
    if (!a) return; var toc = $('dkToc'); dk.active = a;
    toc.querySelectorAll('.on').forEach(function (e) { e.classList.remove('on'); });
    a.classList.add('on'); var li = a.closest('li[data-t]'); var main = li ? li.querySelector('a.dk-it') : a; if (main !== a) main.classList.add('on');
    var grp = a.closest('.dk-grp'); if (grp) grp.classList.add('on');
    var gi = grp ? +grp.getAttribute('data-gi') : 0; $('dkCrG').textContent = DKT.groups[gi][0]; $('dkCrS').textContent = (main || a).textContent + (main !== a ? ' · ' + a.textContent : '');
    var vis = grp && grp.classList.contains('closed') ? grp.querySelector('.dk-gh') : a, r = vis.getBoundingClientRect(), tr = toc.getBoundingClientRect();
    if (r.top < tr.top + 54) toc.scrollTop -= (tr.top + 54 - r.top); else if (r.bottom > tr.bottom - 12) toc.scrollTop += (r.bottom - tr.bottom + 12);
  }
  function dkSpy() {
    var items = dkItems(), off = dkBarH() + 32, act = items[0] || null;
    items.forEach(function (a) { var el = dkTarget(a); if (el && el.getBoundingClientRect().top <= off) act = a; });
    var de = document.documentElement, atEnd = window.innerHeight + (window.scrollY || de.scrollTop) >= de.scrollHeight - 4;
    if (dk.clicked) {
      var ce = dkTarget(dk.clicked), r = ce ? ce.getBoundingClientRect() : null, inView = r && r.top < window.innerHeight && r.bottom > dkBarH();
      if (inView && (atEnd || Date.now() - dk.clickT < 1500)) act = dk.clicked; else if (Date.now() - dk.clickT >= 1500) dk.clicked = null;
    }
    if(atEnd&&!dk.clicked&&items.length)act=items[items.length-1];
    if(act&&act.dataset.t==='s-matrix'&&!document.querySelector('#dkToc .dk-subl').hidden){
      document.querySelectorAll('#dkToc .dk-si').forEach(function(a){var el=dkTarget(a);if(el&&el.getBoundingClientRect().top<=dkBarH()+74)act=a});
    }
    if (act && act !== dk.active) dkSetActive(act);
  }
  function dkTocSync() {   /* 没数据、不出现的可选章节，目录里同步拿掉，不留空锚点 */
    document.querySelectorAll('#dkToc li[data-t]').forEach(function (li) {
      var id = li.getAttribute('data-t'), el = $(id), hide;
      if (id === 'dk-a-news') hide = $('s-news').hidden && $('s-cal').hidden;
      else hide = !el || el.hidden || el.classList.contains('dk-off');
      li.hidden = !!hide; });
  }
  function dkWire() {
    var toc = $('dkToc'), tick = false;
    toc.addEventListener('click', function (e) {
      var gh = e.target.closest('.dk-gh'), sb = e.target.closest('.dk-sub'), a = e.target.closest('a.dk-it');
      if (gh) { var g = gh.parentNode, c = g.classList.toggle('closed'); gh.setAttribute('aria-expanded', String(!c)); return; }
      if (sb) { var ul = sb.closest('li').querySelector('.dk-subl'), o = ul.hidden; ul.hidden = !o; sb.setAttribute('aria-expanded', String(o)); sb.classList.toggle('open', o); return; }
      if (a) { e.preventDefault(); dkGo(a.getAttribute('data-t'), a); }
    });
    toc.addEventListener('keydown', function (e) {
      if (['ArrowDown', 'ArrowUp', 'Home', 'End'].indexOf(e.key) < 0) return;
      var f = Array.prototype.slice.call(toc.querySelectorAll('a.dk-it, button.dk-gh, button.dk-sub')).filter(function (x) { return x.offsetParent !== null; }), i = f.indexOf(document.activeElement);
      e.preventDefault(); i = e.key === 'Home' ? 0 : e.key === 'End' ? f.length - 1 : Math.max(0, Math.min(f.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1))); if (f[i]) f[i].focus();
    });
    document.addEventListener('click', function (e) { var g = e.target.closest ? e.target.closest('[data-dkgo]') : null; if (g) { e.preventDefault(); dkGo(g.getAttribute('data-dkgo')); } });
    ['wheel', 'touchstart'].forEach(function (ev) { window.addEventListener(ev, function () { dk.clickT = 0; dk.clicked=null; }, { passive: true }); });
    window.addEventListener('scroll', function () { if (!tick) { tick = true; requestAnimationFrame(function () { tick = false; dkSpy(); }); } }, { passive: true });
    $('dkTog').addEventListener('click', function () {
      var a = dk.active ? dkTarget(dk.active) : null, t0 = a ? a.getBoundingClientRect().top : 0, root = document.documentElement;
      var off = root.classList.toggle('dk-toc-off'); try { window.localStorage.setItem('gtm-toc', off ? 'off' : 'on'); } catch (e) { /* ignore */ }
      dkTogSync();
      var keep = function () { if (a) window.scrollBy({top:a.getBoundingClientRect().top - t0,behavior:'instant'}); };
      var pending=true;
      function halt(){pending=false}
      window.addEventListener('wheel',halt,{passive:true});document.addEventListener('pointerdown',halt,true);
      var restore=keep;keep=function(){if(pending)restore()};
      setTimeout(function(){window.removeEventListener('wheel',halt);document.removeEventListener('pointerdown',halt,true)},550);
      requestAnimationFrame(keep); try { window.dispatchEvent(new Event('resize')); } catch (e) { /* ignore */ }
      setTimeout(keep, 260); setTimeout(keep, 520);
    });
    $('mxBox').addEventListener('click', function (e) {
      var b = e.target.closest('[data-dks]'); if (b) { dk.sort = dk.sort === 'def' ? 'h' : dk.sort === 'h' ? 'l' : 'def'; dkMatrix(cur.R); return; }
      var tr = e.target.closest('tr[data-k]'); if (tr) { e.stopPropagation(); dk.lastRow = tr.getAttribute('data-k'); openDrawer(dk.lastRow); }
    });
    $('mxBox').addEventListener('keydown', function (e) { var tr = e.target.closest ? e.target.closest('tr[data-k]') : null; if (tr && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.stopPropagation(); dk.lastRow = tr.getAttribute('data-k'); openDrawer(dk.lastRow); } });
    $('mxCtl').addEventListener('click', function (e) { var b = e.target.closest('[data-dkf]'); if (b) { dk.f = b.getAttribute('data-dkf'); dkMatrix(cur.R); } });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && dk.lastRow) { var r = document.querySelector('#mxBox tr[data-k="' + dk.lastRow + '"]'); if (r) setTimeout(function () { try { r.focus({ preventScroll: true }); } catch (x) { r.focus(); } }, 0); } });
  }
    const cnTerms = [1,3,5,10,30,3];
  const cnLabels = LANG === 'en' ? ['1W','1M','3M','6M','12M','YTD'] : ['1周','1个月','3个月','6个月','12个月','年初至今'];
  const cnKeys = ['1w','1m','3m','6m','12m','ytd'];
  let cnKey = '3m', cnObservation;
  const cnFmt = (n,unit='%',p=2) => !Number.isFinite(n) ? '—' :
    (Math.abs(n)<.5*10**-p ? (0).toFixed(p) : (n>0?'+':'−')+Math.abs(n).toFixed(p))+unit;
  const cnBP = n=>cnFmt(n,' bp');
  const cnPP = n=>cnFmt(n,deskText(' 个百分点',' pp'));
  function cnPair(a,b,d) {
    if (!Number.isFinite(d)) return '—';
    if (Math.abs(d)<.005) return deskText(a+'与'+b+'基本持平',a+' and '+b+' were nearly even');
    if (d<0) [a,b]=[b,a];
    const diff=cnPP(Math.abs(d)).slice(1);
    return deskText(a+'跑赢'+b+' '+diff,a+' beat '+b+' by '+diff);
  }
  function cnAttribution(years, end, change, age) {
    // Synthetic par bond. Annual coupons, actual/365; payments are held in cash.
    // Reprice only the remaining flows. Duration is part of the clean price return.
    const y=end/100, dy=change/10000, c=y-dy;
    if (age>=years) return [c*years*100,0,0,c*years*100];
    let dirty=0, duration=0;
    for(let i=Math.floor(age)+1;i<=years;i++){
      const amount=c+(i===years?1:0), t=i-age;
      dirty+=amount/(1+y)**t;
      duration+=t*amount/(1+c)**(t+1);
    }
    const price=100*(dirty-1-c*(age%1)), carry=c*age*100;
    return [carry,price,-duration*dy*100,carry+price];
  }
  // Only the equity styles remain supplemental.
  const cnHistories = cnReady ? [['growth','300成长','300 Growth'],['value','300价值','300 Value']].map(([id,zh,en])=>{
    const ticker=cnData.wsd[id];
    return trendHistory({k:ticker,supplement:id,g:deskText('A股风格','Style'),
      name:deskText(zh,en),rep:ticker+' · '+deskText('价格指数','Price index')},cnData.indexed[id]);
  }) : [];
  const cnExtraGroups=[...new Set(cnHistories.map(x=>x.a.g))];
  const cnMatrixGroups=GROUPS.concat(cnExtraGroups.map(g=>[g,g]));
  const cnState={pair:0,rates:0,term:3};
  function cnHome() {
    const t=deskText, rows=cur.supplement, bonds=cur.R.filter(x=>x.a.cnBond);
    const group=(label,list)=>`<div class="cn-quick-group"><strong>${label}</strong>${list.map(x=>
      heatButton(x,false,'cn-tile',dashboardName(x.a))).join('')}</div>`;
    const html=rows.length?group(t('风格','Style'),rows):'';
    $('cnHand').innerHTML=html+bonds.map((_,i)=>i%2?'':group(i?'':t('A债','CNY'),bonds.slice(i,i+2))).join('');
    $('cnHand').onclick=openHeatTile;
    $('cnMobile').textContent=t('A股、港股与中债 · 股债对比 →','China markets · Compare →');
    if($('cnQuick')) {
      $('cnQuick').innerHTML=html;
      $('cnQuick').hidden=!html;
      $('cnStrip').textContent=t('股债对比与归因 →','China charts →');
    }
    const note=t('风格为补充观察，不计入全球统计','Styles are outside global totals');
    if($('cnQuick')) $('cnQuick').title=note;
    if($('dashTotal')) $('dashTotal').textContent=cur.R.filter(x=>x.s!=null).length+(rows.length?t(' + 2 风格',' + 2 style'):'');
  }
  function cnTabs(type,labels) {
    return '<div class="cn-tabs">'+labels.map((s,i)=>`<button class="fbtn" type="button" data-view="${type}" data-i="${i}" aria-pressed="${cnState[type]===i}">${s}</button>`).join('')+'</div>';
  }
  function cnTrendMap() {
    const t=deskText;
    const row=(name,rows)=>`<div class="cn-row" style="--count:${rows.length}"><strong>${name}</strong>${rows.map(x=>
      heatButton(x,false,'cn-tile',dashboardName(x.a))).join('')}</div>`;
    const group=g=>cur.R.filter(x=>x.a.g===g);
    const a=group('A股'),hk=group('港股'),bonds=group('A债');
    return `<div class="cn-bar"><h3>${t('中国资产趋势度','China trends')}</h3><span>${esc(winLabel(sel))} · ${t('点色块看详情','Tap for detail')}</span></div>
      <div class="cn-map">${row(t('A股','A-shares'),a.slice(0,3))}${row('',a.slice(3))}
      ${row(t('港股','HK'),hk)}
      ${row(t('风格','Style'),cur.supplement.slice(0,2))}
      ${row(t('国债','CGB'),bonds.slice(0,3))}
      ${row(t('政金/地方','CDB / local'),bonds.slice(3,5))}
      ${row(t('信用/转债','Credit / CB'),bonds.slice(5))}</div>
      <div class="cn-key">${['sd','d','f','u','su'].map(l=>`<span><i class="heat-${l}"></i>${esc(TXT.stName[l])}</span>`).join('')}</div>`;
  }
  function cnPlot(el,title,dates,series,fmt,zero=true,extra=()=> '',highlight) {
    el.innerHTML=baPlot(title,dates,series,fmt,null,zero,highlight);
    baTrack(el,dates,i=>series.map(s=>baRow(s.label,fmt(s.values[i]),s.key)).join('')+extra(i));
  }
  function cnMetrics(items) {
    return '<div class="bv-metrics">'+items.map(([label,value,key])=>baRow(label,value,key)).join('')+'</div>';
  }
  function cnComparison(el,idx) {
    const t=deskText, dates=D.slice(idx), paths=cnData.indexed;
    const tabs=t(['股债','大小盘','成长价值','港股','国债与国开债','30年与5年','信用债','地方与城投','转债与股票'],['Stocks / bonds','Size','Style','HK','CGB / CDB','30Y / 5Y','Credit','Local / LGFV','CB / stocks']);
    const [first,second,one,two]=[
      [paths.eq,paths.cgb,t('沪深300 ETF','CSI 300 ETF'),t('10年国债 ETF','10Y CGB ETF')],
      [CL['000300.SS'],CL['000852.SS'],t('沪深300','CSI 300'),t('中证1000','CSI 1000')],
      [paths.growth,paths.value,t('300成长','Growth'),t('300价值','Value')],
      [CL['^HSI'],CL['^HSTECH'],t('恒生指数','HSI'),t('恒生科技','HS Tech')],
      [paths.cgb,paths.cdb,t('10年国债 ETF','10Y CGB ETF'),t('0–3年国开债 ETF','0–3Y CDB ETF')],
      [paths.cgb30,paths.cgb5,t('30年国债','30Y CGB'),t('5年国债','5Y CGB')],
      [paths.corp,paths.lgfv,t('公司债','Corporate'),t('城投债','LGFV')],
      [paths.local,paths.lgfv,t('5年地方债','5Y local'),t('城投债','LGFV')],
      [paths.convert,paths.eq,t('可转债','Convertible'),t('沪深300 ETF','CSI 300 ETF')]
    ][cnState.pair];
    const path=a=>{const v=a?.slice(-dates.length)||Array(dates.length).fill(null);return v.map(x=>x>0&&v[0]>0?(x/v[0]-1)*100:null)};
    const left=path(first),right=path(second),a=left.at(-1),b=right.at(-1);
    // Tell the reader how the lead changed, not just who finished ahead.
    const gap=a==null||b==null?null:a-b, diff=t('期末差距','End gap');
    const winner=gap>0?one:two, loser=gap>0?two:one;
    const leads=left.map((v,i)=>v==null||right[i]==null?0:(v-right[i])*Math.sign(gap));
    const peak=Math.max(...leads), trough=Math.min(...leads);
    let story=cnPair(one,two,gap), highlight;
    if(Math.abs(gap)>=.005) {
      const date=i=>t(+dates[i].slice(5,7)+'月'+ +dates[i].slice(8)+'日',dates[i]);
      if(-trough>Math.max(.01,peak-Math.abs(gap))) {
        highlight=leads.indexOf(trough);
        story=t(winner+' 在'+date(highlight)+'落后 '+(-trough).toFixed(2)+' 个百分点，期末反超',
          winner+' trailed by '+(-trough).toFixed(2)+' pp on '+date(highlight)+' but finished ahead');
      } else if(peak-Math.abs(gap)>=.01) {
        highlight=leads.indexOf(peak);
        story=t(winner+' 仍领先，差距较'+date(highlight)+'收窄 '+(peak-Math.abs(gap)).toFixed(2)+' 个百分点',
          winner+' led, but its lead shrank by '+(peak-Math.abs(gap)).toFixed(2)+' pp since '+date(highlight));
      } else if(a<0&&b<0) {
        story=t(winner+' 比'+loser+'少跌 '+Math.abs(gap).toFixed(2)+' 个百分点',story);
      }
    }
    const title=t('累计涨跌幅','Cumulative returns');
    el.innerHTML=`<div class="cn-bar"><h3>${title}</h3>${cnTabs('pair',tabs)}</div>
      <div class="cn-lead">${story}</div>
      ${cnMetrics([[one,cnFmt(a),'price'],[two,cnFmt(b),'dist'],[diff,a==null||b==null?'—':Math.abs(a-b).toFixed(2)+' pp']])}
      <div class="cn-chart"></div>`;
    cnPlot(el.lastElementChild,title,dates,[{key:'price',label:one,values:left},{key:'dist',label:two,values:right}],
      v=>cnFmt(v),true,i=>left[i]!=null&&right[i]!=null?'<hr>'+baRow(t('前者 − 后者','First − second'),cnPP(left[i]-right[i])):'',highlight);
  }
  function cnRates(el,ctx) {
    const t=deskText,{prior,end,bp,names,dates,ys}=ctx;
    const tab=cnState.rates, title=t('中债收益率','CNY yields');
    const tabs=t(['曲线','期限走势','信用利差'],['Curve','History','Credit']);
    const delta=d=>Math.abs(d)<.005?t('持平',' flat'):t(d>0?'走阔 ':'收窄 ',d>0?' widened ':' narrowed ')+Math.abs(d).toFixed(2)+' bp';
    const change=tab===2?bp[5]-bp[1]:bp[3]-bp[0];
    const credit=ys[5].map((v,i)=>(v-ys[1][i])*100);
    const head=tab===2?t('3年 AAA 企业债利差','3Y AAA spread'):t('10年与1年国债利差','10Y–1Y spread');
    const spread=tab===2?credit.at(-1):(end[3]-end[0])*100;
    el.innerHTML=`<div class="cn-bar"><h3>${title}</h3>${cnTabs('rates',tabs)}</div>
      <div class="cn-lead">${head}${delta(change)}${t('，至 ',' to ')}${spread.toFixed(2)} bp</div><div class="cn-chart"></div>`;
    const plot=el.lastElementChild;
    if(tab===0) {
      plot.innerHTML=`<div class="bv-legend"><span>${baDot('cash')}${t('期初','Start')} · ${dates[0]}</span>
        <span>${baDot('price')}${t('期末','End')} · ${S.asOf}</span></div>${cnCurve(prior,end)}`;
      baTrack(plot,names.slice(0,5),i=>baRow(dates[0],prior[i].toFixed(4)+'%','cash')+
        baRow(S.asOf,end[i].toFixed(4)+'%','price')+baRow(t('变化','Change'),cnBP(bp[i])));
    } else if(tab===1) cnPlot(plot,title,dates,[0,3,4].map((j,i)=>({key:['total','price','dist'][i],label:names[j],values:ys[j]})),v=>v.toFixed(2)+'%',false);
    else cnPlot(plot,title,dates,[{key:'spread',label:t('3年 AAA 企业债 − 3年国债','3Y AAA corporate − 3Y CGB'),values:credit}],v=>v.toFixed(1)+' bp',false);
    el.insertAdjacentHTML('beforeend',`<p class="cn-foot">${t('10年国债','10Y CGB')} <b>${end[3].toFixed(4)}%</b> (${cnBP(bp[3])})　·　${t('3年 AAA 利差','3Y AAA spread')} <b>${credit.at(-1).toFixed(2)} bp</b> (${cnBP(bp[5]-bp[1])})</p>`);
  }
  function cnBond(el,ctx) {
    const t=deskText, {dates,prior,ys,names,attr}=ctx;
    const j=cnState.term;
    const values=dates.map((d,i)=>cnAttribution(cnTerms[j],ys[j][i],(ys[j][i]-prior[j])*100,(Date.parse(d)-Date.parse(dates[0]))/86400000/365));
    const items=[[3,t('估算总收益','Est. return'),'total'],[0,t('票息','Coupon'),'dist'],[1,t('资本利得','Price'),'price']];
    const title=t('平价债收益估算','Par bond estimates');
    el.innerHTML=`<div class="cn-bar"><h3>${title}</h3>${cnTabs('term',names.slice(0,5).concat(t('3年AAA','AAA 3Y')))}</div>
      ${cnMetrics(items.map(([k,label,color])=>[label,cnFmt(attr[j][k], '%',3),color]))}
      <div class="cn-chart"></div>
      <p class="cn-foot">${t('平价债模型估算 · 资本利得含久期贡献 ','Par model · Price includes duration ')}<b>${cnFmt(attr[j][2], '%',3)}</b></p>`;
    cnPlot(el.querySelector('.cn-chart'),title,dates,items.map(([k,label,key])=>({key,label,values:values.map(v=>v[k])})),v=>cnFmt(v,'%',3),
      true,i=>baRow(t('其中：久期','Of which: duration'),cnFmt(values[i][2],'%',3)));
  }

  function cnCurve(prior,end) {
    const t=deskText,a=prior.slice(0,5),b=end.slice(0,5);
    const lo=Math.min(...a,...b),hi=Math.max(...a,...b);
    const y=v=>85-70*(v-lo)/(hi-lo||1);
    const line=(values,key)=>`<polyline points="${values.map((v,i)=>25*i+','+y(v)).join(' ')}" vector-effect="non-scaling-stroke" stroke="${baColors[key]}" stroke-dasharray="${key==='cash'?'5 4':'none'}" stroke-width="2.5" fill="none"/>`;
    return `<div class="bv-plot cn-curve" tabindex="0" role="img" aria-label="${t('国债曲线，左右键查看各期限','CGB curve; use arrows for tenor data')}">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      ${[15,50,85].map(v=>`<path class="bv-grid" d="M0 ${v}h100"/>`).join('')}
      ${line(a,'cash')}${line(b,'price')}</svg>
      ${b.map((v,i)=>`<i style="left:${i*25}%;top:${y(a[i])}%;background:${baColors.cash}"></i>
        <i style="left:${i*25}%;top:${y(v)}%;background:${baColors.price}"><b class="${v<a[i]?'below':''}">${v.toFixed(2)}%</b></i>
        <span style="left:${i*25}%">${cnTerms[i]}${t('年','Y')}</span>`).join('')}<div class="bv-cursor" hidden></div></div>`;
  }
  function renderChina(key) {
    const t=deskText, body=$('cnBody'), controls=$('cnWindows');
    const title=t('A股、港股与中债','China markets');
    $('cnTitle').textContent=title;
    $('s-china').dataset.name=title;
    if(!DESK) cnHome();
    const sig=winLabel(sel);
    if (key) cnKey=key;
    else if (cnObservation!==sig) {
      cnKey=sel.length===1 && cnKeys.includes(sel[0]) ? sel[0] :
        isCustom() && custom.kind==='ytd' ? 'ytd' : '3m';
    }
    cnObservation=sig;
    const p=cnData?.periods?.[cnKey], idx=D.indexOf(p?.start);
    const names=t(['1年','3年','5年','10年','30年','3年企业债 AAA'],['1Y','3Y','5Y','10Y','30Y','AAA corp. 3Y']);
    const label=cnLabels[cnKeys.indexOf(cnKey)];
    const need=['large','small','growth','value','eq','cgb','cdb'];
    const expected=cnKey==='ytd' ? ytdBase : N-1-WINS.find(w=>w.key===cnKey)?.n;
    const valid=cnReady && p && N-idx<=253 && cnData?.asOf===S.asOf && idx===expected && idx>=0 && idx<N-1 &&
      Array.isArray(cnData.edb) && cnData.wsd && typeof cnData.checked==='string' &&
      [cnData.yields,p.bp].every(v=>Array.isArray(v)&&v.length===6&&v.every(Number.isFinite)) &&
      need.every(k=>Number.isFinite(p.returns?.[k]));
    if (!valid) {
      const unavailable=t('中债与风格数据未对齐本期，暂不比较。','No matching rates and style snapshot for this date.');
      controls.innerHTML='';

      body.textContent=unavailable;
      return;
    }
    controls.setAttribute('aria-label',t('中国市场区间','China period'));
    if(!controls.childElementCount) controls.innerHTML=cnKeys.map((k,i)=>
      `<button class="fbtn" type="button" data-cn="${k}">${cnLabels[i]}</button>`).join('');
    for(const btn of controls.children) btn.setAttribute('aria-pressed',btn.dataset.cn===cnKey);
    controls.onclick=e=>{const k=e.target.dataset.cn;
      if(!k)return;
      if(mixing || (isCustom() && custom.kind!=='ytd'))renderChina(k);
      else selectPreset(k);};
    const r=p.returns, bp=p.bp, end=cnData.yields, prior=end.map((v,i)=>v-bp[i]/100);
    const at=k=>{const a=CL[k];return a?.[idx]>0 && a[N-1]>0 ? (a[N-1]/a[idx]-1)*100 : null};
    const hsi=at('^HSI'), tech=at('^HSTECH'), hsc=at('^HSCE');
    const age=(Date.parse(S.asOf)-Date.parse(p.start))/86400000/365;
    const attr=cnTerms.map((n,i)=>cnAttribution(n,end[i],bp[i],age));
    const heads=t(['品种','期末收益率','区间变化','票息','资本利得','其中：久期','估算总收益'],
      ['Bond','End yield','Change','Coupon','Price','Of which: duration','Est. total']);

    const methodOpen=body.querySelector('.cn-method')?.open, detailOpen=body.querySelector('.cn-details')?.open;
    const independent=mixing || (isCustom() && custom.kind!=='ytd');
    const dates=D.slice(idx), ys=cnData.shifts.map((a,j)=>a.slice(-dates.length).map(v=>end[j]+v/100));
    const ctx={prior,end,bp,names,dates,ys,attr};
    const eqDown=r.large<0 && hsi<0, eqUp=r.large>0 && hsi>0;
    const equities=hsi==null?t('恒指区间数据不足','HSI unavailable'):eqDown?t('沪深300和恒指下跌','CSI 300 and HSI fell'):eqUp?t('沪深300和恒指上涨','CSI 300 and HSI rose'):t('沪深300与恒指分化','CSI 300 and HSI diverged');
    const bondMove=r.cgb>=0?t('10年国债 ETF 上涨','10Y CGB ETF gained'):t('10年国债 ETF 下跌','10Y CGB ETF fell');
    const headline='<span>'+equities+t('，','; ')+'</span>'+'<span>'+bondMove+' '+Math.abs(r.cgb).toFixed(2)+'%</span>';
    const size=cnPair(t('大盘','Large caps'),t('小盘','Small caps'),r.large-r.small);
    const style=cnPair(t('300成长','Growth'),t('300价值','Value'),r.growth-r.value);
    const hk=tech==null||hsi==null?'—':cnPair(t('恒生科技','HS Tech'),t('恒指','HSI'),tech-hsi);
    const spread=(end[5]-end[1])*100;
    hideBondTip();
    body.innerHTML=`<h2 class="h2">${headline}</h2>
      <p class="cn-sub">${p.start} → ${S.asOf}　·　${t('量化解读，非 Driven 原文','Quantitative review, not Driven commentary')}
      ${independent?t(' · 本区独立显示 '+label+' 收益，趋势度跟随顶部',' · Separate '+label+' returns; trend scores follow toolbar'):''}</p>
      <div class="cn-grid">
        <article class="cn-panel" id="cnCompare"></article>
        <article class="cn-panel" id="cnTrends">${cnTrendMap()}</article>
        <div class="cn-cards">
          <div><b>${t('A股','A-shares')}</b><span>${size}${t('，', '; ')}${style}${t('。','.')}</span></div>
          <div><b>${t('港股','HK')}</b><span>${hk}${t('，恒生国企指数 ','; HSCEI ')}${cnFmt(hsc)}${t('。','.')}</span></div>
        </div>
        <article class="cn-panel" id="cnYields"></article>
        <article class="cn-panel" id="cnAttribution"></article>
      </div>
      ${cnIncome(idx,label)}
      <details class="cn-details" ${detailOpen?'open':''}><summary>${t('各期限收益归因明细 · 平价债模型估算','Attribution by tenor · par bond estimates')}</summary>
      <p>${t('票息 + 资本利得 = 估算总收益。久期贡献已计入资本利得，不重复相加。','Coupon + price = estimated return. Duration is included in price, not added again.')}</p>
      <table class="cn-table"><thead><tr>${heads.map(h=>'<th>'+h+'</th>').join('')}</tr></thead>
      <tbody>${attr.map((a,i)=>`<tr><th scope="row">${i===5?names[i]:t('国债 ','CGB ')+names[i]}</th>
      ${[end[i].toFixed(4)+'%',cnBP(bp[i]),...a.map(v=>cnFmt(v,'%',3))].map((v,j)=>`<td data-label="${heads[j+1]}">${v}</td>`).join('')}</tr>`).join('')}</tbody></table>
      <p class="cn-sub">${t('3年 AAA 企业债相对同期限国债利差 ','3Y AAA corporate spread to CGBs ')}${spread.toFixed(2)} bp · ${t('国开债以 ETF 复权收益观察，不推算其票息。','CDB exposure uses ETF returns, without inferred coupons.')}
      ${age>=1?t('1年模拟债到期后持有现金，余期不计息。','The matured 1Y bond is held in cash without interest.'):''}</p>
      </details>
      <details class="cn-method" ${methodOpen?'open':''}><summary>${t('数据来源、区间与估算假设','Sources, periods & assumptions')}</summary>
      <p>${t('Wind WSD 后复权收盘价：沪深300 ETF 及 8 只 A债 ETF，含 0–3 年国开债、中高等级公司债利差因子、可转债及可交换债。大小盘用沪深300和中证1000；成长、价值用沪深300风格指数。A股宽基和港股走势图用 Driven 快照。指数不含分红，各按本币计算。','Wind WSD adjusted closes: CSI 300 and eight CNY bond ETFs, including 0–3Y CDB, higher-grade corporate spread factor and convertible/exchangeable bonds. Size: CSI 300 vs CSI 1000. Style: CSI 300 growth vs value. Broad A-share and HK charts: Driven snapshot. Local price indices exclude dividends.')}</p>
      <p>${t('Wind EDB：国债 1、3、5、10、30 年及 3 年 AAA 企业债到期收益率（按表序）','Wind EDB: CGB 1/3/5/10/30Y and 3Y AAA corporate yields in table order')} · ${esc(cnData.edb.join(', '))} · WSD ${esc(Object.values(cnData.wsd).join(', '))} · ${t('查询','Checked')} ${esc(cnData.checked)}</p>
      <p>${t('本区跟随单选标准周期或年初至今；复合和其他自定义改用独立区间，默认3个月。按主表交易日取两端收盘，差值先计算再取整。A债按主表日期当日或此前最近收盘计算，积满 252 期日收益后参与全球统计、今日变化与规则回测。大类等权时 A债独立成组，中国股票合并。两项风格指数仅作补充。','Follows single presets and YTD. Blend and other custom periods use an independent window, initially 3M. Uses board closing dates, rounded after differencing. CNY bond ETFs use the last close on or before each board date and enter totals, changes and rule tests after 252 returns. They form a separate group. China equities retain one group weight; style indices are supplemental.')}</p>
      <p>${t('假设期初按面值买入，年付息，票面利率等于期初收益率，按实际天数/365计息，不再投资。用期末同期限收益率折现剩余现金流，扣应计利息后得到净价变动。久期项为剩余现金流在期初利率处的价格一阶变化，其余含凸性和计息差。不含曲线滚降、违约和费用，不是指数或 ETF 实际归因。','Annual par coupons at the opening yield, ACT/365, no reinvestment. Discount remaining flows at the closing constant-tenor yield and deduct accrued interest. Duration is the first-order price change at the opening yield; residual includes convexity and accrual effects. Excludes roll-down, default and fees. Not realized index or ETF attribution.')}</p></details>`;

    $('cnTrends').onclick=openHeatTile;
    const views={pair:()=>cnComparison($('cnCompare'),idx),rates:()=>cnRates($('cnYields'),ctx),term:()=>cnBond($('cnAttribution'),ctx)};
    Object.values(views).forEach(draw=>draw());
    body.onclick=e=>{
      const period=e.target.closest('[data-bv="income"]');
      if(period){
        const y=$('cnIncome').getBoundingClientRect().top;
        $('cnWindows').querySelector('[data-cn="'+period.dataset.value+'"]').click();
        window.scrollBy({top:$('cnIncome').getBoundingClientRect().top-y,behavior:'instant'});
        return;
      }
      const income=e.target.closest('[data-income]');
      if(income){cnDrawerState.n=N-1-idx;openDrawer(income.dataset.income);return;}
      const btn=e.target.closest('[data-view]');
      if(!btn)return;
      const {view,i}=btn.dataset;
      hideBondTip();
      cnState[view]=Number(i);
      views[view]();
      body.querySelector(`[data-view="${view}"][data-i="${i}"]`).focus({preventScroll:true});
    };
  }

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
      <details class="dk-card dash-fold dk-views" id="dk-a-views">
        <summary id="dashView"></summary>
        <div class="dk-ch"><h3>${esc(DKT.viewsT)}</h3><a class="dk-lnk" href="#s-track" data-dkgo="s-track">${esc(DKT.goTrack)}</a></div>
        <div id="dkViews"></div><p class="dk-note">${esc(DKT.viewsNote)}</p>
      </details>
      <div class="dk-r3" id="dk-a-news">
        <details class="dk-card dash-fold" id="dkNewsBox">
          <summary><b>${t('市场新闻','Market news')}</b><span id="dashHeadline"></span></summary>
        </details>
        <details class="dk-card dash-fold" id="dkCalBox">
          <summary><b>${t('重点日历 · 北京时间','Calendar · BJ')}</b><span id="dashEvent"></span></summary>
        </details>
      </div>
      <div class="dash-footer">
        <div class="dash-meta"><span id="dkDate"></span><span id="dkSnap"></span></div>
        <details class="dk-more"><summary>${t('展开解读与变化明细','Analysis and change details')}</summary>
        <div id="dkMoreBox"></div><div class="dk-today" id="dkTodayBox"></div>
        </details>
      </div>`);
  }

  function setupDashboard() {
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
    function row(e) {
      const x = e.x, prior = pos(e.sP), now = pos(x.s);
      const title = (e.pd || D[N-2])+' → '+D[N-1]+' · '+e.from+' → '+e.to+' · '+scoreTxt(e.sP,x.s)+(e.edge?TXT.todayEdge:'');
      return `<button type="button" class="dash-move" data-dir="${x.dir}" data-k="${esc(x.a.k)}" data-change="${esc(title)}" aria-label="${esc(x.a.name+' · '+title)}">
        <span>${dashboardName(x.a)}</span>
        <span class="dash-track" aria-hidden="true">
          <i style="left:${pos(-LV_U)};right:${pos(-LV_U)}"></i>
          <i style="left:${pos(Math.min(e.sP,x.s))};right:${pos(-Math.max(e.sP,x.s))}"></i>
          <i style="left:${prior}"></i><i style="left:${now}"></i>
        </span><b>${fS(x.s)}</b>
        ${list.length <= 5 ? `<small>${esc(e.how)} · ${esc(scoreTxt(e.sP,x.s))}</small>` : ''}
      </button>`;
    }
    box.classList.toggle('brief',list.length<=5);
    box.innerHTML = list.length ? labels.map((name,i) => {
      const rows = list.filter(e => bucket(e) === i);
      return rows.length ? `<div class="dash-bucket">${name} · ${rows.length}</div>${rows.map(row).join('')}` : '';
    }).join('') : `<div class="dash-empty">${esc(events.comp ? TXT.todayNone : TXT.todayNoComp)}</div>`;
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
      <small>${deskText('独立观点 · 不随周期切换','Independent of selected window')}</small>`;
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

  /* ---- 最近五期观点：同作者最近五个有记录的交易日；变化按资产/整组独立匹配 ---- */
  function dkKey(c) { return c.k != null ? 'k:' + c.k : 'g:' + c.g; }
  function dkDiff(v) {
    var vi = VIEWS.indexOf(v), prev = null, earlier = {}, j;
    for (j = vi - 1; j >= 0; j--) if (VIEWS[j].by === v.by && VIEWS[j].date < v.date) { if (!prev) prev = VIEWS[j]; else validCalls(VIEWS[j]).forEach(function (c) { earlier[dkKey(c)] = 1; }); }
    var cur = validCalls(v); if (!prev) return { prev: null, cur: cur, tag: function () { return ''; }, dropped: [], c: null };
    var pm = {}, cm = {}; validCalls(prev).forEach(function (c) { pm[dkKey(c)] = c.d; }); cur.forEach(function (c) { cm[dkKey(c)] = 1; });
    var tag = function (c) { var p = pm[dkKey(c)]; return p == null ? (earlier[dkKey(c)] ? 're' : 'nw') : (p === c.d ? '' : 'flip'); };
    var cnt = { nw: 0, re: 0, flip: 0, drop: 0, same: 0 }; cur.forEach(function (c) { var t = tag(c); cnt[t || 'same']++; });
    var dropped = validCalls(prev).filter(function (c) { return !cm[dkKey(c)]; }); cnt.drop = dropped.length;
    return { prev: prev, cur: cur, tag: tag, dropped: dropped, c: cnt };
  }
  function dkChips(calls, tagOf, markOf) {
    return [1, -1].map(function (d) {
      var nm = calls.filter(function (c) { return c.d === d; }).map(function (c) { var t = tagOf ? tagOf(c) : '', m = markOf ? markOf(c) : '';
        return '<span class="cl ' + (d > 0 ? 'up' : 'dn') + (c.k == null ? ' grp' : '') + (t ? ' ct-' + t : '') + '">' + esc(callName(c)) + (m ? '<i class="mk">' + m + '</i>' : '') + (t ? '<em class="ct">' + esc(DKT.tag[t]) + '</em>' : '') + '</span>'; });
      return nm.length ? '<span class="cg"><b>' + (d > 0 ? TXT.up : TXT.dn) + '</b>' + nm.join('') + '</span>' : ''; }).join(''); }
  function dkViews() {
    var box = $('dkViews'); if (!box) return;
    if (!VIEWS.length) return;
    var rows = [];
    ['driven', 'me'].forEach(function (by) { var mine = VIEWS.filter(function (v) { return v.by === by; }), ds = [];
      mine.forEach(function (v) { if (ds.indexOf(v.date) < 0) ds.push(v.date); }); ds.sort(); ds = ds.slice(-5);
      mine.filter(function (v) { return ds.indexOf(v.date) >= 0; }).slice().reverse().forEach(function (v, i) { rows.push({ v: v, first: i === 0 }); }); });
    box.innerHTML = rows.map(function (r) {
      var v = r.v, df = dkDiff(v), i0 = dateIdx(v.date), mark = function (c) { var s = i0 >= 0 ? scoreCall(i0, c)[0] : null; return s ? (s.hit ? '✓' : '✗') : '·'; };
      return '<details class="rc-row' + (r.first ? ' first' : '') + '"><summary><span class="rc-top"><span class="dt">' + esc(v.date.slice(5)) + '</span><span class="who">' + (v.by === 'me' ? esc(DKT.me) : 'Driven') + '</span><span class="vs">' + esc(df.prev ? DKT.vs(df.prev.date.slice(5)) : DKT.first) + '</span>' +
        (r.first && df.c ? '<span class="rc-sum">' + esc(DKT.sumL(df.c)) + '</span>' : '') + '</span>' +
        '<span class="rc-cs">' + (dkChips(df.cur, df.tag, mark) || '<span class="m">' + esc(DKT.none) + '</span>') + '</span>' +
        (df.dropped.length ? '<span class="rc-drop"><span>' + esc(DKT.drop) + '</span>' + dkChips(df.dropped, null, null) + '</span>' : '') + '</summary>' +
        '<div class="rc-txt"><b>' + esc(DKT.orig) + '</b>' + esc(v.text).replace(/\n/g, '<br>') + '</div></details>'; }).join('');
  }
  function dkBaText() {
    if (typeof baCompute !== 'function') return ''; if (!BAR) BAR = baCompute(S); if (!BAR) return '';
    var ks = BA_ORDER.filter(function (k) { return BAR.e[k] && BAR.e[k].win[252] && BAR.e[k].win[252].obs; }); if (!ks.length) return '';
    var lose = ks.filter(function (k) { return BAR.e[k].win[252].diff < 0; }).length, w = ks.slice().sort(function (a, b) { return BAR.e[a].win[252].obs.price - BAR.e[b].win[252].obs.price; })[0], o = BAR.e[w].win[252].obs;
    return DKT.baLine(ks.length, lose, BAT.names[w], w, o.price, o.dist, BAR.e[w].obsEnd); }
  function dkMatrix(R) {
    var box = $('mxBox'); if (!box) return;
    var v = R.filter(function (x) { return x.s != null; }), U = v.filter(function (x) { return x.dir === 1; }).length, Dn = v.filter(function (x) { return x.dir === -1; }).length;
    $('mxHead').textContent = DKT.mxHead(v.length, U, v.length - U - Dn, Dn); $('mxSub').textContent = winLabel(sel) + ' · ' + DKT.mxSub;
    if (cur.supplement.length) $('mxSub').textContent+=deskText(' A股风格另列，不计入以上统计。',' Style indices are supplemental and excluded from totals.');
    $('mxCtl').innerHTML = DKT.f.map(function (f) { return '<button class="fbtn' + (dk.f === f[0] ? ' on' : '') + '" type="button" data-dkf="' + f[0] + '" aria-pressed="' + (dk.f === f[0]) + '">' + esc(f[1]) + '</button>'; }).join('');
    var pass = function (x) { return dk.f === 'all' || (dk.f === 'up' && x.dir === 1) || (dk.f === 'dn' && x.dir === -1) || (dk.f === 'flat' && x.dir === 0) || (dk.f === 'chg' && x.changed); };
    var nc = 2 + WINS.length + 1, ar = function (z) { var d = dir3(z); return z == null ? '<span class="mx-na">' + esc(DKT.miss) + '</span>' : '<i class="mx-dot lv-' + lvl(z) + '"></i><b>' + (d > 0 ? '↑' : d < 0 ? '↓' : '–') + '</b><small>' + fS(z) + '</small>'; };
    var h = '<table class="mx-t"><thead><tr><th class="c-a">' + esc(DKT.colA) + '</th><th class="c-s"><button type="button" data-dks="1">' + esc(dk.sort === 'h' ? DKT.sortH : dk.sort === 'l' ? DKT.sortL : DKT.colS) + (dk.sort === 'def' ? ' ⇅' : '') + '</button></th>' +
      WINS.map(function (w) { return '<th class="c-w' + (sel.indexOf(w.key) < 0 ? ' off' : ' selected-win') + '">' + esc(wShort(w)) + '</th>'; }).join('') + '<th class="c-t">' + esc(DKT.colT) + '</th></tr></thead>', any = false;
    const matrixRows=R.concat(cur.supplement);
    cnMatrixGroups.forEach(function (g, gi) {
      var all = matrixRows.filter(function (x) { return x.a.g === g[0]; }); if (!all.length) return;
      var list = all.filter(pass); if (dk.sort !== 'def') list.sort(function (a, b) { if (a.s == null || b.s == null) return Number(a.s == null) - Number(b.s == null); return dk.sort === 'h' ? b.s - a.s : a.s - b.s; });
      var u = all.filter(function (x) { return x.dir === 1; }).length, d = all.filter(function (x) { return x.dir === -1; }).length, f = all.filter(function (x) { return x.dir === 0; }).length;
      h += '<tbody id="dk-g-' + gi + '"><tr class="mx-gh"><th colspan="' + nc + '">' + esc(gName(g[0])) + '<span>' + (gi>=GROUPS.length ? deskText('补充观察 · ','Supplement · '):'') + esc(DKT.cnt(all.length)) + ' · ' + esc(DKT.up) + ' ' + u + ' · ' + esc(DKT.flat) + ' ' + f + ' · ' + esc(DKT.dn) + ' ' + d + '</span></th></tr>';
      if (g[0] === 'A债') {
        const scores=all.filter(x=>x.s!=null).sort((a,b)=>b.s-a.s);
        const term=x=>x.a.name+' '+fS(x.s);
        const lead=scores.length?deskText('趋势度最高：','Strongest: ')+term(scores[0])+deskText('，最低：',' · weakest: ')+term(scores.at(-1))+deskText('。 ','. '):'';
        h+='<tr class="mx-note"><td colspan="'+nc+'">'+esc(lead+deskText('按人民币 ETF 后复权价计算，点行看走势与历史信号。','CNY adjusted ETF closes. Select a row for the chart and signals.'))+'</td></tr>';
      }
      if (g[0] === 'A债' && CNY) h += '<tr class="mx-note"><td colspan="' + nc + '">' + esc(cnIncomeSummary(N-253,BAT.win[252])) + '</td></tr>';
      if (g[0] === '债券') { var bl = dkBaText(); if (bl) h += '<tr class="mx-note"><td colspan="' + nc + '">' + esc(bl) + '</td></tr>'; }
      list.forEach(function (x) { any = true;
        var fl = []; if (x.tag) fl.push('<i class="tg tg-' + x.tag + '">' + esc(x.tag === 'div' ? TXT.tagDiv : TXT.tagWeak) + '</i>'); if (x.changed) fl.push('<i class="tg mx-chg">' + esc(DKT.chgT) + '</i>');
        if (x.s == null) fl.push('<i class="tg mx-miss">' + esc(DKT.miss) + '</i>'); else if (!x.x.upd[N - 1]) fl.push('<i class="tg mx-miss">' + esc(DKT.stale) + '</i>');
        h += '<tr data-k="' + esc(x.a.k) + '" tabindex="0" role="button"><td class="c-a"><span class="mx-n">' + esc(x.a.name) + '</span><span class="mx-k">' + esc(x.a.rep) + '</span></td>' +
          '<td class="c-s">' + (x.s == null ? '—' : '<span class="chip lv-' + x.lv + '">' + fS(x.s) + '</span>') + '</td>' +
          WINS.map(function (w) { return '<td class="c-w' + (sel.indexOf(w.key) < 0 ? ' off' : ' selected-win') + '">' + ar(x.x.z[w.key][N - 1]) + '</td>'; }).join('') + '<td class="c-t">' + fl.join('') + '</td></tr>'; });
      h += '</tbody>'; });
    box.innerHTML = h + '</table>' + (any ? '' : '<p class="rv">' + esc(DKT.noRow) + '</p>');
  }
  function dkDrawerBA(k) {   /* 债券详情的“收益来源”：完整归因面板，跟着当前打开的债券 */
    if ((!BA_MAP[k] && !CNY?.by[k]) || !$('dbody')) return;
    if(!CNY?.by[k]){if(!BAR)BAR=baCompute(S);if(!BAR?.e[k])return;}
    $('dbody').insertAdjacentHTML('beforeend', '<div class="dsec ba-dr"><div class="ba-panel"></div></div>');
    if(DESK && (BXD || CNY?.by[k]) && dk.advanced){
      var advanced=dk.advanced.cloneNode(true);
      advanced.querySelector('summary').textContent=CNY?.by[k]?cnAdvTitle():BAT.adv;
      advanced.id='deskBondTools';$('dbody').querySelector('.ba-dr').appendChild(advanced);
      advanced.addEventListener('click',function(ev){
        var btn=ev.target.closest('button[data-m]'),row=ev.target.closest('tr[data-k]');
        if(btn){bxMode=btn.dataset.m;renderBond(cur.R)}
        if(row)openDrawer(row.dataset.k);
      });
      renderBond(cur.R);
    }
    const state=CNY?.by[k]?cnDrawerState:drawerState;
    state.k = k;
    renderPanel($('dbody').querySelector('.ba-panel'), state);
  }
  /* ---- 日历：按北京时间的实际打开时刻分过去和接下来；全量可展开 ---- */
  function dkNowBJ() { return new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 16).replace('T', ' '); }
  function dkEv(e) { var nm = String(e.name), sp = nm.indexOf(' '), cty = sp > 0 ? nm.slice(0, sp) : '', rest = sp > 0 ? nm.slice(sp + 1) : nm;
    if (LANG === 'en') return { cty:cty||e.cty, name:e.en||rest };
    DK_EVZH.forEach(function (p) { if (rest.indexOf(p[0]) >= 0) rest = rest.replace(p[0], p[1]); }); return { cty: cty, name: cty && rest.indexOf(cty)===0 ? rest.slice(cty.length) : rest }; }
  function dkEvLine(e, past) {
    var n = dkEv(e), bits = [];
    if (past) bits.push(e.act ? DKT.act + ' ' + e.act : DKT.noAct);
    if (e.cons) bits.push(DKT.cons + ' ' + e.cons); if (e.prev) bits.push(DKT.prev + ' ' + e.prev);
    return '<div class="dk-ev i' + e.imp + '"><span class="tm">' + esc(e.t || DKT.tbd) + '</span><span class="rg">' + esc(e.reg ? Tn(e.reg) : '') + '</span><span class="en"><em>' + esc(LANG==='en' && n.cty===Tn(e.reg)?'':n.cty) + '</em>' + esc(n.name) + '</span><span class="eks">' + evChips(e, 3) + '</span>' + (bits.length ? '<span class="ea">' + esc(bits.join(' · ')) + '</span>' : '') + '</div>'; }
  function dkDays(list, past) { var html = '', last = ''; list.forEach(function (e) { if (e.d !== last) { html += (last ? '</div>' : '') + '<div class="cday"><h4>' + mmdd(e.d) + ' ' + wday(e.d) + '</h4>'; last = e.d; } html += dkEvLine(e, past); }); return html ? html + '</div>' : ''; }
  function dkCal() {
    if (!CAL) return; var now = dkNowBJ(), today = now.slice(0, 10);
    var isPast = function (e) { return e.t ? (e.d + ' ' + e.t) <= now : e.d < today; }, ord = function (a, b) { var ka = a.d + ' ' + (a.t || '99:99'), kb = b.d + ' ' + (b.t || '99:99'); return ka < kb ? -1 : ka > kb ? 1 : 0; };
    var next = CAL.items.filter(function (e) { return !isPast(e) && days(today, e.d) <= 14; }).sort(ord), past = CAL.items.filter(function (e) { return isPast(e) && days(e.d, today) <= 7; }).sort(ord).reverse();
    if (!next.length && !past.length) { $('s-cal').hidden=true;return; }
    $('s-cal').hidden = false;
    var key = next.filter(function (e) { return e.imp === 3; })[0] || next.filter(function (e) { return e.imp >= 2; })[0] || null;
    $('dashEvent').textContent = key ? mmdd(key.d) + ' ' + (key.t || DKT.tbd) + '　' + dkEv(key).cty + ' ' + dkEv(key).name : DKT.noNext;
    $('calHead').textContent = key ? DKT.nextT + '：' + mmdd(key.d) + ' ' + (key.t || DKT.tbd) + (key.t ? '（' + DKT.bj + '）' : '') + ' ' + dkEv(key).cty + ' ' + dkEv(key).name : DKT.noNext;
    $('calSub').textContent = DKT.nowBJ(now) + ' · ' + DKT.snap(S.asOfBJ || S.asOf) + (key && key.ks && key.ks.length ? ' · ' + key.ks.map(function (k) { return hasOwn(RK, k) ? RK[k].a.name : k; }).join('、') : '');
    $('calNextT').textContent = DKT.defT; $('calPastT').textContent = DKT.pastT;
    var imp = next.filter(function (e) { return e.imp >= 2; });
    $('calNext').innerHTML = (imp.length ? dkDays(imp, false) : '<p class="rv">' + esc(DKT.noNext) + '</p>') + (next.length ? '<details class="dk-all"' + (dk.calOpen ? ' open' : '') + '><summary>' + esc(DKT.allT(next.length)) + '</summary>' + dkDays(next, false) + '</details>' : '');
    var pimp = past.filter(function (e) { return e.imp >= 2; });
    $('calPast').innerHTML = (pimp.length ? dkDays(pimp, true) : '') + (past.length ? '<details class="dk-all"' + (dk.calPastOpen ? ' open' : '') + '><summary>' + esc(DKT.pastAll(past.length)) + '</summary>' + dkDays(past, true) + '</details>' : '');
    $('calNote').textContent = DKT.calNote(CAL.src, CAL.items.length);
    deskCalendar(next,past,key);
    $('s-cal').querySelectorAll('details.dk-all').forEach(function (d, i) { d.addEventListener('toggle', function () { if (d.closest('#calNext')) dk.calOpen = d.open; else dk.calPastOpen = d.open; }); });
  }
  function dkRender(R) { if (!DESK) return; dkMatrix(R); deskViews(); deskLists(); renderDashboard(R, cur.M); dkTocSync(); dkSpy(); }
  /* Desktop presentation only. No edits to the snapshot, scores or attribution engine. */
  function deskText(zh,en){return LANG==='en'?en:zh}
  function deskPrepare(){
    var brand=document.querySelector('#dkToc .dk-tt');
    brand.innerHTML='<svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true"><rect width="26" height="26" rx="7" fill="#20529a"/><path d="M5 17l5-7 5 4 6-8" stroke="white" fill="none" stroke-width="1.8" stroke-linejoin="round"/><circle cx="21" cy="6" r="2.4" fill="#ffcd44"/></svg>'+esc(DKT.brand);
    $('dkMoreBox').prepend($('keys'));
    setupDashboard();
    var nt=document.querySelector('.dk-views>.dk-note');
    var detail=dkMk('details',null,'dk-guide','<summary>'+deskText('标签说明','Labels')+'</summary>');
    nt.replaceWith(detail);detail.appendChild(nt);
    var news=$('newsGrid'),rest=dkMk('details','otherNews','dk-guide','<summary></summary><div class="ngrid" id="newsList"></div>');
    news.after(rest);rest.appendChild($('newsNote'));
    $('calSub').after(dkMk('div','nextBrief'));
    $('calNote').before(dkMk('details','calGuide','dk-guide','<summary>'+deskText('来源与口径','Sources')+'</summary>'));
    $('calGuide').appendChild($('calNote'));
    $('calPastT').hidden=true;$('calNextT').hidden=true;
    $('dkTodayBox').appendChild(dkMk('details','todayGuide','dk-guide','<summary>'+deskText('变化口径','Method')+'</summary><div></div>'));
    document.querySelectorAll('#app>.screen:not(.hero)>.wrap>.eyebrow>b').forEach(function(b){if(/^\d+$/.test(b.textContent))b.hidden=true;});
  }
  function deskViews(){
    var box=$('dkViews'),opened=Array.from(box.querySelectorAll('details[open]')).map(function(x){return x.dataset.key});
    dkViews();
    box.querySelectorAll('details').forEach(function(el,i){
      var top=el.querySelector('.rc-top'),d=top.querySelector('.dt'),who=top.querySelector('.who'),sum=top.querySelector('.rc-sum'),cs=el.querySelector('.rc-cs'),drop=el.querySelector('.rc-drop'),orig=el.querySelector('.rc-txt');
      el.dataset.key=who.textContent+d.textContent+i;el.open=opened.indexOf(el.dataset.key)>=0;
      orig.prepend(top.cloneNode(true)); if(drop)orig.prepend(drop);
      var author=who.textContent; if(i===0)document.querySelector('.dk-ch h3').textContent=deskText('最近五期观点','Latest views')+' · '+author;
      top.textContent='';top.appendChild(d);
      if(author!=='Driven')top.appendChild(who);
      var groups=Array.from(cs.querySelectorAll('.cg'));
      if(groups.length===1 && groups[0].querySelector('.dn'))groups[0].style.gridColumn='2';
      var flip=[];
      cs.querySelectorAll('.cl').forEach(function(tag){
        var badge=tag.querySelector('.ct'),label=tag.firstChild.textContent;
        if(badge&&el.classList.contains('first'))flip.push(badge.textContent+(LANG==='en'?' ':'')+(tag.classList.contains('up')?TXT.up:TXT.dn)+' '+label);
        if(badge){tag.title=badge.textContent;badge.remove()}
        var mark=tag.querySelector('.mk');if(mark&&mark.textContent==='·')mark.remove();
      });
      if(el.classList.contains('first')){
        if(drop)flip.push(DKT.drop+' '+Array.from(drop.querySelectorAll('.cl')).map(function(x){return x.textContent}).join(deskText('、',', ')));
        var heading=dkMk('div',null,'dk-summary');
        heading.textContent=(flip.join('  ·  ')||deskText('详见原文','See full text'));el.before(heading);
        el.before(dkMk('div',null,'dk-labels','<span>'+deskText('日期','Date')+'</span><b>↑ '+TXT.up+'</b><b>↓ '+TXT.dn+'</b>'));
      }
    });
  }
  function deskLists(){
    var box=$('today'),notes=$('todayGuide').lastElementChild;
    if(box.querySelector('.tp-n')){
      if(LANG==='en')box.querySelectorAll('.t3').forEach(function(n){n.textContent=n.textContent.replace('Previous state ','').replace('period(s)','sessions')});
      notes.textContent='';box.querySelectorAll('.tp-n').forEach(function(n){notes.appendChild(n)});
      var summary=box.querySelector('.tp-s');if(summary)box.querySelector('.tp-h').after(summary);
      var details=box.querySelector('details');if(details){details.open=!!dk.moreToday;details.ontoggle=function(){if(this.isConnected)dk.moreToday=this.open}}
    }
    if(LANG==='zh')document.querySelectorAll('#dkNewsBox .ns a').forEach(function(a){if(a.textContent.endsWith(' · '+mmdd(NEWS.date)))a.textContent=a.textContent.split(' · ')[0]+' ↗'});
    $('dashHeadline').textContent=$('newsHead').textContent;
    $('dkNewsBox').hidden=$('s-news').hidden;$('dkCalBox').hidden=$('s-cal').hidden;
    $('dk-a-news').hidden=$('dkNewsBox').hidden&&$('dkCalBox').hidden;
    var grid=$('newsGrid'),list=$('newsList'),extra=$('otherNews');
    if(grid.children.length>3){
      list.textContent='';while(grid.children.length>3)list.appendChild(grid.children[3]);
    }
    extra.querySelector('summary').textContent=(list.children.length?deskText('其余报道 ','More stories ')+list.children.length+'  ·  ':'')+deskText('说明','Notes');
  }
  function deskCalendar(next,past,key){
    var keylist=next.filter(function(x){return x.imp>=2 && x!==key}).slice(0,2);
    $('nextBrief').innerHTML=keylist.map(function(ev){var n=dkEv(ev);return '<div><b>'+esc(mmdd(ev.d)+' '+(ev.t||DKT.tbd))+'</b><span>'+esc(n.cty+' '+n.name)+'</span><span class="eks">'+evChips(ev,3)+'</span></div>'}).join('');
    if(!key && next.length)$('calHead').textContent=deskText('未来两周暂无重点事件，全部日程见下方','No key events. See full calendar below.');
    ['calNext','calPast'].forEach(function(id,i){
      var box=$(id),all=box.querySelector('details');box.replaceChildren();if(!all)return;
      var sm=all.querySelector('summary'),label=sm.textContent;
      if(i&&LANG==='zh')label='全部 '+past.length+' 条';
      function sync(){
        if(i)dk.calPastOpen=all.open;else dk.calOpen=all.open;
        sm.textContent=all.open?deskText('收起','Collapse')+' · '+(i?DKT.pastT:deskText('未来两周','Next 14 days'))+' ('+(i?past:next).length+')':(i?DKT.pastT+' · ':'')+label;
      }
      all.addEventListener('toggle',sync);sync();box.appendChild(all);
    });
  }

  if (DESK) {dkBuild();deskPrepare();}
  /* ==== DK_END ==== */
  function setupBond() {
    BXD = bxPrep(); CNY=cnPrep(); baSetup();
    var box = $('s-bond'); if (!box) return;
    box.addEventListener('click', function (ev) {
      var e = ev.target, n = 0;
      while (e && e !== box && n++ < 8) {
        if (e.getAttribute && e.getAttribute('data-m')) { bxMode = e.getAttribute('data-m'); renderBond(cur.R); return; }
        if (e.getAttribute && e.getAttribute('data-k') && e.tagName === 'TR') { openDrawer(e.getAttribute('data-k')); return; }
        e = e.parentNode;
      }
    });
  }

  /* ---------- 启动 ---------- */
  var cur = {};
  function refresh() {
    cur.R = compute();
    cur.M = market(cur.R);
    RK = {};
    cur.supplement = compute(cnHistories);
    cur.R.concat(cur.supplement).forEach(function (x) { RK[x.a.k] = x; });
    renderHero(cur.R, cur.M);
    renderGroups(cur.R);
    renderQuad(cur.R); renderQuadList(cur.R);
    renderHeat(cur.R);
    showClimate();
    if (!cur.RB) showRules();
    renderNews(cur.R); renderVal(cur.R); renderSent(cur.R); renderTable(cur.R); renderBond(cur.R); renderCal();
    dkRender(cur.R);
    renderChina();
    if (drK) openDrawer(drK);
    if (window.__ctrlMeasure) window.__ctrlMeasure();
  }
  scopeControl('climScope',s=>{climateScope=s;showClimate()});
  scopeControl('ruleScope',s=>{ruleScope=s;showRules()});
  setupDist(); setupTrack(); setupCtrl(); setupLang(); setupBond();
  renderWinBtns(); renderFilters(); renderHeatTabs(); renderRuleBtns(); renderFail(); renderOpinion(); renderRules(); renderFoot(); renderKeys(); setupExt();
  renderMacro();
  refresh(); renderLong(); if(DESK){dkTocSync();dkSpy();}
  function openBondLink(){
    const k=location.hash.slice(6);
    if(location.hash.startsWith('#bond-') && (BA_ORDER.includes(k)||CNY?.order.includes(k))) openDrawer(k);
    if(location.hash==='#cnIncome' && $('cnIncome')){
      closeDrawer();
      requestAnimationFrame(()=>$('cnIncome').scrollIntoView({behavior:'instant'}));
    }
  }
  openBondLink();
  window.addEventListener('hashchange',openBondLink);
  if (location.hash === '#s-china') requestAnimationFrame(()=> $('s-china').scrollIntoView({behavior:'instant'}));
  paintBg(); setupReveal(); setupScroll(); setupDots(); setupTone(); setupTips();
  var rz;
  window.addEventListener('resize', function () { clearTimeout(rz); rz = setTimeout(function () { renderQuad(cur.R); renderHeat(cur.R); showClimate(); renderRule(cur.chartRB); renderLong(); renderTrack();
    renderMacro(); renderNews(cur.R); renderVal(cur.R); renderCal(); dkRender(cur.R); if (drK) { drawDChart(RK[drK]); if (CNY?.by[drK] || (BXD && hasOwn(BXD.by, drK))) drawBondCharts(drK); } }, 180); });
})();
