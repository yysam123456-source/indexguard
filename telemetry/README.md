# IndexGuard backend Worker

Cloudflare Worker + D1 backend for IndexGuard. It keeps legacy aggregate telemetry and license endpoints and provides the v1 data platform API for user and benchmark accumulation.

- Accounts + sessions (`users`, `sessions`)
- Anonymous client installations (`installations`, default upload identity)
- Behavior events (`events`)
- Scan summaries (`scans`; **no** page detail / findings / evidence / DOM / report content)
- Report export metadata (`report_exports`; content is never accepted or stored)
- User feedback on findings/rules (`feedback`)
- Daily anonymized benchmarks (`benchmarks_daily`)
- Projects / sites (`projects`, `sites`)
- Cloud jobs + pull workers (`jobs`, `workers`)
- Admin overview (`/admin/*`, protected by `STATS_TOKEN`)

**Data policy (v2, 2027-01-01):** clients upload behavior events, scan summaries, report export metadata, and feedback **by default**; there is no consent/opt-out toggle. Report content and full scan detail (pages/findings/evidence/DOM/screenshots/report files) are **never uploaded or stored**. Data is retained long-term by default (free 10 years / paid 100 years). Credentials are hashed where applicable; page cookies/login sessions are never uploaded.

## Base URL

`https://indexguard-telemetry.yysam123456.workers.dev`

## Auth model

- User session: `Authorization: Bearer igs_...` (returned by `/v1/auth/register` and `/v1/auth/login`)
- API key: `Authorization: Bearer ig_...` (created via session-auth `POST /v1/api-keys`, scopes `read|scan|site|monitor`, hashed at rest, revocable with `DELETE /v1/api-keys/:id`, 120 req/min best-effort limit)
- Installation (default anonymous upload identity): `Authorization: Bearer igi_...` (returned by `/v1/installations/register`)
- Worker: `Authorization: Bearer igw_...` (returned by `/v1/workers/register`)
- Admin: `Authorization: Bearer <STATS_TOKEN>` for `/stats`, `/admin/overview`, `/admin/users`, `/admin/scans`, `/admin/benchmarks/rebuild`
- License admin: `Authorization: Bearer <LICENSE_ADMIN_TOKEN>` for `/admin/license/issue`, `/admin/license/revoke`

## Legacy endpoints (kept compatible)

- `GET /health`
- `POST /event` — legacy aggregate event (`scan`, `opt_in`, `export`)
- `GET /stats` — legacy aggregate stats (auth: `STATS_TOKEN`)
- `GET /license/plans`
- `POST /license/verify` — body `{"key":"IG1-...","product":"userscript","version":"1.8.12"}`
- `POST /admin/license/issue` — body `{"plan":"pro|team|enterprise","days":30,"label":"..."}`
- `POST /admin/license/revoke` — body `{"key":"IG1-..."}`

## Web workbench & billing (v1.6+)

- `GET /` `/app` `/site` `/history` `/monitors` `/pricing` `/benchmarks` `/team` `/account` `/share/*` — bilingual SPA (EN / 中文 auto-detect, manual toggle)
- `POST /v1/web/scan` — anonymous or signed-in server-side static audit (66 rules, runtime-only rules marked not_measured), SSRF guard; returns `scanId` + `accessToken`
- `GET/DELETE /v1/web/scans/:id?key=`, `GET /v1/web/scans`, `POST/DELETE /v1/web/scans/:id/share`, `GET /v1/web/public/scan/:token`
- `POST /v1/web/site-scans` — login required; 50 pages free, up to 50,000 (default 10,000) on Pro/Team/Enterprise; `auto|sitemap|crawl`, include/exclude, depth, skipQuery, includeSubdomains; resumable batches via `POST /v1/web/site-scans/:id/step`, plus `GET` status/pages/share, `cancel`, `retry-failed`, `DELETE`
- `GET /v1/web/public/site/:token` — shared site scan summary + top pages
- `/v1/web/monitors` CRUD, `POST /:id/run`, `GET /:id/runs` — single-page and site monitors (6h / daily / weekly), webhook alerts with page field-level diff / new-P0 / score-drop / failed-page reasons, cron runner
- `GET /v1/web/alerts` — alert history with diff + reasons; `GET/POST /v1/monitor-unsubscribe?token=...` — one-click unsubscribe link carried in webhook payloads
- `GET/POST /v1/api-keys`, `DELETE /v1/api-keys/:id`, `GET /openapi.json` — API key management + OpenAPI 3.1; CLI `scripts/indexguard.mjs`; MCP stdio server `scripts/indexguard-mcp.mjs`; Action example `docs/examples/indexguard-scan.yml`
- `/v1/web/team` — Team/Enterprise project members (viewer / editor / admin)
- `GET /v1/web/overview`, `GET /v1/web/stats` — account overview and public aggregate counters
- `GET /v1/billing/plans|me?checkout_id=`, `POST /v1/billing/checkout|redeem|webhook|portal|cancel|resume` — plan display with monthly/yearly prices, Creem Checkout (product IDs per plan/cycle; metadata carries user/plan/cycle), return-from-checkout confirmation, HMAC-SHA256 signed + idempotent Creem webhook (checkout / subscription lifecycle / refund / dispute events), Creem Customer Portal, cancel-at-period-end / resume, billing history, early-access license redeem
- `POST /v1/auth/register|login|logout|change-password` — email+password accounts with login/registration rate limits; password change keeps the current session and signs out other sessions
- `/account` / `/pricing` pages — account page now includes subscription status, cancel/resume, portal entry, billing history and password change; pricing page supports monthly/yearly switch and resumes checkout after sign-in/registration
- `POST /v1/me/claim-installation` — link an existing anonymous userscript installation to a signed-in account

Payment activation (Cloudflare Worker secrets — never commit):
- `CREEM_API_KEY` — enables self-serve checkout (without it checkout returns 503 `billing_not_configured`, account/license flows still work)
- `CREEM_WEBHOOK_SECRET` — verifies `creem-signature` (HMAC-SHA256 hex over the raw body); endpoint `POST https://<worker>/v1/billing/webhook`, subscribe to `checkout.completed`, `subscription.active|paid|trialing|update|past_due|scheduled_cancel|canceled|expired|unpaid|paused`, `refund.created`, `dispute.created`
- Product IDs: `CREEM_PRODUCT_PRO_MONTHLY`, `CREEM_PRODUCT_PRO_YEARLY`, `CREEM_PRODUCT_TEAM_MONTHLY`, `CREEM_PRODUCT_TEAM_YEARLY` (all four required for `checkoutAvailable:true`); optional `CREEM_API_BASE` for a mock Creem API in tests
- D1 migrations: `wrangler d1 execute indexguard-telemetry --remote --file=migrations/0002_payment_chain.sql`, `--file=migrations/0003_creem_billing.sql`, `--file=migrations/0004_p0_free_tier.sql`, `--file=migrations/0005_p1_monitor_api.sql`

Tests:
- `node p1-prod-smoke.mjs` — production smoke on `https://indexguard.craftisle.com` (Chrome UA): API key, OpenAPI, monitor snapshot/diff/alert reasons, unsubscribe path (16 assertions, passed 2027-01-03)
- `BASE=http://127.0.0.1:8799 node p1-monitor-api-smoke.mjs` — P1 WP8 monitor diff/alerts/unsubscribe + WP9 API key/OpenAPI (27 assertions)
- `BASE=http://127.0.0.1:8799 node p1-cli-mcp-smoke.mjs` — P1 WP9 CLI + MCP stdio (8 assertions)
- `BASE=http://127.0.0.1:8799 node p1-site-monitor-smoke.mjs` — P1 WP8 site monitor diff/new-P0 alert (7 assertions)
- `BASE=http://127.0.0.1:8799 node smoke.mjs` — legacy v2 API (62 assertions)
- `BASE=http://127.0.0.1:8799 LICENSE_ADMIN_TOKEN=... CREEM_WEBHOOK_SECRET=... node web-smoke.mjs` — Web workbench + billing + teams + monitors + claim (Creem signed webhook when secret set)
- `BASE=http://127.0.0.1:8799 CREEM_WEBHOOK_SECRET=whsec_test node payment-smoke.mjs` — full payment chain against the in-script mock Creem API (register/login/change-password, monthly+yearly checkout, pending vs completed return sync, signed webhooks, idempotency, portal/cancel/resume, refund/dispute, history, rate limit); start local worker with `--var CREEM_API_KEY:creem_test_mock --var CREEM_WEBHOOK_SECRET:whsec_test --var CREEM_API_BASE:http://127.0.0.1:8798 --var CREEM_PRODUCT_PRO_MONTHLY:prod_pro_monthly --var CREEM_PRODUCT_PRO_YEARLY:prod_pro_yearly --var CREEM_PRODUCT_TEAM_MONTHLY:prod_team_monthly --var CREEM_PRODUCT_TEAM_YEARLY:prod_team_yearly`

## Full API (v1)

### Meta & installations

- `GET /v1/meta` — returns `schema:"indexguard.api.v2"`, `dataUploadDefault:true`, `consentToggle:false`, `dataPolicy`, behavior event list, endpoint directory, plans
- `POST /v1/installations/register` — body `{client:{type,version,rulesVersion,locale,platform,timezone,userAgent,sessionId}}`; returns `{installationId, installToken, dataUploadDefault:true, retentionDays, expiresAt}` (no consent toggle)
- `POST /v1/installations/heartbeat` — auth installation; updates client metadata and lastSeenAt

### Accounts

- `POST /v1/auth/register` — `{email,password,name?}`; returns `{user, token, expiresAt}`; creates default project
- `POST /v1/auth/login` — `{email,password}`; returns session token
- `GET /v1/auth/me` (or `/v1/me`)
- `PATCH /v1/me` — `{name?, settings?}` (no data-upload toggle)
- `POST /v1/auth/logout`
- `GET /v1/me/overview` — user counts (scans, report exports, feedback, projects, sites, installations) + recent scan summaries
- `POST /v1/me/claim-installation` — `{installToken}`; links anonymous installation/scans/report exports/events/feedback to account and auto-creates sites

### Default upload ingestion (summary + behavior only)

- `POST /v1/ingest/scan` — auth installation or user; body `{client:{...}, sessionId?, scanId?, scan:{id?,kind,trigger,url,host,status,score,grade,verdict,pageType,durationMs,issuesCount,passedCount,unmeasuredCount,pagesCount,pagesOk,pagesFailed,pagesSkipped,severityCounts,topRules,errorCategory,hasSitemap,crawlDepthMax,startedAt,finishedAt,timestamp}}`; stores a **summary only** and returns `{scanId, stored:"summary", contentStored:false, ...}`. Requests containing report/detail fields (`findings/issues/passed/unmeasured/evidence/html/markdown/content/body/dom/screenshots/pages` array/`report`) are rejected with `400 report_content_not_accepted`.
- `POST /v1/ingest/events` — auth installation or user; body `{context?, events:[{event, sessionId?, clientVersion?, rulesVersion?, locale?, ts?, ...props}]}` (up to 200); content-like fields are stripped, events stored with `event/session_id/client_version/rules_version/plan/locale/country`
- `POST /v1/reports` — auth installation or user; metadata only `{scanId?, format:"html|md|json|pdf|txt", name?, sizeBytes?, pagesCount?, sessionId?, meta?}`; content/body fields are rejected with `400 report_content_not_stored`; also records a `report.exported` event
- `GET /v1/reports` — list own report export metadata
- `GET /v1/reports/:id` — export metadata
- `GET /v1/reports/:id/download` — always `410 report_content_not_stored`
- `DELETE /v1/reports/:id`

### Feedback & benchmarks

- `POST /v1/feedback` — auth installation or user; `{scanId?, ruleId?, verdict:"fixed|false_positive|ignored|helpful|not_helpful", note?, host?, pageType?, sessionId?, meta?}`; stores ground-truth feedback and writes a `feedback.submitted` event
- `GET /v1/feedback?scanId=&limit=` — list own feedback
- `GET /v1/benchmarks?days=30&minSample=10` — daily anonymized aggregates from `benchmarks_daily`
- `POST /admin/benchmarks/rebuild` — admin (`STATS_TOKEN`); rebuilds daily benchmarks for a given day (default today)
- Cron (`17 3 * * *`) cleans expired rows and rebuilds yesterday/today benchmarks.

### History & data

- `GET /v1/scans?limit=&offset=&kind=&host=&status=` — own scan summaries
- `GET /v1/scans/:id` — scan summary + `topRules` + severity counts + feedback; `findings:[]`, `pages:[]`, `contentStored:false` (no payload)
- `DELETE /v1/scans/:id` — delete own scan summary

### Projects & sites

- `GET/POST /v1/projects`
- `GET/PATCH/DELETE /v1/projects/:id`
- `GET/POST /v1/projects/:id/sites`
- `GET/POST /v1/sites`, `GET/PATCH/DELETE /v1/sites/:id`

### Jobs & workers

- `POST /v1/jobs` — `{kind:"scan", projectId?, siteId?, payload:{...}, priority?}` → queued job
- `GET /v1/jobs?status=`, `GET /v1/jobs/:id`, `POST /v1/jobs/:id/cancel`
- `POST /v1/workers/register` — `{name, kind, capabilities}` → `{workerId, workerToken}`
- `GET /v1/workers`
- `POST /v1/workers/claim` — pulls next queued job for the worker's user
- `POST /v1/workers/heartbeat` — `{jobId, leaseSeconds?}`
- `POST /v1/workers/complete` — `{jobId, status:"done|partial|failed", result?, error?}`

### Admin

- `GET /admin/overview` — table counts, today scans, summary/event/feedback storage bytes, recent users/scans, data policy
- `GET /admin/users` — users with scan/installation counts
- `POST /admin/users/:id/plan` — `{plan:"free|pro|team|enterprise"}`
- `GET /admin/scans?limit=` — recent scan summaries
- `GET /admin/scans/:id` — scan summary only (no report content)
- `POST /admin/benchmarks/rebuild` — rebuild daily benchmarks

## Retention

- Plan retention: free 3650 days, pro/team/enterprise 36500 days (set in `LICENSE_PLANS`).
- Scheduled cron (`17 3 * * *`) deletes expired sessions/scans/report_exports/events/feedback; with current limits this is effectively long-term retention.
- Only structured behavior/measurement metadata is stored. Full scan detail, findings, pages, evidence, DOM, screenshots, and report files are never accepted.

## Local development & smoke test

```bash
cd telemetry
npx --yes wrangler@4 d1 execute indexguard-telemetry --local --file=schema.sql
npx --yes wrangler@4 dev --local --port 8799 --ip 127.0.0.1 \
  --var STATS_TOKEN:test-stats --var LICENSE_ADMIN_TOKEN:test-license

# in another terminal
BASE=http://127.0.0.1:8799 ADMIN_TOKEN=test-stats LICENSE_ADMIN_TOKEN=test-license node smoke.mjs
```

## Deploy

```bash
cd telemetry
npx --yes wrangler@4 d1 execute indexguard-telemetry --remote --file=schema.sql
npx --yes wrangler@4 deploy
```

Secrets (`STATS_TOKEN`, `LICENSE_ADMIN_TOKEN`) stay in Worker secrets, never in `wrangler.toml` or the repo.
