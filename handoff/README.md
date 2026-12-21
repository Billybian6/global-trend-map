# Driven 同步说明

本目录的 driven-ui.zip 仅含页面模板 index.html（内嵌样式）和 app.js。v40 包已含 v34 债券详情和 v35 系列的窗口、公式改动，不需要逐版升级。**不要上传仓库根目录的 index.html 作为生产模板**，它内嵌旧行情。

## 本版可交给 Driven 的更新说明

请更新已有的 Global Trend Map，保留原看板地址、分享设置、现有数据源、最新 data.js 和日更任务。先备份当前页面与生成模板，对比线上脚本与 v33 基线；如已有其他改动，请保留并合并差异。将同一版本包里的 index.html 与 app.js 同步到生成模板和页面产物，不要只改今天的产物。仍按 data.js → app.js 的顺序加载。先预览，再发布，最后检查原地址和下一次日更后的页面。

验收：页面标注 v40；桌面首屏可见方向分布、趋势强度、历史分位、按组热力图与今日变化。对照全球资产矩阵核分数，对照“展开解读与变化明细”核圆点；点击查看资产详情。确认观点、新闻与日历可展开，观点摘要不随观察窗口变化；计算方法第一项可见单周期分式和等权复合求和式；新访问默认仅选 3 个月；切换 1 周、40 交易日、年初至今、指定日期、复合时，规则回测不变；独立调整规则窗口，观察分数不变。桌面中英文可用，手机可进入中国市场；SHY 等债券的总收益和利率联动还在。行情日期应等于平台最新数据日期，而不是 Git 离线快照日期。保留最近一次已验证的生产 UI，回退时仅恢复模板和 UI，不回退行情。

中国市场：检查 #s-china 直达、首页补充色块、矩阵、六个区间和各图表滑动读数。app.js 内含截至 2026-12-18 的中国市场补充统计、归一化走势与利率变化，不含主行情。新一期请在 data.js 的 SNAPSHOT.china 提供同结构、对齐日期的统计（参考仓库 data/china.json 和 china_snapshot.py），其中 axis 必须和 px.dates 一致，indexed、fresh 和 shifts 使用 v39 格式，否则显示未对齐。股债比较使用两只后复权 ETF；平价债归因不能改标为 ETF 实际归因。

A债：请勿将这 8 只 ETF 再添加到主表，应用在计算信号前按日期及代码校验并合并；不匹配则不并入。仅风格为补充。检查海外债和 A债分列，趋势象限、月度热图和资产体检可筛选 A债；整体趋势和规则回测切换三种样本，利率页显示中国国债和信用利差。20 年历史保留原基准。

中债详情：外部提供 SNAPSHOT.china 时，同时在 SNAPSHOT.china.bonds 提供 cny_bonds.py 的派生结果，asOf 必须匹配，boardChecked 与 china.checked 一致。若缺失或过期，不混入内置旧归因。验收 #cnIncome、#bond-511260.SH、手机债券市场切换、信用利差及转债例外；海外债仍使用 SGOV。不要上传原始 Wind 序列。

## 版本对应

- [v40 固定包](https://raw.githubusercontent.com/Billybian6/global-trend-map/v40-cny-attribution/handoff/driven-ui.zip)；中债 ETF 收益、资金环境与趋势分析，未同步至 Driven。


- [v39 固定包](https://raw.githubusercontent.com/Billybian6/global-trend-map/v39-cn-bonds/handoff/driven-ui.zip)；A债与利率卡片，未同步至 Driven。

- [v38 固定包](https://raw.githubusercontent.com/Billybian6/global-trend-map/v38-china-trends/handoff/driven-ui.zip)；中国市场热力图、矩阵、走势和归因，未同步至 Driven。
- [v37 固定包](https://raw.githubusercontent.com/Billybian6/global-trend-map/v37-china/handoff/driven-ui.zip)；中国市场和中债归因，已打包，未同步至 Driven。

- [v36 固定包](https://raw.githubusercontent.com/Billybian6/global-trend-map/v36-dashboard/handoff/driven-ui.zip)；桌面首页，已打包，未同步至 Driven。
- [v35.2 固定包](https://raw.githubusercontent.com/Billybian6/global-trend-map/v35.2-formula/handoff/driven-ui.zip)；仅打包，尚未同步到 Driven。
- [v35.1 固定包](https://raw.githubusercontent.com/Billybian6/global-trend-map/v35.1-desk/handoff/driven-ui.zip)；2026-12-21 核验的平台页面为 v33。提交 Git 不会自动修改平台。
- 平台侧如生成独立版本号，按「平台版本、Git 标签、实际提交、数据日期、验证时间」登记。没有实际验证时仅标为已打包或待发布。
- 跨版本迁移：取所需 Git 标签或提交，核对该版本 src/ 与根页面的一致性；同版本构建的包配合平台最新数据测试。若只有根页面变更，先把差异合回源文件，避免下一次构建丢失。
