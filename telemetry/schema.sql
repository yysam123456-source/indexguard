-- IndexGuard telemetry: aggregate-only schema (no URLs, page content, IP, or device IDs).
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

-- Commercial licensing: store only a SHA-256 hash of the license key, never the raw key.
CREATE TABLE IF NOT EXISTS licenses (
  key_hash TEXT PRIMARY KEY,
  plan TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  issued_at TEXT NOT NULL,
  expires_at TEXT,
  revoked INTEGER NOT NULL DEFAULT 0,
  last_verified_at TEXT
) WITHOUT ROWID;
