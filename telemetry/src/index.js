/**
 * IndexGuard telemetry Worker
 * Receives only explicitly opted-in, anonymous aggregate events.
 * Never stores URLs, page content, IPs, account IDs, or device identifiers.
 */

const ALLOWED_EVENTS = new Set(['scan', 'opt_in', 'export']);
const PAGE_TYPES = new Set(['website', 'landing', 'game', 'tool', 'unknown']);
const GRADES = new Set(['A', 'B', 'C', 'D', '']);
const VERDICTS = new Set(['ADMIT', 'REVIEW', 'REJECT', '']);
const DURATION_BUCKETS = new Set(['<1s', '1-3s', '3-10s', '>10s', 'unknown']);
const SCORE_BANDS = new Set(['0-49', '50-64', '65-79', '80-100', 'unknown']);
const OVERRIDE_BUCKETS = new Set(['0', '1-3', '4-10', '>10']);
const RULE_RE = /^R-[A-Z0-9-]{1,24}$/;
const VERSION_RE = /^[0-9A-Za-z._-]{1,24}$/;

function corsHeaders() {
  return {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'POST, GET, OPTIONS',
    'access-control-allow-headers': 'content-type, authorization',
    'cache-control': 'no-store',
  };
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...corsHeaders() },
  });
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

function normalize(body) {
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

async function handleEvent(request, env) {
  const text = await request.text();
  if (text.length > 4096) return json({ ok: false, error: 'payload_too_large' }, 413);
  let parsed;
  try { parsed = JSON.parse(text); } catch { return json({ ok: false, error: 'invalid_json' }, 400); }
  const ev = normalize(parsed);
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

  await env.DB.batch(stmts);
  return json({ ok: true });
}

async function handleStats(request, env) {
  const expected = env.STATS_TOKEN || '';
  const auth = request.headers.get('authorization') || '';
  if (!expected) return json({ ok: false, error: 'stats_not_configured' }, 503);
  if (auth !== `Bearer ${expected}`) return json({ ok: false, error: 'unauthorized' }, 401);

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
    generatedAt: new Date().toISOString(),
    totals: Object.fromEntries((totals.results || []).map((r) => [r.name, r.n])),
    daily: days.results || [],
    topRules: rules.results || [],
    breakdown: byMetric,
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders() });
    if (url.pathname === '/health' && request.method === 'GET') {
      return json({ ok: true, service: 'indexguard-telemetry' });
    }
    if (!env.DB) return json({ ok: false, error: 'db_not_configured' }, 503);
    if (url.pathname === '/event' && request.method === 'POST') return handleEvent(request, env);
    if (url.pathname === '/stats' && request.method === 'GET') return handleStats(request, env);
    return json({ ok: false, error: 'not_found' }, 404);
  },
};
