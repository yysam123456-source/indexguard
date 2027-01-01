-- IndexGuard backend schema (Cloudflare D1 / SQLite)
-- Data policy:
--   - Behavior events, scan SUMMARIES and report export metadata are stored by default (no consent toggle).
--   - Report content and full scan detail (DOM/pages/findings/evidence) are NEVER uploaded or stored.
--   - Long retention by default; credentials are stored only as hashes where applicable.

-- ---------- legacy aggregate telemetry ----------
CREATE TABLE IF NOT EXISTS totals (
  name TEXT PRIMARY KEY,
  n INTEGER NOT NULL DEFAULT 0
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS daily_totals (
  day TEXT PRIMARY KEY,
  scans INTEGER NOT NULL DEFAULT 0,
  scan_ok INTEGER NOT NULL DEFAULT 0,
  scan_fail INTEGER NOT NULL DEFAULT 0,
  opt_ins INTEGER NOT NULL DEFAULT 0,
  exports INTEGER NOT NULL DEFAULT 0
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS daily (
  day TEXT NOT NULL,
  metric TEXT NOT NULL,
  value TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, metric, value)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS rule_hits (
  day TEXT NOT NULL,
  rule_id TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, rule_id)
) WITHOUT ROWID;

-- ---------- licensing ----------
CREATE TABLE IF NOT EXISTS licenses (
  key_hash TEXT PRIMARY KEY,
  plan TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  issued_at TEXT NOT NULL,
  expires_at TEXT,
  revoked INTEGER NOT NULL DEFAULT 0,
  last_verified_at TEXT
) WITHOUT ROWID;

-- ---------- accounts & sessions ----------
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  plan TEXT NOT NULL DEFAULT 'free',
  status TEXT NOT NULL DEFAULT 'active',
  settings_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_login_at TEXT
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  last_seen_at TEXT
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

-- ---------- client installations (anonymous upload identity; upload is always on) ----------
CREATE TABLE IF NOT EXISTS installations (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  user_id TEXT,
  client_type TEXT NOT NULL DEFAULT 'unknown',
  client_version TEXT NOT NULL DEFAULT 'unknown',
  rules_version TEXT NOT NULL DEFAULT 'unknown',
  locale TEXT DEFAULT '',
  platform TEXT DEFAULT '',
  timezone TEXT DEFAULT '',
  user_agent TEXT DEFAULT '',
  settings_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS idx_installations_user ON installations(user_id);
CREATE INDEX IF NOT EXISTS idx_installations_seen ON installations(last_seen_at);

-- ---------- projects / sites ----------
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS idx_projects_user ON projects(user_id);

CREATE TABLE IF NOT EXISTS sites (
  id TEXT PRIMARY KEY,
  project_id TEXT,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  host TEXT NOT NULL DEFAULT '',
  settings_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_scanned_at TEXT
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS idx_sites_user_host ON sites(user_id, host);
CREATE INDEX IF NOT EXISTS idx_sites_project ON sites(project_id);

-- ---------- scan summaries (NO page detail / findings / evidence / report content) ----------
CREATE TABLE IF NOT EXISTS scans (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  installation_id TEXT,
  project_id TEXT,
  site_id TEXT,
  kind TEXT NOT NULL DEFAULT 'single',
  trigger_source TEXT NOT NULL DEFAULT 'upload',
  url TEXT,
  host TEXT,
  status TEXT NOT NULL DEFAULT 'done',
  score REAL,
  grade TEXT,
  verdict TEXT,
  page_type TEXT,
  rules_version TEXT,
  script_version TEXT,
  issues_count INTEGER NOT NULL DEFAULT 0,
  passed_count INTEGER NOT NULL DEFAULT 0,
  unmeasured_count INTEGER NOT NULL DEFAULT 0,
  severity_json TEXT NOT NULL DEFAULT '{}',
  duration_ms INTEGER,
  pages_count INTEGER NOT NULL DEFAULT 0,
  pages_ok INTEGER NOT NULL DEFAULT 0,
  pages_failed INTEGER NOT NULL DEFAULT 0,
  pages_skipped INTEGER NOT NULL DEFAULT 0,
  size_bucket TEXT NOT NULL DEFAULT 'unknown',
  top_rules_json TEXT NOT NULL DEFAULT '[]',
  error_category TEXT,
  has_sitemap INTEGER,
  crawl_depth_max INTEGER,
  started_at TEXT,
  finished_at TEXT,
  client_ts TEXT,
  created_at TEXT NOT NULL,
  expires_at TEXT,
  country TEXT,
  user_agent TEXT
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS idx_scans_user_created ON scans(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_scans_installation_created ON scans(installation_id, created_at);
CREATE INDEX IF NOT EXISTS idx_scans_host ON scans(host);
CREATE INDEX IF NOT EXISTS idx_scans_created ON scans(created_at);
CREATE INDEX IF NOT EXISTS idx_scans_expires ON scans(expires_at);

-- ---------- usage events (raw behavior stream, always uploaded by default) ----------
CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  installation_id TEXT,
  user_id TEXT,
  event TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  session_id TEXT,
  client_version TEXT,
  rules_version TEXT,
  plan TEXT,
  locale TEXT,
  country TEXT,
  created_at TEXT NOT NULL,
  expires_at TEXT
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS idx_events_created ON events(created_at);
CREATE INDEX IF NOT EXISTS idx_events_user ON events(user_id);
CREATE INDEX IF NOT EXISTS idx_events_installation ON events(installation_id);
CREATE INDEX IF NOT EXISTS idx_events_event ON events(event);

-- ---------- report export behavior (metadata only; report content is NOT stored) ----------
CREATE TABLE IF NOT EXISTS report_exports (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  installation_id TEXT,
  scan_id TEXT,
  format TEXT NOT NULL DEFAULT 'json',
  name TEXT NOT NULL DEFAULT '',
  size_bytes INTEGER NOT NULL DEFAULT 0,
  pages_count INTEGER NOT NULL DEFAULT 0,
  meta_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  expires_at TEXT
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS idx_report_exports_user_created ON report_exports(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_report_exports_installation ON report_exports(installation_id);
CREATE INDEX IF NOT EXISTS idx_report_exports_scan ON report_exports(scan_id);

-- ---------- user feedback on findings/rules (ground truth for rule quality) ----------
CREATE TABLE IF NOT EXISTS feedback (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  installation_id TEXT,
  scan_id TEXT,
  rule_id TEXT,
  verdict TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  host TEXT,
  page_type TEXT,
  meta_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  expires_at TEXT
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS idx_feedback_created ON feedback(created_at);
CREATE INDEX IF NOT EXISTS idx_feedback_user ON feedback(user_id);
CREATE INDEX IF NOT EXISTS idx_feedback_installation ON feedback(installation_id);
CREATE INDEX IF NOT EXISTS idx_feedback_rule ON feedback(rule_id, verdict);

-- ---------- daily aggregated benchmarks (derived/anon; no individual report content) ----------
CREATE TABLE IF NOT EXISTS benchmarks_daily (
  day TEXT NOT NULL,
  dimension TEXT NOT NULL,
  bucket TEXT NOT NULL,
  metric TEXT NOT NULL,
  value REAL NOT NULL DEFAULT 0,
  n INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (day, dimension, bucket, metric)
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS idx_benchmarks_day_dim ON benchmarks_daily(day, dimension);

-- ---------- cloud jobs & workers ----------
CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  project_id TEXT,
  site_id TEXT,
  kind TEXT NOT NULL DEFAULT 'scan',
  status TEXT NOT NULL DEFAULT 'queued',
  priority INTEGER NOT NULL DEFAULT 0,
  payload_json TEXT NOT NULL DEFAULT '{}',
  result_json TEXT,
  error TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  worker_id TEXT,
  created_at TEXT NOT NULL,
  queued_at TEXT NOT NULL,
  claimed_at TEXT,
  finished_at TEXT,
  lease_until TEXT
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS idx_jobs_user_status ON jobs(user_id, status);
CREATE INDEX IF NOT EXISTS idx_jobs_status_priority ON jobs(status, priority, created_at);

CREATE TABLE IF NOT EXISTS workers (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  token_hash TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'local',
  capabilities_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL,
  last_heartbeat_at TEXT
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS idx_workers_user ON workers(user_id);

-- ---------- Web workbench: server-side scans (v3) ----------
-- Server-generated scan results are retained for the owner (or share link); they are NOT uploaded client reports.
CREATE TABLE IF NOT EXISTS web_scans (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  installation_id TEXT,
  url TEXT NOT NULL,
  final_url TEXT,
  host TEXT,
  page_type TEXT NOT NULL DEFAULT 'website',
  status TEXT NOT NULL DEFAULT 'done',
  score REAL,
  grade TEXT,
  verdict TEXT,
  issues_count INTEGER NOT NULL DEFAULT 0,
  passed_count INTEGER NOT NULL DEFAULT 0,
  unmeasured_count INTEGER NOT NULL DEFAULT 0,
  coverage_pct INTEGER NOT NULL DEFAULT 0,
  access_token_hash TEXT,
  is_public INTEGER NOT NULL DEFAULT 0,
  share_token TEXT UNIQUE,
  report_json TEXT NOT NULL DEFAULT '{}',
  diagnostics_json TEXT NOT NULL DEFAULT '{}',
  duration_ms INTEGER,
  ip_hash TEXT,
  trigger_source TEXT NOT NULL DEFAULT 'web',
  error_category TEXT,
  created_at TEXT NOT NULL,
  expires_at TEXT,
  updated_at TEXT NOT NULL
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS idx_web_scans_user ON web_scans(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_web_scans_created ON web_scans(created_at);
CREATE INDEX IF NOT EXISTS idx_web_scans_share ON web_scans(share_token);
CREATE INDEX IF NOT EXISTS idx_web_scans_host ON web_scans(host);

CREATE TABLE IF NOT EXISTS site_scans (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  project_id TEXT,
  site_id TEXT,
  name TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL,
  host TEXT NOT NULL DEFAULT '',
  mode TEXT NOT NULL DEFAULT 'auto',
  status TEXT NOT NULL DEFAULT 'queued',
  config_json TEXT NOT NULL DEFAULT '{}',
  discovered_count INTEGER NOT NULL DEFAULT 0,
  pages_total INTEGER NOT NULL DEFAULT 0,
  pages_done INTEGER NOT NULL DEFAULT 0,
  pages_ok INTEGER NOT NULL DEFAULT 100,
  pages_failed INTEGER NOT NULL DEFAULT 0,
  pages_skipped INTEGER NOT NULL DEFAULT 0,
  current_url TEXT,
  avg_score REAL,
  grade TEXT,
  verdict TEXT,
  issues_total INTEGER NOT NULL DEFAULT 0,
  is_public INTEGER NOT NULL DEFAULT 0,
  share_token TEXT UNIQUE,
  site_meta_json TEXT NOT NULL DEFAULT '{}',
  summary_json TEXT NOT NULL DEFAULT '{}',
  error TEXT,
  created_at TEXT NOT NULL,
  started_at TEXT,
  finished_at TEXT,
  updated_at TEXT NOT NULL,
  monitor_id TEXT,
  expires_at TEXT
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS idx_site_scans_user ON site_scans(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_site_scans_status ON site_scans(status, updated_at);
CREATE INDEX IF NOT EXISTS idx_site_scans_share ON site_scans(share_token);

CREATE TABLE IF NOT EXISTS site_scan_pages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  scan_id TEXT NOT NULL,
  url TEXT NOT NULL,
  depth INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',
  http_status INTEGER,
  score REAL,
  grade TEXT,
  issues_count INTEGER NOT NULL DEFAULT 0,
  top_issues_json TEXT NOT NULL DEFAULT '[]',
  title TEXT NOT NULL DEFAULT '',
  ttfb_ms INTEGER,
  words_cjk INTEGER NOT NULL DEFAULT 0,
  words_latin INTEGER NOT NULL DEFAULT 0,
  expanded INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  started_at TEXT,
  finished_at TEXT,
  UNIQUE(scan_id, url)
);
CREATE INDEX IF NOT EXISTS idx_site_scan_pages_queue ON site_scan_pages(scan_id, status, id);

-- ---------- monitors / alerting ----------
CREATE TABLE IF NOT EXISTS monitors (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  project_id TEXT,
  site_id TEXT,
  name TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL,
  host TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'single',
  frequency TEXT NOT NULL DEFAULT 'daily',
  enabled INTEGER NOT NULL DEFAULT 1,
  config_json TEXT NOT NULL DEFAULT '{}',
  webhook_url TEXT,
  alert_on TEXT NOT NULL DEFAULT 'regression_or_failure',
  next_run_at TEXT,
  last_run_at TEXT,
  last_status TEXT,
  last_score REAL,
  last_grade TEXT,
  last_scan_id TEXT,
  last_site_scan_id TEXT,
  consecutive_failures INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS idx_monitors_due ON monitors(enabled, next_run_at);
CREATE INDEX IF NOT EXISTS idx_monitors_user ON monitors(user_id, created_at);

CREATE TABLE IF NOT EXISTS monitor_runs (
  id TEXT PRIMARY KEY,
  monitor_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ok',
  score REAL,
  grade TEXT,
  issues_count INTEGER NOT NULL DEFAULT 0,
  scan_id TEXT,
  site_scan_id TEXT,
  alert_sent INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  duration_ms INTEGER,
  created_at TEXT NOT NULL
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS idx_monitor_runs_monitor ON monitor_runs(monitor_id, created_at);

-- ---------- teams / project collaboration ----------
CREATE TABLE IF NOT EXISTS team_members (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'viewer',
  invited_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(project_id, user_id)
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS idx_team_members_user ON team_members(user_id);
CREATE INDEX IF NOT EXISTS idx_team_members_project ON team_members(project_id);

-- ---------- billing events (no card data) ----------
CREATE TABLE IF NOT EXISTS billing_events (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  provider TEXT NOT NULL DEFAULT 'manual',
  event_type TEXT NOT NULL DEFAULT '',
  plan TEXT,
  amount_cents INTEGER,
  currency TEXT,
  external_id TEXT,
  meta_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS idx_billing_events_user ON billing_events(user_id, created_at);

-- ---------- payment chain: subscriptions, webhook idempotency, auth rate limits ----------
CREATE TABLE IF NOT EXISTS billing_subscriptions (
  user_id TEXT PRIMARY KEY,
  provider TEXT NOT NULL DEFAULT 'stripe',
  customer_id TEXT,
  subscription_id TEXT,
  plan TEXT NOT NULL DEFAULT 'free',
  cycle TEXT NOT NULL DEFAULT 'monthly',
  status TEXT NOT NULL DEFAULT 'none',
  current_period_end TEXT,
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS idx_billing_sub_customer ON billing_subscriptions(customer_id);
CREATE INDEX IF NOT EXISTS idx_billing_sub_subscription ON billing_subscriptions(subscription_id);

CREATE TABLE IF NOT EXISTS webhook_events (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  type TEXT NOT NULL,
  received_at TEXT NOT NULL,
  processed_at TEXT,
  payload_json TEXT NOT NULL DEFAULT '{}'
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS auth_attempts (
  id TEXT PRIMARY KEY,
  action TEXT NOT NULL,
  key TEXT NOT NULL,
  created_at TEXT NOT NULL
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS idx_auth_attempts_key ON auth_attempts(action, key, created_at);
