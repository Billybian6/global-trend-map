# 全球趋势地图 · 版本记录

[当前看板](https://billybian6.github.io/global-trend-map/?lang=zh) · [桌面布局](https://billybian6.github.io/global-trend-map/?lang=zh&layout=desk) · [发布分支历史](https://github.com/Billybian6/global-trend-map/commits/workbench/)

界面版本、行情日期和 Driven 的平台版本是三件事。每次发布保留 Git 标签、相对上一版的改动、数据口径和 Driven 交付状态。标签链接指向该次提交，不随分支后续提交变动。

## v45 · 2026-12-28 · 按阅读顺序整理桌面版

- 桌面版顺序改为总览、新闻与日历、观点，新闻和观点默认展开。中国市场、全部资产、利率、观点验证、回测等收在“展开更多”里；点目录或链接会自动展开，按钮选择会记住。
- “今日变化”把刚过临界线（跨档但分数变动不足 0.1）的项目单独收起，总数和热力图标记不变。
- Driven 观点旁注明口径：48 类（不含中债 ETF）、1/3/6/12 个月复合，与看板当前口径的数字不能直接比。观点原文未改。
- 手机版布局不变。行情、观点数据未改。已生成 UI 包，未同步到 Driven。

## v44 · 2026-12-22 · 恢复趋势地图

[源码](https://github.com/Billybian6/global-trend-map/tree/v44-map) · [Driven 包](https://raw.githubusercontent.com/Billybian6/global-trend-map/v44-map/handoff/driven-ui.zip) · [同步提示词](handoff/Driven-prompt.txt)

- v43 决策模块已由 b3721f7 回退。本次移除 v42 模拟盘、账本嵌入与日更依赖。历史记录留在 v42-paper。除版本号外页面与 v41-sync 逐字节一致；主行情、观点和中国市场补充均截至 2026-12-21。
- Driven 平台路径 /v34/，app.js 对应 v33-original。主快照一致，48 个共同资产在四个单月档窗口的页面分数和分档均一致。已备包，未替换 Driven 生产模板。

## v42 · 2026-12-22 · 策略模拟盘

[历史文件](https://github.com/Billybian6/global-trend-map/blob/v42-paper/index.html) · [源码](https://github.com/Billybian6/global-trend-map/tree/v42-paper)

- 以 Driven 2026-12-21 收盘快照启动样本外账本，历史回放另列。中英文桌面与移动版支持切换策略、查看冻结目标及实持、逐日对照净值和查看风险监控。
- 保留 V2 策略参数。修正收盘实持与成本入账时点，按同一快照的相邻复权价格结算，纯多轨缓冲后再核验仓位上限。账本 schema 2 采用完整 SHA-256，构建校验日期和链条。
- 仅独立版更新，Driven 回迁包保持 v41，不向平台写入数据。

## v41 · 2026-12-22 · 收盘快照同步

[观点准不准](https://billybian6.github.io/global-trend-map/?lang=zh&layout=desk&v=41#s-track) · [源码](https://github.com/Billybian6/global-trend-map/tree/v41-sync)

- 同步 Driven 2026-12-21 收盘行情、观点与新闻，保留本版界面和中债模块；不向 Driven 回写。12 月 22 日北京时间 13:51 完成 Wind WSD、EDB 增量查询，重叠日核对后更新 8 只中债 ETF、风格、利率、资金与现金基准。滚动窗口以首日 100 重定现金指数。FRED DFEDTARU、DFEDTARL 核对美联储区间至 12 月 21 日。
- 新增 tests/sync.cjs：比较内嵌快照、桌面行情日期、观点日期、两个方向的判断数和中债表。每期推送只更新数据与构建产物，界面版本独立编号。

## v40 · 2026-12-21 · 中债 ETF 归因与利率联动

[看板](https://billybian6.github.io/global-trend-map/?lang=zh&v=40#cnIncome) · [源码](https://github.com/Billybian6/global-trend-map/tree/v40-cny-attribution) · [Driven UI 包](https://raw.githubusercontent.com/Billybian6/global-trend-map/v40-cny-attribution/handoff/driven-ui.zip)

- 8 只境内 ETF 接入海外债同款详情，新增分红、价格、DR001 超额、DR007 环境、久期与信用利差代理、趋势对比和分歧历史。转债保留可观测收益和相对现金，不估纯债久期。行情截至 2026-12-18。
- v39 样本、整体信号和回测不变；新增按交易日链接的派生数据，处理两次份额折算。已准备可回迁 UI 包，未更新 Driven 原址。

## v39 · 2026-12-21 · A债进入主样本

[看板](https://billybian6.github.io/global-trend-map/?lang=zh&v=39) · [源码](https://github.com/Billybian6/global-trend-map/tree/v39-cn-bonds) · [Driven UI 包](https://raw.githubusercontent.com/Billybian6/global-trend-map/v39-cn-bonds/handoff/driven-ui.zip)

- 境内 8 只债券 ETF 独立成组，合计 56 项主资产、2 项风格观察。重算全局趋势、变化、象限、月末热图、量化信号及规则曲线，新增三个样本切换和八张中债利率卡。
- 数据截至 2026-12-18。上市前和波动窗口不足不补信号，20 年静态历史仍为原 48 项基准。已生成 UI 包，未同步到 Driven。

## v38 · 2026-12-21 · 中国市场与全球资产共用趋势组件

[直达专页](https://billybian6.github.io/global-trend-map/?lang=zh&v=38#s-china) · [源码](https://github.com/Billybian6/global-trend-map/tree/v38-china-trends) · [Driven UI 包](https://raw.githubusercontent.com/Billybian6/global-trend-map/v38-china-trends/handoff/driven-ui.zip)

- 首页热力图、全球矩阵、移动分组和资产详情增加四项风格与债券 ETF 观察，统计与回测仍按原 48 项。
- 用可交互的相对走势、热力图、期限与利差图、逐日平价债收益拆解替代文字卡和常驻表格。原六个区间的股债差和归因口径不变。
- Wind 与 Driven 快照截至 2026-12-18。Driven 原站未替换。

## v37 · 2026-12-21 · 中国市场与中债归因

[直达专页](https://billybian6.github.io/global-trend-map/?lang=zh&v=37#s-china) · [源码](https://github.com/Billybian6/global-trend-map/tree/v37-china) · [Driven UI 包](https://raw.githubusercontent.com/Billybian6/global-trend-map/v37-china/handoff/driven-ui.zip)

- A股、港股、中概分列，原大类权重不变。补充大小盘、成长价值、国债期限曲线、国开债 ETF、AAA 企业债利差与股债相对收益。
- Wind EDB / WSD 与主表均截至 2026-12-18。中债拆解为平价债模型，不是实盘。双语桌面、移动、离线包支持六个区间，Driven 原站未替换。

## v36 · 2026-12-21 · 桌面首页重构

[源码与离线版](https://github.com/Billybian6/global-trend-map/tree/v36-dashboard) · [与 v35.2 比较](https://github.com/Billybian6/global-trend-map/compare/v35.2-formula...v36-dashboard) · [Driven UI 包](https://raw.githubusercontent.com/Billybian6/global-trend-map/v36-dashboard/handoff/driven-ui.zip)

- 新增桌面首页模块：按标的或大类等权切换方向分布，概括标题按占比过半判断。增加近 63 个交易日的强度走势、历史分布与当前值标记。
- 热力图按组呈现 48 个标的，变化圆点和右侧前后值对比共用原变化明细。支持仅突出变化、联动悬停、点击详情、键盘操作。最新观点独立，折叠历史、新闻、日历和文字解读。
- 仅调整桌面首页。沿用 2026-12-18 收盘快照、五档阈值、单选与自定义观察、复合打分、债券归因和独立回测。Driven 仅打包，不代表原址已更新。

## v35.2 · 2026-12-21 · 趋势度公式

[源码与离线版](https://github.com/Billybian6/global-trend-map/tree/v35.2-formula) · [与 v35.1 比较](https://github.com/Billybian6/global-trend-map/compare/v35.1-desk...v35.2-formula) · [Driven UI 包](https://raw.githubusercontent.com/Billybian6/global-trend-map/v35.2-formula/handoff/driven-ui.zip)

- 计算方法第一项改用分式和求和式展示单周期、等权复合趋势度，说明符号、交易日数和固定起点。支持中英文、窄屏换行和离线显示。
- 评分、回测、快照不变。已重建 Driven 包，未发布到平台。

## v35.1 · 2026-12-21 · 窄窗桌面布局

[源码与离线版](https://github.com/Billybian6/global-trend-map/tree/v35.1-desk) · [与 v35 比较](https://github.com/Billybian6/global-trend-map/compare/v35-windows...v35.1-desk) · [Driven UI 包](https://raw.githubusercontent.com/Billybian6/global-trend-map/v35.1-desk/handoff/driven-ui.zip)

- 修复强制桌面模式下窄窗口工具栏折行；方向分布独立成行，矩阵可在表内横向滚动。新增 910 像素中英文工具栏和自定义窗口测试。
- 继承 v35（f05d006）全部功能，计算及快照不变。已重建 Driven 包，未发布到平台。

## v35 · 2026-12-21 · 观察与回测分离

[源码与离线版](https://github.com/Billybian6/global-trend-map/tree/v35-windows) · [与 v34 比较](https://github.com/Billybian6/global-trend-map/compare/v34-bonds...v35-windows) · [Driven UI 包](https://raw.githubusercontent.com/Billybian6/global-trend-map/v35-windows/handoff/driven-ui.zip)

- 继承 main 的 PR #1 合并记录（12d6159），基于 v34；行情仍截至 2026-12-18，未改快照、观点和历史收益序列。
- 默认 3 个月单选。新增 1 周、任意交易日数、年初至今、指定起始日。复合模式默认四个月度窗口等权，可调整。矩阵按组内趋势度降序，保留五个参考周期。
- 规则回测单独选择窗口；观点跟踪中的规则基准使用这组参数。固定起点不显示滚动三年分位。20 年历史和象限坐标不随顶部选窗改变。
- 已核对 Driven 线上 v33 的脚本与原始基线；用线上 data.js 在本地验证包含 v34、v35 的界面包。此记录不是 Driven 上线确认。同步和回滚见 [交付说明](handoff/README.md)。

## v34 · 2026-12-20 · 债券详情

[标签 v34-bonds](https://github.com/Billybian6/global-trend-map/tree/v34-bonds) · 5de27b6。7 只债券 ETF 的实际总收益、现金对比、价格与分红贡献、利率环境及政策联动；修复手机英文详情溢出。行情截至 2026-12-18。

## v33 · 2026-12-20 · 导出基线

[原始基线](https://github.com/Billybian6/global-trend-map/tree/v33-original) · 40fce5d。导入 Driven 导出并移除外部统计。 [工作基线](https://github.com/Billybian6/global-trend-map/tree/v33-workbench) · 1fa21fd。保留离线构建与独立 UI 交付流程。行情截至 2026-12-18。
