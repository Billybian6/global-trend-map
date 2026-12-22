# Driven 同步说明 · v44

[可直接复制的提示词](Driven-prompt.txt) · [固定 UI 包](https://raw.githubusercontent.com/Billybian6/global-trend-map/v44-map/handoff/driven-ui.zip) · [对照页面](https://billybian6.github.io/global-trend-map/?lang=zh&v=44)

2026-12-22 18:31–18:34 北京时间，取自 [Driven 原址](https://driven.ai/board/global-trend-map) 的实际页面、脚本和 data.js，与本次交付包进行浏览器对照。平台资源路径 /v34/ 不是仓库的 v34-bonds。原址尚未更新。

| 项目 | Driven 原址 | v44 交付包 |
| --- | --- | --- |
| 主快照 | 12 月 21 日收盘，48 项、1008 日，12 期观点、2 期回看 | 使用同一份外部 data.js，主快照逐字段相同 |
| 桌面首页 | 强度、方向、最近观点等摘要 | 分组热力图和当日变化前置，保留可展开的原内容 |
| 观察窗口 | 默认 1/3/6/12 月复合 | 默认 3 月、另有周、自定义、复合及独立回测窗口 |
| 样本 | 48 项 | 56 项主样本，另 2 项风格观察，矩阵 58 行 |
| 中国市场 | 原中国组 | 分列 A 股、港股，新增风格、股债比较、8 只中债 ETF 及利率联动 |
| 海外债 | 原收益来源及模型分析 | 扩展 7 只 ETF 交互详情、区间联动、现金和利率对照 |
| 规则回测、观点验证、20 年历史 | 有 | 保留；没有策略模拟盘或投资日记 |

同一快照下逐次单选 1、3、6、12 个月，原 48 项的 192 组页面趋势分数与分档完全相同。不同窗口、不同样本的整体强度和分布不应直接比。

仅使用下列免解压文件或 ZIP 内的 index.html、app.js，不能用仓库根页面替换生产模板。主快照由 Driven 先发布，补充由下游同步后再合入页面；详见提示词。请保留实际生产模板和日更任务，日更后再验原地址。v41-sync 与 v44 的 app.js 相同，v42、v43 的模拟盘功能不回迁。

## 免解压交接 · v44-handoff

原始来源：[v44-map 固定标签](https://github.com/Billybian6/global-trend-map/tree/v44-map) 的 `handoff/driven-ui.zip`，SHA-256：`95eb8d063169fb759fb1ed0881cdb97c8142f48b3e86ba57850552cbc5138c7a`。下列两份文件从包内直接提取，未修改编码、换行或内容。无需解压，也不要用仓库根目录文件代替。

| 原文件直链 | 字节 | SHA-256 |
| --- | ---: | --- |
| [index.html](https://raw.githubusercontent.com/Billybian6/global-trend-map/v44-handoff/handoff/driven-ui/index.html) | 113650 | `0ca7a35b8d13a596a8df7dc722b7c52c641520db55e59610245dc975d8353910` |
| [app.js](https://raw.githubusercontent.com/Billybian6/global-trend-map/v44-handoff/handoff/driven-ui/app.js) | 722878 | `4a1f4d31abc7f039b76b2071ecb2f1087f8f4fdf1b6b4beb2512add8f8806949` |

[校验清单](driven-ui/SHA256SUMS) · 在添加任何补充数据前按下载的原始字节逐个校验。UI 可用本次交接提交 SHA 固定下载；每日中国补充数据则必须另行解析 workbench 最新 SHA，不能固定在 UI 版本。

先生成独立预览，待用户确认后再发布到原看板，不改分享设置。

## 历史版本对应

- [v40 固定包](https://raw.githubusercontent.com/Billybian6/global-trend-map/v40-cny-attribution/handoff/driven-ui.zip)；中债 ETF 收益、资金环境与趋势分析，未同步至 Driven。


- [v39 固定包](https://raw.githubusercontent.com/Billybian6/global-trend-map/v39-cn-bonds/handoff/driven-ui.zip)；A债与利率卡片，未同步至 Driven。

- [v38 固定包](https://raw.githubusercontent.com/Billybian6/global-trend-map/v38-china-trends/handoff/driven-ui.zip)；中国市场热力图、矩阵、走势和归因，未同步至 Driven。
- [v37 固定包](https://raw.githubusercontent.com/Billybian6/global-trend-map/v37-china/handoff/driven-ui.zip)；中国市场和中债归因，已打包，未同步至 Driven。

- [v36 固定包](https://raw.githubusercontent.com/Billybian6/global-trend-map/v36-dashboard/handoff/driven-ui.zip)；桌面首页，已打包，未同步至 Driven。
- [v35.2 固定包](https://raw.githubusercontent.com/Billybian6/global-trend-map/v35.2-formula/handoff/driven-ui.zip)；仅打包，尚未同步到 Driven。
- [v35.1 固定包](https://raw.githubusercontent.com/Billybian6/global-trend-map/v35.1-desk/handoff/driven-ui.zip)；2026-12-21 核验的平台页面为 v33。提交 Git 不会自动修改平台。
- 平台侧如生成独立版本号，按「平台版本、Git 标签、实际提交、数据日期、验证时间」登记。没有实际验证时仅标为已打包或待发布。
- 跨版本迁移：取所需 Git 标签或提交，核对该版本 src/ 与根页面的一致性；同版本构建的包配合平台最新数据测试。若只有根页面变更，先把差异合回源文件，避免下一次构建丢失。
