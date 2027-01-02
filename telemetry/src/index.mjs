/**
 * IndexGuard backend Worker (Cloudflare Worker + D1)
 *
 * Legacy endpoints retained:
 *   /health, /event, /stats, /license/plans, /license/verify, /admin/license/*
 *
 * Full data platform API (v1):
 *   installations, auth, scan/event/report ingestion (upload-by-default), projects/sites,
 *   scan history, jobs, worker registration/claim/complete, admin overview.
 *
 * Data policy:
 *   - Behavior events, scan SUMMARIES and report export metadata are uploaded/stored by default.
 *     There is no consent/opt-out toggle in clients.
 *   - Report CONTENT and full scan detail (pages/findings/evidence/DOM/screenshots) are NEVER
 *     uploaded or stored; only structured behavior/measurement metadata is retained.
 *   - Credentials (passwords, session tokens, installation tokens, worker tokens) are
 *     stored only as hashes where applicable. Page cookies / login sessions are never stored here.
 */

import { createWeb } from './web.mjs';
import { RULES_VERSION } from './engine.mjs';

const SERVICE = 'indexguard-api';
const SCHEMA_VERSION = 'indexguard.api.v2';

const ALLOWED_EVENTS = new Set(['scan', 'export']);
const PAGE_TYPES = new Set(['website', 'landing', 'game', 'tool', 'unknown']);
const GRADES = new Set(['A', 'B', 'C', 'D', '']);
const VERDICTS = new Set(['ADMIT', 'REVIEW', 'REJECT', '']);
const DURATION_BUCKETS = new Set(['<1s', '1-3s', '3-10s', '>10s', 'unknown']);
const SCORE_BANDS = new Set(['0-49', '50-64', '65-79', '80-100', 'unknown']);
const OVERRIDE_BUCKETS = new Set(['0', '1-3', '4-10', '>10']);
const RULE_RE = /^R-[A-Z0-9-]{1,24}$/;
const VERSION_RE = /^[0-9A-Za-z._-]{1,24}$/;
const ID_RE = /^[A-Za-z0-9._:-]{1,100}$/;
const LICENSE_KEY_RE = /^IG1(?:-[A-Z2-9]{4}){6}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CLIENT_TYPES = new Set(['userscript', 'extension', 'desktop', 'web', 'api', 'unknown']);
const SCAN_KINDS = new Set(['single', 'batch', 'site', 'full', 'page', 'api']);
const REPORT_FORMATS = new Set(['html', 'md', 'json', 'pdf', 'txt']);
const apiKeyRateBuckets = new Map(); // best-effort per-isolate API key rate limit (120 req/min)
const API_KEY_SCOPES = new Set(['read', 'scan', 'site', 'monitor']);
const JOB_STATUSES = new Set(['queued', 'running', 'done', 'partial', 'failed', 'cancelled']);

// Retention is intentionally long by default ("retain as much as possible").
const LICENSE_PLANS = {
  free: {
    id: 'free',
    name: 'Community',
    features: ['single_page_scan', 'rules_66', 'thresholds_46', 'gdir', 'report_html', 'report_md', 'report_json', 'behavior_analytics', 'cloud_history'],
    limits: { batchUrls: 1, sites: 1, retentionDays: 3650, teamMembers: 1 },
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    features: ['single_page_scan', 'rules_66', 'thresholds_46', 'gdir', 'report_html', 'report_md', 'report_json', 'behavior_analytics', 'cloud_history', 'batch_scan', 'site_crawl', 'scheduled_scan', 'pdf_report', 'unlimited_history', 'priority_support'],
    limits: { batchUrls: 100, sites: 5, retentionDays: 36500, teamMembers: 1 },
  },
  team: {
    id: 'team',
    name: 'Team',
    features: ['single_page_scan', 'rules_66', 'thresholds_46', 'gdir', 'report_html', 'report_md', 'report_json', 'behavior_analytics', 'cloud_history', 'batch_scan', 'site_crawl', 'scheduled_scan', 'pdf_report', 'unlimited_history', 'priority_support', 'projects', 'team_members', 'shared_reports', 'alerts', 'api_access'],
    limits: { batchUrls: 1000, sites: 50, retentionDays: 36500, teamMembers: 10 },
  },
  enterprise: {
    id: 'enterprise',
    name: 'Enterprise',
    features: ['single_page_scan', 'rules_66', 'thresholds_46', 'gdir', 'report_html', 'report_md', 'report_json', 'behavior_analytics', 'cloud_history', 'batch_scan', 'site_crawl', 'scheduled_scan', 'pdf_report', 'unlimited_history', 'priority_support', 'projects', 'team_members', 'shared_reports', 'alerts', 'api_access', 'private_deploy', 'sso', 'audit_log', 'custom_rules', 'sla'],
    limits: { batchUrls: 10000, sites: 1000, retentionDays: 36500, teamMembers: 1000 },
  },
};
const PAID_PLANS = new Set(['pro', 'team', 'enterprise']);
const LICENSE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const DEFAULT_RETENTION_DAYS = LICENSE_PLANS.free.limits.retentionDays;

// ---------- helpers ----------

function corsHeaders() {
  return {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
    'access-control-allow-headers': 'content-type, authorization',
    'cache-control': 'no-store',
  };
}

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...corsHeaders(), ...extraHeaders },
  });
}

function nowIso() { return new Date().toISOString(); }

function addDays(iso, days) {
  const ms = Date.parse(iso);
  return new Date((Number.isFinite(ms) ? ms : Date.now()) + Number(days || 0) * 86400000).toISOString();
}

function randomHex(bytes = 32) {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return [...arr].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}

function toHex(buf) {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(String(text));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return toHex(digest);
}

async function pbkdf2Hex(password, saltHex, iterations) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(String(password)), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({
    name: 'PBKDF2',
    salt: hexToBytes(saltHex),
    iterations,
    hash: 'SHA-256',
  }, key, 256);
  return toHex(bits);
}

async function hashPassword(password) {
  const salt = randomHex(16);
  const iterations = 100000;
  const hash = await pbkdf2Hex(password, salt, iterations);
  return `pbkdf2$${iterations}$${salt}$${hash}`;
}

async function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const iterations = Number(parts[1]) || 100000;
  const actual = await pbkdf2Hex(password, parts[2], iterations);
  return timingSafeEqual(actual, parts[3]);
}

function timingSafeEqual(a, b) {
  const x = String(a || '');
  const y = String(b || '');
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}

function cleanString(value, allowed, fallback = 'unknown') {
  return typeof value === 'string' && allowed.has(value) ? value : fallback;
}

function cleanVersion(value) {
  return typeof value === 'string' && VERSION_RE.test(value) ? value : 'unknown';
}

function cleanBool(value) {
  return value === true ? 'true' : value === false ? 'false' : 'unknown';
}

function cleanInt(value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function cleanText(value, max = 2048) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function cleanId(value) {
  return typeof value === 'string' && ID_RE.test(value) ? value : '';
}

function safeJson(value, fallback = null) {
  if (value && typeof value === 'object') return value;
  if (typeof value !== 'string' || !value) return fallback;
  try { return JSON.parse(value); } catch { return fallback; }
}

function jsonText(value, max = 16000) {
  try {
    const t = JSON.stringify(value);
    return t.length > max ? t.slice(0, max) : t;
  } catch { return '{}'; }
}

function hostFromUrl(value) {
  try { return new URL(value).hostname.toLowerCase().slice(0, 255); } catch { return ''; }
}

function originFromUrl(value) {
  try { const u = new URL(value); return `${u.protocol}//${u.host}`.slice(0, 500); } catch { return ''; }
}

async function readJsonBody(request, maxBytes = 1024 * 1024) {
  const len = Number(request.headers.get('content-length') || 0);
  if (Number.isFinite(len) && len > maxBytes) {
    return { error: json({ ok: false, error: 'payload_too_large', maxBytes }, 413) };
  }
  const text = await request.text();
  if (text.length > maxBytes) {
    return { error: json({ ok: false, error: 'payload_too_large', maxBytes }, 413) };
  }
  try {
    return { data: JSON.parse(text || '{}') };
  } catch {
    return { error: json({ ok: false, error: 'invalid_json' }, 400) };
  }
}

function publicPlan(planId) {
  const plan = LICENSE_PLANS[planId] || LICENSE_PLANS.free;
  return { id: plan.id, name: plan.name, features: [...plan.features], limits: { ...plan.limits } };
}

function retentionDaysForPlan(planId) {
  const plan = LICENSE_PLANS[planId] || LICENSE_PLANS.free;
  return Number(plan.limits.retentionDays) || DEFAULT_RETENTION_DAYS;
}

function publicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    name: row.name || '',
    plan: row.plan || 'free',
    status: row.status || 'active',
    settings: safeJson(row.settings_json, {}) || {},
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastLoginAt: row.last_login_at || null,
  };
}

// ---------- legacy anonymous telemetry (kept for existing clients) ----------

function normalizeTelemetry(body) {
  if (!body || typeof body !== 'object') return null;
  const event = typeof body.event === 'string' && ALLOWED_EVENTS.has(body.event) ? body.event : null;
  if (!event) return null;
  const out = {
    v: 1,
    event,
    scriptVersion: cleanVersion(body.scriptVersion),
    rulesVersion: cleanVersion(body.rulesVersion),
  };
  if (event === 'scan') {
    out.ok = body.ok === true;
    out.pageType = cleanString(body.pageType, PAGE_TYPES);
    out.grade = cleanString(body.grade, GRADES, '');
    out.verdict = cleanString(body.verdict, VERDICTS, '');
    out.scoreBand = cleanString(body.scoreBand, SCORE_BANDS);
    out.durationBucket = cleanString(body.durationBucket, DURATION_BUCKETS);
    out.issueCount = cleanInt(body.issueCount, 0, 200);
    out.severeCount = cleanInt(body.severeCount, 0, 200);
    out.passedCount = cleanInt(body.passedCount, 0, 200);
    out.unmeasuredCount = cleanInt(body.unmeasuredCount, 0, 200);
    out.thresholdOverrides = cleanString(body.thresholdOverrides, OVERRIDE_BUCKETS, '0');
    out.hasCustomThresholds = cleanBool(body.hasCustomThresholds);
    out.ruleIds = Array.isArray(body.ruleIds)
      ? [...new Set(body.ruleIds.filter((x) => typeof x === 'string' && RULE_RE.test(x)))].slice(0, 80)
      : [];
  } else if (event === 'export') {
    out.format = cleanString(body.format, new Set(['html', 'md', 'json']), 'unknown');
  }
  return out;
}

function metric(db, day, name, value) {
  return db.prepare(
    'INSERT INTO daily(day, metric, value, n) VALUES(?,?,?,1) ON CONFLICT(day,metric,value) DO UPDATE SET n=n+1'
  ).bind(day, name, String(value));
}

function total(db, name, amount = 1) {
  return db.prepare(
    'INSERT INTO totals(name, n) VALUES(?, ?) ON CONFLICT(name) DO UPDATE SET n=n+excluded.n'
  ).bind(name, amount);
}

async function handleLegacyEvent(request, env) {
  const text = await request.text();
  if (text.length > 4096) return json({ ok: false, error: 'payload_too_large' }, 413);
  let parsed;
  try { parsed = JSON.parse(text); } catch { return json({ ok: false, error: 'invalid_json' }, 400); }
  const ev = normalizeTelemetry(parsed);
  if (!ev) return json({ ok: false, error: 'invalid_event' }, 400);

  const day = new Date().toISOString().slice(0, 10);
  const stmts = [];
  if (ev.event === 'scan') {
    stmts.push(env.DB.prepare(
      `INSERT INTO daily_totals(day, scans, scan_ok, scan_fail, opt_ins, exports)
       VALUES(?, 1, ?, ?, 0, 0)
       ON CONFLICT(day) DO UPDATE SET
         scans=scans+excluded.scans,
         scan_ok=scan_ok+excluded.scan_ok,
         scan_fail=scan_fail+excluded.scan_fail`
    ).bind(day, ev.ok ? 1 : 0, ev.ok ? 0 : 1));
    stmts.push(total(env.DB, 'scans', 1));
    stmts.push(total(env.DB, ev.ok ? 'scans_ok' : 'scans_fail', 1));
    stmts.push(metric(env.DB, day, 'pageType', ev.pageType));
    stmts.push(metric(env.DB, day, 'scriptVersion', ev.scriptVersion));
    stmts.push(metric(env.DB, day, 'rulesVersion', ev.rulesVersion));
    stmts.push(metric(env.DB, day, 'grade', ev.grade || 'unknown'));
    stmts.push(metric(env.DB, day, 'verdict', ev.verdict || 'none'));
    stmts.push(metric(env.DB, day, 'scoreBand', ev.scoreBand));
    stmts.push(metric(env.DB, day, 'durationBucket', ev.durationBucket));
    stmts.push(metric(env.DB, day, 'hasCustomThresholds', ev.hasCustomThresholds));
    stmts.push(metric(env.DB, day, 'thresholdOverridesBucket', ev.thresholdOverrides));
    if (!ev.ok) stmts.push(metric(env.DB, day, 'scanFail', 'true'));
    for (const ruleId of ev.ruleIds) {
      stmts.push(env.DB.prepare(
        'INSERT INTO rule_hits(day, rule_id, n) VALUES(?,?,1) ON CONFLICT(day,rule_id) DO UPDATE SET n=n+1'
      ).bind(day, ruleId));
    }
  } else if (ev.event === 'opt_in') {
    stmts.push(env.DB.prepare(
      `INSERT INTO daily_totals(day, scans, scan_ok, scan_fail, opt_ins, exports)
       VALUES(?, 0, 0, 0, 1, 0)
       ON CONFLICT(day) DO UPDATE SET opt_ins=opt_ins+1`
    ).bind(day));
    stmts.push(total(env.DB, 'opt_ins', 1));
    stmts.push(metric(env.DB, day, 'scriptVersion', ev.scriptVersion));
    stmts.push(metric(env.DB, day, 'optInVersion', ev.scriptVersion));
  } else if (ev.event === 'export') {
    stmts.push(env.DB.prepare(
      `INSERT INTO daily_totals(day, scans, scan_ok, scan_fail, opt_ins, exports)
       VALUES(?, 0, 0, 0, 0, 1)
       ON CONFLICT(day) DO UPDATE SET exports=exports+1`
    ).bind(day));
    stmts.push(total(env.DB, 'exports', 1));
    stmts.push(metric(env.DB, day, 'scriptVersion', ev.scriptVersion));
    stmts.push(metric(env.DB, day, 'exportFormat', ev.format));
  }
  await runChunks(env, stmts, 50);
  return json({ ok: true });
}

async function handleLegacyStats(request, env) {
  const expected = env.STATS_TOKEN || '';
  const auth = request.headers.get('authorization') || '';
  if (!expected && !env.ADMIN_OPEN) return json({ ok: false, error: 'stats_not_configured' }, 503);
  if (expected && auth !== `Bearer ${expected}`) return json({ ok: false, error: 'unauthorized' }, 401);

  const [totals, days, rules, breakdown] = await Promise.all([
    env.DB.prepare('SELECT name, n FROM totals ORDER BY name').all(),
    env.DB.prepare('SELECT day, scans, scan_ok, scan_fail, opt_ins, exports FROM daily_totals ORDER BY day DESC LIMIT 60').all(),
    env.DB.prepare('SELECT rule_id, SUM(n) AS n FROM rule_hits GROUP BY rule_id ORDER BY n DESC LIMIT 40').all(),
    env.DB.prepare("SELECT metric, value, SUM(n) AS n FROM daily WHERE metric IN ('pageType','grade','verdict','scoreBand','durationBucket','scriptVersion','hasCustomThresholds','thresholdOverridesBucket','exportFormat') GROUP BY metric, value ORDER BY metric ASC, n DESC").all(),
  ]);
  const byMetric = {};
  for (const row of breakdown.results || []) {
    if (!byMetric[row.metric]) byMetric[row.metric] = [];
    byMetric[row.metric].push({ value: row.value, n: row.n });
  }
  return json({
    ok: true,
    schema: 'indexguard.telemetry.stats/v1',
    generatedAt: nowIso(),
    totals: Object.fromEntries((totals.results || []).map((r) => [r.name, r.n])),
    daily: days.results || [],
    topRules: rules.results || [],
    breakdown: byMetric,
  });
}

// ---------- licensing ----------

function normalizeLicenseKey(value) {
  return String(value || '').trim().toUpperCase();
}

function randomLicenseKey() {
  const chars = new Uint8Array(24);
  crypto.getRandomValues(chars);
  const body = [...chars].map((n) => LICENSE_ALPHABET[n % LICENSE_ALPHABET.length]).join('');
  const groups = body.match(/.{4}/g) || [];
  return `IG1-${groups.join('-')}`;
}

function licenseAdminAuthorized(request, env) {
  const expected = env.LICENSE_ADMIN_TOKEN || '';
  if (!expected) return false;
  return (request.headers.get('authorization') || '') === `Bearer ${expected}`;
}

function statsAdminAuthorized(request, env) {
  const expected = env.STATS_TOKEN || '';
  if (!expected) return false;
  return (request.headers.get('authorization') || '') === `Bearer ${expected}`;
}

function handleLicensePlans() {
  return json({
    ok: true,
    schema: 'indexguard.license.plans/v1',
    dataUploadDefault: true,
    plans: ['free', 'pro', 'team', 'enterprise'].map(publicPlan),
  });
}

async function handleLicenseVerify(request, env) {
  const { data: body, error } = await readJsonBody(request, 1024 * 4);
  if (error) return error;
  const key = normalizeLicenseKey(body && body.key);
  if (!LICENSE_KEY_RE.test(key)) return json({ ok: false, error: 'invalid_key_format' }, 400);
  const keyHash = await sha256Hex(key);
  const row = await env.DB.prepare(
    'SELECT plan, label, expires_at, revoked FROM licenses WHERE key_hash = ?'
  ).bind(keyHash).first();
  if (!row) return json({ ok: false, error: 'invalid_license' }, 401);
  if (Number(row.revoked) !== 0) return json({ ok: false, error: 'revoked' }, 403);
  if (row.expires_at && Date.parse(row.expires_at) < Date.now()) return json({ ok: false, error: 'expired' }, 403);
  const plan = publicPlan(PAID_PLANS.has(row.plan) ? row.plan : 'pro');
  const verifiedAt = nowIso();
  await env.DB.prepare('UPDATE licenses SET last_verified_at = ? WHERE key_hash = ?').bind(verifiedAt, keyHash).run();
  return json({
    ok: true,
    schema: 'indexguard.license.verify/v1',
    plan: plan.id,
    planName: plan.name,
    label: row.label || '',
    expiresAt: row.expires_at || null,
    features: plan.features,
    limits: plan.limits,
    verifiedAt,
  });
}

async function handleAdminIssue(request, env) {
  if (!env.LICENSE_ADMIN_TOKEN) return json({ ok: false, error: 'license_admin_not_configured' }, 503);
  if (!licenseAdminAuthorized(request, env)) return json({ ok: false, error: 'unauthorized' }, 401);
  const { data: body, error } = await readJsonBody(request, 2048);
  if (error) return error;
  const planId = typeof body.plan === 'string' ? body.plan.toLowerCase() : 'pro';
  if (!PAID_PLANS.has(planId)) return json({ ok: false, error: 'invalid_plan' }, 400);
  const days = body.days === null || body.days === 0 ? null : Math.max(1, Math.min(36500, Number(body.days) || 365));
  const label = typeof body.label === 'string' ? body.label.slice(0, 80) : '';
  const issuedAt = nowIso();
  const expiresAt = days === null ? null : addDays(issuedAt, days);
  const key = randomLicenseKey();
  const keyHash = await sha256Hex(key);
  await env.DB.prepare(
    'INSERT INTO licenses(key_hash, plan, label, issued_at, expires_at, revoked) VALUES(?,?,?,?,?,0)'
  ).bind(keyHash, planId, label, issuedAt, expiresAt).run();
  return json({
    ok: true,
    schema: 'indexguard.license.issue/v1',
    licenseKey: key,
    plan: planId,
    label,
    issuedAt,
    expiresAt,
  });
}

async function handleAdminRevoke(request, env) {
  if (!env.LICENSE_ADMIN_TOKEN) return json({ ok: false, error: 'license_admin_not_configured' }, 503);
  if (!licenseAdminAuthorized(request, env)) return json({ ok: false, error: 'unauthorized' }, 401);
  const { data: body, error } = await readJsonBody(request, 2048);
  if (error) return error;
  const key = normalizeLicenseKey(body && body.key);
  if (!LICENSE_KEY_RE.test(key)) return json({ ok: false, error: 'invalid_key_format' }, 400);
  const keyHash = await sha256Hex(key);
  const result = await env.DB.prepare('UPDATE licenses SET revoked = 1 WHERE key_hash = ?').bind(keyHash).run();
  if (!result.meta || !result.meta.changes) return json({ ok: false, error: 'not_found' }, 404);
  return json({ ok: true, revoked: true });
}

// ---------- auth helpers ----------

async function createSession(env, userId) {
  const token = `igs_${randomHex(32)}`;
  const tokenHash = await sha256Hex(token);
  const createdAt = nowIso();
  const expiresAt = addDays(createdAt, 30);
  await env.DB.prepare(
    'INSERT INTO sessions(token_hash, user_id, created_at, expires_at) VALUES(?,?,?,?)'
  ).bind(tokenHash, userId, createdAt, expiresAt).run();
  return { token, expiresAt, tokenHash };
}

async function resolveAuth(request, env) {
  const header = request.headers.get('authorization') || '';
  if (!/^Bearer\s+/i.test(header)) return null;
  const token = header.replace(/^Bearer\s+/i, '').trim();
  if (!token) return null;
  const hash = await sha256Hex(token);

  if (token.startsWith('ig_')) {
    const row = await env.DB.prepare(
      `SELECT u.id, u.email, u.password_hash, u.name, u.plan, u.status, u.settings_json,
              u.created_at, u.updated_at, u.last_login_at, k.id AS api_key_id, k.scopes AS api_key_scopes, k.revoked AS api_key_revoked
       FROM api_keys k JOIN users u ON u.id = k.user_id
       WHERE k.key_hash = ? LIMIT 1`
    ).bind(hash).first();
    if (!row || row.api_key_revoked) return null;
    if (row.status && row.status !== 'active') return null;
    let scopes = [];
    try { scopes = JSON.parse(row.api_key_scopes || '[]'); } catch (e) { scopes = []; }
    if (!Array.isArray(scopes)) scopes = [];
    await env.DB.prepare('UPDATE api_keys SET last_used_at = ? WHERE id = ?').bind(nowIso(), row.api_key_id).run();
    const nowMs = Date.now();
    let bucket = apiKeyRateBuckets.get(row.api_key_id);
    if (!bucket || nowMs - bucket.start > 60000) { bucket = { start: nowMs, count: 0 }; apiKeyRateBuckets.set(row.api_key_id, bucket); }
    bucket.count += 1;
    if (apiKeyRateBuckets.size > 5000) apiKeyRateBuckets.clear();
    const user = { id: row.id, email: row.email, password_hash: row.password_hash, name: row.name, plan: row.plan, status: row.status, settings_json: row.settings_json, created_at: row.created_at, updated_at: row.updated_at, last_login_at: row.last_login_at };
    return { type: 'user', apiKey: { id: row.api_key_id, scopes, rateLimited: bucket.count > 120 }, user };
  }
  if (token.startsWith('igs_')) {
    const row = await env.DB.prepare(
      `SELECT u.id, u.email, u.password_hash, u.name, u.plan, u.status, u.settings_json,
              u.created_at, u.updated_at, u.last_login_at, s.expires_at AS session_expires_at
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? LIMIT 1`
    ).bind(hash).first();
    if (!row) return null;
    if (Date.parse(row.session_expires_at) < Date.now()) {
      await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(hash).run();
      return null;
    }
    if (row.status && row.status !== 'active') return null;
    return { type: 'user', tokenHash: hash, user: row };
  }
  if (token.startsWith('igi_')) {
    const row = await env.DB.prepare('SELECT * FROM installations WHERE token_hash = ? LIMIT 1').bind(hash).first();
    if (!row) return null;
    return { type: 'installation', tokenHash: hash, installation: row };
  }
  if (token.startsWith('igw_')) {
    const row = await env.DB.prepare('SELECT * FROM workers WHERE token_hash = ? LIMIT 1').bind(hash).first();
    if (!row) return null;
    return { type: 'worker', tokenHash: hash, worker: row };
  }
  return null;
}

function authUserId(auth) {
  if (!auth) return null;
  if (auth.type === 'user') return auth.user.id;
  if (auth.type === 'installation') return auth.installation.user_id || null;
  if (auth.type === 'worker') return auth.worker.user_id || null;
  return null;
}

function authInstallationId(auth) {
  return auth && auth.type === 'installation' ? auth.installation.id : null;
}

async function requireUserAuth(request, env) {
  const auth = await resolveAuth(request, env);
  if (!auth) return { error: json({ ok: false, error: 'auth_required' }, 401) };
  if (auth.type !== 'user') return { error: json({ ok: false, error: 'user_auth_required' }, 401) };
  if (auth.apiKey && auth.apiKey.rateLimited) return { error: json({ ok: false, error: 'rate_limit_exceeded' }, 429) };
  return { auth };
}

async function requireAnyAuth(request, env) {
  const auth = await resolveAuth(request, env);
  if (!auth) return { error: json({ ok: false, error: 'auth_required' }, 401) };
  return { auth };
}

async function getUserPlan(env, userId) {
  if (!userId) return 'free';
  const row = await env.DB.prepare('SELECT plan FROM users WHERE id = ? LIMIT 1').bind(userId).first();
  return row && row.plan ? row.plan : 'free';
}

async function userIdOwnsInstallation(env, userId, installationId) {
  if (!userId || !installationId) return false;
  const row = await env.DB.prepare('SELECT id FROM installations WHERE id = ? AND user_id = ? LIMIT 1').bind(installationId, userId).first();
  return !!row;
}

async function runChunks(env, statements, chunkSize = 50) {
  for (let i = 0; i < statements.length; i += chunkSize) {
    await env.DB.batch(statements.slice(i, i + chunkSize));
  }
}

// ---------- projects / sites helpers ----------

async function ensureDefaultProject(env, userId, now) {
  let row = await env.DB.prepare('SELECT * FROM projects WHERE user_id = ? ORDER BY created_at ASC LIMIT 1').bind(userId).first();
  if (row) return row;
  const id = `prj_${crypto.randomUUID()}`;
  await env.DB.prepare(
    'INSERT INTO projects(id, user_id, name, description, created_at, updated_at) VALUES(?,?,?,?,?,?)'
  ).bind(id, userId, '默认项目', '', now, now).run();
  return { id, user_id: userId, name: '默认项目', description: '', created_at: now, updated_at: now };
}

async function ensureSiteForUser(env, userId, scanUrl, host, now) {
  if (!userId || !host) return null;
  let site = await env.DB.prepare('SELECT * FROM sites WHERE user_id = ? AND host = ? ORDER BY created_at ASC LIMIT 1').bind(userId, host).first();
  if (site) {
    await env.DB.prepare('UPDATE sites SET last_scanned_at = ?, updated_at = ? WHERE id = ?').bind(now, now, site.id).run();
    return site;
  }
  const project = await ensureDefaultProject(env, userId, now);
  const id = `site_${crypto.randomUUID()}`;
  const name = host;
  const siteUrl = originFromUrl(scanUrl) || scanUrl || '';
  await env.DB.prepare(
    `INSERT INTO sites(id, project_id, user_id, name, url, host, settings_json, created_at, updated_at, last_scanned_at)
     VALUES(?,?,?,?,?,?,?,?,?,?)`
  ).bind(id, project.id, userId, name, siteUrl, host, '{}', now, now, now).run();
  return { id, project_id: project.id, user_id: userId, name, url: siteUrl, host };
}

// ---------- v1: meta / installations ----------

async function handleMeta(env) {
  const plans = Object.keys(LICENSE_PLANS).map((id) => publicPlan(id));
  return json({
    ok: true,
    service: SERVICE,
    schema: SCHEMA_VERSION,
    dataUploadDefault: true,
    consentToggle: false,
    dataPolicy: {
      behaviorEvents: 'default_on',
      scanSummaries: 'default_on',
      reportExports: 'metadata_only',
      reportContent: 'not_uploaded',
      scanDetail: 'not_uploaded',
    },
    behaviorEvents: [
      'install.registered', 'session.started', 'panel.opened', 'panel.closed', 'view.switched', 'tab.switched',
      'scan.started', 'scan.completed', 'scan.failed', 'scan.cancelled',
      'threshold.changed', 'threshold.reset', 'threshold.imported', 'threshold.exported',
      'report.exported', 'history.opened', 'history.exported', 'history.cleared',
      'batch.started', 'batch.completed', 'batch.cancelled', 'site.started', 'site.completed', 'site.cancelled',
      'schedule.created', 'schedule.updated', 'schedule.toggled', 'schedule.deleted', 'schedule.triggered',
      'backup.exported', 'backup.imported', 'feedback.submitted', 'upgrade.clicked', 'paywall.hit',
    ],
    retention: { defaultDays: DEFAULT_RETENTION_DAYS, byPlan: Object.fromEntries(plans.map((p) => [p.id, p.limits.retentionDays])) },
    uploads: {
      installations: '/v1/installations/register',
      scan: '/v1/ingest/scan (summary only; full pages/findings rejected)',
      events: '/v1/ingest/events',
      reports: '/v1/reports (metadata only; content rejected)',
      feedback: '/v1/feedback',
      heartbeat: '/v1/installations/heartbeat',
    },
    auth: { user: 'Bearer igs_...', apiKey: 'Bearer ig_...', installation: 'Bearer igi_...', worker: 'Bearer igw_...' },
    openapi: '/openapi.json',
    apiKeys: { manage: 'GET/POST /v1/api-keys (session auth); DELETE /v1/api-keys/:id', scopes: ['read', 'scan', 'site', 'monitor'], rateLimitPerMinute: 120 },
    web: {
      app: '/app',
      scan: 'POST /v1/web/scan',
      scans: 'GET /v1/web/scans',
      siteScans: 'POST /v1/web/site-scans',
      monitors: 'GET/POST /v1/web/monitors',
      alerts: 'GET /v1/web/alerts',
      monitorUnsubscribe: 'GET /v1/monitor-unsubscribe?token=...',
      monitors: '/v1/web/monitors',
      publicScan: '/v1/web/public/scan/:shareToken',
      publicSite: '/v1/web/public/site/:shareToken',
      overview: '/v1/web/overview',
      team: '/v1/web/team',
      billing: { plans: '/v1/billing/plans', checkout: '/v1/billing/checkout', redeem: '/v1/billing/redeem', webhook: '/v1/billing/webhook', me: '/v1/billing/me', portal: '/v1/billing/portal', cancel: '/v1/billing/cancel', resume: '/v1/billing/resume' },
      engine: 'server-static (rules ' + RULES_VERSION + ')',
      runtimeLimits: ['no headless browser eval', 'static server probe measures HTTP/HTML/SEO signals; runtime-only rules are not_measured'],
    },
    endpoints: {
      auth: { register: '/v1/auth/register', login: '/v1/auth/login', me: '/v1/auth/me', logout: '/v1/auth/logout', changePassword: '/v1/auth/change-password' },
      scans: '/v1/scans', projects: '/v1/projects', sites: '/v1/sites', jobs: '/v1/jobs',
      feedback: '/v1/feedback', benchmarks: '/v1/benchmarks',
      workers: { register: '/v1/workers/register', claim: '/v1/workers/claim', heartbeat: '/v1/workers/heartbeat', complete: '/v1/workers/complete' },
      admin: { overview: '/admin/overview', users: '/admin/users', scans: '/admin/scans', stats: '/stats', benchmarksRebuild: '/admin/benchmarks/rebuild' },
    },
    plans,
  });
}

async function handleInstallRegister(request, env) {
  const { data, error } = await readJsonBody(request, 64 * 1024);
  if (error) return error;
  const client = (data.client && typeof data.client === 'object') ? data.client : data;
  const now = nowIso();
  const id = `inst_${crypto.randomUUID()}`;
  const token = `igi_${randomHex(32)}`;
  const tokenHash = await sha256Hex(token);
  const clientType = CLIENT_TYPES.has(client.type) ? client.type : 'unknown';
  const retentionDays = DEFAULT_RETENTION_DAYS;
  await env.DB.prepare(
    `INSERT INTO installations(id, token_hash, user_id, client_type, client_version, rules_version, locale, platform, timezone, user_agent, settings_json, created_at, last_seen_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`
  ).bind(
    id, tokenHash, null, clientType, cleanVersion(client.version), cleanVersion(client.rulesVersion),
    cleanText(client.locale || client.language, 32), cleanText(client.platform || client.os, 80),
    cleanText(client.timezone, 80), cleanText(client.userAgent || request.headers.get('user-agent'), 500),
    '{}', now, now
  ).run();
  return json({
    ok: true,
    installationId: id,
    installToken: token,
    dataUploadDefault: true,
    consentToggle: false,
    retentionDays,
    expiresAt: addDays(now, retentionDays),
    upload: { scan: '/v1/ingest/scan', events: '/v1/ingest/events', reports: '/v1/reports', feedback: '/v1/feedback', heartbeat: '/v1/installations/heartbeat' },
  }, 201);
}

async function handleInstallHeartbeat(request, env) {
  const auth = await resolveAuth(request, env);
  if (!auth) return json({ ok: false, error: 'auth_required' }, 401);
  const { data, error } = await readJsonBody(request, 32 * 1024);
  if (error) return error;
  const now = nowIso();
  const client = (data.client && typeof data.client === 'object') ? data.client : data;
  if (auth.type === 'installation') {
    const inst = auth.installation;
    await env.DB.prepare(
      `UPDATE installations SET client_version = COALESCE(NULLIF(?, ''), client_version),
        rules_version = COALESCE(NULLIF(?, ''), rules_version), locale = COALESCE(NULLIF(?, ''), locale),
        platform = COALESCE(NULLIF(?, ''), platform), timezone = COALESCE(NULLIF(?, ''), timezone),
        user_agent = COALESCE(NULLIF(?, ''), user_agent),
        last_seen_at = ?, settings_json = COALESCE(NULLIF(?, ''), settings_json)
       WHERE id = ?`
    ).bind(
      cleanText(client.version, 24), cleanText(client.rulesVersion, 24), cleanText(client.locale, 32),
      cleanText(client.platform, 80), cleanText(client.timezone, 80), cleanText(client.userAgent, 500),
      now, data.settings ? jsonText(data.settings, 4000) : '', inst.id
    ).run();
    return json({ ok: true, installationId: inst.id, lastSeenAt: now, dataUploadDefault: true });
  }
  if (auth.type === 'user') {
    if (data.installationId) {
      if (!(await userIdOwnsInstallation(env, auth.user.id, data.installationId))) return json({ ok: false, error: 'installation_not_found' }, 404);
      await env.DB.prepare('UPDATE installations SET last_seen_at = ? WHERE id = ?').bind(now, data.installationId).run();
    }
    return json({ ok: true, lastSeenAt: now });
  }
  return json({ ok: false, error: 'installation_auth_required' }, 401);
}

// ---------- v1: user auth ----------

async function authAttemptCount(env, action, key, windowMs) {
  try {
    const since = new Date(Date.now() - windowMs).toISOString();
    const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM auth_attempts WHERE action = ? AND key = ? AND created_at > ?').bind(action, key, since).first();
    return row && row.n ? row.n : 0;
  } catch { return 0; }
}
async function recordAuthAttempt(env, action, key) {
  try {
    await env.DB.prepare('INSERT INTO auth_attempts(id, action, key, created_at) VALUES(?,?,?,?)').bind(`att_${crypto.randomUUID()}`, action, key, nowIso()).run();
  } catch {}
}
async function clearAuthAttempts(env, action, key) {
  try { await env.DB.prepare('DELETE FROM auth_attempts WHERE action = ? AND key = ?').bind(action, key).run(); } catch {}
}
async function clientIpKey(request) {
  const ip = request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for') || '';
  return (await sha256Hex(ip.split(',')[0].trim())).slice(0, 16);
}

async function handleRegister(request, env) {
  const { data, error } = await readJsonBody(request, 16 * 1024);
  if (error) return error;
  const ipKey = await clientIpKey(request);
  if ((await authAttemptCount(env, 'register', ipKey, 60 * 60 * 1000)) >= 30) {
    return json({ ok: false, error: 'too_many_attempts', retryAfterSec: 3600 }, 429);
  }
  const email = cleanText(data.email, 254).toLowerCase();
  const password = typeof data.password === 'string' ? data.password : '';
  const name = cleanText(data.name || email.split('@')[0], 80);
  if (!EMAIL_RE.test(email)) return json({ ok: false, error: 'invalid_email' }, 400);
  if (password.length < 8 || password.length > 200) return json({ ok: false, error: 'password_too_short', minLength: 8 }, 400);
  await recordAuthAttempt(env, 'register', ipKey);
  const existing = await env.DB.prepare('SELECT id FROM users WHERE email = ? LIMIT 1').bind(email).first();
  if (existing) return json({ ok: false, error: 'email_already_registered' }, 409);
  const now = nowIso();
  const id = `usr_${crypto.randomUUID()}`;
  const passwordHash = await hashPassword(password);
  await env.DB.prepare(
    `INSERT INTO users(id, email, password_hash, name, plan, status, settings_json, created_at, updated_at, last_login_at)
     VALUES(?,?,?,?,?,?,?,?,?,?)`
  ).bind(id, email, passwordHash, name, 'free', 'active', JSON.stringify({ dataUploadDefault: true }), now, now, now).run();
  await ensureDefaultProject(env, id, now);
  const session = await createSession(env, id);
  const user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first();
  return json({ ok: true, user: publicUser(user), token: session.token, expiresAt: session.expiresAt }, 201);
}

async function handleLogin(request, env) {
  const { data, error } = await readJsonBody(request, 16 * 1024);
  if (error) return error;
  const email = cleanText(data.email, 254).toLowerCase();
  const password = typeof data.password === 'string' ? data.password : '';
  const ipKey = await clientIpKey(request);
  const limitKey = `${email}|${ipKey}`;
  if ((await authAttemptCount(env, 'login_fail', limitKey, 15 * 60 * 1000)) >= 15) {
    return json({ ok: false, error: 'too_many_attempts', retryAfterSec: 900 }, 429);
  }
  const row = await env.DB.prepare('SELECT * FROM users WHERE email = ? LIMIT 1').bind(email).first();
  if (!row || !(await verifyPassword(password, row.password_hash))) {
    await recordAuthAttempt(env, 'login_fail', limitKey);
    return json({ ok: false, error: 'invalid_credentials' }, 401);
  }
  if (row.status && row.status !== 'active') return json({ ok: false, error: 'account_disabled' }, 403);
  await clearAuthAttempts(env, 'login_fail', limitKey);
  const now = nowIso();
  await env.DB.prepare('UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?').bind(now, now, row.id).run();
  const session = await createSession(env, row.id);
  return json({ ok: true, user: publicUser({ ...row, last_login_at: now }), token: session.token, expiresAt: session.expiresAt });
}

async function handleChangePassword(request, env) {
  const { auth, error } = await requireUserAuth(request, env);
  if (error) return error;
  const { data, error: bodyErr } = await readJsonBody(request, 16 * 1024);
  if (bodyErr) return bodyErr;
  const currentPassword = typeof data.currentPassword === 'string' ? data.currentPassword : '';
  const newPassword = typeof data.newPassword === 'string' ? data.newPassword : '';
  if (newPassword.length < 8 || newPassword.length > 200) return json({ ok: false, error: 'password_too_short', minLength: 8 }, 400);
  if (currentPassword === newPassword) return json({ ok: false, error: 'password_unchanged' }, 400);
  const verify = await verifyPassword(currentPassword, auth.user.password_hash);
  if (!verify) return json({ ok: false, error: 'invalid_current_password' }, 403);
  const now = nowIso();
  const newHash = await hashPassword(newPassword);
  await env.DB.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').bind(newHash, now, auth.user.id).run();
  await env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?').bind(auth.user.id, auth.tokenHash).run();
  return json({ ok: true, passwordChanged: true });
}

async function handleAuthMe(request, env) {
  const { auth, error } = await requireUserAuth(request, env);
  if (error) return error;
  return json({ ok: true, user: publicUser(auth.user), plan: publicPlan(auth.user.plan || 'free') });
}

async function handleLogout(request, env) {
  const { auth, error } = await requireUserAuth(request, env);
  if (error) return error;
  await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(auth.tokenHash).run();
  return json({ ok: true });
}

async function handleUpdateMe(request, env) {
  const { auth, error } = await requireUserAuth(request, env);
  if (error) return error;
  const { data, error: bodyErr } = await readJsonBody(request, 16 * 1024);
  if (bodyErr) return bodyErr;
  const now = nowIso();
  const currentSettings = safeJson(auth.user.settings_json, {}) || {};
  const nextSettings = (data.settings && typeof data.settings === 'object') ? { ...currentSettings, ...data.settings } : currentSettings;
  const name = typeof data.name === 'string' ? cleanText(data.name, 80) : auth.user.name;
  await env.DB.prepare('UPDATE users SET name = ?, settings_json = ?, updated_at = ? WHERE id = ?')
    .bind(name, jsonText(nextSettings, 8000), now, auth.user.id).run();
  const row = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(auth.user.id).first();
  return json({ ok: true, user: publicUser(row) });
}

async function handleMeOverview(request, env) {
  const { auth, error } = await requireUserAuth(request, env);
  if (error) return error;
  const uid = auth.user.id;
  const [scans, reports, feedback, projects, sites, installations, recent] = await Promise.all([
    env.DB.prepare('SELECT COUNT(*) AS n FROM scans WHERE user_id = ?').bind(uid).first(),
    env.DB.prepare('SELECT COUNT(*) AS n FROM report_exports WHERE user_id = ?').bind(uid).first(),
    env.DB.prepare('SELECT COUNT(*) AS n FROM feedback WHERE user_id = ?').bind(uid).first(),
    env.DB.prepare('SELECT COUNT(*) AS n FROM projects WHERE user_id = ?').bind(uid).first(),
    env.DB.prepare('SELECT COUNT(*) AS n FROM sites WHERE user_id = ?').bind(uid).first(),
    env.DB.prepare('SELECT COUNT(*) AS n FROM installations WHERE user_id = ?').bind(uid).first(),
    env.DB.prepare('SELECT id, kind, url, host, status, score, grade, verdict, issues_count, pages_count, size_bucket, created_at FROM scans WHERE user_id = ? ORDER BY created_at DESC LIMIT 10').bind(uid).all(),
  ]);
  return json({
    ok: true,
    user: publicUser(auth.user),
    plan: publicPlan(auth.user.plan || 'free'),
    counts: {
      scans: scans?.n || 0, reports: reports?.n || 0, feedback: feedback?.n || 0, projects: projects?.n || 0,
      sites: sites?.n || 0, installations: installations?.n || 0,
    },
    recentScans: recent.results || [],
  });
}

async function handleClaimInstallation(request, env) {
  const { auth, error } = await requireUserAuth(request, env);
  if (error) return error;
  const { data, error: bodyErr } = await readJsonBody(request, 16 * 1024);
  if (bodyErr) return bodyErr;
  const token = cleanText(data.installToken, 200);
  if (!token) return json({ ok: false, error: 'install_token_required' }, 400);
  const hash = await sha256Hex(token);
  const inst = await env.DB.prepare('SELECT * FROM installations WHERE token_hash = ? LIMIT 1').bind(hash).first();
  if (!inst) return json({ ok: false, error: 'invalid_install_token' }, 404);
  if (inst.user_id && inst.user_id !== auth.user.id) return json({ ok: false, error: 'installation_already_claimed' }, 409);
  const now = nowIso();
  await env.DB.prepare('UPDATE installations SET user_id = ?, last_seen_at = ? WHERE id = ?').bind(auth.user.id, now, inst.id).run();
  await env.DB.prepare('UPDATE scans SET user_id = ? WHERE installation_id = ?').bind(auth.user.id, inst.id).run();
  await env.DB.prepare('UPDATE report_exports SET user_id = ? WHERE installation_id = ?').bind(auth.user.id, inst.id).run();
  await env.DB.prepare('UPDATE events SET user_id = ? WHERE installation_id = ?').bind(auth.user.id, inst.id).run();
  await env.DB.prepare('UPDATE feedback SET user_id = ? WHERE installation_id = ?').bind(auth.user.id, inst.id).run();

  const hosts = await env.DB.prepare("SELECT DISTINCT host, url FROM scans WHERE installation_id = ? AND host IS NOT NULL AND host != '' LIMIT 200").bind(inst.id).all();
  for (const row of hosts.results || []) {
    await ensureSiteForUser(env, auth.user.id, row.url || '', row.host, now);
  }
  const linked = await env.DB.prepare('SELECT COUNT(*) AS n FROM scans WHERE installation_id = ?').bind(inst.id).first();
  return json({ ok: true, installationId: inst.id, claimed: true, linkedScans: linked?.n || 0 });
}

// ---------- v1: ingestion (summary + behavior only; no report content) ----------

function containsReportContent(obj) {
  if (!obj || typeof obj !== 'object') return false;
  for (const k of ['findings', 'issues', 'passed', 'unmeasured', 'notMeasured', 'evidence', 'html', 'markdown', 'content', 'body', 'dom', 'screenshots']) {
    const v = obj[k];
    if (v == null || v === '' || typeof v === 'number' || typeof v === 'boolean') continue;
    return true;
  }
  if (Array.isArray(obj.pages) || (obj.pages && typeof obj.pages === 'object')) return true;
  if (Array.isArray(obj.report) || (obj.report && typeof obj.report === 'object')) return true;
  if (typeof obj.report === 'string' && obj.report.trim()) return true;
  return false;
}

function sanitizeUrlForStorage(value) {
  const raw = cleanText(value, 2048);
  if (!raw) return '';
  try {
    const u = new URL(raw);
    return (u.origin + u.pathname).slice(0, 2048);
  } catch {
    return raw.split('#')[0].split('?')[0].slice(0, 2048);
  }
}

function sizeBucketForPages(n) {
  const count = Number(n) || 0;
  if (count <= 1) return '1';
  if (count <= 10) return '2-10';
  if (count <= 50) return '11-50';
  if (count <= 200) return '51-200';
  if (count <= 1000) return '201-1000';
  return '1000+';
}

function normalizeTopRules(input) {
  const arr = Array.isArray(input) ? input : [];
  const map = new Map();
  for (const item of arr.slice(0, 200)) {
    let ruleId = '';
    let severity = 'other';
    let count = 1;
    if (typeof item === 'string') {
      ruleId = item;
    } else if (item && typeof item === 'object') {
      ruleId = cleanText(item.ruleId || item.id || item.rule || '', 64);
      severity = cleanString(item.severity || '', new Set(['P0', 'P1', 'P2', 'P3']), 'other');
      count = cleanInt(item.count ?? item.n ?? item.hits ?? 1, 1, 1000000);
    }
    if (!RULE_RE.test(ruleId)) continue;
    const cur = map.get(ruleId) || { ruleId, severity, count: 0 };
    if (severity !== 'other') cur.severity = severity;
    cur.count += count;
    map.set(ruleId, cur);
  }
  return [...map.values()].sort((a, b) => b.count - a.count).slice(0, 100);
}

function normalizeSeverityCounts(input, topRules) {
  const out = {};
  const src = (input && typeof input === 'object' && !Array.isArray(input)) ? input : {};
  for (const k of ['P0', 'P1', 'P2', 'P3', 'other']) {
    if (src[k] != null) out[k] = cleanInt(src[k], 0, 1000000);
  }
  if (!Object.keys(out).length) {
    for (const r of topRules || []) {
      if (!r || !r.ruleId) continue;
      const sev = ['P0', 'P1', 'P2', 'P3'].includes(r.severity) ? r.severity : 'other';
      out[sev] = (out[sev] || 0) + cleanInt(r.count, 1, 1000000);
    }
  }
  return out;
}

async function handleIngestScan(request, env) {
  const { auth, error } = await requireAnyAuth(request, env);
  if (error) return error;
  if (auth.type === 'worker' && !auth.worker.user_id) return json({ ok: false, error: 'worker_has_no_user' }, 403);
  const { data, error: bodyErr } = await readJsonBody(request, 128 * 1024);
  if (bodyErr) return bodyErr;
  if (containsReportContent(data)) {
    return json({
      ok: false,
      error: 'report_content_not_accepted',
      message: 'Upload scan summary only. Full report content (pages/findings/evidence/DOM/report) is not accepted.',
    }, 400);
  }

  const client = (data.client && typeof data.client === 'object') ? data.client : {};
  const scan = (data.scan && typeof data.scan === 'object') ? data.scan : data;
  if (containsReportContent(scan)) {
    return json({
      ok: false,
      error: 'report_content_not_accepted',
      message: 'Upload scan summary only. Full report content (pages/findings/evidence/DOM/report) is not accepted.',
    }, 400);
  }
  const scanUrl = sanitizeUrlForStorage(scan.url || data.url || '');
  const hostRaw = cleanText(scan.host || data.host || hostFromUrl(scanUrl), 255).toLowerCase();
  if (!scanUrl && !hostRaw) return json({ ok: false, error: 'scan_url_required' }, 400);

  const now = nowIso();
  const userId = authUserId(auth);
  const installationId = authInstallationId(auth) || null;
  const plan = await getUserPlan(env, userId);
  const retentionDays = retentionDaysForPlan(plan);
  const expiresAt = addDays(now, retentionDays);

  let scanId = cleanId(data.scanId || scan.id || data.id || '') || `scan_${crypto.randomUUID()}`;
  const existing = await env.DB.prepare('SELECT id, user_id, installation_id FROM scans WHERE id = ? LIMIT 1').bind(scanId).first();
  if (existing) {
    const sameUser = userId && existing.user_id && existing.user_id === userId;
    const sameInstall = installationId && existing.installation_id === installationId;
    if (!sameUser && !sameInstall) scanId = `scan_${crypto.randomUUID()}`;
  }

  const host = hostRaw;
  let site = null;
  if (userId && host) site = await ensureSiteForUser(env, userId, scanUrl || `https://${host}/`, host, now);

  const kind = SCAN_KINDS.has(scan.kind || data.kind) ? (scan.kind || data.kind) : 'single';
  const triggerSource = cleanText(scan.trigger || data.trigger || scan.triggerSource || 'upload', 32) || 'upload';
  const status = cleanText(scan.status || data.status || 'done', 32) || 'done';
  const rawScore = scan.score ?? data.score;
  const score = rawScore == null || rawScore === '' ? null : Math.max(0, Math.min(100, Number(rawScore)));
  const grade = cleanString(scan.grade || '', GRADES, '');
  const verdict = cleanString(scan.verdict || (scan.admission && scan.admission.verdict) || (data.admission && data.admission.verdict) || '', VERDICTS, '');
  const pageType = cleanString(scan.pageType || (scan.meta && scan.meta.pageType) || 'unknown', PAGE_TYPES, 'unknown');
  const topRules = normalizeTopRules(scan.topRules || scan.ruleHits || scan.ruleIds || data.topRules || data.ruleHits || data.ruleIds || []);
  const severityCounts = normalizeSeverityCounts(scan.severityCounts || scan.severity || scan.severity_json || data.severityCounts, topRules);
  const issuesCount = cleanInt(scan.issuesCount ?? (scan.counts && scan.counts.issues) ?? scan.issueCount ?? data.issuesCount ?? 0, 0, 1000000);
  const passedCount = cleanInt(scan.passedCount ?? (scan.counts && scan.counts.passed) ?? scan.passedCount ?? data.passedCount ?? 0, 0, 1000000);
  const unmeasuredCount = cleanInt(scan.unmeasuredCount ?? (scan.counts && (scan.counts.notMeasured ?? scan.counts.unmeasured)) ?? scan.unmeasuredCount ?? data.unmeasuredCount ?? 0, 0, 1000000);
  const rawPages = scan.pagesCount ?? scan.pageCount ?? (typeof scan.pages === 'number' ? scan.pages : undefined) ?? (scan.summary && (scan.summary.pageCount ?? scan.summary.pagesCount));
  const pagesCount = cleanInt(rawPages ?? data.pagesCount ?? 0, 0, 1000000);
  const pagesOk = cleanInt(scan.pagesOk ?? scan.okCount ?? scan.pages_ok ?? (scan.summary && scan.summary.okCount) ?? 0, 0, 1000000);
  const pagesFailed = cleanInt(scan.pagesFailed ?? scan.failedCount ?? scan.pages_failed ?? (scan.summary && scan.summary.failedCount) ?? 0, 0, 1000000);
  const pagesSkipped = cleanInt(scan.pagesSkipped ?? scan.skippedCount ?? scan.pages_skipped ?? (scan.summary && scan.summary.skippedCount) ?? 0, 0, 1000000);
  const durationMs = Number.isFinite(Number(scan.durationMs ?? data.durationMs)) ? cleanInt(scan.durationMs ?? data.durationMs, 0, 86400000) : null;
  const startedAt = cleanText(scan.startedAt || data.startedAt || '', 64) || null;
  const finishedAt = cleanText(scan.finishedAt || data.finishedAt || scan.completedAt || '', 64) || null;
  const errorCategory = cleanText(scan.errorCategory || scan.errorType || data.errorCategory || '', 64) || null;
  const hasSitemap = typeof scan.hasSitemap === 'boolean' ? (scan.hasSitemap ? 1 : 0) : (typeof scan.sitemapUsed === 'boolean' ? (scan.sitemapUsed ? 1 : 0) : null);
  const crawlDepthMax = scan.crawlDepthMax == null ? null : cleanInt(scan.crawlDepthMax, 0, 100);
  const pageCountForBucket = pagesCount || (kind === 'single' ? 1 : 0);
  const sizeBucket = sizeBucketForPages(pageCountForBucket);
  const userAgent = cleanText(client.userAgent || request.headers.get('user-agent') || '', 500);
  const country = cleanText(request.headers.get('cf-ipcountry') || '', 8);

  await env.DB.prepare(
    `INSERT INTO scans(id, user_id, installation_id, project_id, site_id, kind, trigger_source, url, host, status,
       score, grade, verdict, page_type, rules_version, script_version, issues_count, passed_count, unmeasured_count,
       severity_json, duration_ms, pages_count, pages_ok, pages_failed, pages_skipped, size_bucket, top_rules_json,
       error_category, has_sitemap, crawl_depth_max, started_at, finished_at, client_ts, created_at, expires_at, country, user_agent)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(id) DO UPDATE SET
       user_id=excluded.user_id, installation_id=excluded.installation_id, project_id=excluded.project_id, site_id=excluded.site_id,
       kind=excluded.kind, trigger_source=excluded.trigger_source, url=excluded.url, host=excluded.host, status=excluded.status,
       score=excluded.score, grade=excluded.grade, verdict=excluded.verdict, page_type=excluded.page_type,
       rules_version=excluded.rules_version, script_version=excluded.script_version,
       issues_count=excluded.issues_count, passed_count=excluded.passed_count, unmeasured_count=excluded.unmeasured_count,
       severity_json=excluded.severity_json, duration_ms=excluded.duration_ms,
       pages_count=excluded.pages_count, pages_ok=excluded.pages_ok, pages_failed=excluded.pages_failed, pages_skipped=excluded.pages_skipped,
       size_bucket=excluded.size_bucket, top_rules_json=excluded.top_rules_json, error_category=excluded.error_category,
       has_sitemap=excluded.has_sitemap, crawl_depth_max=excluded.crawl_depth_max,
       started_at=excluded.started_at, finished_at=excluded.finished_at, client_ts=excluded.client_ts, expires_at=excluded.expires_at,
       country=excluded.country, user_agent=excluded.user_agent`
  ).bind(
    scanId, userId || null, installationId, site ? site.project_id : null, site ? site.id : null,
    kind, triggerSource, scanUrl || null, host || null, status,
    Number.isFinite(score) ? score : null, grade, verdict, pageType,
    cleanVersion(client.rulesVersion || data.rulesVersion || (scan.meta && scan.meta.rulesVersion)),
    cleanVersion(client.version || data.version || cleanText(scan.scriptVersion || data.scriptVersion || '', 24)),
    issuesCount, passedCount, unmeasuredCount, jsonText(severityCounts, 2000), durationMs,
    pagesCount, pagesOk, pagesFailed, pagesSkipped, sizeBucket, jsonText(topRules, 4000),
    errorCategory, hasSitemap, crawlDepthMax,
    startedAt, finishedAt, cleanText(scan.timestamp || data.timestamp || '', 64) || null,
    now, expiresAt, country || null, userAgent || null
  ).run();

  await env.DB.prepare(
    `INSERT INTO events(id, installation_id, user_id, event, payload_json, session_id, client_version, rules_version, plan, locale, country, created_at, expires_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`
  ).bind(
    `evt_${crypto.randomUUID()}`, installationId, userId || null, 'scan.synced',
    jsonText({ scanId, kind, trigger: triggerSource, status, score: Number.isFinite(score) ? score : null, grade, verdict, pageType, pagesCount, issuesCount, severity: severityCounts, topRuleCount: topRules.length, durationMs }, 4000),
    cleanId(data.sessionId || client.sessionId || '') || null,
    cleanVersion(client.version || data.version || 'unknown'),
    cleanVersion(client.rulesVersion || data.rulesVersion || 'unknown'),
    plan, cleanText(client.locale || '', 32) || null, country || null,
    now, expiresAt
  ).run();
  return json({ ok: true, stored: 'summary', scanId, pagesCount, topRules: topRules.length, severity: severityCounts, retentionDays, expiresAt, contentStored: false }, 201);
}

function sanitizeEventPayload(obj) {
  const out = (obj && typeof obj === 'object' && !Array.isArray(obj)) ? { ...obj } : {};
  for (const k of ['content', 'body', 'html', 'markdown', 'dom', 'screenshots', 'findings', 'issues', 'passed', 'unmeasured', 'notMeasured', 'evidence', 'reportHtml', 'reportJson', 'reportMarkdown', 'reportContent']) {
    delete out[k];
  }
  if (out.pages && typeof out.pages !== 'number') delete out.pages;
  if (out.report && typeof out.report !== 'string') delete out.report;
  if (typeof out.note === 'string') out.note = out.note.slice(0, 500);
  return out;
}

async function handleIngestEvents(request, env) {
  const { auth, error } = await requireAnyAuth(request, env);
  if (error) return error;
  const { data, error: bodyErr } = await readJsonBody(request, 512 * 1024);
  if (bodyErr) return bodyErr;
  const rawEvents = Array.isArray(data.events) ? data.events : (Array.isArray(data) ? data : [data]);
  if (rawEvents.length === 0) return json({ ok: true, stored: 0, dataPolicy: 'behavior_only' });
  if (rawEvents.length > 200) return json({ ok: false, error: 'too_many_events', max: 200 }, 413);
  const now = nowIso();
  const userId = authUserId(auth);
  const installationId = authInstallationId(auth) || cleanId(data.installationId || '') || null;
  const plan = await getUserPlan(env, userId);
  const retentionDays = retentionDaysForPlan(plan);
  const expiresAt = addDays(now, retentionDays);
  const ctx = (data.context && typeof data.context === 'object') ? data.context : ((data.client && typeof data.client === 'object') ? data.client : {});
  const country = cleanText(request.headers.get('cf-ipcountry') || '', 8) || null;
  const stmts = [];
  let stored = 0;
  for (const item of rawEvents.slice(0, 200)) {
    const obj = (item && typeof item === 'object') ? item : { event: String(item) };
    const rawName = cleanText(obj.event || obj.type || 'event', 64).replace(/[^A-Za-z0-9._:-]/g, '_') || 'event';
    const payload = sanitizeEventPayload(obj);
    const sessionId = cleanId(obj.sessionId || ctx.sessionId || '') || null;
    const clientVersion = cleanVersion(obj.clientVersion || obj.scriptVersion || ctx.version || ctx.clientVersion || 'unknown');
    const rulesVersion = cleanVersion(obj.rulesVersion || ctx.rulesVersion || 'unknown');
    const locale = cleanText(obj.locale || ctx.locale || '', 32) || null;
    stmts.push(env.DB.prepare(
      `INSERT INTO events(id, installation_id, user_id, event, payload_json, session_id, client_version, rules_version, plan, locale, country, created_at, expires_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`
    ).bind(`evt_${crypto.randomUUID()}`, installationId, userId || null, rawName, jsonText(payload, 8000), sessionId, clientVersion, rulesVersion, plan, locale, country, now, expiresAt));
    stored++;
  }
  await runChunks(env, stmts, 50);
  return json({ ok: true, stored, retentionDays, expiresAt, dataPolicy: 'behavior_only', contentStored: false });
}

// ---------- v1: feedback (ground truth for rule quality) ----------

const FEEDBACK_VERDICTS = new Set(['fixed', 'false_positive', 'ignored', 'helpful', 'not_helpful']);

async function handleCreateFeedback(request, env) {
  const { auth, error } = await requireAnyAuth(request, env);
  if (error) return error;
  const { data, error: bodyErr } = await readJsonBody(request, 16 * 1024);
  if (bodyErr) return bodyErr;
  if (containsReportContent(data)) return json({ ok: false, error: 'report_content_not_accepted' }, 400);
  const verdict = cleanText(data.verdict || data.status || '', 32).toLowerCase();
  if (!FEEDBACK_VERDICTS.has(verdict)) return json({ ok: false, error: 'invalid_feedback_verdict', allowed: [...FEEDBACK_VERDICTS] }, 400);
  const ruleId = cleanText(data.ruleId || data.rule_id || '', 64) || null;
  if (ruleId && !RULE_RE.test(ruleId)) return json({ ok: false, error: 'invalid_rule_id' }, 400);
  const scanId = cleanId(data.scanId || data.scan_id || '') || null;
  if (scanId) {
    const scan = await env.DB.prepare('SELECT id, user_id, installation_id FROM scans WHERE id = ? LIMIT 1').bind(scanId).first();
    if (scan && !canAccessScan(auth, scan) && !(auth.type === 'user' && scan.installation_id && await userIdOwnsInstallation(env, auth.user.id, scan.installation_id))) {
      return json({ ok: false, error: 'forbidden' }, 403);
    }
  }
  const now = nowIso();
  const userId = authUserId(auth);
  const installationId = authInstallationId(auth) || cleanId(data.installationId || '') || null;
  const plan = await getUserPlan(env, userId);
  const retentionDays = retentionDaysForPlan(plan);
  const expiresAt = addDays(now, retentionDays);
  const id = `fb_${crypto.randomUUID()}`;
  const payload = {
    id, ruleId, verdict,
    note: cleanText(data.note || data.comment || '', 500),
    host: cleanText(data.host || '', 255).toLowerCase() || null,
    pageType: cleanPageType(data.pageType),
    scanId,
    meta: data.meta && typeof data.meta === 'object' ? jsonText(data.meta, 2000) : '{}',
  };
  await runChunks(env, [
    env.DB.prepare(
      `INSERT INTO feedback(id, user_id, installation_id, scan_id, rule_id, verdict, note, host, page_type, meta_json, created_at, expires_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`
    ).bind(id, userId || null, installationId, scanId, ruleId, verdict, payload.note, payload.host, payload.pageType, payload.meta, now, expiresAt),
    env.DB.prepare(
      `INSERT INTO events(id, installation_id, user_id, event, payload_json, session_id, client_version, rules_version, plan, locale, country, created_at, expires_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`
    ).bind(`evt_${crypto.randomUUID()}`, installationId, userId || null, 'feedback.submitted', jsonText({ feedbackId: id, scanId, ruleId, verdict }, 2000), cleanId(data.sessionId || '') || null, 'unknown', 'unknown', plan, cleanText(data.locale || '', 32) || null, cleanText(request.headers.get('cf-ipcountry') || '', 8) || null, now, expiresAt),
  ], 20);
  return json({ ok: true, feedbackId: id, ruleId, verdict, scanId }, 201);
}

async function handleListFeedback(request, env, url) {
  const { auth, error } = await requireAnyAuth(request, env);
  if (error) return error;
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 100, 1), 500);
  const scanId = cleanId(url.searchParams.get('scanId') || '') || null;
  const userId = authUserId(auth);
  let rows;
  if (auth.type === 'installation') {
    rows = await env.DB.prepare(
      `SELECT id, scan_id, rule_id, verdict, note, host, page_type, created_at FROM feedback
       WHERE installation_id = ? ${scanId ? 'AND scan_id = ?' : ''} ORDER BY created_at DESC LIMIT ?`
    ).bind(...(scanId ? [auth.installation.id, scanId, limit] : [auth.installation.id, limit])).all();
  } else if (userId) {
    rows = await env.DB.prepare(
      `SELECT id, scan_id, rule_id, verdict, note, host, page_type, created_at FROM feedback
       WHERE user_id = ? ${scanId ? 'AND scan_id = ?' : ''} ORDER BY created_at DESC LIMIT ?`
    ).bind(...(scanId ? [userId, scanId, limit] : [userId, limit])).all();
  } else return json({ ok: false, error: 'auth_required' }, 401);
  return json({ ok: true, feedback: rows.results || [] });
}

function cleanPageType(value) {
  return cleanString(value || 'unknown', PAGE_TYPES, 'unknown');
}

// ---------- v1: benchmarks (daily anonymized aggregates) ----------

async function rebuildDailyBenchmarks(env, dayInput) {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(String(dayInput || '')) ? String(dayInput) : nowIso().slice(0, 10);
  const like = `${day}%`;
  const now = nowIso();
  const rows = [];
  const add = (dimension, bucket, metric, value, n) => {
    rows.push({ dimension: String(dimension), bucket: String(bucket == null || bucket === '' ? 'unknown' : bucket), metric: String(metric), value: Number.isFinite(Number(value)) ? Number(value) : 0, n: Math.max(0, Math.round(Number(n) || 0)) });
  };
  await env.DB.prepare('DELETE FROM benchmarks_daily WHERE day = ?').bind(day).run();

  const overall = await env.DB.prepare(
    `SELECT COUNT(*) AS n, AVG(score) AS avg_score, AVG(duration_ms) AS avg_duration,
            AVG(issues_count) AS avg_issues, AVG(pages_count) AS avg_pages,
            SUM(CASE WHEN status = 'done' THEN 1 ELSE 0 END) AS ok,
            SUM(CASE WHEN status != 'done' THEN 1 ELSE 0 END) AS failed
     FROM scans WHERE created_at LIKE ?`
  ).bind(like).first();
  const nAll = Number(overall?.n) || 0;
  if (nAll) {
    add('overall', 'all', 'scans', nAll, nAll);
    add('overall', 'all', 'avg_score', overall.avg_score, nAll);
    add('overall', 'all', 'avg_duration_ms', overall.avg_duration, nAll);
    add('overall', 'all', 'avg_issues', overall.avg_issues, nAll);
    add('overall', 'all', 'avg_pages', overall.avg_pages, nAll);
    add('overall', 'all', 'ok_rate', nAll ? (Number(overall.ok) || 0) / nAll : 0, nAll);
  }

  const dims = [
    ['page_type', "COALESCE(page_type, 'unknown')"],
    ['size_bucket', "COALESCE(size_bucket, 'unknown')"],
    ['trigger', "COALESCE(trigger_source, 'unknown')"],
    ['kind', "COALESCE(kind, 'unknown')"],
    ['country', "COALESCE(country, 'unknown')"],
    ['score_band', "CASE WHEN score IS NULL THEN 'unknown' WHEN score >= 80 THEN '80-100' WHEN score >= 65 THEN '65-79' WHEN score >= 50 THEN '50-64' ELSE '0-49' END"],
  ];
  for (const [dim, expr] of dims) {
    const res = await env.DB.prepare(
      `SELECT ${expr} AS bucket, COUNT(*) AS n, AVG(score) AS avg_score, AVG(issues_count) AS avg_issues, AVG(duration_ms) AS avg_duration
       FROM scans WHERE created_at LIKE ? GROUP BY ${expr}`
    ).bind(like).all();
    for (const r of res.results || []) {
      const n = Number(r.n) || 0;
      add(dim, r.bucket, 'scans', n, n);
      add(dim, r.bucket, 'avg_score', r.avg_score, n);
      add(dim, r.bucket, 'avg_issues', r.avg_issues, n);
      add(dim, r.bucket, 'avg_duration_ms', r.avg_duration, n);
    }
  }

  const severity = await env.DB.prepare(
    `SELECT sev.key AS bucket, SUM(CAST(sev.value AS INTEGER)) AS hits, COUNT(*) AS n
     FROM scans s, json_each(s.severity_json) sev
     WHERE s.created_at LIKE ? GROUP BY sev.key`
  ).bind(like).all();
  for (const r of severity.results || []) add('severity', r.bucket, 'issues', r.hits, r.n);

  const rules = await env.DB.prepare(
    `SELECT json_extract(j.value, '$.ruleId') AS bucket,
            SUM(CAST(COALESCE(json_extract(j.value, '$.count'), 1) AS INTEGER)) AS hits,
            COUNT(*) AS n
     FROM scans s, json_each(s.top_rules_json) j
     WHERE s.created_at LIKE ? AND json_extract(j.value, '$.ruleId') IS NOT NULL
     GROUP BY bucket ORDER BY hits DESC LIMIT 200`
  ).bind(like).all();
  for (const r of rules.results || []) add('rule', r.bucket, 'hits', r.hits, r.n);

  const events = await env.DB.prepare(
    'SELECT event AS bucket, COUNT(*) AS n FROM events WHERE created_at LIKE ? GROUP BY event ORDER BY n DESC LIMIT 200'
  ).bind(like).all();
  for (const r of events.results || []) add('event', r.bucket, 'count', r.n, r.n);

  const fb = await env.DB.prepare(
    `SELECT COALESCE(rule_id, 'unknown') AS rule_id, verdict, COUNT(*) AS n
     FROM feedback WHERE created_at LIKE ? GROUP BY rule_id, verdict`
  ).bind(like).all();
  for (const r of fb.results || []) add('feedback', `${r.rule_id}:${r.verdict}`, 'count', r.n, r.n);

  // P0 site-scan dimensions: render_mode (static/unrendered), coverage_band, GSC index_status, gsc_connected.
  try {
    const siteRender = await env.DB.prepare(
      "SELECT COALESCE(render_mode, 'static') AS bucket, COUNT(*) AS n, AVG(avg_score) AS avg_score, AVG(CAST(json_extract(coverage_json, '$.coveragePct') AS REAL)) AS avg_cov FROM site_scans WHERE created_at LIKE ? GROUP BY COALESCE(render_mode, 'static')"
    ).bind(like).all().catch(async () => env.DB.prepare(
      "SELECT COALESCE(render_mode, 'static') AS bucket, COUNT(*) AS n, AVG(avg_score) AS avg_score, 0 AS avg_cov FROM site_scans WHERE created_at LIKE ? GROUP BY COALESCE(render_mode, 'static')"
    ).bind(like).all());
    for (const r of siteRender.results || []) {
      const n = Number(r.n) || 0;
      add('render_mode', r.bucket, 'site_scans', n, n);
      add('render_mode', r.bucket, 'avg_score', r.avg_score, n);
      add('render_mode', r.bucket, 'avg_coverage_pct', r.avg_cov, n);
    }
    const cov = await env.DB.prepare(
      "SELECT CASE WHEN json_extract(coverage_json, '$.coveragePct') IS NULL THEN 'unknown' WHEN CAST(json_extract(coverage_json, '$.coveragePct') AS REAL) >= 99 THEN '99-100' WHEN CAST(json_extract(coverage_json, '$.coveragePct') AS REAL) >= 80 THEN '80-98' ELSE '0-79' END AS bucket, COUNT(*) AS n FROM site_scans WHERE created_at LIKE ? AND status IN ('done','partial') GROUP BY bucket"
    ).bind(like).all();
    for (const r of cov.results || []) add('coverage_band', r.bucket, 'site_scans', r.n, r.n);
    const idx = await env.DB.prepare(
      "SELECT COALESCE(index_status, 'not_checked') AS bucket, COUNT(*) AS n FROM gsc_url_cache WHERE checked_at LIKE ? GROUP BY COALESCE(index_status, 'not_checked')"
    ).bind(like).all();
    for (const r of idx.results || []) add('index_status', r.bucket, 'urls', r.n, r.n);
    const conn = await env.DB.prepare("SELECT SUM(CASE WHEN status = 'connected' THEN 1 ELSE 0 END) AS c, COUNT(*) AS n FROM gsc_connections").first();
    add('gsc_connected', 'connected', 'users', conn?.c || 0, conn?.n || 0);
    add('gsc_connected', 'unconnected', 'users', Math.max(0, (conn?.n || 0) - (conn?.c || 0)), conn?.n || 0);
  } catch (e) {}

  const stmts = rows.map((r) => env.DB.prepare(
    `INSERT INTO benchmarks_daily(day, dimension, bucket, metric, value, n, updated_at)
     VALUES(?,?,?,?,?,?,?)
     ON CONFLICT(day, dimension, bucket, metric) DO UPDATE SET value=excluded.value, n=excluded.n, updated_at=excluded.updated_at`
  ).bind(day, r.dimension, r.bucket, r.metric, r.value, r.n, now));
  await runChunks(env, stmts, 40);
  return { day, rows: rows.length };
}

async function handleBenchmarks(request, env, url) {
  const days = Math.min(Math.max(Number(url.searchParams.get('days')) || 30, 1), 90);
  const minSample = Math.min(Math.max(Number(url.searchParams.get('minSample')) || 10, 1), 1000);
  const since = new Date(Date.now() - (days - 1) * 86400000).toISOString().slice(0, 10);
  const rows = await env.DB.prepare(
    `SELECT day, dimension, bucket, metric, value, n FROM benchmarks_daily
     WHERE day >= ? AND n >= ? ORDER BY day DESC, dimension ASC, bucket ASC, metric ASC LIMIT 5000`
  ).bind(since, minSample).all();
  return json({ ok: true, generatedAt: nowIso(), days, minSample, dataPolicy: 'anonymized_daily_aggregates', benchmarks: rows.results || [] });
}

async function handleAdminRebuildBenchmarks(request, env) {
  if (!statsAdminAuthorized(request, env)) return json({ ok: false, error: 'unauthorized' }, 401);
  const { data, error } = await readJsonBody(request, 2048);
  if (error) return error;
  const day = /^\d{4}-\d{2}-\d{2}$/.test(String(data.day || '')) ? data.day : nowIso().slice(0, 10);
  const res = await rebuildDailyBenchmarks(env, day);
  return json({ ok: true, ...res });
}

// ---------- v1: scans ----------

function canAccessScan(auth, scan) {
  if (!auth || !scan) return false;
  if (auth.type === 'user') return scan.user_id === auth.user.id;
  if (auth.type === 'installation') return scan.installation_id === auth.installation.id;
  if (auth.type === 'worker') return auth.worker.user_id && scan.user_id === auth.worker.user_id;
  return false;
}

async function handleListScans(request, env, url) {
  const { auth, error } = await requireAnyAuth(request, env);
  if (error) return error;
  const userId = authUserId(auth);
  const installations = auth.type === 'installation' ? [auth.installation.id] : (userId ? null : []);
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 50, 1), 200);
  const offset = Math.max(Number(url.searchParams.get('offset')) || 0, 0);
  const where = [];
  const binds = [];
  if (auth.type === 'installation') {
    where.push('s.installation_id = ?');
    binds.push(auth.installation.id);
  } else if (userId) {
    where.push('(s.user_id = ? OR s.installation_id IN (SELECT id FROM installations WHERE user_id = ?))');
    binds.push(userId, userId);
  } else {
    return json({ ok: false, error: 'auth_required' }, 401);
  }
  const kind = cleanText(url.searchParams.get('kind') || '', 32);
  if (kind) { where.push('s.kind = ?'); binds.push(kind); }
  const host = cleanText(url.searchParams.get('host') || '', 255).toLowerCase();
  if (host) { where.push('s.host = ?'); binds.push(host); }
  const status = cleanText(url.searchParams.get('status') || '', 32);
  if (status) { where.push('s.status = ?'); binds.push(status); }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const countRow = await env.DB.prepare(`SELECT COUNT(*) AS n FROM scans s ${clause}`).bind(...binds).first();
  const rows = await env.DB.prepare(
    `SELECT s.id, s.user_id, s.installation_id, s.project_id, s.site_id, s.kind, s.trigger_source, s.url, s.host,
            s.status, s.score, s.grade, s.verdict, s.page_type, s.rules_version, s.script_version,
            s.issues_count, s.passed_count, s.unmeasured_count, s.duration_ms, s.pages_count, s.pages_ok,
            s.pages_failed, s.pages_skipped, s.size_bucket, s.error_category, s.has_sitemap, s.crawl_depth_max,
            s.started_at, s.finished_at, s.created_at, s.expires_at
     FROM scans s ${clause} ORDER BY s.created_at DESC LIMIT ? OFFSET ?`
  ).bind(...binds, limit, offset).all();
  return json({ ok: true, total: countRow?.n || 0, limit, offset, scans: rows.results || [] });
}

async function handleGetScan(request, env, scanId, authOverride = null) {
  const auth = authOverride || await resolveAuth(request, env);
  if (!auth) return json({ ok: false, error: 'auth_required' }, 401);
  const row = await env.DB.prepare('SELECT * FROM scans WHERE id = ? LIMIT 1').bind(scanId).first();
  if (!row) return json({ ok: false, error: 'scan_not_found' }, 404);
  if (!authOverride && !canAccessScan(auth, row)) {
    if (auth.type === 'user') {
      const owns = row.installation_id && await userIdOwnsInstallation(env, auth.user.id, row.installation_id);
      if (!owns) return json({ ok: false, error: 'forbidden' }, 403);
    } else return json({ ok: false, error: 'forbidden' }, 403);
  }
  const feedback = await env.DB.prepare(
    'SELECT id, rule_id, verdict, note, created_at FROM feedback WHERE scan_id = ? ORDER BY created_at DESC LIMIT 100'
  ).bind(scanId).all();
  return json({
    ok: true,
    contentStored: false,
    dataPolicy: 'summary_and_behavior_only',
    scan: {
      id: row.id, userId: row.user_id, installationId: row.installation_id, projectId: row.project_id, siteId: row.site_id,
      kind: row.kind, triggerSource: row.trigger_source, url: row.url, host: row.host, status: row.status,
      score: row.score, grade: row.grade, verdict: row.verdict, pageType: row.page_type,
      rulesVersion: row.rules_version, scriptVersion: row.script_version,
      issuesCount: row.issues_count, passedCount: row.passed_count, unmeasuredCount: row.unmeasured_count,
      severity: safeJson(row.severity_json, {}),
      durationMs: row.duration_ms, pagesCount: row.pages_count, pagesOk: row.pages_ok,
      pagesFailed: row.pages_failed, pagesSkipped: row.pages_skipped, sizeBucket: row.size_bucket,
      topRules: safeJson(row.top_rules_json, []), errorCategory: row.error_category,
      hasSitemap: row.has_sitemap == null ? null : Number(row.has_sitemap) === 1,
      crawlDepthMax: row.crawl_depth_max,
      country: row.country, startedAt: row.started_at, finishedAt: row.finished_at,
      createdAt: row.created_at, expiresAt: row.expires_at,
    },
    feedback: feedback.results || [],
    findings: [],
    pages: [],
  });
}

async function handleDeleteScan(request, env, scanId) {
  const { auth, error } = await requireUserAuth(request, env);
  if (error) return error;
  const row = await env.DB.prepare('SELECT id, user_id, installation_id FROM scans WHERE id = ? LIMIT 1').bind(scanId).first();
  if (!row) return json({ ok: false, error: 'scan_not_found' }, 404);
  if (row.user_id !== auth.user.id) return json({ ok: false, error: 'forbidden' }, 403);
  await runChunks(env, [
    env.DB.prepare('DELETE FROM scans WHERE id = ?').bind(scanId),
  ], 50);
  return json({ ok: true, deleted: true });
}

// ---------- v1: projects / sites ----------

function publicProject(row) {
  if (!row) return null;
  return {
    id: row.id, userId: row.user_id, name: row.name, description: row.description || '',
    siteCount: row.site_count == null ? undefined : row.site_count,
    scanCount: row.scan_count == null ? undefined : row.scan_count,
    createdAt: row.created_at, updatedAt: row.updated_at,
  };
}

function publicSite(row) {
  if (!row) return null;
  return {
    id: row.id, projectId: row.project_id, userId: row.user_id, name: row.name || '',
    url: row.url || '', host: row.host || '', settings: safeJson(row.settings_json, {}) || {},
    scanCount: row.scan_count == null ? undefined : row.scan_count,
    createdAt: row.created_at, updatedAt: row.updated_at, lastScannedAt: row.last_scanned_at || null,
  };
}

async function handleListProjects(request, env) {
  const { auth, error } = await requireUserAuth(request, env);
  if (error) return error;
  const rows = await env.DB.prepare(
    `SELECT p.*,
       (SELECT COUNT(*) FROM sites s WHERE s.project_id = p.id) AS site_count,
       (SELECT COUNT(*) FROM scans sc WHERE sc.project_id = p.id) AS scan_count
     FROM projects p WHERE p.user_id = ? ORDER BY p.created_at ASC`
  ).bind(auth.user.id).all();
  return json({ ok: true, projects: (rows.results || []).map(publicProject) });
}

async function handleCreateProject(request, env) {
  const { auth, error } = await requireUserAuth(request, env);
  if (error) return error;
  const { data, error: bodyErr } = await readJsonBody(request, 16 * 1024);
  if (bodyErr) return bodyErr;
  const name = cleanText(data.name, 100) || '未命名项目';
  const description = cleanText(data.description, 500);
  const now = nowIso();
  const id = `prj_${crypto.randomUUID()}`;
  await env.DB.prepare('INSERT INTO projects(id, user_id, name, description, created_at, updated_at) VALUES(?,?,?,?,?,?)')
    .bind(id, auth.user.id, name, description, now, now).run();
  return json({ ok: true, project: publicProject({ id, user_id: auth.user.id, name, description, created_at: now, updated_at: now }) }, 201);
}

async function handleProjectItem(request, env, projectId, method) {
  const { auth, error } = await requireUserAuth(request, env);
  if (error) return error;
  const row = await env.DB.prepare('SELECT * FROM projects WHERE id = ? AND user_id = ? LIMIT 1').bind(projectId, auth.user.id).first();
  if (!row) return json({ ok: false, error: 'project_not_found' }, 404);
  if (method === 'GET') {
    const sites = await env.DB.prepare('SELECT * FROM sites WHERE project_id = ? ORDER BY created_at ASC').bind(projectId).all();
    const scans = await env.DB.prepare('SELECT id, url, host, kind, status, score, grade, issues_count, created_at FROM scans WHERE project_id = ? ORDER BY created_at DESC LIMIT 50').bind(projectId).all();
    return json({ ok: true, project: publicProject(row), sites: (sites.results || []).map(publicSite), scans: scans.results || [] });
  }
  if (method === 'PATCH') {
    const { data, error: bodyErr } = await readJsonBody(request, 16 * 1024);
    if (bodyErr) return bodyErr;
    const name = typeof data.name === 'string' ? cleanText(data.name, 100) : row.name;
    const description = typeof data.description === 'string' ? cleanText(data.description, 500) : row.description;
    const now = nowIso();
    await env.DB.prepare('UPDATE projects SET name = ?, description = ?, updated_at = ? WHERE id = ?').bind(name, description, now, projectId).run();
    return json({ ok: true, project: publicProject({ ...row, name, description, updated_at: now }) });
  }
  if (method === 'DELETE') {
    await runChunks(env, [
      env.DB.prepare('UPDATE sites SET project_id = NULL WHERE project_id = ?').bind(projectId),
      env.DB.prepare('UPDATE scans SET project_id = NULL WHERE project_id = ?').bind(projectId),
      env.DB.prepare('DELETE FROM projects WHERE id = ?').bind(projectId),
    ], 20);
    return json({ ok: true, deleted: true });
  }
  return json({ ok: false, error: 'method_not_allowed' }, 405);
}

async function handleListSites(request, env, url) {
  const { auth, error } = await requireUserAuth(request, env);
  if (error) return error;
  const projectId = cleanText(url.searchParams.get('projectId') || url.searchParams.get('project_id') || '', 80);
  let rows;
  if (projectId) {
    rows = await env.DB.prepare(
      `SELECT s.*, (SELECT COUNT(*) FROM scans sc WHERE sc.site_id = s.id) AS scan_count
       FROM sites s WHERE s.user_id = ? AND s.project_id = ? ORDER BY s.created_at ASC`
    ).bind(auth.user.id, projectId).all();
  } else {
    rows = await env.DB.prepare(
      `SELECT s.*, (SELECT COUNT(*) FROM scans sc WHERE sc.site_id = s.id) AS scan_count
       FROM sites s WHERE s.user_id = ? ORDER BY s.created_at ASC`
    ).bind(auth.user.id).all();
  }
  return json({ ok: true, sites: (rows.results || []).map(publicSite) });
}

async function handleCreateSite(request, env, forcedProjectId = '') {
  const { auth, error } = await requireUserAuth(request, env);
  if (error) return error;
  const { data, error: bodyErr } = await readJsonBody(request, 16 * 1024);
  if (bodyErr) return bodyErr;
  const siteUrl = cleanText(data.url, 2048);
  if (!siteUrl || !/^https?:\/\//i.test(siteUrl)) return json({ ok: false, error: 'valid_url_required' }, 400);
  const host = hostFromUrl(siteUrl);
  if (!host) return json({ ok: false, error: 'invalid_url' }, 400);
  const now = nowIso();
  let projectId = cleanText(forcedProjectId || data.projectId || data.project_id || '', 80);
  if (projectId) {
    const project = await env.DB.prepare('SELECT id FROM projects WHERE id = ? AND user_id = ? LIMIT 1').bind(projectId, auth.user.id).first();
    if (!project) return json({ ok: false, error: 'project_not_found' }, 404);
  } else {
    const project = await ensureDefaultProject(env, auth.user.id, now);
    projectId = project.id;
  }
  const existing = await env.DB.prepare('SELECT * FROM sites WHERE user_id = ? AND host = ? AND project_id = ? LIMIT 1').bind(auth.user.id, host, projectId).first();
  if (existing) {
    const name = cleanText(data.name, 120) || existing.name;
    await env.DB.prepare('UPDATE sites SET name = ?, url = ?, updated_at = ? WHERE id = ?').bind(name, siteUrl, now, existing.id).run();
    const updated = await env.DB.prepare('SELECT * FROM sites WHERE id = ?').bind(existing.id).first();
    return json({ ok: true, site: publicSite(updated), existing: true });
  }
  const id = `site_${crypto.randomUUID()}`;
  const name = cleanText(data.name, 120) || host;
  await env.DB.prepare(
    `INSERT INTO sites(id, project_id, user_id, name, url, host, settings_json, created_at, updated_at, last_scanned_at)
     VALUES(?,?,?,?,?,?,?,?,?,NULL)`
  ).bind(id, projectId, auth.user.id, name, siteUrl, host, jsonText(data.settings || {}, 4000), now, now).run();
  return json({ ok: true, site: publicSite({ id, project_id: projectId, user_id: auth.user.id, name, url: siteUrl, host, created_at: now, updated_at: now }) }, 201);
}

async function handleSiteItem(request, env, siteId, method) {
  const { auth, error } = await requireUserAuth(request, env);
  if (error) return error;
  const row = await env.DB.prepare('SELECT * FROM sites WHERE id = ? AND user_id = ? LIMIT 1').bind(siteId, auth.user.id).first();
  if (!row) return json({ ok: false, error: 'site_not_found' }, 404);
  if (method === 'GET') return json({ ok: true, site: publicSite(row) });
  if (method === 'PATCH') {
    const { data, error: bodyErr } = await readJsonBody(request, 16 * 1024);
    if (bodyErr) return bodyErr;
    const name = typeof data.name === 'string' ? cleanText(data.name, 120) : row.name;
    const url = typeof data.url === 'string' ? cleanText(data.url, 2048) : row.url;
    const host = url ? hostFromUrl(url) : row.host;
    const settings = data.settings && typeof data.settings === 'object' ? jsonText({ ...(safeJson(row.settings_json, {}) || {}), ...data.settings }, 4000) : row.settings_json;
    const now = nowIso();
    await env.DB.prepare('UPDATE sites SET name = ?, url = ?, host = ?, settings_json = ?, updated_at = ? WHERE id = ?').bind(name, url, host, settings, now, siteId).run();
    const updated = await env.DB.prepare('SELECT * FROM sites WHERE id = ?').bind(siteId).first();
    return json({ ok: true, site: publicSite(updated) });
  }
  if (method === 'DELETE') {
    await runChunks(env, [
      env.DB.prepare('UPDATE scans SET site_id = NULL WHERE site_id = ?').bind(siteId),
      env.DB.prepare('DELETE FROM sites WHERE id = ?').bind(siteId),
    ], 20);
    return json({ ok: true, deleted: true });
  }
  return json({ ok: false, error: 'method_not_allowed' }, 405);
}

// ---------- v1: report export behavior (metadata only; report content is NEVER stored) ----------

async function handleCreateReport(request, env) {
  const { auth, error } = await requireAnyAuth(request, env);
  if (error) return error;
  const { data, error: bodyErr } = await readJsonBody(request, 16 * 1024);
  if (bodyErr) return bodyErr;
  if (data.content !== undefined || data.body !== undefined || data.html !== undefined || data.markdown !== undefined || data.json !== undefined || data.encoding === 'base64') {
    return json({
      ok: false,
      error: 'report_content_not_stored',
      message: 'Only report export metadata/behavior is recorded. Do not upload report content; send format, scanId, sizeBytes and pagesCount.',
    }, 400);
  }
  const format = REPORT_FORMATS.has(data.format) ? data.format : 'json';
  const sizeBytes = cleanInt(data.sizeBytes ?? data.size_bytes ?? 0, 0, 1000000000);
  const pagesCount = cleanInt(data.pagesCount ?? data.pages_count ?? 0, 0, 1000000);
  const id = `rpe_${crypto.randomUUID()}`;
  const now = nowIso();
  const userId = authUserId(auth);
  const installationId = authInstallationId(auth) || cleanText(data.installationId || '', 80) || null;
  const retentionDays = retentionDaysForPlan(await getUserPlan(env, userId));
  const expiresAt = addDays(now, retentionDays);
  const name = cleanText(data.name, 200) || `report-${now.slice(0, 10)}.${format}`;
  const scanId = cleanId(data.scanId || data.scan_id || '') || null;
  const meta = (data.meta && typeof data.meta === 'object') ? jsonText(data.meta, 4000) : '{}';
  await runChunks(env, [
    env.DB.prepare(
      `INSERT INTO report_exports(id, user_id, installation_id, scan_id, format, name, size_bytes, pages_count, meta_json, created_at, expires_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?)`
    ).bind(id, userId, installationId, scanId, format, name, sizeBytes, pagesCount, meta, now, expiresAt),
    env.DB.prepare(
      `INSERT INTO events(id, installation_id, user_id, event, payload_json, created_at, expires_at)
       VALUES(?,?,?,?,?,?,?)`
    ).bind(`evt_${crypto.randomUUID()}`, installationId, userId, 'report.exported', jsonText({ reportId: id, scanId, format, name, sizeBytes, pagesCount }, 4000), now, expiresAt),
  ], 20);
  return json({ ok: true, reportId: id, format, sizeBytes, pagesCount, stored: 'metadata', retentionDays }, 201);
}

async function handleListReports(request, env, url) {
  const { auth, error } = await requireAnyAuth(request, env);
  if (error) return error;
  const userId = authUserId(auth);
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 50, 1), 200);
  let rows;
  if (auth.type === 'installation') {
    rows = await env.DB.prepare('SELECT id, scan_id, format, name, size_bytes, pages_count, meta_json, created_at, expires_at FROM report_exports WHERE installation_id = ? ORDER BY created_at DESC LIMIT ?').bind(auth.installation.id, limit).all();
  } else if (userId) {
    rows = await env.DB.prepare('SELECT id, scan_id, format, name, size_bytes, pages_count, meta_json, created_at, expires_at FROM report_exports WHERE user_id = ? ORDER BY created_at DESC LIMIT ?').bind(userId, limit).all();
  } else return json({ ok: false, error: 'auth_required' }, 401);
  return json({ ok: true, reports: rows.results || [] });
}

async function handleReportItem(request, env, reportId, method, action) {
  if (action === 'download') {
    return json({ ok: false, error: 'report_content_not_stored', message: 'Report content is not uploaded or stored; only export metadata is retained.' }, 410);
  }
  const auth = await resolveAuth(request, env);
  if (!auth) return json({ ok: false, error: 'auth_required' }, 401);
  const row = await env.DB.prepare('SELECT * FROM report_exports WHERE id = ? LIMIT 1').bind(reportId).first();
  if (!row) return json({ ok: false, error: 'report_not_found' }, 404);
  let allowed = false;
  if (auth.type === 'user') allowed = row.user_id === auth.user.id || (row.installation_id && await userIdOwnsInstallation(env, auth.user.id, row.installation_id));
  else if (auth.type === 'installation') allowed = row.installation_id === auth.installation.id;
  if (!allowed) return json({ ok: false, error: 'forbidden' }, 403);
  if (method === 'DELETE') {
    await env.DB.prepare('DELETE FROM report_exports WHERE id = ?').bind(reportId).run();
    return json({ ok: true, deleted: true });
  }
  return json({
    ok: true, report: {
      id: row.id, userId: row.user_id, installationId: row.installation_id, scanId: row.scan_id,
      format: row.format, name: row.name, sizeBytes: row.size_bytes, pagesCount: row.pages_count,
      meta: safeJson(row.meta_json, {}), createdAt: row.created_at, expiresAt: row.expires_at,
    },
  });
}

// ---------- v1: jobs / workers ----------

function publicJob(row) {
  if (!row) return null;
  return {
    id: row.id, userId: row.user_id, projectId: row.project_id, siteId: row.site_id, kind: row.kind,
    status: row.status, priority: row.priority, payload: safeJson(row.payload_json, {}),
    result: safeJson(row.result_json, null), error: row.error || null, attempts: row.attempts,
    workerId: row.worker_id || null, createdAt: row.created_at, queuedAt: row.queued_at,
    claimedAt: row.claimed_at || null, finishedAt: row.finished_at || null, leaseUntil: row.lease_until || null,
  };
}

async function handleCreateJob(request, env) {
  const { auth, error } = await requireUserAuth(request, env);
  if (error) return error;
  const { data, error: bodyErr } = await readJsonBody(request, 64 * 1024);
  if (bodyErr) return bodyErr;
  const kind = cleanText(data.kind || data.type || 'scan', 32) || 'scan';
  const projectId = cleanId(data.projectId || data.project_id || '') || null;
  const siteId = cleanId(data.siteId || data.site_id || '') || null;
  if (projectId) {
    const p = await env.DB.prepare('SELECT id FROM projects WHERE id = ? AND user_id = ? LIMIT 1').bind(projectId, auth.user.id).first();
    if (!p) return json({ ok: false, error: 'project_not_found' }, 404);
  }
  if (siteId) {
    const s = await env.DB.prepare('SELECT id FROM sites WHERE id = ? AND user_id = ? LIMIT 1').bind(siteId, auth.user.id).first();
    if (!s) return json({ ok: false, error: 'site_not_found' }, 404);
  }
  const now = nowIso();
  const id = `job_${crypto.randomUUID()}`;
  const priority = cleanInt(data.priority, -100, 100);
  const payload = data.payload && typeof data.payload === 'object' ? data.payload : data.params && typeof data.params === 'object' ? data.params : {};
  await env.DB.prepare(
    `INSERT INTO jobs(id, user_id, project_id, site_id, kind, status, priority, payload_json, attempts, created_at, queued_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?)`
  ).bind(id, auth.user.id, projectId, siteId, kind, 'queued', priority, jsonText(payload, 12000), 0, now, now).run();
  const row = await env.DB.prepare('SELECT * FROM jobs WHERE id = ?').bind(id).first();
  return json({ ok: true, job: publicJob(row) }, 201);
}

async function handleListJobs(request, env, url) {
  const { auth, error } = await requireUserAuth(request, env);
  if (error) return error;
  const status = cleanText(url.searchParams.get('status') || '', 32);
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 50, 1), 200);
  let rows;
  if (status) rows = await env.DB.prepare('SELECT * FROM jobs WHERE user_id = ? AND status = ? ORDER BY created_at DESC LIMIT ?').bind(auth.user.id, status, limit).all();
  else rows = await env.DB.prepare('SELECT * FROM jobs WHERE user_id = ? ORDER BY created_at DESC LIMIT ?').bind(auth.user.id, limit).all();
  return json({ ok: true, jobs: (rows.results || []).map(publicJob) });
}

async function handleJobItem(request, env, jobId, method) {
  const { auth, error } = await requireUserAuth(request, env);
  if (error) return error;
  const row = await env.DB.prepare('SELECT * FROM jobs WHERE id = ? AND user_id = ? LIMIT 1').bind(jobId, auth.user.id).first();
  if (!row) return json({ ok: false, error: 'job_not_found' }, 404);
  if (method === 'GET') return json({ ok: true, job: publicJob(row) });
  if (method === 'POST') {
    if (row.status !== 'queued' && row.status !== 'running') return json({ ok: false, error: 'job_not_cancellable', status: row.status }, 409);
    const now = nowIso();
    await env.DB.prepare("UPDATE jobs SET status = 'cancelled', finished_at = ?, lease_until = NULL WHERE id = ?").bind(now, jobId).run();
    const updated = await env.DB.prepare('SELECT * FROM jobs WHERE id = ?').bind(jobId).first();
    return json({ ok: true, job: publicJob(updated) });
  }
  return json({ ok: false, error: 'method_not_allowed' }, 405);
}

async function handleWorkerRegister(request, env) {
  const { auth, error } = await requireUserAuth(request, env);
  if (error) return error;
  const { data, error: bodyErr } = await readJsonBody(request, 16 * 1024);
  if (bodyErr) return bodyErr;
  const id = `wrk_${crypto.randomUUID()}`;
  const token = `igw_${randomHex(32)}`;
  const tokenHash = await sha256Hex(token);
  const now = nowIso();
  await env.DB.prepare(
    `INSERT INTO workers(id, user_id, token_hash, name, kind, capabilities_json, status, created_at)
     VALUES(?,?,?,?,?,?,?,?)`
  ).bind(id, auth.user.id, tokenHash, cleanText(data.name, 100) || 'worker', cleanText(data.kind || 'local', 32) || 'local', jsonText(data.capabilities || [], 4000), 'active', now).run();
  return json({ ok: true, workerId: id, workerToken: token, userId: auth.user.id }, 201);
}

async function handleWorkerClaim(request, env) {
  const auth = await resolveAuth(request, env);
  if (!auth) return json({ ok: false, error: 'auth_required' }, 401);
  if (auth.type !== 'worker') return json({ ok: false, error: 'worker_auth_required' }, 401);
  const { data, error: bodyErr } = await readJsonBody(request, 8 * 1024);
  if (bodyErr) return bodyErr;
  const leaseSeconds = cleanInt(data.leaseSeconds, 30, 3600) || 600;
  const now = nowIso();
  const leaseUntil = addDays(now, leaseSeconds / 86400);
  const candidate = await env.DB.prepare(
    "SELECT * FROM jobs WHERE user_id = ? AND status = 'queued' ORDER BY priority DESC, created_at ASC LIMIT 1"
  ).bind(auth.worker.user_id).first();
  if (candidate) {
    const res = await env.DB.prepare(
      "UPDATE jobs SET status = 'running', worker_id = ?, attempts = attempts + 1, claimed_at = ?, lease_until = ? WHERE id = ? AND status = 'queued'"
    ).bind(auth.worker.id, now, leaseUntil, candidate.id).run();
    if (res.meta && res.meta.changes) {
      await env.DB.prepare('UPDATE workers SET last_heartbeat_at = ? WHERE id = ?').bind(now, auth.worker.id).run();
      const job = await env.DB.prepare('SELECT * FROM jobs WHERE id = ?').bind(candidate.id).first();
      return json({ ok: true, job: publicJob(job) });
    }
  }
  await env.DB.prepare('UPDATE workers SET last_heartbeat_at = ? WHERE id = ?').bind(now, auth.worker.id).run();
  return json({ ok: true, job: null });
}

async function handleWorkerHeartbeat(request, env) {
  const auth = await resolveAuth(request, env);
  if (!auth || auth.type !== 'worker') return json({ ok: false, error: 'worker_auth_required' }, 401);
  const { data, error: bodyErr } = await readJsonBody(request, 8 * 1024);
  if (bodyErr) return bodyErr;
  const now = nowIso();
  const jobId = cleanId(data.jobId || data.job_id || '');
  if (jobId) {
    const leaseUntil = addDays(now, cleanInt(data.leaseSeconds, 30, 3600) / 86400 || 600 / 86400);
    await env.DB.prepare("UPDATE jobs SET lease_until = ? WHERE id = ? AND worker_id = ? AND status = 'running'").bind(leaseUntil, jobId, auth.worker.id).run();
  }
  await env.DB.prepare('UPDATE workers SET last_heartbeat_at = ? WHERE id = ?').bind(now, auth.worker.id).run();
  return json({ ok: true, lastHeartbeatAt: now });
}

async function handleWorkerComplete(request, env) {
  const auth = await resolveAuth(request, env);
  if (!auth || auth.type !== 'worker') return json({ ok: false, error: 'worker_auth_required' }, 401);
  const { data, error: bodyErr } = await readJsonBody(request, 512 * 1024);
  if (bodyErr) return bodyErr;
  const jobId = cleanId(data.jobId || data.job_id || '');
  if (!jobId) return json({ ok: false, error: 'job_id_required' }, 400);
  const row = await env.DB.prepare('SELECT * FROM jobs WHERE id = ? AND worker_id = ? LIMIT 1').bind(jobId, auth.worker.id).first();
  if (!row) return json({ ok: false, error: 'job_not_found' }, 404);
  const status = JOB_STATUSES.has(data.status) && data.status !== 'queued' ? data.status : 'done';
  const now = nowIso();
  await env.DB.prepare('UPDATE jobs SET status = ?, result_json = ?, error = ?, finished_at = ?, lease_until = NULL WHERE id = ?')
    .bind(status, data.result != null ? jsonText(data.result, 12000) : row.result_json, cleanText(data.error, 2000) || null, now, jobId).run();
  const updated = await env.DB.prepare('SELECT * FROM jobs WHERE id = ?').bind(jobId).first();
  return json({ ok: true, job: publicJob(updated) });
}

async function handleWorkerList(request, env) {
  const { auth, error } = await requireUserAuth(request, env);
  if (error) return error;
  const rows = await env.DB.prepare('SELECT id, name, kind, status, capabilities_json, created_at, last_heartbeat_at FROM workers WHERE user_id = ? ORDER BY created_at DESC').bind(auth.user.id).all();
  return json({ ok: true, workers: rows.results || [] });
}

// ---------- admin ----------

async function handleAdminOverview(request, env) {
  if (!statsAdminAuthorized(request, env)) return json({ ok: false, error: 'unauthorized' }, 401);
  const tables = ['users', 'sessions', 'installations', 'projects', 'sites', 'scans', 'report_exports', 'feedback', 'events', 'benchmarks_daily', 'jobs', 'workers', 'licenses', 'web_scans', 'site_scans', 'site_scan_pages', 'monitors', 'monitor_runs', 'team_members', 'billing_events'];
  const counts = {};
  await Promise.all(tables.map(async (t) => {
    const r = await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${t}`).first();
    counts[t] = r?.n || 0;
  }));
  const today = nowIso().slice(0, 10);
  const [todayScans, storage, recentUsers, recentScans] = await Promise.all([
    env.DB.prepare('SELECT COUNT(*) AS n FROM scans WHERE created_at LIKE ?').bind(`${today}%`).first(),
    env.DB.prepare("SELECT (SELECT COALESCE(SUM(LENGTH(severity_json)+LENGTH(top_rules_json)+COALESCE(LENGTH(error_category),0)),0) FROM scans) AS scan_summary_bytes, (SELECT COALESCE(SUM(size_bytes),0) FROM report_exports) AS report_export_bytes, (SELECT COALESCE(SUM(LENGTH(payload_json)),0) FROM events) AS event_bytes, (SELECT COALESCE(SUM(LENGTH(note)+LENGTH(meta_json)),0) FROM feedback) AS feedback_bytes").first(),
    env.DB.prepare('SELECT id, email, name, plan, created_at, last_login_at FROM users ORDER BY created_at DESC LIMIT 20').all(),
    env.DB.prepare('SELECT id, user_id, installation_id, kind, url, host, status, score, grade, pages_count, issues_count, created_at FROM scans ORDER BY created_at DESC LIMIT 20').all(),
  ]);
  return json({
    ok: true, service: SERVICE, schema: SCHEMA_VERSION, generatedAt: nowIso(),
    dataPolicy: { behaviorEvents: 'default_on', scanSummaries: 'default_on', reportContent: 'not_stored' },
    counts, todayScans: todayScans?.n || 0,
    storage: storage || { scan_summary_bytes: 0, report_export_bytes: 0, event_bytes: 0, feedback_bytes: 0 },
    recentUsers: recentUsers.results || [], recentScans: recentScans.results || [],
  });
}

async function handleAdminUsers(request, env) {
  if (!statsAdminAuthorized(request, env)) return json({ ok: false, error: 'unauthorized' }, 401);
  const rows = await env.DB.prepare(
    `SELECT u.id, u.email, u.name, u.plan, u.status, u.created_at, u.last_login_at,
       (SELECT COUNT(*) FROM scans s WHERE s.user_id = u.id) AS scans,
       (SELECT COUNT(*) FROM installations i WHERE i.user_id = u.id) AS installations
     FROM users u ORDER BY u.created_at DESC LIMIT 200`
  ).all();
  return json({ ok: true, users: rows.results || [] });
}

async function handleAdminUserPlan(request, env, userId) {
  if (!statsAdminAuthorized(request, env)) return json({ ok: false, error: 'unauthorized' }, 401);
  const { data, error: bodyErr } = await readJsonBody(request, 8 * 1024);
  if (bodyErr) return bodyErr;
  const plan = typeof data.plan === 'string' ? data.plan.toLowerCase() : '';
  if (!LICENSE_PLANS[plan]) return json({ ok: false, error: 'invalid_plan' }, 400);
  const now = nowIso();
  const res = await env.DB.prepare('UPDATE users SET plan = ?, updated_at = ? WHERE id = ?').bind(plan, now, userId).run();
  if (!res.meta || !res.meta.changes) return json({ ok: false, error: 'user_not_found' }, 404);
  const row = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first();
  return json({ ok: true, user: publicUser(row) });
}

async function handleAdminScans(request, env, url) {
  if (!statsAdminAuthorized(request, env)) return json({ ok: false, error: 'unauthorized' }, 401);
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 100, 1), 500);
  const rows = await env.DB.prepare(
    `SELECT id, user_id, installation_id, project_id, site_id, kind, trigger_source, url, host, status,
            score, grade, verdict, page_type, issues_count, passed_count, unmeasured_count, duration_ms,
            created_at, expires_at, country, user_agent
     FROM scans ORDER BY created_at DESC LIMIT ?`
  ).bind(limit).all();
  return json({ ok: true, scans: rows.results || [] });
}

async function handleAdminScanItem(request, env, scanId) {
  if (!statsAdminAuthorized(request, env)) return json({ ok: false, error: 'unauthorized' }, 401);
  return handleGetScan(request, env, scanId, { type: 'admin' });
}

// ---------- retention cleanup ----------

async function cleanupExpired(env) {
  if (!env.DB) return;
  const now = nowIso();
  await runChunks(env, [
    env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now),
    env.DB.prepare('DELETE FROM scans WHERE expires_at IS NOT NULL AND expires_at < ?').bind(now),
    env.DB.prepare('DELETE FROM report_exports WHERE expires_at IS NOT NULL AND expires_at < ?').bind(now),
    env.DB.prepare('DELETE FROM feedback WHERE expires_at IS NOT NULL AND expires_at < ?').bind(now),
    env.DB.prepare('DELETE FROM events WHERE expires_at IS NOT NULL AND expires_at < ?').bind(now),
  ], 20);
}

// ---------- API keys (P1 WP9) ----------
function publicApiKey(row) {
  if (!row) return null;
  let scopes = [];
  try { scopes = JSON.parse(row.scopes || '[]'); } catch (e) { scopes = []; }
  return {
    id: row.id, name: row.name || '', keyPrefix: row.key_prefix || '', scopes: Array.isArray(scopes) ? scopes : [],
    revoked: !!row.revoked, lastUsedAt: row.last_used_at || null, createdAt: row.created_at,
  };
}
async function handleApiKeys(request, env, method) {
  const { auth, error } = await requireUserAuth(request, env);
  if (error) return error;
  if (auth.apiKey) return json({ ok: false, error: 'session_auth_required' }, 403);
  if (method === 'GET') {
    const rows = await env.DB.prepare('SELECT * FROM api_keys WHERE user_id = ? ORDER BY created_at DESC LIMIT 100').bind(auth.user.id).all();
    return json({ ok: true, keys: (rows.results || []).map(publicApiKey) });
  }
  if (method === 'POST') {
    const { data, error: bodyErr } = await readJsonBody(request, 8192);
    if (bodyErr) return bodyErr;
    const active = await env.DB.prepare('SELECT COUNT(*) AS n FROM api_keys WHERE user_id = ? AND revoked = 0').bind(auth.user.id).first();
    if ((active && active.n || 0) >= 10) return json({ ok: false, error: 'api_key_limit', limit: 10 }, 403);
    let scopes = Array.isArray(data.scopes) && data.scopes.length ? data.scopes.map((x) => String(x).trim()).filter(Boolean) : ['read', 'scan', 'site', 'monitor'];
    scopes = [...new Set(scopes)];
    if (!scopes.length || scopes.some((x) => !API_KEY_SCOPES.has(x))) return json({ ok: false, error: 'invalid_scopes', allowed: [...API_KEY_SCOPES] }, 400);
    const key = `ig_${randomHex(24)}`;
    const hash = await sha256Hex(key);
    const now = nowIso();
    const id = `key_${crypto.randomUUID()}`;
    const name = cleanText(data.name || 'API key', 80) || 'API key';
    await env.DB.prepare(
      'INSERT INTO api_keys(id, user_id, name, key_prefix, key_hash, scopes, revoked, created_at, updated_at) VALUES(?,?,?,?,?,?,?,?,?)'
    ).bind(id, auth.user.id, name, key.slice(0, 10), hash, JSON.stringify(scopes), 0, now, now).run();
    const row = await env.DB.prepare('SELECT * FROM api_keys WHERE id = ?').bind(id).first();
    return json({ ok: true, key, apiKey: publicApiKey(row), notice: 'Store this key now; it will not be shown again.' }, 201);
  }
  return json({ ok: false, error: 'method_not_allowed' }, 405);
}
async function handleApiKeyItem(request, env, id, method) {
  const { auth, error } = await requireUserAuth(request, env);
  if (error) return error;
  if (auth.apiKey) return json({ ok: false, error: 'session_auth_required' }, 403);
  const row = await env.DB.prepare('SELECT * FROM api_keys WHERE id = ? AND user_id = ? LIMIT 1').bind(id, auth.user.id).first();
  if (!row) return json({ ok: false, error: 'api_key_not_found' }, 404);
  if (method === 'GET') return json({ ok: true, apiKey: publicApiKey(row) });
  if (method === 'DELETE' || method === 'POST') {
    await env.DB.prepare('UPDATE api_keys SET revoked = 1, updated_at = ? WHERE id = ?').bind(nowIso(), id).run();
    const updated = await env.DB.prepare('SELECT * FROM api_keys WHERE id = ?').bind(id).first();
    return json({ ok: true, revoked: true, apiKey: publicApiKey(updated) });
  }
  return json({ ok: false, error: 'method_not_allowed' }, 405);
}
function openApiDocument() {
  const ok = { description: 'OK', content: { 'application/json': { schema: { type: 'object' } } } };
  const idParam = (name) => ({ name, in: 'path', required: true, schema: { type: 'string' } });
  const bodyOf = (props, required = ['url']) => ({ required: true, content: { 'application/json': { schema: { type: 'object', required, properties: props } } } });
  return {
    openapi: '3.1.0',
    info: { title: 'IndexGuard API', version: '1.9.1', description: 'Authenticate with an API key: Authorization: Bearer ig_... (create via session auth at POST /v1/api-keys).' },
    servers: [{ url: 'https://indexguard.craftisle.com' }],
    components: { securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer' } } },
    security: [{ bearerAuth: [] }],
    paths: {
      '/v1/web/scan': { post: { summary: 'Run a single-page audit', requestBody: bodyOf({ url: { type: 'string' }, pageType: { type: 'string' } }), responses: { 200: ok, 401: { description: 'Unauthorized' }, 403: { description: 'Scope denied or rate limit' } } } },
      '/v1/web/scans': { get: { summary: 'List page audits', responses: { 200: ok } } },
      '/v1/web/scans/{id}': { get: { summary: 'Get page audit report', parameters: [idParam('id')], responses: { 200: ok } }, delete: { summary: 'Delete page audit', parameters: [idParam('id')], responses: { 200: ok } } },
      '/v1/web/site-scans/preflight': { post: { summary: 'Preflight site scan page count and quota', requestBody: bodyOf({ url: { type: 'string' } }), responses: { 200: ok } } },
      '/v1/web/site-scans': { post: { summary: 'Create a queued site scan (500 page cap)', requestBody: bodyOf({ url: { type: 'string' } }), responses: { 201: ok, 403: { description: 'Limit or free quota pause' } } }, get: { summary: 'List site scans', responses: { 200: ok } } },
      '/v1/web/site-scans/{id}': { get: { summary: 'Get site scan status and report', parameters: [idParam('id')], responses: { 200: ok } } },
      '/v1/web/monitors': { get: { summary: 'List monitors and recent runs', responses: { 200: ok } }, post: { summary: 'Create page or site monitor', responses: { 201: ok } } },
      '/v1/web/monitors/{id}/run': { post: { summary: 'Run monitor now', parameters: [idParam('id')], responses: { 200: ok } } },
      '/v1/web/monitors/{id}/runs': { get: { summary: 'List monitor runs with field-level diff', parameters: [idParam('id')], responses: { 200: ok } } },
      '/v1/web/alerts': { get: { summary: 'List alert history', responses: { 200: ok } } },
      '/v1/monitor-unsubscribe': { get: { summary: 'Unsubscribe monitor alerts via token', parameters: [{ name: 'token', in: 'query', required: true, schema: { type: 'string' } }], responses: { 200: ok } } },
      '/v1/api-keys': { get: { summary: 'List API keys (session only)', responses: { 200: ok } }, post: { summary: 'Create API key (session only)', responses: { 201: ok } } },
      '/v1/api-keys/{id}': { delete: { summary: 'Revoke API key (session only)', parameters: [idParam('id')], responses: { 200: ok } } },
    },
  };
}

// ---------- web workbench module ----------
const web = createWeb({
  json, readJsonBody, resolveAuth, requireUserAuth, authUserId, authInstallationId, getUserPlan, LICENSE_PLANS,
  publicPlan, publicUser, cleanText, cleanId, cleanInt, cleanVersion, nowIso, addDays, randomHex, sha256Hex,
  jsonText, safeJson, ensureSiteForUser, ensureDefaultProject, sanitizeUrlForStorage, hostFromUrl, originFromUrl,
  retentionDaysForPlan, normalizeTopRules, cleanString, PAGE_TYPES, GRADES, VERDICTS, userIdOwnsInstallation, sizeBucketForPages,
});

// ---------- router ----------

async function handleRequest(request, env, ctx) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const method = request.method.toUpperCase();

  if (method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders() });
  if (path === '/health' && method === 'GET') {
    return json({ ok: true, service: SERVICE, schema: SCHEMA_VERSION });
  }
  // Web workbench (static app shell + /v1/web + /v1/billing)
  const webWaitUntil = ctx && typeof ctx.waitUntil === 'function' ? (p) => ctx.waitUntil(p) : null;
  const webRes = await web.handle(request, env, url, path, method, webWaitUntil);
  if (webRes) return webRes;
  if (path === '/' && method === 'GET') {
    return json({ ok: true, service: SERVICE, schema: SCHEMA_VERSION, docs: '/v1/meta', health: '/health' });
  }
  if (!env.DB) return json({ ok: false, error: 'db_not_configured' }, 503);

  // Legacy endpoints
  if (path === '/event' && method === 'POST') return handleLegacyEvent(request, env);
  if (path === '/stats' && method === 'GET') return handleLegacyStats(request, env);
  if (path === '/license/plans' && method === 'GET') return handleLicensePlans();
  if (path === '/license/verify' && method === 'POST') return handleLicenseVerify(request, env);
  if (path === '/admin/license/issue' && method === 'POST') return handleAdminIssue(request, env);
  if (path === '/admin/license/revoke' && method === 'POST') return handleAdminRevoke(request, env);

  // v1 meta / installations
  if (path === '/v1/meta' && method === 'GET') return handleMeta(env);
  if (path === '/v1/installations/register' && method === 'POST') return handleInstallRegister(request, env);
  if (path === '/v1/installations/heartbeat' && method === 'POST') return handleInstallHeartbeat(request, env);

  // v1 auth
  if (path === '/v1/auth/register' && method === 'POST') return handleRegister(request, env);
  if (path === '/v1/auth/login' && method === 'POST') return handleLogin(request, env);
  if (path === '/v1/auth/me' && method === 'GET') return handleAuthMe(request, env);
  if (path === '/v1/auth/logout' && method === 'POST') return handleLogout(request, env);
  if (path === '/v1/auth/change-password' && method === 'POST') return handleChangePassword(request, env);
  if (path === '/v1/me' && method === 'GET') return handleAuthMe(request, env);
  if (path === '/v1/me' && method === 'PATCH') return handleUpdateMe(request, env);
  if (path === '/v1/me/overview' && method === 'GET') return handleMeOverview(request, env);
  if (path === '/v1/me/claim-installation' && method === 'POST') return handleClaimInstallation(request, env);
  // v1 api keys / openapi
  if (path === '/v1/api-keys' && (method === 'GET' || method === 'POST')) return handleApiKeys(request, env, method);
  let m = path.match(/^\/v1\/api-keys\/([^/]+)$/);
  if (m) return handleApiKeyItem(request, env, decodeURIComponent(m[1]), method);
  if (path === '/openapi.json' && method === 'GET') return json(openApiDocument());

  // v1 ingestion
  if (path === '/v1/ingest/scan' && method === 'POST') return handleIngestScan(request, env);
  if (path === '/v1/ingest/events' && method === 'POST') return handleIngestEvents(request, env);
  if (path === '/v1/feedback' && method === 'POST') return handleCreateFeedback(request, env);
  if (path === '/v1/feedback' && method === 'GET') return handleListFeedback(request, env, url);
  if (path === '/v1/benchmarks' && method === 'GET') return handleBenchmarks(request, env, url);

  // v1 scans
  if (path === '/v1/scans' && method === 'GET') return handleListScans(request, env, url);
  m = path.match(/^\/v1\/scans\/([^/]+)$/);
  if (m) {
    const id = decodeURIComponent(m[1]);
    if (method === 'GET') return handleGetScan(request, env, id);
    if (method === 'DELETE') return handleDeleteScan(request, env, id);
  }

  // v1 projects / sites
  if (path === '/v1/projects' && method === 'GET') return handleListProjects(request, env);
  if (path === '/v1/projects' && method === 'POST') return handleCreateProject(request, env);
  m = path.match(/^\/v1\/projects\/([^/]+)$/);
  if (m) return handleProjectItem(request, env, decodeURIComponent(m[1]), method);
  m = path.match(/^\/v1\/projects\/([^/]+)\/sites$/);
  if (m && method === 'POST') return handleCreateSite(request, env, decodeURIComponent(m[1]));
  m = path.match(/^\/v1\/projects\/([^/]+)\/sites$/);
  if (m && method === 'GET') {
    url.searchParams.set('projectId', decodeURIComponent(m[1]));
    return handleListSites(request, env, url);
  }
  if (path === '/v1/sites' && method === 'GET') return handleListSites(request, env, url);
  if (path === '/v1/sites' && method === 'POST') return handleCreateSite(request, env);
  m = path.match(/^\/v1\/sites\/([^/]+)$/);
  if (m) return handleSiteItem(request, env, decodeURIComponent(m[1]), method);

  // v1 reports
  if (path === '/v1/reports' && method === 'POST') return handleCreateReport(request, env);
  if (path === '/v1/reports' && method === 'GET') return handleListReports(request, env, url);
  m = path.match(/^\/v1\/reports\/([^/]+)$/);
  if (m) return handleReportItem(request, env, decodeURIComponent(m[1]), method, 'meta');
  m = path.match(/^\/v1\/reports\/([^/]+)\/download$/);
  if (m && method === 'GET') return handleReportItem(request, env, decodeURIComponent(m[1]), 'GET', 'download');

  // v1 jobs / workers
  if (path === '/v1/jobs' && method === 'POST') return handleCreateJob(request, env);
  if (path === '/v1/jobs' && method === 'GET') return handleListJobs(request, env, url);
  m = path.match(/^\/v1\/jobs\/([^/]+)$/);
  if (m) return handleJobItem(request, env, decodeURIComponent(m[1]), method);
  m = path.match(/^\/v1\/jobs\/([^/]+)\/cancel$/);
  if (m && method === 'POST') return handleJobItem(request, env, decodeURIComponent(m[1]), 'POST');
  if (path === '/v1/workers/register' && method === 'POST') return handleWorkerRegister(request, env);
  if (path === '/v1/workers' && method === 'GET') return handleWorkerList(request, env);
  if (path === '/v1/workers/claim' && method === 'POST') return handleWorkerClaim(request, env);
  if (path === '/v1/workers/heartbeat' && method === 'POST') return handleWorkerHeartbeat(request, env);
  if (path === '/v1/workers/complete' && method === 'POST') return handleWorkerComplete(request, env);

  // admin
  if (path === '/admin/overview' && method === 'GET') return handleAdminOverview(request, env);
  if (path === '/admin/users' && method === 'GET') return handleAdminUsers(request, env);
  m = path.match(/^\/admin\/users\/([^/]+)\/plan$/);
  if (m && method === 'POST') return handleAdminUserPlan(request, env, decodeURIComponent(m[1]));
  if (path === '/admin/scans' && method === 'GET') return handleAdminScans(request, env, url);
  if (path === '/admin/benchmarks/rebuild' && method === 'POST') return handleAdminRebuildBenchmarks(request, env);
  m = path.match(/^\/admin\/scans\/([^/]+)$/);
  if (m && method === 'GET') return handleAdminScanItem(request, env, decodeURIComponent(m[1]));

  return json({ ok: false, error: 'not_found', path }, 404);
}

export default {
  async fetch(request, env, ctx) {
    try {
      return await handleRequest(request, env, ctx);
    } catch (err) {
      console.error('indexguard_api_error', err && err.stack || err);
      return json({ ok: false, error: 'internal_error', message: String(err && err.message || err).slice(0, 300) }, 500);
    }
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil((async () => {
      await cleanupExpired(env);
      try { await web.onScheduled(env, ctx); } catch (e) { console.error('web scheduled failed', e); }
      const today = nowIso().slice(0, 10);
      const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
      await rebuildDailyBenchmarks(env, yesterday);
      await rebuildDailyBenchmarks(env, today);
    })());
  },
  async queue(batch, env, ctx) {
    try {
      await web.handleQueueBatch(batch, env);
    } catch (e) {
      console.error('queue_batch_failed', e && e.stack || e);
      for (const msg of (batch && batch.messages) || []) { try { msg.retry(); } catch (e2) {} }
    }
  },
};
