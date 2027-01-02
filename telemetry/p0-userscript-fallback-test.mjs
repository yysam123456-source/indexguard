// Verifies the userscript's liteApiRequest fallback to workers.dev when primary throws / 5xx / non-JSON 403 (WAF challenge).
import fs from 'node:fs';
import vm from 'node:vm';
const src = fs.readFileSync(new URL('../indexguard-lite.user.js', import.meta.url), 'utf8');
const start = src.indexOf('async function liteApiRequest');
const end = src.indexOf('\nfunction liteClearInstallation', start);
if (start < 0 || end < 0) throw new Error('liteApiRequest not found');
const fnSource = src.slice(start, end);
let passed = 0; const failures = [];
function ok(cond, name, extra) { if (cond) { passed++; console.log('  ✓ ' + name); } else { failures.push(name + (extra ? ' :: ' + JSON.stringify(extra) : '')); console.log('  ✗ ' + name + (extra ? ' :: ' + JSON.stringify(extra) : '')); } }
async function scenario(handler) {
  const calls = []; const tracked = [];
  const ctx = vm.createContext({
    LITE_API_BASE: 'https://primary.test', LITE_API_FALLBACK: 'https://fallback.test', liteFallbackNotified: false,
    liteTrackEvent: (e, p) => tracked.push({ e, p }),
    fetch: async (url, opts) => { calls.push(url); return handler(url, calls.length); },
  });
  vm.runInContext(fnSource, ctx);
  const result = await ctx.liteApiRequest('/v1/meta', { a: 1 }, 'tok', 'POST');
  return { result, calls, tracked, notified: ctx.liteFallbackNotified };
}
const jsonRes = (status, obj, ct = 'application/json') => ({ status, ok: status >= 200 && status < 300, headers: { get: () => ct }, json: async () => obj });

let r = await scenario((url) => { if (url.startsWith('https://primary')) throw new Error('network down'); return jsonRes(200, { ok: true }); });
ok(r.calls.length === 2 && r.calls[0] === 'https://primary.test/v1/meta' && r.calls[1] === 'https://fallback.test/v1/meta' && r.result && r.result.ok && r.tracked.length === 1 && r.tracked[0].e === 'endpoint_fallback', 'primary network error -> fallback succeeds + endpoint_fallback tracked once', r);
r = await scenario((url) => url.startsWith('https://primary') ? jsonRes(503, { error: 'origin_down' }) : jsonRes(200, { ok: true }));
ok(r.calls.length === 2 && r.result.ok, 'primary 5xx -> fallback', r);
r = await scenario((url) => url.startsWith('https://primary') ? jsonRes(403, {}, 'text/html') : jsonRes(200, { ok: true }));
ok(r.calls.length === 2 && r.result.ok, 'primary non-JSON 403 (WAF challenge) -> fallback', r);
r = await scenario((url) => jsonRes(403, { ok: false, error: 'invalid_key' }));
ok(r.calls.length === 1 && r.result.status === 403 && r.result.data.error === 'invalid_key' && !r.notified, 'legit JSON 403 stays on primary (no fallback)', r);
r = await scenario(() => { throw new Error('all down'); });
ok(r.calls.length === 2 && r.result === null, 'both endpoints down -> null (no throw)', r);
r = await scenario((url) => url.startsWith('https://primary') ? jsonRes(200, { ok: true }) : jsonRes(200, { ok: true }));
ok(r.calls.length === 1 && !r.notified, 'healthy primary never touches fallback', r);
console.log('\n================ USERSCRIPT FALLBACK ================');
console.log(JSON.stringify({ passed, failed: failures.length, failures }, null, 2));
if (failures.length) process.exit(1);
