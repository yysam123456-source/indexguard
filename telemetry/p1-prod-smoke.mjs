// Production smoke for P1 WP8 (monitor 2.0) + WP9 (API key / OpenAPI): Chrome UA via curl to pass Cloudflare's edge challenge.
import { execFileSync } from 'node:child_process';
const BASE = process.env.PROD_BASE || 'https://indexguard.craftisle.com';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
let passed = 0; const failures = [];
function ok(cond, name, extra) { if (cond) { passed++; console.log('  ✓ ' + name); } else { failures.push(name + (extra ? ' :: ' + JSON.stringify(extra).slice(0, 400) : '')); console.log('  ✗ ' + name + (extra ? ' :: ' + JSON.stringify(extra).slice(0, 400) : '')); } }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function req(method, path, body, token) {
  const args = ['-sS', '-m', '40', '-A', UA, '-H', 'accept: application/json', '-H', 'accept-language: zh-CN,zh;q=0.9,en;q=0.8', '-X', method, '-w', '\n%{http_code}'];
  if (token) args.push('-H', 'authorization: Bearer ' + token);
  if (body !== undefined) args.push('-H', 'content-type: application/json', '--data', JSON.stringify(body));
  args.push(BASE + path);
  let out = '';
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try { out = execFileSync('curl', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); break; }
    catch (e) { if (attempt === 4) throw e; await sleep(1200); }
  }
  const idx = out.lastIndexOf('\n'); const status = Number(out.slice(idx + 1)); const text = out.slice(0, idx);
  let d; try { d = JSON.parse(text); } catch (e) { d = { raw: text.slice(0, 300) }; }
  return { status, data: d };
}
const health = await req('GET', '/health');
ok(health.status === 200 && health.data.ok === true, 'prod /health 200', health.data);
const oas = await req('GET', '/openapi.json');
ok(oas.status === 200 && oas.data.openapi && oas.data.paths && oas.data.paths['/v1/web/scan'] && oas.data.paths['/v1/api-keys'] && oas.data.paths['/v1/web/alerts'], 'prod /openapi.json served with P1 paths', oas.status);
const meta = await req('GET', '/v1/meta');
ok(meta.status === 200 && meta.data.openapi === '/openapi.json' && meta.data.auth && meta.data.auth.apiKey === 'Bearer ig_...' && meta.data.apiKeys && Array.isArray(meta.data.apiKeys.scopes), 'prod /v1/meta advertises P1 surfaces', { openapi: meta.data.openapi, apiKey: meta.data.auth && meta.data.auth.apiKey, apiKeys: meta.data.apiKeys });
const stamp = Date.now();
const reg = await req('POST', '/v1/auth/register', { email: `p1-prod-${stamp}@example.com`, password: 'TestPass123!', name: 'P1 Prod Check' });
ok(reg.status === 201 && reg.data.token, 'prod register smoke user', { status: reg.status, error: reg.data.error });
const token = reg.data.token;
const created = await req('POST', '/v1/api-keys', { name: 'smoke', scopes: ['read', 'scan', 'site', 'monitor'] }, token);
ok(created.status === 201 && typeof created.data.key === 'string' && created.data.key.startsWith('ig_'), 'API key created once with ig_ prefix', { status: created.status, error: created.data.error });
const key = created.data.key; const keyId = created.data.apiKey && created.data.apiKey.id;
const list = await req('GET', '/v1/api-keys', undefined, token);
ok(list.status === 200 && Array.isArray(list.data.keys) && !JSON.stringify(list.data).includes(key), 'API key list hides plaintext', { status: list.status, keys: Object.keys(list.data || {}) });
const scanWithKey = await req('POST', '/v1/web/scan', { url: BASE + '/' }, key);
ok([200, 201].includes(scanWithKey.status) && scanWithKey.data.ok === true && scanWithKey.data.scanId, 'API key can run a web scan', { status: scanWithKey.status, error: scanWithKey.data.error });
const readWithKey = await req('GET', '/v1/web/scans/' + (scanWithKey.data.scanId || ''), undefined, key);
ok(readWithKey.status === 200 && readWithKey.data.scan && readWithKey.data.scan.id === scanWithKey.data.scanId, 'API key can read scan report', { status: readWithKey.status, error: readWithKey.data.error });
const keyManage = await req('GET', '/v1/api-keys', undefined, key);
ok(keyManage.status === 403 && keyManage.data.error === 'session_auth_required', 'API key cannot manage API keys', { status: keyManage.status, error: keyManage.data.error });
const mon = await req('POST', '/v1/web/monitors', { url: BASE + '/', kind: 'single', frequency: 'daily', runNow: true }, token);
ok(mon.status === 201 && mon.data.monitor && mon.data.monitor.id && mon.data.initialRun, 'single monitor created and initial run executed', { status: mon.status, error: mon.data.error, run: mon.data.initialRun && mon.data.initialRun.status });
const monId = mon.data.monitor && mon.data.monitor.id;
if (monId) {
  const runs = await req('GET', '/v1/web/monitors/' + monId + '/runs', undefined, token);
  const first = runs.data.runs && runs.data.runs[0];
  ok(runs.status === 200 && Array.isArray(runs.data.runs) && first && first.snapshot && typeof first.diff === 'object', 'monitor run exposes snapshot + diff', { status: runs.status, run: first });
  const patch = await req('PATCH', '/v1/web/monitors/' + monId, { alertOn: 'off' }, token);
  ok(patch.status === 200 && patch.data.monitor && patch.data.monitor.alertOn === 'off', 'monitor alertOn can be turned off (unsubscribe path)', { status: patch.status, error: patch.data.error });
  const rerun = await req('POST', '/v1/web/monitors/' + monId + '/run', {}, token);
  ok(rerun.status === 200 && rerun.data.run && Array.isArray(rerun.data.run.alertReasons), 'monitor rerun returns alertReasons', { status: rerun.status, error: rerun.data.error, run: rerun.data.run && { a: rerun.data.run.alertReasons, d: rerun.data.run.diff } });
  await req('DELETE', '/v1/web/monitors/' + monId, undefined, token);
}
const alerts = await req('GET', '/v1/web/alerts?limit=5', undefined, token);
ok(alerts.status === 200 && Array.isArray(alerts.data.alerts || alerts.data.runs || alerts.data.items || []), 'alerts history endpoint alive', { status: alerts.status, keys: Object.keys(alerts.data || {}) });
if (keyId) {
  const revoke = await req('DELETE', '/v1/api-keys/' + keyId, undefined, token);
  ok(revoke.status === 200, 'API key revoked', { status: revoke.status, error: revoke.data.error });
  const after = await req('GET', '/v1/web/scans', undefined, key);
  ok(after.status === 401, 'revoked API key rejected with 401', { status: after.status });
}
console.log('\n================ P1 PROD SMOKE ================');
console.log(JSON.stringify({ passed, failed: failures.length, failures }, null, 2));
if (failures.length) process.exit(1);
