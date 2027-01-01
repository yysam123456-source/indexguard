# IndexGuard backend Worker

Cloudflare Worker + D1 backend for IndexGuard. It keeps the legacy aggregate telemetry and license endpoints, and adds the full data platform API for user accumulation:

- Accounts + sessions (`users`, `sessions`)
- Anonymous-by-default client installations (`installations`)
- Scan upload with full payload, findings, pages (`scans`, `scan_findings`, `scan_pages`)
- Usage events (`events`)
- Reports (`reports`)
- Projects / sites (`projects`, `sites`)
- Cloud jobs + pull workers (`jobs`, `workers`)
- Admin overview (`/admin/*`, protected by `STATS_TOKEN`)

**Data policy:** clients upload scan data, URLs, findings, pages, reports and events **by default**; the client exposes an opt-out switch. The server keeps data long-term by default (free 10 years / paid 100 years) and does not delete on a short TTL. Credentials are hashed where applicable; page cookies/login sessions are never uploaded to this server.

## Base URL

`https://indexguard-telemetry.yysam123456.workers.dev`

## Auth model

- User session: `Authorization: Bearer igs_...` (returned by `/v1/auth/register` and `/v1/auth/login`)
- Installation (default anonymous upload identity): `Authorization: Bearer igi_...` (returned by `/v1/installations/register`)
- Worker: `Authorization: Bearer igw_...` (returned by `/v1/workers/register`)
- Admin: `Authorization: Bearer <STATS_TOKEN>` for `/stats`, `/admin/overview`, `/admin/users`, `/admin/scans`
- License admin: `Authorization: Bearer <LICENSE_ADMIN_TOKEN>` for `/admin/license/issue`, `/admin/license/revoke`

## Legacy endpoints (kept compatible)

- `GET /health`
- `POST /event` — legacy opt-in anonymous aggregate event (`scan`, `opt_in`, `export`)
- `GET /stats` — legacy aggregate stats (auth: `STATS_TOKEN`)
- `GET /license/plans`
- `POST /license/verify` — body `{"key":"IG1-...","product":"userscript","version":"1.7.0"}`
- `POST /admin/license/issue` — body `{"plan":"pro|team|enterprise","days":30,"label":"..."}`
- `POST /admin/license/revoke` — body `{"key":"IG1-..."}`

## Full API (v1)

### Meta & installations

- `GET /v1/meta` — service schema, upload-by-default flag, retention table, endpoint directory, plans
- `POST /v1/installations/register` — body `{type,version,rulesVersion,locale,platform,timezone,userAgent,uploadEnabled?}`; returns `{installationId, installToken, uploadEnabled:true, ...}`
- `POST /v1/installations/heartbeat` — auth installation; updates version/uploadEnabled/lastSeenAt

### Accounts

- `POST /v1/auth/register` — `{email,password,name?}`; returns `{user, token, expiresAt}`; creates default project
- `POST /v1/auth/login` — `{email,password}`; returns session token
- `GET /v1/auth/me` (or `/v1/me`)
- `PATCH /v1/me` — `{name?, settings?, dataUploadEnabled?}`
- `POST /v1/auth/logout`
- `GET /v1/me/overview` — user counts + recent scans
- `POST /v1/me/claim-installation` — `{installToken}`; links anonymous installation/scans/reports/events to account and auto-creates sites

### Default upload ingestion

- `POST /v1/ingest/scan` — auth installation or user; body `{client:{...}, trigger?, scan:{id?,kind,url,host,status,score,grade,verdict,pageType,issues,pages,passed,unmeasured,counts,durationMs,raw...}}`; stores full payload + findings + pages; returns `{scanId, pages, findings, retentionDays, expiresAt}`
- `POST /v1/ingest/events` — auth installation or user; body `{events:[{event, ...payload}]}` (up to 200)
- `POST /v1/reports` — auth installation or user; `{scanId?, format, name?, content, encoding?:"utf8"|"base64"}`; stores report content (≤ 900 KB)
- `GET /v1/reports` — list own reports
- `GET /v1/reports/:id` — metadata
- `GET /v1/reports/:id/download` — download content
- `DELETE /v1/reports/:id`

### History & data

- `GET /v1/scans?limit=&offset=&kind=&host=&status=` — own scans (installation or user)
- `GET /v1/scans/:id` — full payload + findings + pages
- `DELETE /v1/scans/:id` — delete own scan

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

- `GET /admin/overview` — table counts, today scans, storage bytes, recent users/scans
- `GET /admin/users` — users with scan/installation counts
- `POST /admin/users/:id/plan` — `{plan:"free|pro|team|enterprise"}`
- `GET /admin/scans?limit=` — recent scans
- `GET /admin/scans/:id` — full scan detail

## Retention

- Plan retention: free 3650 days, pro/team/enterprise 36500 days (set in `LICENSE_PLANS`).
- Scheduled cron (`17 3 * * *`) deletes expired sessions and expired scans/reports/events; with current limits this is effectively long-term retention.
- Full scan payloads, findings, pages, reports, and raw events are kept in D1. Page content snapshots, if uploaded, live in `payload_json` only.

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
