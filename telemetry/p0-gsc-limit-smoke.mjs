// P0 GSC sampling: 20-page site fully reconciled; 60-page site samples max 50 and reports 10 not checked.
const BASE = process.env.BASE || 'http://127.0.0.1:8799';
const SITE = 'http://gsc60.lvh.me:8795/';
let passed = 0; const failures = [];
function ok(cond, name, extra) { if (cond) { passed++; console.log('  ✓ ' + name); } else { failures.push(name + (extra ? ' :: ' + JSON.stringify(extra).slice(0, 300) : '')); console.log('  ✗ ' + name + (extra ? ' :: ' + JSON.stringify(extra).slice(0, 300) : '')); } }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function req(method, path, body, token) { const h = { accept: 'application/json' }; if (body !== undefined) h['content-type'] = 'application/json'; if (token) h.authorization = 'Bearer ' + token; const r = await fetch(BASE + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'manual' }); const t = await r.text(); let d; try { d = JSON.parse(t); } catch (e) { d = { raw: t }; } return { status: r.status, data: d, headers: r.headers }; }
async function poll(token, id, timeoutMs = 90000) { const t0 = Date.now(); let last; while (Date.now() - t0 < timeoutMs) { last = (await req('GET', '/v1/web/site-scans/' + id, undefined, token)).data; if (['done', 'partial', 'failed', 'cancelled'].includes(last.siteScan && last.siteScan.status)) return last; await sleep(600); } return last; }
const reg = await req('POST', '/v1/auth/register', { email: `p0_gsc_${Date.now()}@example.com`, password: 'TestPass123!', name: 'P0 GSC' });
ok(reg.status === 201 && reg.data.token, 'register GSC user');
const token = reg.data.token;
const conn = await req('GET', '/v1/integrations/gsc/connect', undefined, token);
const state = new URL(conn.data.url).searchParams.get('state');
const cb = await req('GET', '/v1/integrations/gsc/callback?code=test-code&state=' + encodeURIComponent(state));
ok(cb.status === 302 && (cb.headers.get('location') || '').includes('gsc=connected'), 'GSC connected through mock OAuth');
const st = await req('GET', '/v1/integrations/gsc/status', undefined, token);
ok(st.data.connected === true && st.data.sites.some((s) => s.siteUrl === SITE), 'mock Google site list contains 60-page site', st.data.sites);

console.log('\n[1] 20-page scan -> 20/20 sampled & verified');
const s20 = await req('POST', '/v1/web/site-scans', { url: SITE, maxPages: 20, mode: 'auto' }, token);
ok(s20.status === 201, '20-page scan created', s20.data);
const d20 = await poll(token, s20.data.siteScan.id);
ok(d20.siteScan.status === 'done' && d20.siteScan.pagesDone === 20, '20-page scan done (20 pages)', d20.siteScan && { status: d20.siteScan.status, done: d20.siteScan.pagesDone });
const g20 = await req('POST', '/v1/integrations/gsc/sync', { siteScanId: d20.siteScan.id, siteUrl: SITE }, token);
ok(g20.status === 200 && g20.data.checked === 20 && g20.data.indexed === 20 && g20.data.notChecked === 0 && g20.data.results.length === 20 && g20.data.pagesAvailable === 20, 'GSC 20-page sync: checked=indexed=results=20, notChecked=0', g20.data && { checked: g20.data.checked, indexed: g20.data.indexed, notChecked: g20.data.notChecked, results: g20.data.results && g20.data.results.length, pagesAvailable: g20.data.pagesAvailable });

console.log('\n[2] 60-page scan -> sample capped at 50, notChecked=10 surfaced');
const s60 = await req('POST', '/v1/web/site-scans', { url: SITE, maxPages: 60, mode: 'auto' }, token);
ok(s60.status === 201, '60-page scan created', s60.data);
const d60 = await poll(token, s60.data.siteScan.id, 120000);
ok(d60.siteScan.status === 'done' && d60.siteScan.pagesDone === 60, '60-page scan done (60 pages)', d60.siteScan && { status: d60.siteScan.status, done: d60.siteScan.pagesDone });
const g60 = await req('POST', '/v1/integrations/gsc/sync', { siteScanId: d60.siteScan.id, siteUrl: SITE }, token);
ok(g60.status === 200 && g60.data.sampled === 50 && g60.data.pagesAvailable === 60 && g60.data.results.length === 50 && g60.data.notChecked === 10 && g60.data.indexed + g60.data.notIndexed + g60.data.unknown === 50, 'GSC 60-page sync: sampled=50, results=50, notChecked=10', g60.data && { sampled: g60.data.sampled, pagesAvailable: g60.data.pagesAvailable, results: g60.data.results && g60.data.results.length, notChecked: g60.data.notChecked, indexed: g60.data.indexed, notIndexed: g60.data.notIndexed });
const gs = await req('GET', '/v1/web/site-scans/' + d60.siteScan.id, undefined, token);
ok(gs.data.siteScan.gsc && gs.data.siteScan.gsc.sampledPages === 50 && gs.data.siteScan.gsc.notChecked === 10 && gs.data.siteScan.gsc.pagesDone === 60, 'site scan GET shows gsc sampledPages=50, notChecked=10', gs.data.siteScan.gsc);
console.log('\n================ P0 GSC LIMIT ================');
console.log(JSON.stringify({ passed, failed: failures.length, failures }, null, 2));
if (failures.length) process.exit(1);
