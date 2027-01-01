# IndexGuard Lite · 页面索引体检 v1.8.12

## 页面不收录、打开就白屏、投稿总被拒？两分钟查出真正原因，并告诉你怎么修。

装一次油猴脚本，任意网页点一下：把会让搜索引擎不收录、用户流失、审核不过的问题逐条揪出来——每条都写明实测值、当前阈值、修复步骤和复测方法；照着改，改完再看一眼，确认真的修好。

- **新页面两周不收录？** 查 noindex、canonical 指错、robots.txt 全站封锁或挡住 sitemap、薄页、H1 / 描述、JSON-LD、sitemap 死链。
- **工具页 / 小游戏用户说白屏？** 查 JS 未捕获错误、控制台报错、首帧空白或过慢、帧率、长任务、WebGPU 不可用且无 WebGL2 回退、触屏与横竖屏异常。
- **投目录 / 导航站总被拒？** 10 项 G-DIR 目录准入预检，投稿前先知道 ADMIT / REVIEW / REJECT。
- **改完怎么确认？** 历史快照前后对比；Web 工作台可云端定时复扫，失败、D 级或评分回退通过 Webhook 告警。

## 它具体检查什么：7 层 56 条规则 + 10 项 G-DIR 准入

56 条 = 51 条单页规则 + 5 条站点级规则，规则不绑定特定网站，带规则库版本号：

- **L1 访问与部署（7）**：HTTP 非 2xx、软 404、重定向超上限、TTFB 超阈、单文件过大、零素材工具页外部请求、TLS 证书到期不足。
- **L2 页面运行与稳定性（8）**：JS 未捕获错误、控制台错误、首帧空白/过慢、页面崩溃无响应、canvas 缺失、WebGPU 无 WebGL2 回退。
- **L3 性能与体验（6）**：桌面/低配帧率、长任务次数、首屏预热、静态资源 s-maxage、gzip/brotli 压缩。
- **L4 兼容与降级（6）**：画质降级路径、禁用 WebGPU 白屏、低配崩溃、触屏无响应、横竖屏切换异常、AudioContext 挂起。
- **L5 索引、内容与结构化数据（23）**：noindex、canonical、title/description/H1、图片 alt、薄页、JSON-LD、hydration 空壳、动态 chunk 404、robots/sitemap、重复标题、薄页占比等。
- **L6 站点质量与内链（5）**：连续复扫失败、临时免费托管域、标题与域名撞名、孤儿页占比、点击深度。
- **L7 安全（1）**：HTTPS 页面混合加载 HTTP 资源。
- **G-DIR 10 项**：主链接可用性、直达页/门户页判断、iframe 嵌入、全站 HTTPS、登录墙/付费墙/年龄门、触屏、英文文案，以及无法机测需人工复核的完成度/版权/合规项。

## 为什么比只看分数更有用

- **照着修**：每条问题都有实测值、判定条件、当前阈值、修复建议、复测方法；通过项与未测项也完整保留。
- **43 项阈值可调**：全部给默认值，可手填、搜索、单项/全部恢复默认、导入导出；修改后就地重算，不用重扫。
- **四类页面自适应**：网站 / 落地页 / 游戏 / 工具页（H1 对 game/tool 豁免；零素材工具页查外部请求、WebGPU/WebGL 回退、触屏与横竖屏等）。
- **免费轻量工作台**：单页体检、批量 URL（≤10）、同源静态站点扫描（≤50 页，含 5 条站点级规则）、历史 30 URL × 10 快照对比、浏览器内定时复检（≤3 任务，最短 60 分钟）、备份导入导出、HTML / Markdown / JSON 报告与打印 PDF。
- **需要整站或云端**：打开零下载 Web 工作台 https://indexguard-telemetry.yysam123456.workers.dev/ —— 整站扫描最高 50,000 页（免费 50 页；支持 sitemap/同站链接、路径通配、子域名、失败页重试、分享）、云端监控（每 6 小时/每天/每周 + Webhook 告警）、云端历史、团队角色、公开基准。无需安装桌面客户端。

## 如何使用

1. 安装 Tampermonkey / Violentmonkey / ScriptCat，安装本脚本并刷新目标网页，右下角出现 IndexGuard 悬浮按钮。
2. 点按钮执行单页体检；在面板切换「问题 / 通过 / 未测 / 阈值 / 报告」查看证据、修复与复测方法。
3. 在工作台切换批量 URL、站点扫描、历史、定时与设置；输入框与按钮旁都有数量与间隔上限提示。
4. 修改阈值后就地重算；在报告页导出 HTML / Markdown / JSON 或打印 PDF，也可复制分享摘要。
5. 需要万页级整站扫描或自动监控时，把当前页一键交给 Web 工作台，无需重新输入 URL。

## 扫描范围与限制

- 油猴站点扫描只处理当前同源、可匿名访问的静态 HTML 链接，最多 50 页；不登录、不提交表单、不绕过限流或付费墙。
- 需要登录、验证码、依赖 JS 渲染、跨子域或跨域跳转的页面可能无法扫描或只能部分测量；未测项会标明原因。
- 批量上限 10 URL；站点上限 50 页；历史最多 30 URL × 10 快照；定时最多 3 个、最短 60 分钟，且需要浏览器页面保持打开。
- 服务端静态体检无法执行 JS，WebGPU、FPS、首帧、控制台错误、LCP/CLS、长任务等运行期指标由油猴版在真实页面实测。
- IndexGuard 不承诺“包收录”，也不是外链或关键词排名工具；它把能确定检查、能直接修的问题一条条列清楚。

## 隐私

扫描与报告在浏览器本地完成。默认上传匿名行为事件（打开面板、切换视图、扫描/导出/反馈等操作）、扫描摘要（评分/等级/问题数、命中规则计数、页面数/耗时/错误分类、去掉查询串与锚点的 URL/主机名）、报告导出元数据与问题反馈（误报/忽略/已修复）；不设关闭开关。报告内容、页面明细、证据、DOM、截图与页面正文从不上传，服务端拒收包含报告内容的请求。

## 源码与反馈

- 完整 56 条规则说明：https://yysam123456-source.github.io/indexguard/#rules-zh
- Web 工作台（免安装）：https://indexguard-telemetry.yysam123456.workers.dev/
- GitHub（MIT）：https://github.com/yysam123456-source/indexguard
- 问题反馈：https://github.com/yysam123456-source/indexguard/issues
- 项目主页：https://yysam123456-source.github.io/indexguard/

---

# IndexGuard Lite · Page Health Audit v1.8.12

## Page not indexed, blank on some devices, or rejected by directories? Find out why in two minutes — and exactly how to fix it.

Install the userscript once and click it on any page. It pinpoints the problems that keep pages out of search, drive users away or fail a review — and every finding shows the measured value, the threshold used, concrete fix steps and a re-test method. Fix it, scan again, confirm it is really fixed.

- **New page still not indexed after two weeks?** Check noindex, a wrong canonical, robots.txt blocking the site or sitemap URLs, thin content, weak H1/description, missing JSON-LD or dead sitemap links.
- **Tool or game page blank for some users?** Pinpoint uncaught JS errors, console errors, blank or slow first frames, low FPS, long tasks, missing WebGL2 fallback when WebGPU is unavailable, and touch or orientation failures.
- **Directory keeps rejecting your site?** 10 G-DIR directory admission checks tell you ADMIT / REVIEW / REJECT before you submit.
- **How do you know the fix worked?** Snapshot history compares before/after; the Web workbench re-scans on a cloud schedule with webhook alerts on failure, grade D or regression.

## What it checks: 7 layers, 56 rules + 10 G-DIR checks

56 rules = 51 single-page rules + 5 site-level rules, not tied to any specific website and versioned:

- **L1 Access & delivery (7)**: HTTP non-2xx, soft 404, redirect chains, TTFB, single-file size, external requests on zero-asset tool pages, TLS expiry.
- **L2 Runtime & stability (8)**: uncaught JS errors, console errors, blank/slow first frame, crash or unresponsive page, missing canvas, no WebGL2 fallback for WebGPU.
- **L3 Performance & UX (6)**: desktop/low-tier FPS, long tasks, loading-phase preheat, static asset s-maxage, gzip/brotli compression.
- **L4 Compatibility & fallback (6)**: quality downgrade path, blank screen when WebGPU is disabled, low-tier crash, touch unresponsive, orientation breakage, suspended AudioContext.
- **L5 Indexing, content & structured data (23)**: noindex, canonical, title/description/H1, image alt, thin pages, JSON-LD, hydration shell, dynamic chunk 404, robots/sitemap, duplicate titles, thin-page share.
- **L6 Site quality & link graph (5)**: two consecutive failed re-scans, temporary free host, title/domain collision, orphan page share, click depth.
- **L7 Security (1)**: mixed HTTP content on HTTPS pages.
- **G-DIR (10)**: main URL availability, direct-page vs portal signals, iframe embedding, full HTTPS, login/paywall/age gate, touch readiness, English copy, and manual checks for completeness/copyright/compliance.

## Why it beats a bare score

- **Fix-oriented**: every issue includes measured value, rule condition, current threshold, concrete fix steps and a re-test method; passed and not-measured checks stay visible.
- **43 editable thresholds**: all ship with defaults; edit, search, reset one/all, import/export, and recalculate in place without rescanning.
- **Tailored page types**: website / landing / game / tool (H1 waived for game/tool; zero-asset tool pages checked for external requests, WebGPU/WebGL fallback, touch and orientation).
- **Free lite workbench**: single-page audit, batch up to 10 URLs, same-origin static site scan up to 50 pages (with 5 site-level rules), 30 URLs × 10 snapshots history, up to 3 in-browser schedules (min 60 min), backup import/export, HTML / Markdown / JSON reports and print-to-PDF.
- **Need full-site or cloud?** Open the zero-download Web workbench at https://indexguard-telemetry.yysam123456.workers.dev/ — site scans up to 50,000 pages (free 50 pages; sitemap/link discovery, path wildcards, subdomains, retry-failed, sharing), cloud monitors (every 6h/daily/weekly + webhook alerts), cloud history, team roles and public benchmarks. No desktop client required.

## How to use

1. Install Tampermonkey / Violentmonkey / ScriptCat, install this script, refresh the target page; an IndexGuard bubble appears at bottom-right.
2. Click it to run a single-page audit; switch between Issues / Passed / Not measured / Thresholds / Report for evidence, fixes and re-test steps.
3. Switch to Batch URLs, Site scan, History, Schedules and Settings in the workbench; limits are shown next to inputs and buttons.
4. After editing thresholds, results recalculate in place; export HTML / Markdown / JSON or print to PDF from Report, or copy a Markdown share summary.
5. For 10k-page site scans or scheduled cloud monitoring, hand the current page to the Web workbench in one click — no URL re-typing.

## Scope & limits

- The userscript site scan only follows same-origin, anonymously accessible static HTML links, up to 50 pages; it does not log in, submit forms or bypass rate limits/paywalls.
- Pages requiring login, CAPTCHA, JS rendering, subdomains or cross-origin redirects may be unscannable or partially measured; not-measured items explain why.
- Batch limit 10 URLs; site scan limit 50 pages; history 30 URLs × 10 snapshots; schedules 3 max with 60-minute minimum, and the browser tab must stay open.
- Server-side static audits cannot execute JS; WebGPU, FPS, first frame, console errors, LCP/CLS and long tasks are measured in the real page by the userscript.
- IndexGuard does not guarantee indexing and is not a backlink or keyword-rank tool — it lists the problems that can be checked deterministically and fixed directly.

## Privacy

Scans and reports run locally in the browser. Anonymous behavior events (panel opens, view switches, scan/export/feedback actions), scan summaries (score/grade/issue counts, rule hit counts, page count/duration/error category, URL/host with query and fragment stripped), report export metadata and issue feedback (false positive/ignored/fixed) are uploaded by default with no opt-out toggle. Report content, page details, evidence, DOM, screenshots and page body text are never uploaded; the server rejects requests containing report content.

## Source & feedback

- Full 56-rule list: https://yysam123456-source.github.io/indexguard/#rules-en
- Web workbench (no install): https://indexguard-telemetry.yysam123456.workers.dev/
- GitHub (MIT): https://github.com/yysam123456-source/indexguard
- Issues: https://github.com/yysam123456-source/indexguard/issues
- Homepage: https://yysam123456-source.github.io/indexguard/
