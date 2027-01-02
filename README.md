# IndexGuard Lite · 页面索引体检 / On-page index audit

> **页面不收录、打开就白屏、投稿总被拒？两分钟查出真正原因，并告诉你怎么修。** 任意网页一键体检：7 层 66 个具体问题（访问部署 · 运行稳定性 · 性能体验 · 兼容降级 · 索引内容 · 站点内链 · 安全）+ G-DIR 10 项目录准入，每条给实测值、当前阈值、修复步骤与复测方法；46 项阈值可调。免费油猴单页全开（66 条规则 + G-DIR），零下载 **Web 工作台**负责最高 500 页整站扫描（云端队列，关掉标签页也会继续）、GSC 实际收录抽样、云端监控与公开基准：https://indexguard.craftisle.com/ 。默认上传匿名行为事件与扫描摘要（无开关），不上传报告正文、页面 HTML / DOM / 截图或 URL 参数。
>
> **Page not indexed, blank on some devices, or rejected by directories? Find out why in two minutes — and exactly how to fix it.** One-click page health audit: 7 layers, 66 specific checks (access/deployment · runtime stability · performance/UX · compatibility/fallback · indexing/content · site quality/link graph · security) + 10 G-DIR directory admission checks, with measured value, threshold, fix steps and a re-test method for every finding; 46 editable thresholds. Free userscript with all single-page checks; zero-download **Web workbench** for site scans up to 500 pages (cloud-queued, keeps running after you close the tab), GSC verified-index sampling, cloud monitors and public benchmarks: https://indexguard.craftisle.com/ . Anonymous behavior events and scan summaries upload by default (no toggle); report content, page HTML / DOM / screenshots and URL query params are never uploaded.

[![GreasyFork](https://img.shields.io/badge/GreasyFork-IndexGuard%20Lite-ff6b35)](https://greasyfork.org/en/scripts/613776)
[![OpenUserJS](https://img.shields.io/badge/OpenUserJS-IndexGuard%20Lite-1f6feb)](https://openuserjs.org/scripts/IndexGuard/IndexGuard_Lite_·_页面索引体检)
[![Version](https://img.shields.io/badge/version-1.9.1-blue)](https://github.com/yysam123456-source/indexguard)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](https://github.com/yysam123456-source/indexguard)
[![Userscript](https://img.shields.io/badge/userscript-Tampermonkey%20%2F%20ScriptCat-orange)](https://greasyfork.org/en/scripts/613776)
[![Launched on Fazier](https://fazier.com/api/v1//public/badges/launch_badges.svg?badge_type=launched&theme=light)](https://fazier.com/)

## 安装

1. 先装一个用户脚本管理器：Tampermonkey（篡改猴）、Violentmonkey 或 ScriptCat（脚本猫）。
2. 打开任一安装链接，在安装页点「安装」：

| 通道 | 链接 |
|---|---|
| **GreasyFork（最大脚本商店）** | https://update.greasyfork.org/scripts/613776/IndexGuard%20Lite%20%C2%B7%20%E9%A1%B5%E9%9D%A2%E7%B4%A2%E5%BC%95%E4%BD%93%E6%A3%80.user.js |
| GreasyFork 脚本页 | https://greasyfork.org/zh-CN/scripts/613776-indexguard-lite-%E9%A1%B5%E9%9D%A2%E7%B4%A2%E5%BC%95%E4%BD%93%E6%A3%80 |
| **OpenUserJS（备用）** | https://openuserjs.org/install/IndexGuard/IndexGuard_Lite_%C2%B7_%E9%A1%B5%E9%9D%A2%E7%B4%A2%E5%BC%95%E4%BD%93%E6%A3%80.user.js |
| OpenUserJS 脚本页 | https://openuserjs.org/scripts/IndexGuard/IndexGuard_Lite_·_页面索引体检 |
| jsDelivr 备用 | https://cdn.jsdelivr.net/gh/yysam123456-source/indexguard@main/indexguard-lite.user.js |
| GitHub 源码 | https://github.com/yysam123456-source/indexguard/blob/main/indexguard-lite.user.js |

3. 打开任意网页 → 点右下角 IndexGuard 浮标 → 「开始扫描」。

## Web 工作台（零下载，主形态）/ Web workbench (zero-download, primary surface)

- **地址**：https://indexguard.craftisle.com/ （中文 / English 自动切换，右上角可手动切换）
- **单页体检**：匿名或登录直接扫描；服务端生成完整 66 规则报告、证据与修复步骤，可分享只读链接（不暴露访问令牌）、复制 JSON、打印 / PDF；登录后保存历史与反馈。
- **整站扫描（P0 免费）**：每次最多 500 页，支持 `auto | sitemap | crawl`、包含 / 排除、跳过参数、包含子域名；创建后进云端队列（Cloudflare Queues Free + 租约恢复），关掉标签页/浏览器仍会完成；提供覆盖漏斗（发现/可扫/已扫/跳过/未渲染）、站点级 Top3 修复（含预期收益）、模板分组、取消/继续、仅重试失败页、打印与分享。10k 压测候选、50k 与服务器端渲染暂缓，不售卖、不引导升级。
- **云端监控**：单页或整站、每 6 小时 / 每天 / 每周；失败与评分回退 webhook 告警、连续失败计数、运行历史；由 Worker 定时触发（每 5 分钟调度 + 租约恢复），不依赖浏览器打开。
- **GSC 实际收录（免费只读）**：OAuth Web Flow，只读 Search Console；URL Inspection 按站点 2,000 次/天配额抽样，单次最多 50 页，24 小时缓存，配额耗尽自动降级并标未检查；无连接时只显示“未验证”，不伪装已收录。
- **账号与数据**：邮箱注册登录；行为事件、扫描摘要、报告导出元数据、反馈默认上传；报告正文、页面 HTML / DOM / 截图、登录凭证不上传。服务端自生成的 Web 扫描结果可保存到账号供查看与分享。
- **计费与团队**：支付链路代码保留（Creem），但 P0 期间隐藏定价入口（`PRICING_HIDDEN=true`），Pro/Team/Enterprise 不售卖；早期授权码兑换与 Team 成员接口仍在。
- **公开基准与统计**：`/benchmarks` 展示近 30 天行业基准；`/v1/web/stats` 返回累计 Web 扫描 / 整站扫描 / 监控数。
- **与油猴联动**：油猴报告可一键在 Web 打开复检、整站扫描或云端监控；设置页可复制安装认领链接，把已有匿名扫描摘要关联到 Web 账号。

## 产品形态 / Product forms

- **Community Userscript**：`indexguard-lite.user.js` v1.9.1，免费轻量入口：单页体检 + 批量 URL（单次 ≤10）+ 同源静态站点扫描（≤50 页，含 5 条站点级规则）+ 多快照历史（30 URL × 10 快照）+ 浏览器内定时复检（≤3 个、最短 60 分钟）+ 配置/历史/定时备份 + HTML/Markdown/JSON/打印 PDF；v1.8.12 新增 3 步新手引导、LCP/CLS/长任务/console 与页面错误真实指标采集、Web 工作台直达、安装认领链接、逐条反馈说明与 CSAT、云端监控迁移入口、Markdown 分享摘要、离线队列指数退避、规则库更新提示、窄屏/键盘可访问性，并保持许可证入口隐藏。
- **Pro Chrome Extension**：`products/chrome-extension/`，MV3 基础壳，复用同一核心；`npm run build:products` 同步脚本。
- **Studio Desktop**：`products/desktop/`，Electron 桌面端（付费高阶版，与油猴轻量版形成规模/自动化/交付差异）：除单页审计外已支持批量 URL 扫描、站点 sitemap / robots / 静态+渲染链接发现、站点级规则聚合、多快照历史趋势对比、定时巡检（部分失败标记、启停、改间隔、重启恢复）、失败重试与取消，以及 HTML / Markdown / JSON / PDF 报告导出；站点级 5 项与页面级 46 项阈值均可在界面手填覆盖或恢复默认；支持报告品牌模板（品牌名/标题/Logo/主题色/页脚）、报告自动清理、托盘常驻与系统通知、可选 Pro 授权激活（默认不锁功能，`INDEXGUARD_ENFORCE_PRO=1` 开启门禁）（UX 优化后新增单页自动注入并自动扫描、进度条/ETA/取消与失败页重试、结果搜索/筛选/排序/展开与跨页高频问题排行、页面阈值分组搜索与自动保存、模式页签、批量输入实时校验与 txt/csv 导入、站点发现可视化、定时任务卡片倒计时/运行历史/编辑、导出格式勾选与可点开报告、品牌实时预览/重置、首次引导、备份导出/导入与快捷键；全量验收 66/66 通过（功能/界面 63 项 + 万页级压力 3 项），v0.2.0）。macOS 本地打包产出 `dist/IndexGuard Studio.app`、`.zip`、`.dmg`；Chrome 扩展包产出 `dist/indexguard-chrome-v1.7.0.zip`。

### 整站扫描：标准模式 vs 全站全量扫描（Pro）

| 能力 | 标准整站扫描（免费） | 全站全量扫描（Pro） |
| --- | --- | --- |
| 页面上限 | 1–50 页（界面默认 10） | 1–50,000 URL，默认 10,000（界面可改） |
| 发现方式 | robots.txt → 最多 3 个 sitemap、sitemapindex 递归 2 层、最多 6 个 map；有 sitemap 只取起始页 + 前 N 条且不做 BFS；无 sitemap 才同站链接 BFS（最多 6 层） | 四种来源：自动（sitemap 优先，无 sitemap 回退链接）/ 仅 sitemap（最多 20 个入口、200 个文件、深度 3、每个索引前 100 个子项）/ 同站链接（无 sitemap 或 SPA，按页面渲染链接扩展，受 0–10 层深度约束）/ URL 清单（粘贴或导入 txt / csv / sitemap XML，不扩展链接，可跨域） |
| 范围 | 只扫同 host；遵守 robots Disallow / Allow；不覆盖动态、表单、登录页、子域名 | 支持登录窗口共用会话、包含子域名、GET 表单入口发现（不自动提交 POST）、参数归一化（忽略 utm/gclid 等并排序）、按 URL 去重并过滤 robots Disallow / 跨域 |
| 速度与暂停续扫 | 固定节奏，不支持续扫 | 每页间隔可设 0–10000ms（更友好地访问慢站点）；支持暂停 / 继续 / 清空，每 25 页落盘，退出后重启自动恢复未完成任务 |
| 结果 | 页面明细与站点汇总完整写入报告 | 页面明细逐行写入 `reportDir/full-scan-results.jsonl`；汇总报告（HTML/MD/JSON）保留精简页面列表、topIssues、站点评分与站点级规则；支持「仅重试失败页面」只补扫失败 URL 并合并进原结果与明细 |

**面向不同站点的扫描方式（全站全量扫描卡片里选择）**

- **大站全量**：来源选「自动（优先 sitemap）」或「仅 sitemap」，最多 URL 数设 10000–50000；1 万页按 300ms 间隔预计数小时，可暂停/续扫/托盘后台运行。
- **无 sitemap / SPA 站点**：来源选「同站链接（无 sitemap / SPA）」，页面加载后会从渲染 DOM 提取站内链接持续扩展，设置链接深度（0–10，默认 4）和最多 URL 数；同时会提取 GET 表单 action 作为入口，不自动提交 POST 表单。
- **指定栏目 / 避开标签与搜索页**：在「包含路径」填 `/blog/*, /docs/*`，在「排除路径」填 `/tag/*, /search/*`（支持 `*` 通配符，逗号或换行分隔）；勾选「跳过带 ? 参数链接」可避免筛选页、分页参数导致 URL 膨胀；「参数归一化」会忽略 utm_* / gclid / fbclid 等跟踪参数并排序其余参数，避免无限动态参数空间重复页。
- **只扫近期更新 / 变化页面（增量）**：填「近 N 天更新」按 sitemap `lastmod` 过滤；「增量模式」可选**仅扫内容变化（ETag / Last-Modified）**或**仅扫上次有问题页面**。变化模式首次全扫后保存指纹，下次用 HEAD 对比验证器只重扫变化/新增/无法判断的页面（无验证器时保守重扫）；链接/清单模式没有 lastmod 信息，不启用 lastmod 条件。
- **登录态 / 子域名**：需要登录的站点先在标准站点卡填写 URL 并点「打开登录窗口」，登录窗口与扫描共用持久会话，登录后扫描自动复用 Cookie；勾选「包含子域名」可把同一主域下的子域名纳入范围（仍受 robots 与路径过滤约束，IP/localhost 不扩子域）。
- **外部 URL 清单**：来源选「URL 清单（粘贴 / 导入）」，粘贴每行一个 URL 或导入 txt / csv / sitemap XML，最高 50,000 条；清单模式按导入顺序去重扫描、不扩展链接，可跨域名；支持排除路径与跳过参数。
- **慢站点 / 生产环境**：把「每页间隔（毫秒）」调大（最高 10000ms）降低访问频率；仍遵守 robots.txt Disallow。标准站点扫描保持 ≤50 页、固定节奏，适合小站快检。

报告目录默认是应用 `userData/reports`，可用环境变量 `INDEXGUARD_REPORT_DIR` 改。筛选全部过滤时应用会明确提示「筛选后没有可扫描的 URL」，不会悄悄改扫首页。

**付费点与门禁现状**：全站全量扫描属于 Pro 能力，主进程入口统一走 `assertPro('全站全量扫描 / Full-site scan')`。与桌面端其他 Pro 能力一致，默认不强制（`INDEXGUARD_ENFORCE_PRO` 不为 `1` 时免费用户也能用）；设置 `INDEXGUARD_ENFORCE_PRO=1` 后，未激活 Pro 授权会被拒绝并提示升级。授权码需管理员手工签发，自助结账尚未开放。

**English**: Standard site scan is capped at 50 pages (sitemap up to 3 files / sitemapindex depth 2, or same-host BFS depth 6). **Full-site scan (Pro)** supports four sources: auto (sitemap first, links fallback), sitemap-only (up to 200 sitemap files, depth 3), same-host links (for no-sitemap / SPA sites, rendered links and GET form actions expanded to a configurable depth 0–10; POST forms are never submitted automatically), and imported URL lists (paste or import txt/csv/sitemap XML, up to 50,000 URLs, no link expansion, cross-domain allowed). It supports include/exclude path wildcards, skipping query-string URLs, query canonicalization (drops utm_*/gclid/fbclid and sorts remaining params), sitemap `lastmod` filter, incremental modes (content changes via ETag/Last-Modified HEAD comparison, or previously problematic pages only), shared login window session (cookies reused by scans), optional subdomain scope, per-page delay 0–10,000ms, pause/resume across restarts, up to 50,000 URLs (default 10,000), retry-failed-only for full jobs (failed URLs rescanned and merged into the original detail JSONL and report), per-page details in `full-scan-results.jsonl`, scheduled full-site jobs, a compact HTML/MD/JSON summary, and a 66/66 local acceptance suite (63 functional/UI + 3 stress checks: 10,000-URL discovery/queue and a 120-page real-render throughput benchmark). To scan a 10k+ page site: Site mode → choose source → set start URL or URL list → set max URLs → Start; expect hours for 10k pages, tray is fine. If filters match nothing the app reports “no URLs left after filters” instead of silently scanning the homepage. Pro gating follows the same switch as other desktop Pro features (`INDEXGUARD_ENFORCE_PRO=1` enforces; default is not enforced). Self-serve checkout is not open yet; license keys are issued manually.
- **Team / Enterprise**：P0 期间不售卖，规划见 [docs/commercialization-roadmap.md](docs/commercialization-roadmap.md)。
- **授权与商业化（v1.9.1，P0 free-first）**：油猴版保持免费，`LITE_COMMERCIAL_UI = false` 隐藏许可证卡片；油猴默认把目标指向 `https://indexguard.craftisle.com`（网络失败自动回退 workers.dev），仅提供「登录 Web 保存历史 / 打开 Web 工作台」。P0 期间不售卖 Pro/Team，整站单次上限统一 500 页；套餐接口 `https://indexguard.craftisle.com/v1/billing/plans`。

## 给谁用

- **独立开发者 / 建站者 / vibe-coder**：用 AI 或模板生成的页面，上线前 30 秒自查有没有低级硬伤。
- **站长 / 内容运营**：URL 是否会被索引、标题描述是否规范、robots / sitemap 有没有写反。
- **前端 / 外包建站**：交付给甲方前过一遍清单，不用打开 DevTools 逐项翻。
- **SEO / 增长**：把「感觉有问题」变成有规则编号、有严重级别、有证据的问题列表。
- **目录站 / 聚合站审核员**：投稿收录前做一次快速体检（G-DIR 三态：ADMIT / REVIEW / REJECT）。

## 能查出什么（66 条普适规则）

- **索引基础**：HTTP 状态与跳转、canonical 是否自指、robots meta、标题与描述长度（按语言阈值）、H1、图片 alt
- **站点级**：robots.txt 是否 Disallow 全站、是否挡住 sitemap 里的 URL、sitemap 跨站 / 3xx / 死链 / lastmod、robots 与 sitemap 状态
- **结构化数据**：JSON-LD 是否存在、是否可解析、关键字段是否齐全
- **内容质量**：薄页（正文词数）、站内重复标题、标题与域名撞名、点击深度
- **性能与安全**：TTFB、压缩、缓存头、单文件体积、混合内容（HTTPS 下引用 http 资源）
- **门户准入（G-DIR）**：10 条准入项，输出 ADMIT / REVIEW / REJECT，人工项显式标注「需人工复核」

### 可核验的报告，而不是只有结论

每条问题都包含：**实测值、判定条件、当前阈值、修复建议、复测方法**；面板分为「问题 / 通过 / 未测 / 阈值 / 报告 / 设置」六页，G-DIR 准入逐项可见。支持导出 HTML、Markdown、JSON 报告，并对同一 URL 做前后两次扫描对比。

> Lite 口径：免费轻量工作台，本地运行。单页 66 条规则完整（含 G-DIR）；批量最多 10 个 URL；站点扫描仅当前同源、静态抓取不执行 JS、最多 50 页并含 5 条站点级规则；历史保留 30 URL × 10 次快照；定时最多 3 个单页任务、最短 60 分钟且仅浏览器打开时生效；PDF 通过浏览器打印/另存。桌面端保留渲染级大规模全站扫描（默认 10,000 / 最高 50,000 URL）、批量 50、常驻后台/托盘、全站定时、登录窗口、子域名、增量模式、断点续扫与失败重试合并、跨站/URL 清单、品牌报告模板与直接 PDF 导出等高阶能力。

## 46 项阈值可调

所有阈值默认给出值，也可以在面板里手填覆盖、单项或全部恢复默认、导入导出配置。改完阈值会按新口径**就地重算**，不需要重新扫描；配置仅保存在本机浏览器。有公开标准的项会标明 `grade=standard`，经验值标明可调。

## 隐私

- 所有探针在当前浏览器标签页内运行，页面内容与报告只在本地内存处理，不上传服务器。
- 无账号、无登录；默认不发送任何统计或埋点数据。
- 行为事件与扫描摘要**默认上传（无关闭开关）**：匿名安装 / 会话标识、脚本与规则版本、语言、平台、时区、行为事件（打开面板、扫描、切换视图、阈值调整、导出、反馈等）、扫描摘要（去 query/hash 的站点 URL、页面类型、评分、G-DIR、问题与规则命中摘要、耗时、页面数）和报告导出元数据。**不上传**报告正文、页面 HTML / DOM / 截图、登录凭证或 URL 参数；服务端不接收报告内容。上传失败时事件在本机队列保留并按指数退避重试。
- 扫描结果可导出 HTML / Markdown / JSON 报告，阈值配置和上次扫描摘要仅保存在本机浏览器。

## 关于 IndexGuard

IndexGuard 是一套「网站上架前体检 / 普适性索引监控」规则引擎，规则全部为通用判据，可配置阈值，不绑定任何特定站点。Lite 版本聚焦**单页、本地、无账号、默认不上传页面内容**：把规则证据、阈值调节和可读报告直接交给用户，不在检查流程里放升级提示或跨产品推销。

- 项目主页 / 反馈：https://indexguard-telemetry.yysam123456.workers.dev

## English

**IndexGuard Lite** is a userscript that runs a **66-rule, local-only** on-page index & technical SEO audit on any web page. Click the IndexGuard bubble in the bottom-right corner and get an **A–D score**, a **G-DIR** directory-admission verdict (**ADMIT / REVIEW / REJECT**), and an evidence-backed report.

### What it checks (66 universal rules)

- **Indexability**: HTTP status, redirect hops, canonical self-reference, robots meta / noindex, title & description length (language-aware thresholds), H1, image alt coverage, thin pages
- **Site-level**: robots.txt full-site disallow, whether robots blocks sitemap URLs, sitemap cross-host URLs / 3xx redirects / sampled dead links / lastmod
- **Structured data**: JSON-LD presence, parse errors, key fields
- **Performance & security**: TTFB, redirects, compression, cache headers, single-file size, TLS expiry, HTTPS mixed content
- **Content quality**: thin content, title/domain collision, temporary free-host characteristics
- **Directory admission (G-DIR)**: 10 checks with ADMIT / REVIEW / REJECT; items that cannot be measured are explicitly marked as needing manual review

### Evidence, not just a verdict

Every finding includes **measured value, rule condition, current threshold, fix checklist and verification method**. The panel has six tabs — **Issues / Passed / Unmeasured / Thresholds / Report / Settings** — and G-DIR checks are expandable one by one.

### 46 editable thresholds

Every threshold ships with a default and can be overridden, searched, reset individually or all at once, and imported/exported. Changing a threshold recalculates the report from the current page metrics **without rescanning**. Settings stay in your browser only.

### Reports you can take away

Export **HTML / Markdown / JSON** reports. The same URL keeps a previous snapshot so you can see score changes, fixed issues and newly introduced issues.

### Privacy

All probes run inside the current browser tab. Page content and reports stay in memory and are never uploaded. No account, no login, and no tracking by default.

Behavior events and scan summaries are **uploaded by default with no opt-out toggle**: anonymous installation / session IDs, script and rules versions, locale, platform, timezone, behavior events (panel opens, scans, view switches, threshold changes, exports, feedback, etc.), scan summaries (site URL without query/hash, page type, score, G-DIR verdict, issue counts and triggered rule summary, duration, page counts) and report export metadata. Report content, page HTML / DOM / screenshots, login credentials and URL query params are **never uploaded**; the server does not accept report content. Failed uploads stay in a local queue and retry with exponential backoff.

### Install

1. Install Tampermonkey, Violentmonkey or ScriptCat.
2. Open GreasyFork or OpenUserJS and click Install.

- GreasyFork: https://greasyfork.org/en/scripts/613776
- OpenUserJS: https://openuserjs.org/scripts/IndexGuard/IndexGuard_Lite_·_页面索引体检
- GitHub Pages (bilingual): https://yysam123456-source.github.io/indexguard/
- Source & issues: https://github.com/yysam123456-source/indexguard

## License

MIT
