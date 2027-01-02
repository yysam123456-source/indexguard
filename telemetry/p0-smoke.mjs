// P0 free-tier acceptance smoke. Run with local worker (8799) + fixture server (8797/8798).
import crypto from 'node:crypto';
const BASE = process.env.BASE || 'http://127.0.0.1:8799';
const FIX = process.env.FIXTURE_BASE || 'http://lvh.me:8797';
let passed = 0; const failures = [];
function ok(cond, name, extra) { if (cond) { passed += 1; console.log('  ✓ ' + name); } else { failures.push(name + (extra ? ' :: ' + JSON.stringify(extra).slice(0, 500) : '')); console.log('  ✗ ' + name + (extra ? ' :: ' + JSON.stringify(extra).slice(0, 300) : '')); } }
async function req(method, path, body, token, headers = {}) {
  const h = { accept: 'application/json', ...headers };
  if (body !== undefined) h['content-type'] = 'application/json';
  if (token) h.authorization = 'Bearer ' + token;
  const res = await fetch(BASE + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'manual' });
  const text = await res.text(); let data; try { data = JSON.parse(text); } catch (e) { data = { raw: text }; }
  return { status: res.status, data, headers: res.headers };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function pollSite(token, id, timeoutMs = 90000) {
  const t0 = Date.now(); let last;
  while (Date.now() - t0 < timeoutMs) {
    const r = await req('GET', '/v1/web/site-scans/' + encodeURIComponent(id), undefined, token);
    last = r.data;
    if (r.data && r.data.siteScan && !['queued', 'discovering', 'running'].includes(r.data.siteScan.status)) return r.data;
    await sleep(700);
  }
  return last;
}
function hmac(key, text) { return crypto.createHmac('sha256', key).update(text).digest('hex'); }

const stamp = Date.now();
const email = 'p0_' + stamp + '@example.com';
const reg = await req('POST', '/v1/auth/register', { email, password: 'TestPass123!', name: 'P0 Tester' });
ok(reg.status === 201 && reg.data.token, 'register user', reg.data);
const token = reg.data.token;
ok(!!token, 'got user token');
if (!token) { console.log('FATAL: no token'); process.exit(1); }

console.log('\n[1] version / copy / meta');
const meta = await req('GET', '/v1/meta');
const metaStr = JSON.stringify(meta.data);
ok(meta.status === 200 && /rules_66/.test(metaStr) && !/rules_56|thresholds_43/.test(metaStr), 'meta has rules_66/thresholds_46, no old rule counts');
const home = await fetch(BASE + '/').then((r) => r.text());
ok(home.includes('500 pages') && !home.includes('50,000 pages') && !home.includes('最高 50,000'), 'landing copy uses P0 500-page limit');

console.log('\n[2] preflight + limit guard');
const preOk = await req('POST', '/v1/web/site-scans/preflight', { url: FIX + '/', maxPages: 500 }, token);
ok(preOk.status === 200 && preOk.data.allowed === true && preOk.data.limit === 500 && preOk.data.renderAvailable === false, 'preflight 500 allowed, render disabled', preOk.data);
const preBad = await req('POST', '/v1/web/site-scans/preflight', { url: FIX + '/', maxPages: 501 }, token);
ok(preBad.status === 200 && preBad.data.allowed === false && (preBad.data.warnings || []).some((w) => w.includes('500')), 'preflight 501 warns and disallows', preBad.data);
const over = await req('POST', '/v1/web/site-scans', { url: FIX + '/', maxPages: 501 }, token);
ok(over.status === 403 && over.data.error === 'plan_limit_pages' && over.data.limit === 500 && !/Upgrade to Pro/i.test(over.data.message || ''), 'create 501 rejected without upgrade upsell', over.data);

console.log('\n[3] queue-backed site scan, coverage, SPA label, top actions');
const created = await req('POST', '/v1/web/site-scans', { url: FIX + '/', maxPages: 500, mode: 'auto' }, token);
ok(created.status === 201 && created.data.siteScan && created.data.queueMode === 'queue', 'site scan created in queue mode', created.data);
const siteId = created.data.siteScan.id;
const done = await pollSite(token, siteId, 90000);
const scan = done && done.siteScan;
ok(!!scan && ['done', 'partial'].includes(scan.status), 'site scan completes after create request (queue)', scan && { status: scan.status, error: scan.error, queueState: scan.queueState });
if (scan) {
  const cov = scan.coverage || {};
  ok(cov.discovered === 7, 'coverage discovered = 7 unique sitemap URLs', cov);
  ok(cov.eligible === 5 && cov.scanned === 5, 'coverage eligible/scanned = 5', cov);
  ok(cov.skipped === 2 && cov.skippedByReason && cov.skippedByReason.robots === 1 && cov.skippedByReason.nonHtml === 1, 'skipped accounts: 1 robots + 1 non-html', cov.skippedByReason);
  ok(cov.scanned + cov.skipped + (cov.notQueued || 0) === cov.discovered, 'coverage reconciliation: scanned + skipped + notQueued == discovered', cov);
  ok((cov.unrendered || 0) >= 1 && scan.renderMode === 'unrendered', 'SPA page labeled unrendered; renderMode=unrendered', { renderMode: scan.renderMode, unrendered: cov.unrendered });
  ok(Array.isArray(scan.topActions) && scan.topActions.length >= 1 && scan.topActions[0].ruleId && scan.topActions[0].fix, 'topActions populated with rule/fix', scan.topActions && scan.topActions[0]);
  ok(Array.isArray(scan.templateGroups) && scan.templateGroups.length >= 1, 'templateGroups populated', scan.templateGroups);
  ok(scan.eligibleCount === 5 && scan.unrenderedCount >= 1 && scan.queueState === 'done', 'public scan exposes eligible/unrendered/queue fields');
  const summary = scan.summary || {};
  ok((summary.limitations || []).some((x) => x.includes('unrendered')), 'summary limitations mention unrendered');
}

console.log('\n[4] SPA single scans + signed runtime callback');
const spaCases = ['/spa-shell', '/spa-hydration-fail', '/spa-csr'];
const spaScans = [];
for (const p of spaCases) {
  const r = await req('POST', '/v1/web/scan', { url: FIX + p }, token);
  const mode = r.data.render && r.data.render.mode;
  const likely = r.data.render && r.data.render.spa && r.data.render.spa.likely;
  ok(r.status === 201 && mode === 'unrendered' && likely === true && Number(r.data.render.spa.confidence) >= 0.55, p + ' detected as unrendered SPA', { mode, spa: r.data.render && r.data.render.spa });
  ok(!!r.data.runtimeKey, p + ' returns runtimeKey');
  spaScans.push(r.data);
}
const rt = spaScans[0]; const runtime = { runtime: { webgpuAvailable: false, webgl2Available: true, canvasCount: 1, firstFrameMs: 120, consoleErrors: 0, longTasks: 0 } };
const sig = hmac(rt.runtimeKey, rt.scanId + '::' + JSON.stringify(runtime));
const rtGood = await req('POST', '/v1/web/scans/' + rt.scanId + '/runtime', { runtime, signature: sig }, undefined, { 'x-ig-runtime-key': rt.runtimeKey });
ok(rtGood.status === 200 && rtGood.data.ok && rtGood.data.renderMode === 'rendered' && rtGood.data.runtimeMerged > 0, 'signed runtime callback merges and marks rendered', rtGood.data);
const rtBadSig = await req('POST', '/v1/web/scans/' + rt.scanId + '/runtime', { runtime, signature: 'deadbeef' }, undefined, { 'x-ig-runtime-key': rt.runtimeKey });
ok(rtBadSig.status === 403 && rtBadSig.data.error === 'invalid_runtime_signature', 'bad signature rejected 403', rtBadSig.data);
const rtBadKey = await req('POST', '/v1/web/scans/' + rt.scanId + '/runtime', { runtime, signature: sig }, undefined, { 'x-ig-runtime-key': 'igr_wrong' });
ok(rtBadKey.status === 403 && rtBadKey.data.error === 'invalid_runtime_key', 'wrong key rejected 403', rtBadKey.data);
const rtNone = await req('POST', '/v1/web/scans/' + rt.scanId + '/runtime', { runtime, signature: sig });
ok(rtNone.status === 403, 'missing key rejected 403', rtNone.data);

console.log('\n[5] GSC OAuth (mock Google), 50-page sample, quota degradation, disconnect');
const st0 = await req('GET', '/v1/integrations/gsc/status', undefined, token);
ok(st0.status === 200 && st0.data.configured === true && st0.data.connected === false && st0.data.quota.perSitePerDay === 2000 && st0.data.quota.perScan === 50, 'GSC status unconnected + quota metadata', st0.data);
const conn = await req('GET', '/v1/integrations/gsc/connect', undefined, token);
ok(conn.status === 200 && typeof conn.data.url === 'string' && conn.data.url.includes('state='), 'GSC connect returns URL', conn.data);
const state = new URL(conn.data.url).searchParams.get('state');
const cb = await req('GET', '/v1/integrations/gsc/callback?code=test-code&state=' + encodeURIComponent(state));
ok(cb.status === 302 && (cb.headers.get('location') || '').includes('gsc=connected'), 'GSC callback redirects connected', { status: cb.status, loc: cb.headers.get('location') });
const st1 = await req('GET', '/v1/integrations/gsc/status', undefined, token);
ok(st1.data.connected === true && Array.isArray(st1.data.sites) && st1.data.sites.some((s) => s.siteUrl === FIX + '/'), 'GSC status connected with site list', st1.data);
const sync = await req('POST', '/v1/integrations/gsc/sync', { siteScanId: siteId, siteUrl: FIX + '/' }, token);
ok(sync.status === 200 && sync.data.ok && sync.data.checked === 5 && sync.data.indexed >= 4 && sync.data.notIndexed === 1 && sync.data.results.length === 5, 'GSC sync samples 5 pages: 4 indexed + 1 not indexed', sync.data && { checked: sync.data.checked, indexed: sync.data.indexed, notIndexed: sync.data.notIndexed, results: sync.data.results && sync.data.results.length });
const sync2 = await req('POST', '/v1/integrations/gsc/sync', { siteScanId: siteId, siteUrl: FIX + '/' }, token);
ok(sync2.status === 200 && sync2.data.cached === 5 && sync2.data.checked === 0, 'GSC second sync uses cache (no extra API calls)', { cached: sync2.data.cached, checked: sync2.data.checked });
const q = await req('POST', '/v1/integrations/gsc/sync', { siteUrl: FIX + '/', urls: [FIX + '/quota-trigger'] }, token);
ok(q.status === 200 && q.data.quotaExhausted === true && q.data.notChecked === 1, 'GSC 429 quota degrades to quotaExhausted + notChecked', q.data);
const siteGsc = await req('GET', '/v1/web/site-scans/' + siteId, undefined, token);
ok(siteGsc.status === 200 && siteGsc.data.siteScan.gsc && siteGsc.data.siteScan.gsc.connected === true && siteGsc.data.siteScan.gsc.checked === 5 && siteGsc.data.siteScan.gsc.indexed >= 4, 'site scan GET attaches GSC verified counts', siteGsc.data.siteScan.gsc);
const singleGsc = await req('GET', '/v1/web/scans/' + rt.scanId + '?key=' + encodeURIComponent(spaScans[0].accessToken));
ok(singleGsc.status === 200 && singleGsc.data.scan.gsc && singleGsc.data.scan.gsc.connected === true, 'single scan GET attaches GSC status field', singleGsc.data.scan.gsc);
const callsMid = await (await fetch('http://127.0.0.1:8798/__calls')).json();
const sync3 = await req('POST', '/v1/integrations/gsc/sync', { siteScanId: siteId, siteUrl: FIX + '/' }, token);
const callsAfter = await (await fetch('http://127.0.0.1:8798/__calls')).json();
ok(callsAfter.inspect.length === callsMid.inspect.length, 'cached sync made zero new URL Inspection calls', { before: callsMid.inspect.length, after: callsAfter.inspect.length });
const dis = await req('DELETE', '/v1/integrations/gsc/disconnect', undefined, token);
ok(dis.status === 200 && dis.data.connected === false && dis.data.tokenDeleted === true, 'GSC disconnect deletes token');
const st2 = await req('GET', '/v1/integrations/gsc/status', undefined, token);
ok(st2.data.connected === false, 'GSC status disconnected after token delete', st2.data);

console.log('\n[6] site monitor alert webhook');
await fetch(FIX + '/__reset').catch(() => {});
const mon = await req('POST', '/v1/web/monitors', { name: 'fixture site monitor', url: FIX + '/', kind: 'site', frequency: 'daily', webhookUrl: FIX + '/webhook', runNow: true, config: { maxPages: 500, mode: 'auto' } }, token);
ok(mon.status === 201 && mon.data.monitor && mon.data.initialRun && mon.data.initialRun.status === 'queued' && mon.data.initialRun.siteScanId, 'site monitor creates queued site scan', mon.data.initialRun);
const mId = mon.data.initialRun && mon.data.initialRun.siteScanId;
if (mId) {
  const mres = await pollSite(token, mId, 90000);
  ok(mres && mres.siteScan && ['done', 'partial'].includes(mres.siteScan.status), 'monitor site scan completes', mres && mres.siteScan && { status: mres.siteScan.status, error: mres.siteScan.error });
  await sleep(500);
  const hooks = await (await fetch(FIX + '/__webhook')).json();
  ok(Array.isArray(hooks) && hooks.some((h) => h.event === 'monitor.alert' && h.kind === 'site' && h.siteScanId === mId), 'site monitor sends webhook alert', hooks);
}

console.log('\n[7] event names recorded');
const ev = await req('POST', '/v1/ingest/events', { events: [{ event: 'site.scan.queued' }] }, token);
ok(ev.status === 200 || ev.status === 201, 'ingest events endpoint accepts new event names', ev.data);

console.log('\n================ P0 SMOKE RESULT ================');
console.log(JSON.stringify({ passed, failed: failures.length, failures }, null, 2));
if (failures.length) process.exit(1);
