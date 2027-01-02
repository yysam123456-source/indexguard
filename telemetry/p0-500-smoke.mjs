// P0 large-site acceptance: Free 500-page scan, second-site cap, cancel/resume without duplicates.
const BASE = process.env.BASE || 'http://127.0.0.1:8799';
const LARGE = process.env.LARGE_BASE || 'http://large.lvh.me:8796';
const SMALL = process.env.FIXTURE_BASE || 'http://small.lvh.me:8797';
let passed = 0; const failures = [];
function ok(cond, name, extra) { if (cond) { passed++; console.log('  ✓ ' + name); } else { failures.push(name + (extra ? ' :: ' + JSON.stringify(extra).slice(0, 400) : '')); console.log('  ✗ ' + name + (extra ? ' :: ' + JSON.stringify(extra).slice(0, 300) : '')); } }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function req(method, path, body, token) {
  const h = { accept: 'application/json' }; if (body !== undefined) h['content-type'] = 'application/json'; if (token) h.authorization = 'Bearer ' + token;
  const res = await fetch(BASE + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text(); let data; try { data = JSON.parse(text); } catch (e) { data = { raw: text }; }
  return { status: res.status, data };
}
async function register(tag) { const r = await req('POST', '/v1/auth/register', { email: `p0_${tag}_${Date.now()}@example.com`, password: 'TestPass123!', name: 'P0 ' + tag }); if (!r.data.token) throw new Error('register failed ' + JSON.stringify(r.data)); return r.data.token; }
async function poll(token, id, { timeoutMs = 600000, stopIf = null, interval = 1000 } = {}) {
  const t0 = Date.now(); let last;
  while (Date.now() - t0 < timeoutMs) {
    const r = await req('GET', '/v1/web/site-scans/' + encodeURIComponent(id), undefined, token);
    last = r.data;
    if (stopIf && stopIf(last)) return last;
    const st = last && last.siteScan && last.siteScan.status;
    if (!stopIf && ['done', 'partial', 'failed', 'cancelled'].includes(st)) return last;
    await sleep(interval);
  }
  return last;
}
async function allPages(token, id) {
  const out = []; let offset = 0;
  for (;;) { const r = await req('GET', `/v1/web/site-scans/${encodeURIComponent(id)}/pages?limit=500&offset=${offset}`, undefined, token); const batch = (r.data && r.data.pages) || []; out.push(...batch); if (batch.length < 500 || out.length >= 600) break; offset += 500; }
  return out;
}

const token = await register('large');

console.log('\n[1] preflight + 501 guard on large fixture');
const pre = await req('POST', '/v1/web/site-scans/preflight', { url: LARGE + '/', maxPages: 500 }, token);
ok(pre.status === 200 && pre.data.allowed === true && pre.data.limit === 500 && pre.data.sitemapCountEstimate === 500 && pre.data.renderAvailable === false, 'preflight sees 500 URLs, allowed, render off', pre.data);
const preBad = await req('POST', '/v1/web/site-scans/preflight', { url: LARGE + '/', maxPages: 501 }, token);
ok(preBad.status === 200 && preBad.data.allowed === false && (preBad.data.warnings || []).length >= 1, 'preflight 501 blocked with warning', preBad.data);
const bad = await req('POST', '/v1/web/site-scans', { url: LARGE + '/', maxPages: 501 }, token);
ok(bad.status === 403 && bad.data.error === 'plan_limit_pages', 'create 501 rejected 403 plan_limit_pages', bad.data);

console.log('\n[2] Free 500-page full scan (queue, no browser polling /step)');
const t0 = Date.now();
const created = await req('POST', '/v1/web/site-scans', { url: LARGE + '/', maxPages: 500, mode: 'auto' }, token);
ok(created.status === 201 && created.data.queueMode === 'queue' && created.data.siteScan && created.data.siteScan.estimatedMinutes >= 1, '500-page scan queued', created.data && created.data.siteScan && { id: created.data.siteScan.id, queueMode: created.data.queueMode, est: created.data.siteScan.estimatedMinutes });
const id = created.data.siteScan.id;
const done = await poll(token, id, { timeoutMs: 600000 });
const scan = done && done.siteScan; const wallMs = Date.now() - t0;
ok(scan && scan.status === 'done', '500-page scan reaches done', scan && { status: scan.status, error: scan.error, queueState: scan.queueState, pagesDone: scan.pagesDone });
if (scan) {
  const cov = scan.coverage || {};
  ok(cov.discovered === 500 && cov.eligible === 500 && cov.scanned === 500 && (cov.failed || 0) === 0, 'coverage: discovered=eligible=scanned=500, failed=0', cov);
  ok(scan.pagesDone === 500 && scan.pagesFailed === 0, 'pagesDone=500 pagesFailed=0', { done: scan.pagesDone, failed: scan.pagesFailed });
  ok(scan.durationMs < 15 * 60 * 1000, 'durationMs < 15 minutes', { durationMs: scan.durationMs, wallMs });
  const groups = scan.templateGroups || [];
  const gsum = groups.reduce((n, g) => n + (Number(g.pages) || 0), 0);
  ok(groups.length > 0 && gsum === 500, 'templateGroups pages sum == scanned (500)', { groups: groups.length, gsum });
  const top = scan.topActions || [];
  ok(top.length >= 1 && top.every((a) => a.ruleId && a.title && a.fix && a.verify && a.expectedBenefit && a.affectedPages >= 1), 'topActions have fix, verify, expectedBenefit, affectedPages', top[0]);
  const topSum = top.reduce((n, a) => n + (a.affectedPages || 0), 0);
  ok(topSum >= (top[0] && top[0].affectedPages) || topSum > 0, 'topActions affectedPages present', { topSum });
  const pages = await allPages(token, id);
  const uniq = new Set(pages.map((p) => p.url));
  ok(pages.length === 500 && uniq.size === 500, 'page rows: 500 rows, 500 unique URLs, no duplicates', { rows: pages.length, unique: uniq.size });
  ok(!JSON.stringify(scan).includes('"rendered":true'), 'no false "rendered" claim');
  const track = await req('POST', `/v1/web/site-scans/${id}/track`, { event: 'top3_clicked', ruleId: top[0] && top[0].ruleId }, token);
  ok(track.status === 200 && track.data.recorded === 'site.report.top3_clicked', 'top3 click event recorded', track.data);
  const track2 = await req('POST', `/v1/web/site-scans/${id}/track`, { event: 'export_clicked', format: 'print' }, token);
  ok(track2.status === 200 && track2.data.recorded === 'site.export.clicked', 'export click event recorded', track2.data);
}

console.log('\n[3] Free site cap: second host rejected, same host allowed');
const token2 = await register('cap');
const s1 = await req('POST', '/v1/web/site-scans', { url: SMALL + '/', maxPages: 5, mode: 'auto' }, token2);
ok(s1.status === 201, 'first site scan created', s1.data);
await poll(token2, s1.data.siteScan.id, { timeoutMs: 60000 });
const s2 = await req('POST', '/v1/web/site-scans', { url: LARGE + '/', maxPages: 5, mode: 'auto' }, token2);
ok(s2.status === 403 && s2.data.error === 'site_limit' && s2.data.limit === 1 && /1/.test(s2.data.message || ''), 'second distinct site rejected 403 site_limit', s2.data);
const s3 = await req('POST', '/v1/web/site-scans', { url: SMALL + '/a', maxPages: 5, mode: 'auto' }, token2);
ok(s3.status === 201, 'same host allowed under site cap', s3.data);
if (s3.data && s3.data.siteScan) await poll(token2, s3.data.siteScan.id, { timeoutMs: 60000 });

console.log('\n[4] cancel stops progress, resume completes without duplicates');
const token3 = await register('cancel');
const c = await req('POST', '/v1/web/site-scans', { url: LARGE + '/', maxPages: 500, mode: 'auto' }, token3);
ok(c.status === 201, 'cancel-test scan created', c.data);
const cid = c.data.siteScan.id;
const mid = await poll(token3, cid, { timeoutMs: 120000, stopIf: (d) => d && d.siteScan && d.siteScan.pagesDone >= 12 && ['running', 'queued', 'discovering'].includes(d.siteScan.status), interval: 400 });
ok(mid && mid.siteScan && mid.siteScan.pagesDone >= 12 && ['running', 'queued', 'discovering'].includes(mid.siteScan.status), 'scan progressed to >=12 pages before cancel', mid && mid.siteScan && { status: mid.siteScan.status, done: mid.siteScan.pagesDone });
const cancelRes = await req('POST', `/v1/web/site-scans/${cid}/cancel`, undefined, token3);
ok(cancelRes.status === 200 && cancelRes.data.siteScan && cancelRes.data.siteScan.status === 'cancelled', 'cancel endpoint sets cancelled', cancelRes.data && cancelRes.data.siteScan && cancelRes.data.siteScan.status);
await sleep(3000);
const afterCancelA = await req('GET', '/v1/web/site-scans/' + cid, undefined, token3);
const doneA = afterCancelA.data.siteScan.pagesDone;
await sleep(6000);
const afterCancelB = await req('GET', '/v1/web/site-scans/' + cid, undefined, token3);
const doneB = afterCancelB.data.siteScan.pagesDone;
ok(afterCancelB.data.siteScan.status === 'cancelled' && doneB === doneA && doneA < 500, 'no new pages after cancel settles (6s stable)', { status: afterCancelB.data.siteScan.status, doneA, doneB });
const resumeRes = await req('POST', `/v1/web/site-scans/${cid}/resume`, undefined, token3);
ok(resumeRes.status === 200 && resumeRes.data.ok && ['running', 'queued'].includes(resumeRes.data.siteScan.status), 'resume endpoint restarts cancelled scan', resumeRes.data && resumeRes.data.siteScan && resumeRes.data.siteScan.status);
const rdone = await poll(token3, cid, { timeoutMs: 600000 });
ok(rdone && rdone.siteScan && rdone.siteScan.status === 'done' && rdone.siteScan.pagesDone === 500, 'resumed scan reaches done with 500 pages', rdone && rdone.siteScan && { status: rdone.siteScan.status, done: rdone.siteScan.pagesDone, failed: rdone.siteScan.pagesFailed });
const rpages = await allPages(token3, cid);
ok(rpages.length === 500 && new Set(rpages.map((p) => p.url)).size === 500, 'resume did not duplicate completed pages', { rows: rpages.length, unique: new Set(rpages.map((p) => p.url)).size });

console.log('\n================ P0 500-PAGE SMOKE ================');
console.log(JSON.stringify({ passed, failed: failures.length, failures, timings: { largeScanWallMs: wallMs, durationMs: scan && scan.durationMs } }, null, 2));
if (failures.length) process.exit(1);
