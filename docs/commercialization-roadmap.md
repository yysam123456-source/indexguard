# IndexGuard 商业化路线与产品形态矩阵（2026-12-31）

> 2027-01-01 · v1.8.12：已落地零下载 Web 工作台（Cloudflare Worker + D1：单页/整站扫描、云端监控、分享、团队、计费底座、公开基准）、油猴 1.8.1–1.8.12 步进功能与安装认领；生产 Worker/D1 已部署并通过 62 + 64 项 API 验收，油猴 Electron 验收 16/16。支付自助结账已切换为 Creem，待配置 Creem 密钥。

## 1. 当前基线

- 核心：`indexguard-lite.user.js` v1.8.12，单文件、本地优先、无账号；单页 56 规则 + 免费轻量工作台（批量 ≤10、同源静态站点 ≤50 页、历史 30×10、浏览器内定时 ≤3、备份、打印 PDF）。
- 规则：56 条普适规则、43 项可调阈值、G-DIR 准入预检、A–D 评分、HTML/Markdown/JSON 报告。
- 油猴版商业化状态：许可证、套餐与授权校验代码保留在核心中，但通过 `LITE_COMMERCIAL_UI = false` **隐藏许可证卡片、套餐标签与升级入口**，当前对外保持纯免费工具形态。
- 当前线上：GitHub Release / GreasyFork / GitHub Pages 已发 v1.4.0；v1.6.0（隐藏商业化 UI + 核心 API）曾本地就绪待发布；v1.8.12（免费轻量工作台）已本地全量验收通过（`npm run accept:lite` 12/12）；OpenUserJS 仍为 v1.2.0，等 429 限流解除。
- 桌面端：`products/desktop` v0.2.0，M3 功能已完成并本地验收通过；**无在线自助结账、无云端工作台**。

## 2. 产品形态矩阵

| 形态 | 定位 | 当前状态 | 基础功能 |
|---|---|---|---|
| Community Userscript | 免费获客 / 免费轻量工作台 | v1.8.0 本地验收通过（待发布） | 单页 56 规则 / 43 阈值 / 报告 / G-DIR；批量 URL ≤10；同源静态站点 ≤50 页（5 条站点级规则）；历史 30 URL×10；浏览器内定时 ≤3；备份与打印 PDF；默认上传行为事件/扫描摘要/报告导出元数据与反馈（无开关，报告内容与明细不上传）；商业化入口隐藏 |
| Pro Chrome Extension | 付费主力 / 浏览器内工作流 | **基础壳已建立** | 复用同一核心，加载即注入，单页扫描完整可用；商店上架待做 |
| Studio Desktop | 高阶本地版 / 站点级扫描入口 | **M3 已完成，本地验收通过** | 单页审计 + 批量 URL、站点发现、站点级规则聚合、历史对比、定时巡检、HTML/MD/JSON/PDF 报告 |
| Team Cloud | 团队协作 / 定时监控 / 批量任务 | 待建设 | 账号、项目、站点、云端报告、团队共享与告警 |
| Enterprise / API | 私有化与接口调用 | 待建设 | 私有部署、API Key、审计日志、SLA |

## 3. 分层与收费边界（假设，待真实用户验证）

| 层 | 内容 | 商业模式 |
|---|---|---|
| Free / Community | 单页完整体检 + 轻量工作台（批量 ≤10、同源静态站点 ≤50 页、历史 30×10、浏览器内定时 ≤3、备份、打印 PDF） | 免费，承担获客与验证 |
| Pro | 桌面端渲染级大规模全站扫描（默认 10,000 / 最高 50,000）、批量 50、常驻后台/托盘、全站定时、登录窗口会话、子域名、增量模式、断点续扫/失败重试合并、跨站/清单、品牌报告模板、直接 PDF 导出；Chrome 扩展 | 订阅或买断 |
| Team | 多项目、定时扫描、团队共享、告警、云端报告 | 按席位/站点订阅 |
| Enterprise | 私有部署、API、审计日志、定制规则包 | 年费/合同 |

原则：免费层保持完整可用，不把单页核心能力锁进付费；付费买的是**规模、自动化、协作、留存与交付格式**，不是“解除扫描次数限制”。油猴版当前不展示任何商业化入口。

## 4. 里程碑

### M0 · Lite/MVP 收口（当前基线）
- 保持 v1.8.12 单页核心与轻量工作台稳定（`products/desktop/lite-acceptance.js` 12 项验收）
- 完成 OpenUserJS 渠道更新（限流解除后）
- 保持 56 规则 / 43 阈值 / 六页 UI / 三种报告不回归

### M1 · 多形态基础打通（已落代码）
- Chrome MV3 扩展基础壳：`products/chrome-extension/`
- Electron 桌面基础壳：`products/desktop/`
- 单一核心构建脚本：`scripts/build-products.mjs`
- 三者共用 `indexguard-lite.user.js`，不维护两套规则

### M2 · 商业化底座（代码已落，v1.8.12，对外隐藏）
- 统一授权码 / 套餐 / 功能开关：`IG1-XXXX-...` 授权码 + Pro / Team / Enterprise 套餐目录
- Cloudflare Worker：`/license/plans`、`/license/verify`、`/admin/license/issue`、`/admin/license/revoke`，D1 `licenses` 表仅存 key hash、plan、有效期与吊销状态
- 客户端：许可证卡片、激活 / 更新 / 解除入口、本机持久化（当前通过 `LITE_COMMERCIAL_UI = false` 对油猴版隐藏）
- 定价页 + 升级入口：`docs/index.html#pricing` 中英双语，标注 early access / planned，不自称已开放自助结账
- 匿名统计与商业化数据分开：许可证校验只发送授权码，不上报页面内容或匿名统计字段

### M3 · Pro 付费功能（桌面端已完成，本地验收 66/66 通过）
- [x] 批量 URL 扫描（串行队列，单次上限 50 URL）
- [x] **全站全量扫描（Pro 付费能力）**：四种来源——自动（sitemap 优先，回退链接）、仅 sitemap（robots 最多 20 入口、sitemapindex 最多 200 文件/深度 3/每索引前 100 子项）、同站链接（无 sitemap/SPA，按渲染链接 BFS，深度 0–10 可调）、URL 清单（粘贴/导入 txt/csv/XML，最高 50,000，不扩展，可跨域）；最多 50,000 URL（默认 10,000），同域去重 + robots Disallow 过滤；支持包含/排除路径通配、跳过 `?` 参数、参数归一化（忽略 utm/gclid/fbclid 并排序）、近 N 天 lastmod 过滤、增量模式（仅扫 ETag/Last-Modified 变化页面，或无验证器保守重扫；仅扫上次有问题页面）、登录窗口共用会话（Cookie 复用）、包含子域名、GET 表单入口发现（不自动提交 POST）、每页间隔 0–10000ms；筛选全空明确报错不回退首页；支持暂停/断点继续/清空，每 25 页落盘，重启恢复；支持仅重试失败页（只重扫失败 URL 并合并进原明细与报告）；支持全站全量定时任务（批量/站点/全站三种定时类型，可编辑 URL 清单/最多 URL 数/增量模式/阈值）；页面明细写 `full-scan-results.jsonl`，汇总报告保留精简页面列表/topIssues/站点评分；Pro 门禁 `assertPro`（`INDEXGUARD_ENFORCE_PRO=1` 时生效，默认不强制）
- [x] 站点级 sitemap / robots 发现与同站链接 BFS 回退
- [x] 站点级规则聚合（R-SEO-021 ~ R-SEO-025，普适规则）
- [x] 站点级 5 项阈值可手填覆盖、留空用默认、非法值明确报错、恢复默认与本地持久化
- [x] 历史快照对比（`history.json` 生成 delta：fixed / added / score 变化）
- [x] 定时巡检（5–10080 分钟间隔，本地应用内常驻调度，立即运行、自动 tick、任务删除、重启恢复；支持批量 URL、标准站点与全站全量三种任务）
- [x] HTML / Markdown / JSON / PDF 报告导出（默认目录 `userData/reports`，可用 `INDEXGUARD_REPORT_DIR` 覆盖）
- [x] 页面级 43 项阈值接入批量 / 站点 / 定时任务（界面手填、留空默认、本地持久化、非法值报错）
- [x] 批量重试（0–3 次，进度提示）与取消当前扫描（保留已完成页面报告）
- [x] 多快照历史（每个 URL 最多 20 条，delta 带 snapshotCount 与近 5 次趋势）
- [x] robots.txt Disallow/Allow/通配过滤（sitemap 与 BFS 都跳过）；SPA 无静态链接时渲染回退发现
- [x] 定时巡检可靠性：部分失败标 `partial`、全部失败标 `error`、任务启用/停用、修改间隔、重启恢复
- [x] 托盘常驻与系统通知；报告按保留份数自动清理（`INDEXGUARD_REPORT_KEEP`，默认 30）
- [x] 品牌报告模板（品牌名 / 报告标题 / Logo / 主题色 / 页脚，HTML / Markdown / JSON 生效）
- [x] 桌面端授权 UI 与门禁开关（默认 `plan=free` 不锁功能；`INDEXGUARD_ENFORCE_PRO=1` 时对 Pro 功能生效；授权码格式校验 + Worker `/license/verify`）
- [x] 桌面端界面与 IPC 全量验收（`npm run accept` 24/24 + `npm run accept:extra` 11/11 + `npm run accept:ux` 12/12 + `npm run accept:full` 13/13 + `npm run accept:layout` 3/3 + `npm run accept:stress` 3/3，共 66/66 通过；`smoke` / `smoke:batch` / `smoke:ui` 同步通过）
- [x] 产品功能缺口补齐（2026-12-31）：全站定时巡检（含任务编辑与立即运行）；全站失败页仅重试并合并明细；登录窗口共用会话；包含子域名；GET 表单入口发现且不提交 POST；参数归一化；基于 ETag/Last-Modified 的仅扫变化页面与基于历史状态的仅扫上次有问题页面；万页级压力脚本（10,000 URL sitemap 发现 279ms、10,000 URL 任务队列落盘约 1.3MB 并暂停/清空、120 页真实 Electron 渲染吞吐 1.05 页/秒，按该基准 1 万页约 2.6 小时，未在本机跑完整万页逐页渲染）
- [x] 桌面端 UX 优化（2026-12-31）：单页打开即自动注入并扫描；进度条 + 预计剩余时间 + 取消；失败页一键重试并合并报告；结果按 URL 搜索、按状态筛选、按评分/问题数/URL 排序、逐行展开问题证据；跨页高频问题 Top 榜并写入 HTML/MD/JSON；43 项页面阈值按 6 组渲染、搜索过滤、修改高亮与自动保存；单页/批量/整站模式页签；批量输入实时校验统计与 txt/csv 导入；站点发现信息卡；定时任务卡片倒计时、最近运行历史、编辑 URL/页数/阈值；导出格式勾选与本地报告一键打开；品牌实时预览与恢复默认；首次引导与示例站点；配置/历史备份导出导入；Ctrl/Cmd+Enter 与 Esc 快捷键
- [x] macOS 本地打包：ad-hoc 签名 `IndexGuard Studio.app`、`.zip`、`.dmg`（`npm run package:mac`）
- [x] Chrome 扩展可上传 zip 打包（`npm run package:extension` → `dist/indexguard-chrome-v1.8.12.zip`）
- [ ] Chrome 扩展商店提交（需开发者账号与一次性 $5 费用，待账号就绪）
- [ ] macOS 正式 Developer ID 签名与公证（需 Apple Developer 证书，当前仅 ad-hoc 本地可用）
- [ ] 真实支付 / 订阅自助结账（当前授权码由管理员手工签发）

### M4 · Team / Cloud
- [x] 服务端控制面 v2（2027-01-01，Cloudflare Worker + D1，已部署并通过 66 项 smoke）：安装标识注册、账号注册/登录/会话、默认上传行为事件/扫描摘要/报告导出元数据/反馈（无同意开关；报告内容与页面明细拒收）、项目与站点、扫描摘要历史、反馈与每日匿名基准（benchmarks_daily）、云端任务队列（pull worker 领取/心跳/完成）、管理员用户/扫描/总览接口；长留存默认 free 3650 天 / paid 36500 天，定时 cron 清理过期数据并重建基准。
- [ ] 客户端接入默认上传（Lite 已接入行为事件/扫描摘要/报告导出元数据/反馈；扩展随核心同步；桌面端待接入）
- [ ] 团队成员权限、告警、配额与支付
- [ ] 云端渲染 Worker（公共页面 sitemap/HTTP/渲染扫描；登录态与万页渲染继续走本地 Desktop Worker）

### M5 · Enterprise / API
- API Key 与开放接口
- 私有化部署包
- 审计日志与合同交付

## 5. 当前批次落地结果

- `indexguard-lite.user.js` v1.8.12：隐藏商业化 UI，保留授权底座代码；在单页核心之外补齐免费轻量工作台（顶层五视图：单页/批量/站点/历史/定时；批量 ≤10 标签页顺序扫描；同源静态站点 ≤50 页含 5 条站点级规则；历史 30 URL×10 快照与 fixed/added；浏览器内定时 ≤3/最短 60 分钟；备份导入导出；HTML/MD/JSON 与浏览器打印 PDF；问题搜索排序与跨页高频问题）；`window.__INDEXGUARD_LITE__` 扩展暴露 `runSiteScan` / `startBatch` / `parseBatchUrls` / `loadHistory` / `addSchedule` / `exportBackup` / `importBackupData` / `setView` 等测试与桌面复用入口。
- `products/desktop/` v0.2.0：新增 `lib/site-crawler.js`、`lib/batch.js`、`lib/scheduler.js`，以及批量 / 站点 / 导出 / 定时巡检 UI 和 IPC；站点级 5 项阈值可配置；新增 `full-acceptance.js`（`npm run accept` 24/24 通过），覆盖核心 API、5 条站点规则逐一命中与阈值覆盖、URL 规范化、sitemap/sitemapindex/BFS、批量去重与部分失败、历史 fixed/added、4 种报告导出、UI 全链路、定时立即运行/自动 tick/删除/重启恢复；`smoke`、`smoke:batch`、`smoke:ui` 全部通过。
- `products/chrome-extension/`：MV3 基础壳，`npm run build:products` 从核心同步 `content.js` 与版本号（当前 1.7.0）。
- `docs/index.html`：落地页已补产品矩阵、中英双语定价区，文案已同步油猴商业化入口隐藏与桌面端 M3 状态。
- 本轮增量（2026-12-31，v1.8.12 免费轻量工作台）：油猴脚本补齐与桌面付费版有清晰差异的基础能力——问题搜索/排序、批量 URL（≤10）、同源静态站点扫描（≤50 页、不执行 JS、5 条站点级规则）、多快照历史（30 URL×10，含趋势与 fixed/added）、浏览器内定时复检（≤3 任务/最短 60 分钟）、配置与历史备份导入导出、浏览器打印 PDF；桌面端保留渲染级万页全站、后台常驻/全站定时、登录窗口、子域名、增量、断点续扫、品牌模板与直接 PDF。新增 `products/desktop/lite-acceptance.js`（`npm run accept:lite`）12 项端到端验收全部通过。
- 本轮增量（2026-12-31）：桌面端补齐页面级 43 项阈值透传、批量重试/取消、多快照历史、robots Disallow 过滤、SPA 渲染链接回退、定时任务 partial/error/启停/改间隔、托盘常驻与通知、报告自动清理、品牌报告模板、桌面授权 UI（默认不强制）、macOS 本地打包脚本与 Chrome 扩展 zip 打包脚本；新增 `extra-acceptance.js` 11 项端到端验收。2026-12-31 UX 全量优化后新增 `ux-acceptance.js` 12 项端到端验收；随后新增 `full-scan-acceptance.js` 13 项全站全量扫描验收（sitemapindex 展开/过滤/截断、路径/参数/lastmod 过滤与筛选全空、同站链接深度模式、GET 表单入口不提交 POST、URL 清单模式、Pro 门禁、54 页跨暂停续扫与明细 JSONL、汇总报告导出、参数归一化/子域名判断、登录态会话复用、增量变化/历史问题筛选、全站失败重试合并、全站定时任务创建/编辑/立即执行）与 `layout-acceptance.js` 3 项版式验收（隐藏空条/标签截断/按钮换行/块间距/横向溢出/来源切换/900px 窄窗/新增选项不溢出），并新增 `stress-acceptance.js` 3 项万页级压力验收；累计 66/66 通过。
- 下一步优先级：**v1.8.12 发布与 OpenUserJS 补发 → Chrome 扩展商店提交（账号与费用就绪后）→ Apple 正式签名/公证（证书就绪后）→ 真实用户付费验证与支付接入**。

## 6. 边界

- 桌面端定时巡检为本地应用内常驻调度：应用窗口打开期间生效，退出后不执行；云端定时任务尚在 M4 规划中。
- 全站扫描不自动提交 POST 表单（避免写操作）；需要登录的页面先通过「打开登录窗口」人工完成登录/验证码后复用会话；万页逐页渲染实测基准为 1.05 页/秒（本机软件渲染环境 120 页），完整 1 万页逐页渲染约 2.6 小时，压力验收覆盖 10,000 URL 发现/队列落盘与 120 页真实吞吐，未在本机跑完整 1 万页渲染。
- Chrome 扩展当前是可加载的基础壳，已可打成 zip；尚未提交商店审核（受账号与 $5 开发者费用阻断）。
- 授权码校验已在油猴核心落地并保留，桌面/扩展随构建复用核心后具备同一底层能力，但当前对外 UI 隐藏，尚未做独立商店打包。
- 规则仍保持普适，不引入特定站点规则；无通用标准的阈值均做成可配置项并给默认值。
- 不接入需要付费的第三方服务；商业化基础设施优先复用 Cloudflare Worker / D1 现有免费额度。