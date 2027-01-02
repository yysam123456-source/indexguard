-- 0004: P0 free-tier site scan pipeline, SPA/render labels, coverage, GSC integration
-- Existing databases only: apply once. Fresh local DB should apply schema.sql then this file.

ALTER TABLE site_scans ADD COLUMN coverage_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE site_scans ADD COLUMN render_mode TEXT NOT NULL DEFAULT 'static';
ALTER TABLE site_scans ADD COLUMN render_sample_limit INTEGER NOT NULL DEFAULT 0;
ALTER TABLE site_scans ADD COLUMN queue_state TEXT;
ALTER TABLE site_scans ADD COLUMN lease_until TEXT;
ALTER TABLE site_scans ADD COLUMN heartbeat_at TEXT;
ALTER TABLE site_scans ADD COLUMN estimated_minutes INTEGER;
ALTER TABLE site_scans ADD COLUMN eligible_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE site_scans ADD COLUMN rendered_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE site_scans ADD COLUMN unrendered_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE site_scans ADD COLUMN top_actions_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE site_scans ADD COLUMN template_groups_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE site_scans ADD COLUMN queue_ops_estimate INTEGER NOT NULL DEFAULT 0;

ALTER TABLE site_scan_pages ADD COLUMN skip_reason TEXT;
ALTER TABLE site_scan_pages ADD COLUMN discovered_from TEXT;
ALTER TABLE site_scan_pages ADD COLUMN parent_url TEXT;
ALTER TABLE site_scan_pages ADD COLUMN render_mode TEXT NOT NULL DEFAULT 'static';
ALTER TABLE site_scan_pages ADD COLUMN spa_likely INTEGER NOT NULL DEFAULT 0;
ALTER TABLE site_scan_pages ADD COLUMN spa_confidence REAL;
ALTER TABLE site_scan_pages ADD COLUMN content_hash TEXT;
ALTER TABLE site_scan_pages ADD COLUMN runtime_merged INTEGER NOT NULL DEFAULT 0;

ALTER TABLE web_scans ADD COLUMN runtime_key_hash TEXT;

CREATE TABLE IF NOT EXISTS gsc_connections (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE,
  google_email TEXT,
  scope TEXT NOT NULL DEFAULT 'https://www.googleapis.com/auth/webmasters.readonly',
  refresh_token_enc TEXT NOT NULL,
  access_token_enc TEXT,
  access_expires_at TEXT,
  sites_json TEXT NOT NULL DEFAULT '[]',
  sitemaps_json TEXT NOT NULL DEFAULT '{}',
  last_sync_at TEXT,
  last_error TEXT,
  status TEXT NOT NULL DEFAULT 'connected',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS idx_gsc_connections_user ON gsc_connections(user_id);

CREATE TABLE IF NOT EXISTS gsc_url_cache (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  site_url TEXT NOT NULL,
  page_url TEXT NOT NULL,
  checked_at TEXT NOT NULL,
  index_status TEXT NOT NULL DEFAULT 'unknown',
  coverage_state TEXT DEFAULT '',
  robots_txt_state TEXT DEFAULT '',
  last_crawl_time TEXT,
  google_canonical TEXT DEFAULT '',
  user_canonical TEXT DEFAULT '',
  verdict TEXT DEFAULT '',
  page_fetch_state TEXT DEFAULT '',
  indexing_state TEXT DEFAULT '',
  expires_at TEXT,
  created_at TEXT NOT NULL
) WITHOUT ROWID;

CREATE UNIQUE INDEX IF NOT EXISTS idx_gsc_url_cache_unique ON gsc_url_cache(user_id, site_url, page_url);
CREATE INDEX IF NOT EXISTS idx_gsc_url_cache_checked ON gsc_url_cache(user_id, checked_at);
