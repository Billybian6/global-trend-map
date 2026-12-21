# 全球趋势地图 · 独立工作版 v35.2

[打开看板](https://billybian6.github.io/global-trend-map/?lang=zh) · [固定桌面版](https://billybian6.github.io/global-trend-map/?lang=zh&layout=desk) · [版本记录](CHANGELOG.md) · [Driven 交付](handoff/README.md)

双击根目录 **index.html** 即可在浏览器中使用，断网也可以。不要直接打开 src/index.html，那是构建模板。无需账号、本地服务或安装依赖。可为下载的 HTML 建立浏览器书签，之后用新版覆盖同路径文件并刷新。窗口宽度达到 1100 像素时进入桌面版，跨断点后要重新加载；窄侧栏会显示移动版。

**这是副本，不是实时行情。** v33 基线数据截至 2026-12-18（快照标记：北京时间 2026-12-19 05:00）。原版交易日更新文案描述的是 Driven 端；本地不执行日更、不生成新观点。日历按打开时的时间判断事件是否到期，不能据此推断行情已更新。点击新闻出处会打开外部网站。文件内含数据和历史观点，注意转发范围。

## 版本和入口

- GitHub Pages 从 workbench 发布。main 已合入 v34（PR #1）。每次修改前先 git fetch origin --tags，核对两个分支和本地差异；已提交到远端的修改可以拉取，未推送的本地文件不会自动出现。保留差异并合并后再构建，不强推。离线文件和 Driven 不会随 Pages 自动更新。
- 每次迭代更新 src/index.html 中的 gtm-version 和 CHANGELOG.md，构建后同时提交源码、根页面与 handoff/driven-ui.zip，并创建对应 Git 标签。核对 Pages 实际内容后记录结果；Driven 只有在原地址验收后才记为已同步。
- 看板来源：用户提供的桌面导出文件（验收文件 v5.html），与 2026-12-20 留存的 v33 验收记录对照。根目录离线基线相对该导出只移除外部 Cloudflare 统计脚本，保留业务脚本、样式、布局和快照；不包含平台账号、分享工具栏或推广浮窗。
- 原导出 SHA-256：c1021fe418605f1164e95096f8081d879b25ed16839480df27cbaac5bdcd143b
- v33 app.js SHA-256：c0727d59b66acf7a816ad98e101e08c96aea6f0f70d9f8e3096c6bde79a889ca
- v33 离线基线 SHA-256：68d93b7201758f24252923b787bfbc38fee844bb6ae42b315b4a49ad9edc5e92
- 如需不改动工作区地另存原版：git show v33-original:index.html > v33.html

## v35.2 · 趋势度公式

[计算方法](https://billybian6.github.io/global-trend-map/?lang=zh&v=35.2#s-rules) 中的单周期和等权复合公式使用原生 MathML，现代浏览器可离线显示。计算逻辑不变。

## v35.1 · 窄窗桌面布局

固定桌面模式下，窄窗口保留单行观察工具栏，方向分布另起一行。默认桌面断点不变。

## v35 · 观察周期

- 点击 1 周、1/3/6/12 个月直接切换（5/21/63/126/252 个交易日）。新访问默认 3 个月，浏览器允许存储时记住选择。点击“复合”进入等权多选，首次选择 1/3/6/12 个月，再点“复合”返回此前单选。旧版多选记录不改变新版默认值。
- “自定义”可输入 1 至快照总交易日数减 1 的整数，或选择年初至今、指定日期。年初至今以上年最后一个交易日收盘为基准；指定日期按当天收盘、非交易日顺延。历史值按同一固定起点逐日计算，未开始时留空。分母仍为截至各日的 252 日波动乘以观察天数平方根。固定起点或有效期数不足时，不展示三年分位。
- 资产矩阵保留五列周期方向。规则回测另有独立多选，初始为原四周期；20 年历史仍是预先计算的四周期，象限固定 1 个月 × 12 个月。债券实际收益区间独立，趋势度归因随观察周期。

## v34 · 债券详情

- 点 SHY、IEF、TLT、TIP、LQD、HYG 或 EMB 进入详情。也可在离线文件地址末尾添加 #bond-SHY 后重新载入，代号可换为其他六只。上部默认近 1 年，支持 1/3/6 个月、1/3 年及全部。总收益按复权价格计算；分红贡献含再投资，不是票息；价格贡献按前一日复权净值加权。超额是收益率之差，单位为百分点，先算差再取整。
- 下部环境图独立选择时间，默认全部。上图可切换累计收益与相对现金，下图对照代表期限美债收益率与联邦基金目标上限。信用债另列 OAS；TIP 展示实际收益率。图上悬停、手机横滑或聚焦后按方向键、Home/End 读数。模型估算、趋势度与方法保留在折叠项。
- data/fomc.json 来源为美联储公开市场操作表与 FOMC 实施说明，2026-12-20 核对。rows 按决议日、实施日、目标下限、目标上限（%）排列，涵盖维持决议。具体原文地址用决议日替换 note 中的 YYYYMMDD。以本次上限相对上次的变化判定升降，从生效日到下次决议生效前，红升绿降、白色维持。不是跨暂停期合并的宏观周期。不使用月均有效利率来反推。
- 政策数据只核至 2026-12-18。之后没有数据的日期标记缺失，不外推。若更新，先核对并追加全部决议（包括不变），更新 through、checked 后重建。回迁 UI 中的 app.js 含该公开利率表，但不含行情快照；生产日更不会自动扩充政策数据。

## 修改和重建

改 src/index.html（页面）、src/style.css（样式）、src/app.js（交互、双语和计算）、src/windows.js（选窗与状态）、src/bond-view.js（v34 债券详情，构建时内嵌到 app.js）。主脚本可按 renderQuad / renderHeat / renderLong / renderTrack / renderMacro / drawBondCharts / dkRender 定位。长期回测 LONGBT 是脚本中的独立历史序列，不能假定随主快照更新。

data/snapshot.json 是可信导出中的 window.SNAPSHOT 对象，不含赋值语句。基线保留 48 类资产、1008 个交易日、11 条观点、2 条回看。需要换数据时，换同结构、口径对齐的完整快照；行情、宏观、日历、观点、债券、译文的独立日期和缺失值需另行核对。不要只改日期。

在根目录执行（构建只用 Python 3 标准库）：

    python3 build.py
    python3 build.py --check

第一条重建根目录 index.html 和 dist/driven-ui.zip，同时更新随 Git 版本保存的 handoff/driven-ui.zip。第二条只读比对源码、单文件与交付包。不要手改生成物。离线副本或之前下载的附件不会自行同步。

## 回迁

仅将 dist/driven-ui.zip 中的 **index.html + app.js** 作为页面候选。它们引用同目录的外部 data.js，页面先读 window.SNAPSHOT，后加载 app.js。保留平台最新 data.js、生产日更任务、分享设置与原地址，不用仓库根目录离线 HTML 替换生产页面。若生产端已改动脚本或数据结构，先与基线比较并合并，再用最新快照预览。包本身不会发布或调用 Driven。上线前留存当时的生产 UI；回滚也只换回该 UI，保留最新快照。

## 验证

可选测试需要 Node.js、playwright-core 和 Chromium（CHROMIUM 可指定路径）。本工作区运行：

    NODE_PATH=/app/node_modules node tests/verify.cjs
    NODE_PATH=/app/node_modules node tests/bonds.cjs
    NODE_PATH=/app/node_modules node tests/windows.cjs
    NODE_PATH=/app/node_modules node tests/compare.cjs ../../artifacts/gtm-v33-qa

第一条使用断网浏览器，检查中英目录、债券、观点、窗口与语言切换、布局断点、沙箱预览和模拟外部 data.js 接入。第二条独立复核 7 只 ETF × 6 个区间的 5 项数据及悬停、触摸、利差缺数和联动。第三条独立复算观察分数、日期边界、刷新记忆和回测隔离；也可在命令末尾传入搭配外部 data.js 的页面路径。第四条是与本工作区线上留档 PNG 的可选对比，按当时相同内容区尺寸去掉 48px 平台顶栏；打开时间、悬停和底部推广浮窗可能产生差异。测试输出在 test-results/。v34 已修正 390px 英文 LQD 抽屉横向溢出。
