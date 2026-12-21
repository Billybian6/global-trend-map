# Driven 同步说明

本目录的 driven-ui.zip 仅含页面模板 index.html（内嵌样式）和 app.js。v36 包已含 v34 债券详情和 v35 系列的窗口、公式改动，不需要逐版升级。**不要上传仓库根目录的 index.html 作为生产模板**，它内嵌旧行情。

## 本版可交给 Driven 的更新说明

请更新已有的 Global Trend Map，保留原看板地址、分享设置、现有数据源、最新 data.js 和日更任务。先备份当前页面与生成模板，对比线上脚本与 v33 基线；如已有其他改动，请保留并合并差异。将同一版本包里的 index.html 与 app.js 同步到生成模板和页面产物，不要只改今天的产物。仍按 data.js → app.js 的顺序加载。先预览，再发布，最后检查原地址和下一次日更后的页面。

验收：页面标注 v36；桌面首屏可见方向分布、趋势强度、历史分位、按组热力图与今日变化。对照全球资产矩阵核分数，对照“展开解读与变化明细”核圆点；点击查看资产详情。确认观点、新闻与日历可展开，观点摘要不随观察窗口变化；计算方法第一项可见单周期分式和等权复合求和式；新访问默认仅选 3 个月；切换 1 周、40 交易日、年初至今、指定日期、复合时，规则回测不变；独立调整规则窗口，观察分数不变。桌面中英文可用，原移动布局不改；SHY 等债券的总收益和利率联动还在。行情日期应等于平台最新数据日期，而不是 Git 离线快照日期。保留最近一次已验证的生产 UI，回退时仅恢复模板和 UI，不回退行情。

## 版本对应

- [v36 固定包](https://raw.githubusercontent.com/Billybian6/global-trend-map/v36-dashboard/handoff/driven-ui.zip)；桌面首页，已打包，未同步至 Driven。
- [v35.2 固定包](https://raw.githubusercontent.com/Billybian6/global-trend-map/v35.2-formula/handoff/driven-ui.zip)；仅打包，尚未同步到 Driven。
- [v35.1 固定包](https://raw.githubusercontent.com/Billybian6/global-trend-map/v35.1-desk/handoff/driven-ui.zip)；2026-12-21 核验的平台页面为 v33。提交 Git 不会自动修改平台。
- 平台侧如生成独立版本号，按「平台版本、Git 标签、实际提交、数据日期、验证时间」登记。没有实际验证时仅标为已打包或待发布。
- 跨版本迁移：取所需 Git 标签或提交，核对该版本 src/ 与根页面的一致性；同版本构建的包配合平台最新数据测试。若只有根页面变更，先把差异合回源文件，避免下一次构建丢失。
