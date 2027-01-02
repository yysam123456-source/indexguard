// Production smoke (read-mostly): health/meta/home copy + register + queued site scan on the public site itself.
import { execFileSync } from 'node:child_process';
const BASE = process.env.PROD_BASE || 'https://indexguard.craftisle.com';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
let passed = 0; const failures = [];
function ok(cond, name, extra) { if (cond) { passed++; console.log('  ✓ ' + name); } else { failures.push(name + (extra ? ' :: ' + JSON.stringify(extra).slice(0, 300) : '')); console.log('  ✗ ' + name + (extra ? ' :: ' + JSON.stringify(extra).slice(0, 300) : '')); } }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function req(method, path, body, token) {
  const args = ['-sS', '-m', '30', '-A', UA, '-H', 'accept: application/json', '-H', 'accept-language: zh-CN,zh;q=0.9,en;q=0.8', '-X', method, '-w', '\n%{http_code}'];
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
  return { status, data: d, headers: { get: () => '' } };
}
const health = await req('GET', '/health');
ok(health.status === 200 && health.data.ok === true, 'prod /health 200 JSON (no challenge for browser UA)', health.data);
const meta = await req('GET', '/v1/meta');
const ms = JSON.stringify(meta.data);
ok(meta.status === 200 && ms.includes('rules_66') && ms.includes('thresholds_46') && !ms.includes('rules_56'), 'prod /v1/meta exposes rules_66/thresholds_46, no stale rules_56', meta.status);
let home = ''; for (let i = 0; i < 5; i += 1) { try { home = execFileSync('curl', ['-sS', '-m', '30', '-A', UA, '-H', 'accept: text/html', BASE + '/'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); break; } catch (e) { await sleep(1200); } }
ok(home.includes('500 pages') && home.includes('500 页') && !home.includes('50,000 pages') && !home.includes('Upgrade to Pro'), 'prod home uses 500-page free copy, no paid upsell');
const reg = await req('POST', '/v1/auth/register', { email: `p0-prod-${Date.now()}@example.com`, password: 'TestPass123!', name: 'P0 Prod Check' });
ok(reg.status === 201 && reg.data.token, 'prod register smoke user', { status: reg.status, error: reg.data.error });
const token = reg.data.token;
const pre = await req('POST', '/v1/web/site-scans/preflight', { url: BASE + '/', maxPages: 500 }, token);
ok(pre.status === 200 && pre.data.allowed === true && pre.data.limit === 500 && pre.data.freeQueueOpsDaily === 10000 && pre.data.renderAvailable === false, 'prod preflight: limit 500, renderAvailable=false, queue daily 10000', pre.data);
const created = await req('POST', '/v1/web/site-scans', { url: BASE + '/', maxPages: 3, mode: 'auto' }, token);
ok(created.status === 201 && created.data.queueMode === 'queue', 'prod site scan created in queue mode', { status: created.status, error: created.data.error, queueMode: created.data.queueMode });
let scan = null; const id = created.data.siteScan && created.data.siteScan.id;
if (id) { const t0 = Date.now(); while (Date.now() - t0 < 90000) { const r = await req('GET', '/v1/web/site-scans/' + id, undefined, token); scan = r.data.siteScan; if (['done', 'partial', 'failed', 'cancelled'].includes(scan && scan.status)) break; await sleep(2000); } }
ok(scan && ['done', 'partial'].includes(scan.status) && scan.pagesDone >= 1 && scan.queueState === 'done', 'prod queue consumer completes site scan', scan && { status: scan.status, done: scan.pagesDone, queueState: scan.queueState, error: scan.error });
if (scan) {
  const cov = scan.coverage || {};
  ok(Array.isArray(scan.topActions) && Array.isArray(scan.templateGroups) && typeof scan.renderMode === 'string', 'prod scan exposes coverage/topActions/templateGroups/renderMode', { cov, renderMode: scan.renderMode });
  const del = await req('DELETE', '/v1/web/site-scans/' + id, undefined, token);
  ok(del.status === 200 && del.data.deleted === true, 'prod test site scan deleted', del.data);
}
const gsc = await req('GET', '/v1/integrations/gsc/status', undefined, token);
ok(gsc.status === 200 && gsc.data.quota && gsc.data.quota.perScan === 50 && gsc.data.quota.perSitePerDay === 2000, 'prod GSC status endpoint alive (configured=' + gsc.data.configured + ')', { configured: gsc.data.configured, connected: gsc.data.connected });
console.log('\n================ P0 PROD SMOKE ================');
console.log(JSON.stringify({ passed, failed: failures.length, failures }, null, 2));
if (failures.length) process.exit(1);
