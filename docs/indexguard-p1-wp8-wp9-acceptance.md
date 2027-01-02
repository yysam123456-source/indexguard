# IndexGuard P1 验收记录（WP8 监控 2.0 + WP9 API / CLI / MCP）

日期：2027-01-03（本地 Mac 环境验收；生产部署与生产冒烟见文末）
范围：P1 规格中的 WP8、WP9；其余 P1 条目（WP7 GEO 扩展、WP10 Team/Agency 细粒度权限、WP11 G-DIR v2、WP12 站点级扩展）仍在后续批次。

## 1. 功能清单

### WP8 监控 2.0
| 功能 | 实现 |
|---|---|
| 每 5 分钟调度到期监控 | 沿用现有 `crons = ["*/5 * * * *", "17 3 * * *"]` → `runDueMonitors()`，按 `next_run_at` 取到期任务，执行后按 6h/daily/weekly 推进下次时间 |
| 页面字段级 diff | 每次单页监控保存 `snapshot_json`：title、meta description、canonical、meta robots、noindex、html lang、H1 数量、HTTP 状态、score/grade、P0 规则集合；下次运行计算 `fields/addedP0/resolvedP0/addedRules/resolvedRules` 写入 `diff_json` |
| 站点级 diff | 站点监控保存站点快照（score/grade/verdict/页面数/失败页/P0 规则集合）；逐页汇总 P0，计算分数变化、新增/消除 P0、失败页变化 |
| 告警原因 | `alert_reason` JSON 数组：`score_drop`、`new_p0`、`grade_d`、`probe_failed`、`consecutive_failures`、`failed_pages`、`site_not_done`、`verdict_review`；Webhook payload 同时带 `alertReasons` + `diff` + `snapshot` |
| 告警历史 | `GET /v1/web/alerts?limit=` 返回当前用户带 `alertReason/diff/snapshot` 的运行记录；`GET /v1/web/monitors/:id/runs` 返回同结构脱敏运行记录 |
| 一键退订 | 每个监控有 `unsubscribe_token`；Webhook payload 带 `unsubscribeUrl`；`GET/POST /v1/monitor-unsubscribe?token=...` 关闭告警（`alert_on='off'`），浏览器打开返回中文提示页；`PATCH /v1/web/monitors/:id {"alertOn":"regression_or_failure"}` 可恢复 |
| 监控页 UI | `/monitors` 运行记录新增「变化 / 告警原因」列，显示字段 before→after 与新增/消除 P0 |
| 邮件告警 | **暂缓**：不引入收费依赖；当前只有 Webhook（Slack/Discord/Zapier 等均可直接接收）。接入免费邮件服务账号后再补 |

### WP9 API / CLI / MCP
| 功能 | 实现 |
|---|---|
| API key | `POST /v1/api-keys`（仅登录会话）创建 `ig_...` 密钥，明文只返回一次；数据库只存 SHA-256；支持 `read / scan / site / monitor` 四类 scope；`GET /v1/api-keys` 只显示前缀与 `lastUsedAt`；`DELETE /v1/api-keys/:id` 撤销后立即 401 |
| Bearer 认证 | `Authorization: Bearer ig_...` 复用用户会话体系；API key 不能管理 API key（403 `session_auth_required`）；按 key 120 次/分钟限流（429 `rate_limit_exceeded`） |
| Scope 校验 | 单页扫描需 `scan`、读取需 `read`、整站需 `site`、监控需 `monitor`；只读 key 调扫描返回 403 `api_key_scope_denied` |
| 账号页管理 | `/account` 新增 API keys 卡片：创建、一次性复制、列表（前缀/scope/最近使用）、撤销；链接 `/openapi.json` |
| OpenAPI | `GET /openapi.json`（OpenAPI 3.1.0），覆盖 scan/scans/site-scans/monitors/alerts/unsubscribe/api-keys |
| CLI | `scripts/indexguard.mjs`：`scan <url>`、`site <url> [--wait]`、`report <id>`、`alerts`，环境变量 `INDEXGUARD_API_KEY`、`INDEXGUARD_BASE_URL` |
| MCP server | `scripts/indexguard-mcp.mjs` stdio JSON-RPC：`initialize`、`tools/list`、`tools/call`；工具：`indexguard_scan`、`indexguard_site_scan`、`indexguard_get_report`、`indexguard_alerts` |
| GitHub Action 示例 | `docs/examples/indexguard-scan.yml`：定时/手动跑站点扫描并上传 JSON 报告 |
| WAF 白名单 | **外部阻塞**：Cloudflare 免费版 Bot Fight/托管挑战对非浏览器 UA 返回 403；现有 API token 无 WAF/Bot 管理写权限，Page Rule `disable_security` 实测无法绕过，已删除无效规则。浏览器 UA / 真实浏览器正常；后续在 Cloudflare Dashboard 关闭 Bot Fight Mode 或加 WAF Skip 规则即可 |

## 2. 数据库迁移
`telemetry/migrations/0005_p1_monitor_api.sql`
- `monitor_runs` 新增 `alert_reason`、`diff_json`、`snapshot_json`
- `monitors` 新增 `last_alert_at`、`unsubscribe_token`
- 新增 `api_keys` 表与 `idx_api_keys_user` 索引

## 3. 验收结果（本地 wrangler dev + 本地 D1 + fixture）
| 用例 | 结果 |
|---|---|
| `p1-monitor-api-smoke.mjs`：API key 创建/列表/一次性密钥/只读 scope 拦截/扫描/报告/站点扫描/OpenAPI/lastUsedAt/撤销 401；单页监控快照/title+noindex diff/新增 P0 Webhook/告警历史/退订/恢复 | **27/27 通过** |
| `p1-cli-mcp-smoke.mjs`：CLI scan/report/site --wait/alerts；MCP initialize/tools/list/tools/call/scan/report | **8/8 通过** |
| `p1-site-monitor-smoke.mjs`：站点监控队列子扫描/站点快照/新增 P0 R-NET-001 diff/告警原因/Webhook payload | **7/7 通过** |
| `p0-smoke.mjs`（P0 回归，带 GSC mock 变量） | **44/44 通过** |
| `node --check telemetry/src/*.mjs scripts/*.mjs` | 通过 |
| `npm run check:products` | 待执行（见生产记录） |

## 4. 已知边界
- 邮件告警未接外部邮件服务（遵守免费依赖前提）；Webhook 已可用。
- WAF/API 非浏览器 UA 放行需 Cloudflare Dashboard 权限；不影响浏览器用户和油猴/Web 端调用。
- 6h 监控的「真实等待 6 小时」用 `next_run_at` 计算与 `runDueMonitors` 调度逻辑验证；未做 6 小时真实挂机等待。
- 10k 页压测与服务器端渲染仍按 P0 决策暂缓。

## 5. 生产部署记录
- 远程 D1 迁移：2027-01-03 对 `indexguard-telemetry` 执行 `migrations/0005_p1_monitor_api.sql` 成功（30 张表）。
- Worker 部署：`npx wrangler deploy` 成功，Version ID `800ba8aa-8fa6-4bf7-8c8a-fc7e3d02ea13`，自定义域 `https://indexguard.craftisle.com`，`*/5 * * * *` 与 `17 3 * * *` 两个定时触发器在线。
- 生产冒烟 `telemetry/p1-prod-smoke.mjs`：**16/16 通过**（Chrome UA 经 curl 访问：`/health`、`/openapi.json`、`/v1/meta`；注册临时账号；创建 API key → 明文仅返回一次 → 列表不回显 → API key 发起扫描/读报告 → API key 调 `/v1/api-keys` 被 403 拦截 → 撤销后 401；创建单页监控并立即运行 → 运行记录含 snapshot + diff → `alertOn=off` → 重跑返回 alertReasons → 告警历史 200）。
- GitHub：`8aa2bcf feat(p1): monitor 2.0 diff/alerts/unsubscribe and API keys + OpenAPI + CLI + MCP` 已推送 `main`。
- 官网静态页 `docs/`：已发布 Cloudflare Pages，部署 `https://c938f91f.indexguard.pages.dev`（`indexguard` 项目生产分支 `main`）。
- 已知：Cloudflare 边缘挑战仍会对纯非浏览器 UA（如默认 curl）返回 403；生产冒烟沿用 Chrome UA 通过，浏览器真实用户与油猴不受影响。
