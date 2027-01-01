# IndexGuard Lite · 页面索引体检 v1.8.0

**IndexGuard Lite 免费轻量工作台**：在任意网页完成本地索引与技术 SEO 体检，支持单页体检、批量 URL、同源静态站点扫描、多快照历史、浏览器内定时复检、配置备份与多格式报告。扫描与报告在浏览器本地运行，默认上传匿名行为事件、扫描摘要、报告导出元数据与问题反馈（无关闭开关；不上传报告内容与页面明细）。

## 单页体检

- **56 条普适规则**：覆盖索引基础、站点级 robots.txt / sitemap、结构化数据、内容质量、性能与安全、目录准入预检；规则不绑定特定网站，带规则库版本号。
- **证据与修复建议**：每条问题展示实测值、判定条件、当前阈值、修复建议和复测方法，不只是结论。
- **通过 / 未测分开**：已通过的规则与当前页面无法机测的规则分开列出，未测项标明层级和原因。
- **A–D 评分 + G-DIR 准入预检**：给出总分与 ADMIT / REVIEW / REJECT 三态结论，逐项展开；无法机测的项明确标注「需人工复核」。
- **43 项阈值可调**：标题长度、TTFB 判定线、薄页字数、sitemap 死链容忍、缓存时长等全部提供默认值并可手填覆盖；支持分组、搜索、单项/全部恢复默认、导入导出，修改后按新口径就地重算，不用重扫。配置只保存在本机浏览器，报告区分默认口径与自定义口径。

## 免费轻量工作台

- **单页体检**：对当前页面一键扫描并查看问题、通过、未测、阈值与报告。
- **批量 URL**：一次最多 10 个 URL，逐条体检、汇总排序并导出结果。
- **同源静态站点扫描**：一次最多 50 页；先读取 robots.txt 与 sitemap，再跟进同源静态 HTML 链接，含 5 条站点级规则；可手动指定起始 URL。
- **多快照历史**：最多保留最近 30 个 URL、每个 URL 10 个快照，可对比分数变化、已修复项和新增项。
- **浏览器内定时复检**：最多 3 个定时任务，最短间隔 60 分钟；需保持浏览器标签页打开，不做后台常驻，关闭页面后不会执行。
- **备份与恢复**：可导出/导入配置、阈值、历史与定时任务。
- **报告导出**：HTML、Markdown、JSON，以及打印/另存为 PDF。

## 如何使用

1. 安装脚本后刷新目标网页，右下角会出现 IndexGuard 悬浮按钮。
2. 点击按钮执行单页体检；在面板内切换「问题 / 通过 / 未测 / 阈值 / 报告」查看证据、判定条件、修复建议与复测方法。
3. 在工作台切换批量 URL、站点扫描、历史、定时与设置；输入框和按钮旁均有数量与间隔上限提示。
4. 修改阈值后直接在当前面板重算；如需留存，在报告页导出 HTML / Markdown / JSON 或打印 PDF。

## 扫描范围与限制

- 站点扫描只处理**同源、可匿名访问的静态 HTML 链接**，最多 50 页；不登录、不提交表单、不绕过限流或付费墙。
- 需要登录、遇到验证码、内容依赖 JavaScript 渲染、跨子域或跨域跳转的页面可能无法扫描或只能部分测量；未测项会标明原因。
- 万页级全站扫描、sitemap index、断点续扫、子域名与增量扫描、后台/定时全站任务、托盘常驻、低配设备矩阵、首帧真测等重型能力由桌面端提供，油猴 Lite 版不包含。
- 批量模式上限 10 个 URL；站点模式上限 50 页；历史最多 30 URL × 10 快照；定时任务最多 3 个、最短 60 分钟。以上上限在界面内明示，避免误用。

## 隐私

所有探针与报告在当前浏览器标签页内运行，页面内容与报告文件只在本机处理。IndexGuard Lite 默认上传：匿名行为事件（打开面板、切换视图、扫描/导出/反馈等操作）、扫描摘要（评分/等级/问题数、命中规则 ID 计数、页面数/耗时/错误分类、去掉查询串与锚点的 URL/主机名）、报告导出元数据（格式/大小/页数）与问题反馈（误报/忽略/已修复）；不设关闭开关。报告内容、页面明细、证据、DOM、截图与页面正文从不上传，服务端拒收包含报告内容的请求。

## 源码与反馈

- GitHub（MIT）：https://github.com/yysam123456-source/indexguard
- 问题反馈：https://github.com/yysam123456-source/indexguard/issues
- 项目主页：https://indexguard-telemetry.yysam123456.workers.dev

---

# IndexGuard Lite · On-page Index Audit v1.8.0

**IndexGuard Lite free workbench**: run a local index and technical SEO audit on any page, with single-page audit, batch URLs, same-origin static site scan, multi-snapshot history, in-browser scheduled re-checks, backup/restore, and multi-format reports. Scanning and reports run locally in your browser; anonymous behavior events, scan summaries, report export metadata, and issue feedback are uploaded by default (no opt-out toggle; report content and page details are never uploaded).

## Single-page audit

- **56 universal rules** covering index basics, site-level robots.txt / sitemap, structured data, content quality, performance and security, and directory admission pre-check. Rules are not tied to any specific website and carry a ruleset version.
- **Evidence and fix guidance**: every finding shows the measured value, condition, current threshold, fix guidance, and retest method — not just a verdict.
- **Passed / Not measured separated**: passed rules and rules that cannot be measured on the current page are listed separately; unmeasured items show the layer and reason.
- **A–D score + G-DIR admission pre-check**: overall score plus ADMIT / REVIEW / REJECT with item-by-item details; items that need human review are clearly marked.
- **43 editable thresholds**: title length, TTFB threshold, thin-content word count, sitemap dead-link tolerance, cache lifetime, etc. all ship with defaults and can be overridden. Supports grouping, search, restore one/all, and import/export; changes recompute in place without rescanning. Settings stay in the local browser, and reports distinguish default vs. custom thresholds.

## Free workbench

- **Single-page audit**: one-click scan of the current page with Issues, Passed, Not measured, Thresholds, and Report views.
- **Batch URLs**: up to 10 URLs per run, audited one by one, with aggregate sorting and export.
- **Same-origin static site scan**: up to 50 pages; reads robots.txt and sitemap first, then follows same-origin static HTML links, with 5 site-level rules; supports a manual start URL.
- **Multi-snapshot history**: keeps up to the latest 30 URLs with 10 snapshots each for score, fixed, and new issue comparison.
- **In-browser scheduled re-checks**: up to 3 schedules with a 60-minute minimum interval; the browser tab must stay open — there is no background daemon and closed pages will not run.
- **Backup and restore**: export/import settings, thresholds, history, and schedules.
- **Report export**: HTML, Markdown, JSON, and print/save as PDF.

## How to use

1. Install the userscript and refresh the target page; an IndexGuard floating button appears at the bottom-right.
2. Click it to run a single-page audit; switch between Issues / Passed / Not measured / Thresholds / Report to inspect evidence, conditions, fix guidance, and retest methods.
3. Switch to Batch URLs, Site scan, History, Schedules, and Settings in the workbench; each input and button shows its limit or interval.
4. After editing thresholds, results recompute in place; export HTML / Markdown / JSON or print to PDF from the Report view when you want to keep a copy.

## Scan scope and limits

- Site scan only follows **same-origin, anonymously accessible static HTML links**, up to 50 pages. It does not log in, submit forms, or bypass rate limits or paywalls.
- Pages behind login, CAPTCHA, JavaScript-rendered content, cross-subdomain or cross-origin redirects may not be scanned or may only be partially measured; unmeasured items state the reason.
- Full-site scanning at 10k+ pages, sitemap index, resumable scan, subdomain and incremental scans, background/scheduled full-site jobs, tray presence, low-tier device matrix, and first-frame measurement are desktop capabilities and are not included in the Lite userscript.
- Batch mode is limited to 10 URLs; site mode to 50 pages; history to 30 URLs × 10 snapshots; schedules to 3 tasks with a 60-minute minimum. These limits are shown in the UI to prevent misuse.

## Privacy

All probes and reports run in the current browser tab; page content and report files stay local. IndexGuard Lite uploads by default: anonymous behavior events (panel opens, view switches, scan/export/feedback actions), scan summaries (score/grade/issue counts, rule-ID hit counts, page count/duration/error category, URL/host with query and fragment stripped), report export metadata (format/size/pages), and issue feedback (false positive/ignored/fixed). There is no opt-out toggle. Report content, page details, evidence, DOM, screenshots, and page body text are never uploaded; the server rejects requests containing report content.

## Source and feedback

- GitHub (MIT): https://github.com/yysam123456-source/indexguard
- Issues: https://github.com/yysam123456-source/indexguard/issues
- Homepage: https://indexguard-telemetry.yysam123456.workers.dev
