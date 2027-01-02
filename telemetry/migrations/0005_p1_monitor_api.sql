-- 0005: P1 monitor 2.0 (field diff / alert history / unsubscribe) + API keys
ALTER TABLE monitor_runs ADD COLUMN alert_reason TEXT;
ALTER TABLE monitor_runs ADD COLUMN diff_json TEXT;
ALTER TABLE monitor_runs ADD COLUMN snapshot_json TEXT;

ALTER TABLE monitors ADD COLUMN last_alert_at TEXT;
ALTER TABLE monitors ADD COLUMN unsubscribe_token TEXT;

CREATE TABLE IF NOT EXISTS api_keys (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  key_prefix TEXT NOT NULL DEFAULT '',
  key_hash TEXT NOT NULL UNIQUE,
  scopes TEXT NOT NULL DEFAULT '["read","scan","site","monitor"]',
  revoked INTEGER NOT NULL DEFAULT 0,
  last_used_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS idx_api_keys_user ON api_keys(user_id, created_at);
