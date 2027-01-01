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
