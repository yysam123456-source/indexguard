// P1 WP9 CLI + MCP acceptance smoke (uses local worker at BASE).
import { spawn, execFileSync } from 'node:child_process';
import path from 'node:path';
const BASE = process.env.BASE || 'http://127.0.0.1:8799';
const FIX = 'http://lvh.me:8797';
const repoRoot = path.resolve(process.cwd(), '..');
const cli = path.join(repoRoot, 'scripts/indexguard.mjs');
const mcp = path.join(repoRoot, 'scripts/indexguard-mcp.mjs');
let passed = 0; const failures = [];
function ok(cond, name, extra) { if (cond) { passed += 1; console.log('  ✓ ' + name); } else { failures.push(name); console.log('  ✗ ' + name + (extra ? ' :: ' + JSON.stringify(extra).slice(0, 400) : '')); } }
async function api(method, p, body, token) {
  const res = await fetch(BASE + p, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, data: await res.json() };
}
const email = 'p1cli_' + Date.now() + '@example.com';
const reg = await api('POST', '/v1/auth/register', { email, password: 'TestPass123!' });
const session = reg.data.token;
const mk = await api('POST', '/v1/api-keys', { name: 'CLI/MCP' }, session);
const key = mk.data.key;
const env = { ...process.env, INDEXGUARD_API_KEY: key, INDEXGUARD_BASE_URL: BASE };
const runCli = (args) => execFileSync(process.execPath, [cli, ...args], { env, encoding: 'utf8', timeout: 90000 });
console.log('\n[1] CLI scan');
const scanOut = runCli(['scan', FIX + '/', '--json']);
const scan = JSON.parse(scanOut);
ok(scan.ok && scan.scanId && scan.report && scan.report.score != null, 'CLI scan returns report JSON', Object.keys(scan));
console.log('\n[2] CLI report');
const repOut = runCli(['report', scan.scanId, '--json']);
const rep = JSON.parse(repOut);
ok(rep.ok && rep.scan && rep.scan.id === scan.scanId, 'CLI report fetches scan', Object.keys(rep));
console.log('\n[3] CLI site --wait');
const siteOut = runCli(['site', FIX + '/', '--wait', '--json']);
const site = JSON.parse(siteOut);
ok(site.ok && site.siteScan && ['done', 'partial'].includes(site.siteScan.status), 'CLI site --wait completes', site.siteScan && { id: site.siteScan.id, status: site.siteScan.status, error: site.siteScan.error });
console.log('\n[4] CLI alerts');
const alertsOut = runCli(['alerts', '--json']);
const alerts = JSON.parse(alertsOut);
ok(alerts.ok && Array.isArray(alerts.alerts), 'CLI alerts returns list', Object.keys(alerts));
console.log('\n[5] MCP stdio protocol');
const proc = spawn(process.execPath, [mcp], { env, stdio: ['pipe', 'pipe', 'pipe'] });
let buf = ''; const pending = [];
proc.stdout.on('data', (d) => { buf += d.toString(); let i; while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); if (line.trim()) pending.push(JSON.parse(line)); } });
proc.stderr.on('data', () => {});
const send = (obj) => proc.stdin.write(JSON.stringify(obj) + '\n');
async function rpc(id, method, params, timeoutMs = 30000) {
  send({ jsonrpc: '2.0', id, method, params });
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const idx = pending.findIndex((m) => m.id === id);
    if (idx >= 0) return pending.splice(idx, 1)[0];
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('rpc timeout ' + method);
}
try {
  const init = await rpc(1, 'initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'smoke', version: '1' } });
  ok(init.result && init.result.serverInfo && init.result.serverInfo.name === 'indexguard' && init.result.capabilities.tools, 'MCP initialize handshake', init.result);
  const list = await rpc(2, 'tools/list', {});
  const names = (list.result.tools || []).map((t) => t.name);
  ok(['indexguard_scan', 'indexguard_site_scan', 'indexguard_get_report', 'indexguard_alerts'].every((n) => names.includes(n)), 'MCP tools/list exposes 4 IndexGuard tools', names);
  const call = await rpc(3, 'tools/call', { name: 'indexguard_scan', arguments: { url: FIX + '/' } });
  let payload = null; try { payload = JSON.parse(call.result.content[0].text); } catch (e) {}
  ok(call.result && !call.result.isError && payload && payload.scanId && payload.report && payload.report.score != null, 'MCP tools/call indexguard_scan works', call.result && call.result.content && call.result.content[0].text.slice(0, 200));
  const callReport = await rpc(4, 'tools/call', { name: 'indexguard_get_report', arguments: { id: scan.scanId, kind: 'page' } });
  let payload2 = null; try { payload2 = JSON.parse(callReport.result.content[0].text); } catch (e) {}
  ok(payload2 && payload2.ok && payload2.scan && payload2.scan.id === scan.scanId, 'MCP tools/call indexguard_get_report works', payload2 && Object.keys(payload2));
} finally { proc.kill('SIGTERM'); }
console.log(`\nResult: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
