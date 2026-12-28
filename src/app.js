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
  /* INSERT_CHINA_DATA */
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
    viewBasis: '按 48 类 · 四周期复合，与上方口径不同',
    viewBasisLong: 'Driven 观点里的数量、趋势度和分位按 48 类（不含中债 ETF）、1/3/6/12 个月等权复合计算。上方看板按右上角所选口径（默认 56 类、3 个月），两处数字不能直接比。',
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
    viewBasis: '48 assets, 4-window blend; differs from the board',
    viewBasisLong: 'Counts, scores and percentiles in Driven’s views use 48 assets (no CNY bond ETFs) and an equal blend of the 1, 3, 6 and 12-month windows. The board above follows the selector at top right (default 56 assets, 3 months), so the two sets of numbers are not comparable.',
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
  /* INSERT_WINDOWS */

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
    $('opMeta').textContent = v.date + ' · ' + (me ? TXT.opByMe : TXT.opByDriven + ' · ' + TXT.viewBasis);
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
  /* INSERT_BOND_VIEW */
  /* INSERT_CNY_VIEW */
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
    groups: [['今日速览', [['市场总览', 's-hero'], ['新闻与日历', 'dk-a-news'], ['最新观点', 'dk-a-views'], ['A股、港股与中债','s-china']]],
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
    groups: [['Today', [['Market overview', 's-hero'], ['News & calendar', 'dk-a-news'], ['Latest views', 'dk-a-views'], ['China markets','s-china']]],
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
    dashboardReveal(el);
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
    var items = dkItems().filter(function (a) { return !dashboardHidden(dkTarget(a)); }), off = dkBarH() + 32, act = items[0] || null;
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
  /* INSERT_CHINA */
  /* INSERT_DASHBOARD */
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
    const target=DESK && location.hash ? document.getElementById(location.hash.slice(1)) : null;
    if(dashboardReveal(target)) requestAnimationFrame(()=>target.scrollIntoView({behavior:'instant'}));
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
  function redraw() { renderQuad(cur.R); renderHeat(cur.R); showClimate(); renderRule(cur.chartRB); renderLong(); renderTrack();
    renderMacro(); renderNews(cur.R); renderVal(cur.R); renderCal(); dkRender(cur.R); if (drK) { drawDChart(RK[drK]); if (CNY?.by[drK] || (BXD && hasOwn(BXD.by, drK))) drawBondCharts(drK); } }
  window.addEventListener('resize', function () { clearTimeout(rz); rz = setTimeout(redraw, 180); });
})();
