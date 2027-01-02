// P1 WP8 site-monitor diff + new P0 alert acceptance (local worker + fixture).
const BASE = process.env.BASE || 'http://127.0.0.1:8799';
const FIX = 'http://lvh.me:8797';
let passed = 0; const failures = [];
function ok(cond, name, extra) { if (cond) { passed += 1; console.log('  ✓ ' + name); } else { failures.push(name); console.log('  ✗ ' + name + (extra ? ' :: ' + JSON.stringify(extra).slice(0, 500) : '')); } }
async function req(method, path, body, token) {
  const res = await fetch(BASE + path, { method, headers: { accept: 'application/json', ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text(); let data; try { data = JSON.parse(text); } catch (e) { data = { raw: text }; }
  return { status: res.status, data };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const reg = await req('POST', '/v1/auth/register', { email: 'p1site_' + Date.now() + '@example.com', password: 'TestPass123!' });
const token = reg.data.token;
await fetch(FIX + '/__reset');
const created = await req('POST', '/v1/web/monitors', { name: 'Site Diff', url: FIX + '/', kind: 'site', frequency: '6h', webhookUrl: FIX + '/webhook', runNow: true }, token);
ok(created.status === 201 && created.data.monitor && created.data.initialRun && created.data.initialRun.siteScanId, 'create site monitor queues first site scan', created.data.initialRun);
const monId = created.data.monitor.id;
async function waitRun(siteScanId, timeoutMs = 60000) {
  const t0 = Date.now(); let last = null;
  while (Date.now() - t0 < timeoutMs) {
    const r = await req('GET', `/v1/web/monitors/${monId}/runs`, undefined, token);
    const run = (r.data.runs || []).find((x) => x.siteScanId === siteScanId);
    if (run && run.snapshot) return run;
    last = run;
    // local wrangler queue should consume; if still queued after 3s, drive /step manually
    if (Date.now() - t0 > 3000) {
      try { await req('POST', `/v1/web/site-scans/${encodeURIComponent(siteScanId)}/step`, {}, token); } catch (e) {}
    }
    await sleep(800);
  }
  return last;
}
const run1 = await waitRun(created.data.initialRun.siteScanId);
ok(!!run1 && run1.snapshot && run1.snapshot.kind === 'site' && run1.snapshot.pages >= 5, 'site monitor run stores site snapshot', run1);
const firstP0 = (run1 && run1.snapshot && run1.snapshot.p0Rules) || [];
await fetch(FIX + '/__set-title?t=Broken&status=500');
const runNow = await req('POST', `/v1/web/monitors/${monId}/run`, {}, token);
ok(runNow.status === 200 && runNow.data.run && runNow.data.run.siteScanId, 'site monitor run-now queues second scan', runNow.data.run);
const run2 = await waitRun(runNow.data.run.siteScanId);
ok(!!run2 && run2.snapshot && run2.snapshot.kind === 'site', 'second site run has snapshot', run2);
ok(!!run2 && run2.diff && Array.isArray(run2.diff.addedP0) && run2.diff.addedP0.includes('R-NET-001'), 'site diff identifies newly added P0 R-NET-001', run2 && run2.diff);
ok(!!run2 && (run2.alertReason || []).includes('new_p0'), 'second site run records new_p0 alert reason', run2 && run2.alertReason);
const hooks = await fetch(FIX + '/__webhook').then((r) => r.json());
const hook = hooks.filter((h) => h.monitorId === monId && h.kind === 'site').slice(-1)[0];
ok(!!hook && (hook.alertReasons || []).includes('new_p0') && hook.diff && hook.diff.addedP0.includes('R-NET-001'), 'site webhook carries new_p0 + addedP0', hook);
console.log(`\nResult: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
