# 全球趋势地图 · 独立工作版

双击根目录 **index.html** 即可在浏览器中使用，断网也可以。不要直接打开 src/index.html，那是构建模板。无需账号、本地服务或安装依赖。可为下载的 HTML 建立浏览器书签，之后用新版覆盖同路径文件并刷新。窗口宽度达到 1100 像素时进入桌面版，跨断点后要重新加载；窄侧栏会显示移动版。

**这是副本，不是实时行情。** v33 基线数据截至 2026-12-18（快照标记：北京时间 2026-12-19 05:00）。原版交易日更新文案描述的是 Driven 端；本地不执行日更、不生成新观点。日历按打开时的时间判断事件是否到期，不能据此推断行情已更新。点击新闻出处会打开外部网站。文件内含数据和历史观点，注意转发范围。

## 版本和入口

- 本地 Git：main 和 v33-original 指向原版，workbench 用于继续迭代。没有配置远端、发布或自动同步。导出的 ZIP 不含 .git。
- 看板来源：用户提供的桌面导出文件（验收文件 v5.html），与 2026-12-20 留存的 v33 验收记录对照。根目录离线基线相对该导出只移除外部 Cloudflare 统计脚本，保留业务脚本、样式、布局和快照；不包含平台账号、分享工具栏或推广浮窗。
- 原导出 SHA-256：c1021fe418605f1164e95096f8081d879b25ed16839480df27cbaac5bdcd143b
- v33 app.js SHA-256：c0727d59b66acf7a816ad98e101e08c96aea6f0f70d9f8e3096c6bde79a889ca
- v33 离线基线 SHA-256：68d93b7201758f24252923b787bfbc38fee844bb6ae42b315b4a49ad9edc5e92
- 如需不改动工作区地另存原版：git show v33-original:index.html > v33.html

## 修改和重建

改 src/index.html（页面）、src/style.css（样式）、src/app.js（交互、双语和计算）。主脚本可按 renderQuad / renderHeat / renderLong / renderTrack / renderMacro / drawBondCharts / dkRender 定位。长期回测 LONGBT 是脚本中的独立历史序列，不能假定随主快照更新。

data/snapshot.json 是可信导出中的 window.SNAPSHOT 对象，不含赋值语句。基线保留 48 类资产、1008 个交易日、11 条观点、2 条回看。需要换数据时，换同结构、口径对齐的完整快照；行情、宏观、日历、观点、债券、译文的独立日期和缺失值需另行核对。不要只改日期。

在根目录执行（构建只用 Python 3 标准库）：

    python3 build.py
    python3 build.py --check

第一条重建根目录 index.html 和 dist/driven-ui.zip。第二条只读比对源码构建结果与单文件。不要手改生成物。离线副本或之前下载的附件不会自行同步。

## 回迁

仅将 dist/driven-ui.zip 中的 **index.html + app.js** 作为页面候选。它们引用同目录的外部 data.js，页面先读 window.SNAPSHOT，后加载 app.js。保留平台最新 data.js、生产日更任务、分享设置与原地址，不用仓库根目录离线 HTML 替换生产页面。若生产端已改动脚本或数据结构，先与基线比较并合并，再用最新快照预览。包本身不会发布或调用 Driven。上线前留存当时的生产 UI；回滚也只换回该 UI，保留最新快照。

## 验证

可选测试需要 Node.js、playwright-core 和 Chromium（CHROMIUM 可指定路径）。本工作区运行：

    NODE_PATH=/app/node_modules node tests/verify.cjs
    NODE_PATH=/app/node_modules node tests/compare.cjs ../../artifacts/gtm-v33-qa

第一条使用断网浏览器，检查中英目录、债券、观点、窗口与语言切换、布局断点、沙箱预览和模拟外部 data.js 接入。第二条是与本工作区线上留档 PNG 的可选对比，按当时相同内容区尺寸去掉 48px 平台顶栏；打开时间、悬停和底部推广浮窗可能产生差异。测试输出在 test-results/。保留原版已知的 390px 英文 LQD 抽屉横向溢出 31px，未混入债券改版。
