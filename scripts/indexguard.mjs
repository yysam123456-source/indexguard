#!/usr/bin/env node
// IndexGuard CLI (P1 WP9): scan / site / report / alerts via API key.
// Env: INDEXGUARD_API_KEY (ig_...), INDEXGUARD_BASE_URL (default https://indexguard.craftisle.com)
const args = process.argv.slice(2);
const cmd = args[0] || '';
const flags = {};
const positional = [];
for (let i = 1; i < args.length; i++) {
  const a = args[i];
  if (a === '--json') flags.json = true;
  else if (a === '--wait') flags.wait = true;
  else if (a === '--no-step') flags.noStep = true;
  else if (a === '--type') flags.type = args[++i];
  else if (a === '--name') flags.name = args[++i];
  else if (a.startsWith('--')) flags[a.slice(2)] = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : true;
  else positional.push(a);
}
const base = (process.env.INDEXGUARD_BASE_URL || 'https://indexguard.craftisle.com').replace(/\/+$/, '');
const key = process.env.INDEXGUARD_API_KEY || '';
function usage() {
  console.log(`IndexGuard CLI
Usage:
  INDEXGUARD_API_KEY=ig_... indexguard scan <url> [--type website|landing|game|tool] [--json]
  INDEXGUARD_API_KEY=ig_... indexguard site <url> [--wait] [--json]
  INDEXGUARD_API_KEY=ig_... indexguard report <id> [--json]
  INDEXGUARD_API_KEY=ig_... indexguard alerts [--limit 20] [--json]
Env:
  INDEXGUARD_API_KEY    API key created at /account or POST /v1/api-keys
  INDEXGUARD_BASE_URL   Default https://indexguard.craftisle.com`);
}
async function req(path, method = 'GET', body) {
  if (!key) throw new Error('INDEXGUARD_API_KEY is required');
  const res = await fetch(base + path, { method, headers: { authorization: 'Bearer ' + key, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch (e) { data = { ok: false, error: 'non_json', status: res.status, text: text.slice(0, 200) }; }
  if (!res.ok || data.ok === false) throw new Error((data && (data.error || data.message)) || `HTTP ${res.status}`);
  return data;
}
function printScan(d) {
  const s = d.scan || d.webScan || d;
  console.log(`${s.url || ''}  score=${s.score ?? '—'} grade=${s.grade || '—'} issues=${s.issuesCount ?? s.issues_count ?? '—'}`);
  const issues = (s.report && s.report.issues) || s.issues || [];
  for (const i of issues.slice(0, 8)) console.log(`  [${i.severity || '-'}] ${i.ruleId || i.rule_id || ''} ${i.name || i.message || ''}`);
}
async function main() {
  if (!cmd || cmd === 'help' || cmd === '--help' || flags.help) return usage();
  if (!key) throw new Error('INDEXGUARD_API_KEY is required (create one via POST /v1/api-keys with a session token)');
  if (cmd === 'scan') {
    const url = positional[0]; if (!url) throw new Error('scan requires <url>');
    const d = await req('/v1/web/scan', 'POST', { url, pageType: flags.type || 'website' });
    if (flags.json) console.log(JSON.stringify(d, null, 2)); else printScan(d);
    return;
  }
  if (cmd === 'site') {
    const url = positional[0]; if (!url) throw new Error('site requires <url>');
    let d = await req('/v1/web/site-scans', 'POST', { url, name: flags.name || undefined });
    let scan = d.siteScan;
    if (flags.wait) {
      for (let i = 0; i < 180; i++) {
        if (['done', 'partial', 'failed', 'cancelled'].includes(scan.status)) break;
        await new Promise((r) => setTimeout(r, 2000));
        if (!flags.noStep && ['queued', 'discovering', 'running'].includes(scan.status)) {
          try { const st = await req(`/v1/web/site-scans/${encodeURIComponent(scan.id)}/step`, 'POST', {}); if (st.siteScan) scan = st.siteScan; } catch (e) {}
        }
        const cur = await req(`/v1/web/site-scans/${encodeURIComponent(scan.id)}`);
        scan = cur.siteScan || scan;
      }
    }
    if (flags.json) console.log(JSON.stringify({ ...d, siteScan: scan }, null, 2));
    else console.log(`site ${scan.id} status=${scan.status} score=${scan.avgScore ?? scan.avg_score ?? '—'} grade=${scan.grade || '—'} issues=${scan.issuesTotal ?? scan.issues_total ?? '—'}`);
    return;
  }
  if (cmd === 'report') {
    const id = positional[0]; if (!id) throw new Error('report requires <id>');
    let d;
    if (id.startsWith('ss_') || id.startsWith('site_')) d = await req(`/v1/web/site-scans/${encodeURIComponent(id)}`);
    else d = await req(`/v1/web/scans/${encodeURIComponent(id)}`);
    if (flags.json) console.log(JSON.stringify(d, null, 2)); else { if (d.scan) printScan(d); else console.log(`site ${d.siteScan?.id || id} status=${d.siteScan?.status} score=${d.siteScan?.avgScore ?? '—'}`); }
    return;
  }
  if (cmd === 'alerts') {
    const limit = Number(flags.limit || 20);
    const d = await req(`/v1/web/alerts?limit=${encodeURIComponent(limit)}`);
    if (flags.json) console.log(JSON.stringify(d, null, 2));
    else for (const a of d.alerts || []) console.log(`${a.createdAt} ${a.monitorName || a.monitorId} ${a.status} score=${a.score ?? '—'} alerts=${(a.alertReason || []).join(',')}`);
    return;
  }
  usage(); process.exitCode = 2;
}
main().catch((e) => { console.error('Error:', e.message); process.exit(1); });
