// P0 lease recovery: simulate a crashed consumer (stale lease + no queue message), trigger cron recovery, scan completes without duplicates.
import { execFileSync } from 'node:child_process';
const BASE = process.env.BASE || 'http://127.0.0.1:8799';
const LARGE = process.env.LARGE_BASE || 'http://large.lvh.me:8796';
const STATE = process.env.PERSIST_TO || '/tmp/ig-p0-state';
let passed = 0; const failures = [];
function ok(cond, name, extra) { if (cond) { passed++; console.log('  ✓ ' + name); } else { failures.push(name + (extra ? ' :: ' + JSON.stringify(extra).slice(0, 300) : '')); console.log('  ✗ ' + name + (extra ? ' :: ' + JSON.stringify(extra).slice(0, 300) : '')); } }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function d1(sql) { const out = execFileSync('npx', ['--yes', 'wrangler@4', 'd1', 'execute', 'indexguard-telemetry', '--local', '--persist-to', STATE, '--command', sql, '--json'], { cwd: process.cwd(), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); const start = out.indexOf('['); const data = JSON.parse(out.slice(start)); return (data[0] && data[0].results) || []; }
async function req(method, path, body, token) { const h = { accept: 'application/json' }; if (body !== undefined) h['content-type'] = 'application/json'; if (token) h.authorization = 'Bearer ' + token; const r = await fetch(BASE + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }); const t = await r.text(); let d; try { d = JSON.parse(t); } catch (e) { d = { raw: t }; } return { status: r.status, data: d }; }
async function poll(token, id, timeoutMs = 180000) { const t0 = Date.now(); let last; while (Date.now() - t0 < timeoutMs) { const r = await req('GET', '/v1/web/site-scans/' + id, undefined, token); last = r.data; if (['done', 'partial', 'failed', 'cancelled'].includes(last && last.siteScan && last.siteScan.status)) return last; await sleep(700); } return last; }
const reg = await req('POST', '/v1/auth/register', { email: `p0_rec_${Date.now()}@example.com`, password: 'TestPass123!', name: 'P0 Recovery' });
ok(reg.status === 201 && reg.data.token, 'register recovery user');
const token = reg.data.token;
const created = await req('POST', '/v1/web/site-scans', { url: LARGE + '/', maxPages: 100, mode: 'auto' }, token);
ok(created.status === 201, '100-page scan created', created.data);
const id = created.data.siteScan.id;
// Wait until some pages are done, then cancel to remove pending work from the queue.
const t0 = Date.now(); let mid;
while (Date.now() - t0 < 60000) { mid = (await req('GET', '/v1/web/site-scans/' + id, undefined, token)).data; if (mid.siteScan.pagesDone >= 3) break; await sleep(300); }
ok(mid && mid.siteScan.pagesDone >= 3, 'scan progressed before simulated crash', mid && mid.siteScan && { done: mid.siteScan.pagesDone, status: mid.siteScan.status });
await req('POST', `/v1/web/site-scans/${id}/cancel`, undefined, token);
// Simulate a crashed consumer: status=running, queue_state=processing, expired lease, no pending queue message.
d1(`UPDATE site_scans SET status='running', queue_state='processing', lease_until='2020-01-01T00:00:00.000Z', finished_at=NULL, updated_at='${new Date().toISOString()}' WHERE id='${id}'`);
const before = (await req('GET', '/v1/web/site-scans/' + id, undefined, token)).data.siteScan;
console.log('  simulated stuck scan:', { status: before.status, queueState: before.queueState, done: before.pagesDone, leaseUntil: before.leaseUntil });
const sched = await fetch(BASE + '/cdn-cgi/local/scheduled', { method: 'GET' });
ok(sched.status === 200 || sched.status === 204 || sched.status === 202, 'cron scheduled endpoint invoked', sched.status);
const done = await poll(token, id, 180000);
ok(done && done.siteScan && ['done', 'partial'].includes(done.siteScan.status) && done.siteScan.pagesDone === 100 && done.siteScan.pagesFailed === 0, 'cron recovered stuck scan to done (100 pages)', done && done.siteScan && { status: done.siteScan.status, done: done.siteScan.pagesDone, failed: done.siteScan.pagesFailed });
const pages = (await req('GET', `/v1/web/site-scans/${id}/pages?limit=500&offset=0`, undefined, token)).data.pages || [];
ok(pages.length === 100 && new Set(pages.map((p) => p.url)).size === 100, 'recovery left no duplicate page rows', { rows: pages.length, unique: new Set(pages.map((p) => p.url)).size });
const res = d1(`SELECT COUNT(*) AS n FROM site_scan_pages WHERE scan_id='${id}' AND status IN ('pending','running')`)[0];
ok(res && res.n === 0, 'no pending/running pages remain after recovery', res);
console.log('\n================ P0 LEASE RECOVERY ================');
console.log(JSON.stringify({ passed, failed: failures.length, failures }, null, 2));
if (failures.length) process.exit(1);
