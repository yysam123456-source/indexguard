# IndexGuard P0（free-first）功能清单与验收报告

- 日期：2027-01-02
- 规格来源：`.scratch/indexguard-rebaseline/spec.md` v2（用户确认的 P0 规格）
- 版本：Worker 生产版本 `410ddb27-d7b7-49bc-a326-45b14d31d8a1`；GitHub `main@0c15f27`；油猴 `1.9.1`；Web 构建 `web-app.mjs` 随 Worker 发布
- 外部依赖原则：只用免费额度（Cloudflare Workers / D1 / Queues Free、Google Search Console URL Inspection 免费配额），不启用 Workers AI / 服务器端浏览器渲染 / 付费探测 / 付费代理；P0 隐藏定价入口，不售卖 Pro/Team/Enterprise。

## 一、功能清单与验收标准（P0）

| 编号 | 功能 | 验收标准 | 结果 |
|---|---|---|---|
| P0-1 | 免费口径统一 500 页 | 所有套餐 `sitePages=500`；>500 返回 403 `plan_limit_pages`，提示 10k/50k 与渲染暂缓，不引导升级；首页/官网/README 无旧 50,000 口径 | 通过 |
| P0-2 | 站点预检 | `POST /v1/web/site-scans/preflight` 返回 allowed、limit=500、sitemap 估算、robots/sitemap 状态、renderAvailable=false、预计耗时、当日已用 ops/limit、warnings；写 `site.preflight` 事件 | 通过 |
| P0-3 | 云端队列执行 | 创建站点扫描后返回 `queueMode='queue'`，由 Cloudflare Queue 消费者执行；关掉标签页仍继续；失败按重试策略重入队，租约 30s，过期租约由 5 分钟 cron 恢复 | 通过（本地 + 生产） |
| P0-4 | 免费队列守卫 | 当日 `queue_ops_estimate` 之和 + 本次预估 > 8000（10,000 的 80%）时返回 429 `free_quota_paused`，写 `free_quota.paused` 事件，不 500 | 通过 |
| P0-5 | 免费站点数上限 | 免费账号最多 1 个站点，第 2 个不同 host 返回 403 `site_limit`；同 host 复用允许 | 通过 |
| P0-6 | 覆盖漏斗 | `coverage` 包含 discovered/eligible/queued/scanned/succeeded/failed/skipped/skippedByReason{robots,nonHtml,crossHost}/notQueued/rendered/unrendered/spa_likely/queueLimit/renderAvailable/coveragePct，且 discovery 去重、跳过原因可对账 | 通过 |
| P0-7 | SPA 未渲染标注 | 静态 HTML 判定疑似 SPA（mountRoot/scriptCount/moduleScripts/nextData/staticTextLen/h1Count 评分 ≥0.55），单页与逐页记录 `render_mode='unrendered'` + `spa_likely` + `spa_confidence`；报告明确“未渲染、未验证运行时” | 通过 |
| P0-8 | 运行时签名回调 | 单页扫描返回一次性 `runtimeKey`（仅存 sha256）；`POST /v1/web/scans/:id/runtime` 校验 key + HMAC-SHA256(`${scanId}:${installationId}:${JSON.stringify(runtime)}`)，合法则合并运行时指标并重评、标 `rendered`；错误/越权 403 | 通过 |
| P0-9 | Top3 修复动作 | 按影响页数×规则权重×严重级排序取 Top3，含 ruleId/title/severity/affectedPages/exampleUrls/fix（来自修复模板）/verify/expectedBenefit | 通过 |
| P0-10 | 模板分组 | 按首路径段聚合 pages/done/failed/issues/unrendered/avgScore/renderMode；分组页数之和 == scanned（>40 组时其余合并为“其他模板”，总和不变） | 通过 |
| P0-11 | 取消 / 续跑 / 仅重试失败页 | 取消后不再新增页面；`POST /v1/web/site-scans/:id/resume` 从剩余页继续；不重复已完成页；`retry-failed` 仅重试失败页；前端有对应按钮 | 通过 |
| P0-12 | 整站监控告警 | 整站 monitor 运行走站点扫描队列；完成后对启用的 webhook 发送 `monitor.alert`（kind=site），记录 `monitor_runs.alert_sent` | 通过 |
| P0-13 | GSC 实际收录（免费只读） | OAuth Web Flow（HMAC state）+ AES-256-GCM 加密 refresh/access token；站点列表选择；URL Inspection 抽样 ≤50 页/次、每站点 2,000 次/天；24h 缓存；429 降级 `quotaExhausted` + 未检查数量；401/403 标 `token_invalid`；>50 页站显示 notChecked；无连接只显示“未验证”；断开删除 token 与缓存 | 通过（mock Google 全链路）；真实 Google OAuth 待外部凭据 |
| P0-14 | 前端站点页 | 覆盖漏斗 KPI、未渲染提示条、Top3 卡片（含预期收益/受影响页/跳转）、模板分组表、GSC 卡片（连接/同步/未检查）、逐页未渲染标签、取消/继续/仅重试失败/打印报告/分享；轮询改为 GET `/v1/web/site-scans/:id`，不再调 `/step` | 通过 |
| P0-15 | 事件埋点 | 新增/记录：`site.preflight`、`site.scan.queued`、`site.scan.resumed`、`site.scan.cancelled`、`site.gsc.connected`、`site.gsc.synced`、`site.gsc.disconnected`、`site.report.top3_clicked`、`site.export.clicked`、`free_quota.paused`、`endpoint_fallback`；只上传行为事件/摘要，不上传报告正文/DOM/截图 | 通过 |
| P0-16 | 基准维度扩展 | `benchmarks_daily` 新增 `render_mode`（static/unrendered）、`coverage_band`、`index_status`（来自 GSC 缓存）、`gsc_connected`；n<10 不展示 | 通过（重建后 `/v1/benchmarks` 返回 render_mode/coverage_band/index_status） |
| P0-17 | 油猴 1.9.1 与主域切换 | `indexguard-lite.user.js` 版本 1.9.1、66 规则/46 阈值、API 主域 `https://indexguard.craftisle.com`；主域网络错误/5xx/WAF 非 JSON 403 自动回退 `workers.dev` 并只记一次 `endpoint_fallback`；正常 JSON 403 不回退 | 通过（vm 单测 6/6） |
| P0-18 | 油猴当前页补运行时 | 油猴对已打开页面采集运行时指标后，通过签名回调补全 Web 站点结果中缺失的 `rendered` 指标（Web 单页/站点结果明确提示用油猴补全） | 接口通过；UI 提示已上线，自动化浏览器端到端未在本地跑（见边界） |
| P0-19 | 文档与文案 | README、`docs/index.html`、`web/index.html` 统一 500 页免费口径/1.9.1/新域名；官网静态页已部署 `indexguard.pages.dev` | 通过 |
| P0-20 | 生产部署 | 远程 D1 应用 `0004_p0_free_tier.sql`、创建队列 `indexguard-site-scans`、`wrangler deploy` 成功（含 Queue producer/consumer、双 cron、custom domain） | 通过 |

## 二、自动化验收结果

本地环境：`wrangler dev --local --port 8799` + 本地 D1（`schema.sql` + `0004_p0_free_tier.sql`）+ `telemetry/p0-fixture-server.mjs`（站点 fixture 8795/8796/8797 + Google mock 8798）。

| 脚本 | 覆盖内容 | 结果 |
|---|---|---|
| `telemetry/p0-smoke.mjs` | meta/文案、preflight/501、队列站点扫描覆盖对账、SPA 标注、runtime 签名合法/非法/越权/缺失、GSC OAuth/同步/缓存/429/断开、monitor webhook、事件 | 44/44 通过 |
| `telemetry/p0-500-smoke.mjs` | 真实 500 页 fixture 全量扫描（97s，<15min）、覆盖 500/500、模板分组求和=500、Top3 字段、500 行无重复 URL、第二站点拒绝、取消稳定、续跑完成 500 页无重复 | 25/25 通过 |
| `telemetry/p0-guard-smoke.mjs` | 注入当日 ops≥9000 后 preflight 读数、创建返回 429 `free_quota_paused`、事件落库 | 4/4 通过 |
| `telemetry/p0-recovery-smoke.mjs` | 模拟消费者崩溃（status=running/processing + 过期租约、无队列消息），cron 恢复扫描至 100 页完成、无重复页、无残留 pending/running | 7/7 通过 |
| `telemetry/p0-gsc-limit-smoke.mjs` | 20 页站 GSC 20/20 对账；60 页站抽样 50、`notChecked=10`，站点 GET 同步显示 | 10/10 通过 |
| `telemetry/p0-userscript-fallback-test.mjs` | 主域网络错误/503/non-JSON 403 回退；JSON 403 不回退；双域故障返回 null；正常主域不碰备用 | 6/6 通过 |
| `telemetry/web-smoke.mjs`（回归） | 账号、Web 单页/站点、分享、监控、删除等 | 64/64 通过 |
| `telemetry/smoke.mjs`（回归） | 安装/事件/授权/反馈/基准/管理接口 | 66/66 通过 |
| `telemetry/payment-smoke.mjs`（回归） | Creem 结账/兑换/webhook 等既有链路 | 通过 |
| `telemetry/p0-prod-smoke.mjs`（生产） | `/health`、`/v1/meta`（rules_66/thresholds_46）、首页 500 页文案无付费引导、注册、preflight、生产队列站点扫描完成、覆盖/Top3/模板分组/renderMode、删除、GSC 状态接口 | 10/10 通过 |

## 三、生产状态

- Worker：`https://indexguard.craftisle.com`（custom domain）与 `https://indexguard-telemetry.yysam123456.workers.dev`，版本 `410ddb27-d7b7-49bc-a326-45b14d31d8a1`
- Queue：`indexguard-site-scans`（producer+consumer 已绑定；本地/生产队列链路均实测）
- D1：远程已应用 `0004_p0_free_tier.sql`（P0 列与 `gsc_connections`/`gsc_url_cache`）
- 官网静态页：`https://indexguard.pages.dev`（deployment `8a6832cc`，v1.9.1 / 免费 500 页 / 无 50,000 旧口径）
- 入口行为：浏览器 UA 访问 `/health`、`/v1/meta`、首页均 200 JSON/HTML；默认 curl UA 会命中 Cloudflare 托管挑战（非浏览器客户端请带正常 UA；油猴遇非 JSON 403 已自动回退 workers.dev）

## 四、边界、暂缓与外部阻塞（如实记录）

1. **GSC 真实 Google OAuth 未联调**：生产 `GOOGLE_CLIENT_ID/GOOGLE_CLIENT_SECRET` 未配置（工单 06 的 Google Cloud 项目、OAuth Client、回调 URI、测试站点属外部前置条件）；当前用 mock Google 完整验证了授权、回调、站点列表、URL Inspection、缓存、429/401 降级、断开。生产 `/v1/integrations/gsc/status` 返回 `configured=false`，UI 只显示未配置/未验证，不伪装数据。
2. **10k 压测**仅保留为候选，**50k 整站**按 P0 规格暂缓；本次最大实测为 500 页。
3. **服务器端渲染** `RENDER_SERVER_ENABLED=false`，SPA 不做服务器端渲染；只做静态识别与 unrendered 标注，运行时由油猴当前页通过签名回调补全。
4. **Cloudflare WAF 精确跳过规则**未改（当前 wrangler OAuth 令牌无 zone WAF 权限）；实测浏览器 UA 正常通过，非浏览器 UA 可能命中托管挑战；油猴已加 workers.dev 回退。后续若要支持非浏览器 API 客户端，需要具备 WAF 写权限的账号为 `/v1/*` 配 skip 规则或关闭 Bot Fight。
5. **油猴 1.9.1 平台发布**：GitHub `main@0c15f27` 已推送，raw 文件 @version=1.9.1；OpenUserJS 页面已自动同步显示 1.9.1；GreasyFork 受本机网络 TLS 拦截影响未能直接抓取核验，按同一 GitHub 源自动同步，需在浏览器中确认展示版本。
6. **生产烟测遗留**：`p0-prod-smoke.mjs` 每次会在生产注册一个 `p0-prod-*@example.com` 测试账号（站点扫描已删除）；属测试数据，可按需清理。
