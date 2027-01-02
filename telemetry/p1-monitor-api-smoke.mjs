// P1 WP8 (monitor 2.0 field diff / alerts / unsubscribe) + WP9 (API key / OpenAPI) acceptance smoke.
const BASE = process.env.BASE || 'http://127.0.0.1:8799';
const FIX = 'http://lvh.me:8797';
let passed = 0; const failures = [];
function ok(cond, name, extra) { if (cond) { passed += 1; console.log('  ✓ ' + name); } else { failures.push(name + (extra ? ' :: ' + JSON.stringify(extra).slice(0, 500) : '')); console.log('  ✗ ' + name + (extra ? ' :: ' + JSON.stringify(extra).slice(0, 350) : '')); } }
async function req(method, path, body, token, headers = {}) {
  const h = { accept: 'application/json', ...headers };
  if (body !== undefined) h['content-type'] = 'application/json';
  if (token) h.authorization = 'Bearer ' + token;
  const res = await fetch(BASE + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text(); let data; try { data = JSON.parse(text); } catch (e) { data = { raw: text }; }
  return { status: res.status, data };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stamp = Date.now();
const reg = await req('POST', '/v1/auth/register', { email: 'p1_' + stamp + '@example.com', password: 'TestPass123!', name: 'P1 Tester' });
ok(reg.status === 201 && reg.data.token, 'register user', reg.data);
const token = reg.data.token;

console.log('\n[1] API key lifecycle + scopes');
const mk = await req('POST', '/v1/api-keys', { name: 'CI key' }, token);
ok(mk.status === 201 && /^ig_/.test(mk.data.key || '') && mk.data.apiKey && mk.data.apiKey.scopes.length === 4, 'create API key returns one-time ig_ key + scopes', mk.data);
const apiKey = mk.data.key; const keyId = mk.data.apiKey.id;
const list = await req('GET', '/v1/api-keys', undefined, token);
ok(list.status === 200 && list.data.keys.some((k) => k.id === keyId) && !JSON.stringify(list.data).includes(apiKey), 'list API keys never exposes secret', list.data);
const keyCannotManage = await req('POST', '/v1/api-keys', { name: 'nested' }, apiKey);
ok(keyCannotManage.status === 403 && keyCannotManage.data.error === 'session_auth_required', 'API key cannot manage API keys', keyCannotManage.data);
const ro = await req('POST', '/v1/api-keys', { name: 'read only', scopes: ['read'] }, token);
const roKey = ro.data.key;
const scanRo = await req('POST', '/v1/web/scan', { url: FIX + '/' }, roKey);
ok(scanRo.status === 403 && scanRo.data.error === 'api_key_scope_denied' && scanRo.data.requiredScope === 'scan', 'read-only key denied scan scope', scanRo.data);

console.log('\n[2] API key can scan/list/read without browser session');
const scan = await req('POST', '/v1/web/scan', { url: FIX + '/' }, apiKey);
ok([200, 201].includes(scan.status) && scan.data.ok && scan.data.scanId, 'scan via API key', scan.data);
const scanId = scan.data.scanId;
const getScan = await req('GET', '/v1/web/scans/' + encodeURIComponent(scanId), undefined, apiKey);
ok(getScan.status === 200 && getScan.data.scan && getScan.data.scan.score != null, 'read report via API key', getScan.data);
const listScans = await req('GET', '/v1/web/scans', undefined, roKey);
ok(listScans.status === 200 && Array.isArray(listScans.data.scans), 'read-only key can list read endpoints');
const afterUse = await req('GET', '/v1/api-keys', undefined, token);
ok(afterUse.data.keys.find((k) => k.id === keyId).lastUsedAt != null, 'lastUsedAt updated on use', afterUse.data);
const site = await req('POST', '/v1/web/site-scans', { url: FIX + '/', maxPages: 500 }, apiKey);
ok(site.status === 201 && site.data.siteScan && site.data.siteScan.id, 'site scan via API key (scope site)', site.data);
const openapi = await req('GET', '/openapi.json');
ok(openapi.status === 200 && openapi.data.openapi === '3.1.0' && openapi.data.paths['/v1/web/scan'] && openapi.data.paths['/v1/web/monitors'], 'OpenAPI exposes scan/site/monitor APIs', openapi.data.info);

console.log('\n[3] monitor page field diff + new P0 alert + unsubscribe');
await fetch(FIX + '/__reset');
const createdMon = await req('POST', '/v1/web/monitors', { name: 'Diff Monitor', url: FIX + '/a', kind: 'single', frequency: 'daily', webhookUrl: FIX + '/webhook', runNow: true }, token);
ok(createdMon.status === 201 && createdMon.data.monitor, 'create single monitor', createdMon.data);
const monId = createdMon.data.monitor.id;
let runs = await req('GET', `/v1/web/monitors/${monId}/runs`, undefined, token);
ok(runs.status === 200 && runs.data.runs.length >= 1 && runs.data.runs[0].snapshot && runs.data.runs[0].snapshot.title === 'Fixture /a', 'first run stores page snapshot', runs.data.runs[0]);
await req('POST', '/v1/web/monitors/' + monId + '/run', {}, token); // allow same-second ordering: run again with unchanged page
await fetch(FIX + '/__set-title?t=Changed%20Title&noindex=1');
const run2 = await req('POST', '/v1/web/monitors/' + monId + '/run', {}, token);
ok(run2.status === 200 && run2.data.run && run2.data.run.diff, 'second run returns diff', run2.data);
runs = await req('GET', `/v1/web/monitors/${monId}/runs`, undefined, token);
const diffRun = runs.data.runs[0];
const fieldNames = (diffRun.diff && diffRun.diff.fields || []).map((f) => f.field);
ok(fieldNames.includes('title') && fieldNames.includes('noindex'), 'diff captures title + noindex changes', diffRun.diff);
const titleChange = (diffRun.diff.fields || []).find((f) => f.field === 'title');
ok(titleChange && titleChange.before === 'Fixture /a' && titleChange.after === 'Changed Title', 'title diff has before/after values', titleChange);

await fetch(FIX + '/__set-title?t=Broken&status=500');
const run3 = await req('POST', '/v1/web/monitors/' + monId + '/run', {}, token);
ok(run3.status === 200 && (run3.data.run.alertReasons || []).includes('new_p0') && run3.data.run.alertSent === true, 'new P0 triggers webhook alert', run3.data.run);
const hooks = await fetch(FIX + '/__webhook').then((r) => r.json());
const alertHook = hooks.filter((h) => h.event === 'monitor.alert' && h.monitorId === monId).slice(-1)[0];
ok(!!alertHook && (alertHook.alertReasons || []).includes('new_p0') && alertHook.diff && Array.isArray(alertHook.diff.addedP0) && alertHook.diff.addedP0.length > 0, 'webhook payload carries alertReasons + addedP0 diff', alertHook);
ok(!!alertHook && typeof alertHook.unsubscribeUrl === 'string' && alertHook.unsubscribeUrl.includes('/v1/monitor-unsubscribe?token='), 'webhook payload carries unsubscribe link', alertHook && alertHook.unsubscribeUrl);
const alerts = await req('GET', '/v1/web/alerts', undefined, token);
ok(alerts.status === 200 && alerts.data.alerts.some((a) => a.monitorId === monId && (a.alertReason || []).includes('new_p0')), 'alert history endpoint lists the new P0 alert', alerts.data.alerts && alerts.data.alerts[0]);

const unsubUrl = new URL(alertHook.unsubscribeUrl);
const unsub = await req('GET', unsubUrl.pathname + unsubUrl.search, undefined, token);
ok(unsub.status === 200 && unsub.data.unsubscribed === true, 'unsubscribe token disables alerts', unsub.data);
const monAfter = await req('GET', '/v1/web/monitors/' + monId, undefined, token);
ok(monAfter.data.monitor.alertOn === 'off', 'monitor alertOn becomes off after unsubscribe', monAfter.data.monitor.alertOn);
const hookCountBefore = (await fetch(FIX + '/__webhook').then((r) => r.json())).length;
const run4 = await req('POST', '/v1/web/monitors/' + monId + '/run', {}, token);
const hookCountAfter = (await fetch(FIX + '/__webhook').then((r) => r.json())).length;
ok((run4.data.run.alertReasons || []).length > 0 && run4.data.run.alertSent === false && hookCountAfter === hookCountBefore, 'unsubscribed monitor records reason but sends no webhook', { run: run4.data.run, hookCountBefore, hookCountAfter });
const resub = await req('PATCH', '/v1/web/monitors/' + monId, { alertOn: 'regression_or_failure' }, token);
ok(resub.status === 200 && resub.data.monitor.alertOn === 'regression_or_failure', 'PATCH alertOn re-enables alerts', resub.data.monitor.alertOn);

console.log('\n[4] revoke API key -> 401');
const del = await req('DELETE', '/v1/api-keys/' + encodeURIComponent(keyId), undefined, token);
ok(del.status === 200 && del.data.revoked === true, 'revoke API key', del.data);
const afterRevoke = await req('GET', '/v1/web/scans', undefined, apiKey);
ok(afterRevoke.status === 401, 'revoked API key gets 401', afterRevoke.data);
const roStillOk = await req('GET', '/v1/web/scans', undefined, roKey);
ok(roStillOk.status === 200, 'other key remains valid');

console.log(`\nResult: ${passed} passed, ${failures.length} failed`);
if (failures.length) { setTimeout(() => process.exit(1), 100); }
