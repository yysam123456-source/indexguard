// P0 free-queue quota guard: simulate >=80% daily ops, new site scan must pause with 429 free_quota_paused and record event.
import { execFileSync } from 'node:child_process';
const BASE = process.env.BASE || 'http://127.0.0.1:8799';
const STATE = process.env.PERSIST_TO || '/tmp/ig-p0-state';
let passed = 0; const failures = [];
function ok(cond, name, extra) { if (cond) { passed++; console.log('  ✓ ' + name); } else { failures.push(name + (extra ? ' :: ' + JSON.stringify(extra).slice(0, 300) : '')); console.log('  ✗ ' + name + (extra ? ' :: ' + JSON.stringify(extra).slice(0, 300) : '')); } }
function d1(sql) {
  const out = execFileSync('npx', ['--yes', 'wrangler@4', 'd1', 'execute', 'indexguard-telemetry', '--local', '--persist-to', STATE, '--command', sql, '--json'], { cwd: process.cwd(), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const start = out.indexOf('['); const data = JSON.parse(out.slice(start)); return (data[0] && data[0].results) || [];
}
async function req(method, path, body, token) { const h = { accept: 'application/json' }; if (body !== undefined) h['content-type'] = 'application/json'; if (token) h.authorization = 'Bearer ' + token; const r = await fetch(BASE + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }); const t = await r.text(); let d; try { d = JSON.parse(t); } catch (e) { d = { raw: t }; } return { status: r.status, data: d }; }
const reg = await req('POST', '/v1/auth/register', { email: `p0_guard_${Date.now()}@example.com`, password: 'TestPass123!', name: 'P0 Guard' });
ok(reg.status === 201 && reg.data.token, 'register guard user', reg.data);
const token = reg.data.token;
const before = d1('SELECT COALESCE(SUM(queue_ops_estimate),0) AS ops FROM site_scans')[0];
console.log('  daily queue ops before injection:', before && before.ops);
d1("UPDATE site_scans SET queue_ops_estimate = COALESCE(queue_ops_estimate, 0) + 9000 WHERE id = (SELECT id FROM site_scans ORDER BY created_at DESC LIMIT 1)");
const after = d1('SELECT COALESCE(SUM(queue_ops_estimate),0) AS ops FROM site_scans')[0];
console.log('  daily queue ops after injection:', after && after.ops);
const pre = await req('POST', '/v1/web/site-scans/preflight', { url: 'http://lvh.me:8797/', maxPages: 5 }, token);
ok(pre.status === 200 && pre.data.freeQueueOpsUsedToday >= 9000 && pre.data.freeQueueOpsDaily === 10000, 'preflight reports daily ops >= 9000 / 10000', pre.data);
const created = await req('POST', '/v1/web/site-scans', { url: 'http://lvh.me:8797/', maxPages: 5 }, token);
ok(created.status === 429 && created.data.error === 'free_quota_paused' && /免费队列|明日/.test(created.data.message || ''), 'new scan paused with 429 free_quota_paused (not 500)', created.data);
const ev = d1("SELECT COUNT(*) AS n FROM events WHERE event = 'free_quota.paused'")[0];
ok((ev && ev.n) >= 1, 'free_quota.paused event recorded', ev);
// Restore queue ops so later tests are not blocked.
d1("UPDATE site_scans SET queue_ops_estimate = MAX(0, COALESCE(queue_ops_estimate, 0) - 9000) WHERE id = (SELECT id FROM site_scans ORDER BY created_at DESC LIMIT 1)");
console.log('\n================ P0 QUOTA GUARD ================');
console.log(JSON.stringify({ passed, failed: failures.length, failures }, null, 2));
if (failures.length) process.exit(1);
