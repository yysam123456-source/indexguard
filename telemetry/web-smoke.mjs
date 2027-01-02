/**
 * End-to-end smoke test for the IndexGuard Web workbench + Worker backend.
 * Usage:
 *   BASE=http://127.0.0.1:8799 LICENSE_ADMIN_TOKEN=... CREEM_WEBHOOK_SECRET=... node web-smoke.mjs
 *   BASE=https://indexguard-telemetry.yysam123456.workers.dev ADMIN_TOKEN=... LICENSE_ADMIN_TOKEN=... CREEM_WEBHOOK_SECRET=... node web-smoke.mjs
 *
 * Optional env:
 *   LICENSE_ADMIN_TOKEN  enables license issue + redeem + team plan checks
 *   CREEM_WEBHOOK_SECRET enables signed webhook checks
 */
import crypto from 'node:crypto';

const BASE = (process.env.BASE || 'http://127.0.0.1:8799').replace(/\/+$/, '');
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || '';
const LICENSE_ADMIN_TOKEN = process.env.LICENSE_ADMIN_TOKEN || '';
const CREEM_WEBHOOK_SECRET = process.env.CREEM_WEBHOOK_SECRET || '';
const stamp = Date.now();

let passed = 0;
function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERT FAILED: ${msg}`);
  passed++;
  console.log(`✓ ${msg}`);
}
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function api(path, { method = 'GET', token = '', body, headers = {}, raw = false } = {}) {
  const h = { ...headers };
  if (token) h.authorization = `Bearer ${token}`;
  if (body !== undefined && !h['content-type']) h['content-type'] = 'application/json';
  const res = await fetch(`${BASE}${path}`, {
    method, headers: h,
    body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)),
  });
  if (raw) return { res, text: await res.text() };
  let data = {};
  try { data = await res.json(); } catch {}
  return { res, data };
}

async function register(prefix) {
  const email = `${prefix}-${stamp}@example.com`;
  const r = await api('/v1/auth/register', { method: 'POST', body: { email, password: 'password123', name: prefix } });
  assert(r.res.ok && r.data.ok && r.data.token, `register ${prefix}`);
  return { email, token: r.data.token, userId: r.data.user && r.data.user.id };
}

async function waitSiteScan(token, id, maxSteps = 40) {
  let last = null;
  for (let i = 0; i < maxSteps; i++) {
    const r = await api(`/v1/web/site-scans/${id}`, { token });
    last = r.data;
    const st = r.data.siteScan && r.data.siteScan.status;
    if (['done', 'partial', 'failed', 'cancelled'].includes(st)) return r;
    await sleep(1000);
  }
  return last;
}

function signCreem(payload, secret) {
  return crypto.createHmac('sha256', secret).update(payload).digest('hex');
}

async function main() {
  // ---------- Web shell ----------
  let r = await api('/', { raw: true });
  assert(r.res.status === 200 && r.text.includes('IndexGuard') && r.text.includes('不用装客户端') && r.text.includes('zero-download'), 'web SPA serves bilingual shell');
  r = await api('/app', { raw: true });
  assert(r.res.status === 200 && r.text.includes('id="app"'), 'app route serves SPA');
  r = await api('/share/scan/not-a-real-token', { raw: true });
  assert(r.res.status === 200 && r.text.includes('id="app"'), 'share route serves SPA');

  // ---------- Anonymous single-page scan ----------
  r = await api('/v1/web/scan', { method: 'POST', body: { url: 'https://craftisle.com/indexguard-lite', pageType: 'website' } });
  assert(r.res.status === 201 && r.data.ok && r.data.scanId && r.data.accessToken && r.data.report, 'anonymous web scan succeeds');
  assert(r.data.report.schema && r.data.report.score > 0 && Array.isArray(r.data.report.issues), 'web scan returns scored report');
  assert(r.data.report.byDimension && typeof r.data.report.byDimension === 'object', 'report includes dimension scores');
  const anonId = r.data.scanId; const anonKey = r.data.accessToken;
  r = await api(`/v1/web/scans/${anonId}?key=${encodeURIComponent(anonKey)}`);
  assert(r.data.ok && r.data.scan && r.data.scan.id === anonId && r.data.scan.report, 'anonymous scan is retrievable with access key');
  r = await api(`/v1/web/scans/${anonId}`);
  assert(r.res.status === 404 || r.res.status === 403, 'anonymous scan without key is rejected');
  r = await api(`/v1/web/scans/${anonId}/share?key=${encodeURIComponent(anonKey)}`, { method: 'POST' });
  assert(r.data.ok && r.data.shareToken && r.data.sharePath.startsWith('/share/scan/'), 'anonymous scan can be shared');
  const shareToken = r.data.shareToken;
  r = await api(`/v1/web/public/scan/${shareToken}`);
  assert(r.data.ok && r.data.scan && r.data.scan.score === r.data.scan.score && !('accessToken' in (r.data.scan || {})), 'public share returns scan without private key');
  r = await api(`/v1/web/scans/${anonId}/share?key=${encodeURIComponent(anonKey)}`, { method: 'DELETE' });
  assert(r.data.ok && r.data.shared === false, 'share link can be revoked');
  r = await api(`/v1/web/public/scan/${shareToken}`);
  assert(r.res.status === 404 || r.res.status === 410, 'revoked share link is gone');

  // ---------- SSRF + validation ----------
  r = await api('/v1/web/scan', { method: 'POST', body: { url: 'http://127.0.0.1:8799/health' } });
  assert(r.res.status === 400 && r.data.ok === false, 'private/localhost URL is rejected by SSRF guard');
  r = await api('/v1/web/scan', { method: 'POST', body: { url: 'ftp://example.com/' } });
  assert(r.res.status === 400 && r.data.ok === false, 'non-http URL is rejected');

  // ---------- Public stats ----------
  r = await api('/v1/web/stats');
  assert(r.data.ok && r.data.totals && r.data.totals.webScans >= 1, 'public stats expose aggregate web scan count');
  r = await api('/v1/web/overview');
  assert(r.res.status === 401, 'overview requires login');

  // ---------- Auth + overview ----------
  const owner = await register('web-owner');
  const viewer = await register('web-viewer');
  r = await api('/v1/web/overview', { token: owner.token });
  assert(r.data.ok && r.data.plan === 'free' && r.data.limits.sitePages === 50 && r.data.limits.team === false, 'new user overview exposes free limits');

  // ---------- Installation claim ----------
  r = await api('/v1/installations/register', { method: 'POST', body: { client: { type: 'userscript', version: '1.8.12', rulesVersion: '1.1.0' } } });
  assert(r.data.ok && r.data.installToken && r.data.installationId, 'userscript installation registers');
  const installToken = r.data.installToken;
  r = await api('/v1/me/claim-installation', { method: 'POST', token: owner.token, body: { installToken } });
  assert(r.data.ok && r.data.claimed === true, 'signed-in user can claim an installation');
  r = await api('/v1/me/claim-installation', { method: 'POST', token: viewer.token, body: { installToken } });
  assert(r.res.status === 409 && r.data.error === 'installation_already_claimed', 'installation cannot be claimed by a second user');
  r = await api('/v1/me/overview', { token: owner.token });
  assert(r.data.ok && r.data.counts && r.data.counts.installations >= 1, 'overview counts claimed installations');

  // ---------- Signed-in single scan history ----------
  r = await api('/v1/web/scan', { method: 'POST', token: owner.token, body: { url: 'https://craftisle.com/indexguard-lite', pageType: 'website' } });
  assert(r.data.ok && r.data.scanId, 'signed-in web scan succeeds');
  const userScanId = r.data.scanId;
  r = await api('/v1/web/scans', { token: owner.token });
  assert(r.data.ok && r.data.scans.some((s) => s.id === userScanId), 'signed-in web scan appears in history');
  r = await api('/v1/web/scans', { token: viewer.token });
  assert(r.data.ok && !r.data.scans.some((s) => s.id === userScanId), 'another user cannot see owner scan history');
  r = await api(`/v1/web/scans/${userScanId}?key=${encodeURIComponent(owner.token)}`, { token: viewer.token });
  assert(r.res.status === 404 || r.res.status === 403, 'another user cannot read owner scan');

  // ---------- Team plan gating before upgrade ----------
  r = await api('/v1/projects', { token: owner.token });
  const projectId = r.data.ok && r.data.projects[0] && r.data.projects[0].id;
  assert(!!projectId, 'owner has a default project');
  r = await api(`/v1/web/team?projectId=${encodeURIComponent(projectId)}`, { token: owner.token });
  assert(r.data.ok === true && r.data.teamEnabled === false, 'team endpoint reports team disabled on free plan');
  r = await api('/v1/web/team', { method: 'POST', token: owner.token, body: { projectId, email: viewer.email, role: 'editor' } });
  assert(r.res.status === 402 && r.data.error === 'plan_required', 'adding team members is gated for free plan');

  // ---------- Site scan: crawl ----------
  r = await api('/v1/web/site-scans', { method: 'POST', token: owner.token, body: { url: 'https://craftisle.com/', mode: 'crawl', maxPages: 3, maxDepth: 1, skipQuery: true } });
  assert(r.data.ok && r.data.siteScan && r.data.siteScan.id, 'site scan creation succeeds');
  const siteId = r.data.siteScan.id;
  r = await waitSiteScan(owner.token, siteId);
  assert(r.data.ok && r.data.siteScan && r.data.siteScan.status === 'done', 'site crawl scan reaches done');
  assert(r.data.siteScan.pagesTotal >= 1 && r.data.siteScan.pagesOk >= 1 && r.data.siteScan.avgScore > 0, 'site scan records pages and average score');
  assert(r.data.topPages && r.data.topPages.length >= 1, 'site scan exposes top pages');
  r = await api(`/v1/web/site-scans/${siteId}/pages`, { token: owner.token });
  assert(r.data.ok && Array.isArray(r.data.pages) && r.data.pages.length >= 1, 'site scan pages endpoint works');
  r = await api(`/v1/web/site-scans/${siteId}/share`, { token: owner.token, method: 'POST' });
  assert(r.data.ok && r.data.shareToken, 'site scan share link created');
  const siteShare = r.data.shareToken;
  r = await api(`/v1/web/public/site/${siteShare}`);
  assert(r.data.ok && r.data.siteScan && Array.isArray(r.data.topPages), 'public site share returns summary and top pages');
  r = await api(`/v1/web/site-scans/${siteId}`, { token: viewer.token });
  assert(r.res.status === 404 || r.res.status === 403, 'another user cannot read owner site scan');

  // ---------- Site scan: cancel ----------
  r = await api('/v1/web/site-scans', { method: 'POST', token: owner.token, body: { url: 'https://craftisle.com/', mode: 'crawl', maxPages: 20, maxDepth: 2, skipQuery: true } });
  if (r.data.ok && r.data.siteScan && r.data.siteScan.id) {
    const cancelId = r.data.siteScan.id;
    r = await api(`/v1/web/site-scans/${cancelId}/cancel`, { token: owner.token, method: 'POST' });
    assert(r.data.ok === true, 'site scan cancel endpoint responds ok');
  } else {
    assert(false, 'site scan for cancel created');
  }

  // ---------- Billing basics ----------
  r = await api('/v1/billing/plans');
  assert(r.data.ok && r.data.plans.length === 4 && r.data.plans.some((p) => p.id === 'pro' && p.web && p.web.sitePages === 50000), 'billing plans expose web limits');
  r = await api('/v1/billing/me', { token: owner.token });
  assert(r.data.ok && r.data.plan === 'free', 'billing/me returns current plan');
  r = await api('/v1/billing/redeem', { method: 'POST', token: owner.token, body: { licenseKey: 'bad-key' } });
  assert(r.res.status === 400 && r.data.error === 'invalid_license_key', 'invalid license key rejected');

  // ---------- Signed Creem webhook -> pro plan ----------
  if (CREEM_WEBHOOK_SECRET) {
    const nowIso = new Date().toISOString();
    const futureIso = new Date(Date.now() + 30 * 86400 * 1000).toISOString();
    const subId = `sub_smoke_${stamp}`;
    const obj = {
      id: `chk_smoke_${stamp}`, object: 'checkout', status: 'completed',
      metadata: { user_id: owner.userId, plan: 'pro', cycle: 'monthly' },
      customer: { id: `cust_smoke_${stamp}`, object: 'customer', email: owner.email },
      product: { id: 'prod_smoke_pro_monthly' },
      subscription: { id: subId, object: 'subscription', status: 'active', current_period_start_date: nowIso, current_period_end_date: futureIso, metadata: { user_id: owner.userId, plan: 'pro', cycle: 'monthly' } },
      order: { id: `ord_smoke_${stamp}`, amount: 900, amount_paid: 900, currency: 'usd', status: 'paid' },
    };
    const payload = JSON.stringify({ id: `evt_smoke_${stamp}`, eventType: 'checkout.completed', created_at: Date.now(), object: obj });
    const sig = signCreem(payload, CREEM_WEBHOOK_SECRET);
    r = await api('/v1/billing/webhook', { method: 'POST', body: payload, headers: { 'content-type': 'application/json', 'creem-signature': sig } });
    assert(r.data.ok && r.data.received === true, 'signed Creem webhook accepted');
    r = await api('/v1/billing/me', { token: owner.token });
    assert(r.data.ok && r.data.plan === 'pro', 'Creem checkout webhook upgrades user to pro');
    const bad = JSON.stringify({ id: `evt_bad_${stamp}`, eventType: 'checkout.completed', object: { metadata: { user_id: owner.userId, plan: 'team' } } });
    r = await api('/v1/billing/webhook', { method: 'POST', body: bad, headers: { 'content-type': 'application/json', 'creem-signature': 'deadbeef' } });
    assert(r.res.status === 400 && r.data.error === 'invalid_signature', 'bad Creem signature rejected');
  } else {
    console.log('- skipped signed webhook check (no CREEM_WEBHOOK_SECRET)');
  }

  // ---------- License redeem -> team plan + team members ----------
  if (LICENSE_ADMIN_TOKEN) {
    r = await api('/admin/license/issue', { method: 'POST', token: LICENSE_ADMIN_TOKEN, body: { plan: 'team', days: 30, label: `web-smoke-${stamp}` } });
    assert(r.data.ok && r.data.licenseKey, 'admin can issue a team license');
    const key = r.data.licenseKey;
    r = await api('/v1/billing/redeem', { method: 'POST', token: owner.token, body: { licenseKey: key } });
    assert(r.data.ok && r.data.plan === 'team', 'license redeem upgrades user to team');
    r = await api('/v1/billing/redeem', { method: 'POST', token: viewer.token, body: { licenseKey: key } });
    assert(r.res.status === 409 && r.data.error === 'license_already_redeemed', 'license cannot be redeemed by a second account');
    r = await api('/v1/web/overview', { token: owner.token });
    assert(r.data.plan === 'team' && r.data.limits.team === true && r.data.limits.monitors === 100, 'overview reflects team limits after redeem');

    r = await api(`/v1/web/team?projectId=${encodeURIComponent(projectId)}`, { token: owner.token });
    assert(r.data.ok && r.data.teamEnabled === true, 'team endpoint enabled on team plan');
    r = await api('/v1/web/team', { method: 'POST', token: owner.token, body: { projectId, email: viewer.email, role: 'editor' } });
    assert(r.res.status === 201 && r.data.ok && r.data.members && r.data.members.some((m) => m.email === viewer.email && m.role === 'editor'), 'team member added by email');
    r = await api(`/v1/web/team?projectId=${encodeURIComponent(projectId)}`, { token: owner.token });
    assert(r.data.ok && r.data.members.some((m) => m.email === viewer.email && m.role === 'editor'), 'team members list contains added member');
    const memberId = r.data.members.find((m) => m.email === viewer.email).id;
    r = await api(`/v1/web/team?projectId=${encodeURIComponent(projectId)}&id=${encodeURIComponent(memberId)}`, { method: 'DELETE', token: owner.token });
    assert(r.data.ok && r.data.deleted === true, 'team member removed');
  } else {
    console.log('- skipped license/team check (no LICENSE_ADMIN_TOKEN)');
  }

  // ---------- Monitors: single page ----------
  r = await api('/v1/web/monitors', { method: 'POST', token: owner.token, body: { name: 'Homepage', url: 'https://craftisle.com/', kind: 'single', frequency: 'daily', runNow: true } });
  assert(r.res.status === 201 && r.data.ok && r.data.monitor && r.data.initialRun, 'single-page monitor created with initial run');
  assert(r.data.initialRun.status === 'ok' && r.data.initialRun.score > 0, 'single-page monitor initial run scored');
  const monId = r.data.monitor.id;
  r = await api('/v1/web/monitors', { token: owner.token });
  assert(r.data.ok && r.data.monitors.some((m) => m.id === monId) && r.data.runs.length >= 1, 'monitor list includes runs');
  r = await api(`/v1/web/monitors/${monId}`, { method: 'PATCH', token: owner.token, body: { enabled: false } });
  assert(r.data.ok && r.data.monitor.enabled === false, 'monitor can be paused');
  r = await api(`/v1/web/monitors/${monId}/run`, { method: 'POST', token: owner.token });
  assert(r.data.ok && r.data.run && r.data.run.status === 'ok', 'monitor run-now works');
  r = await api(`/v1/web/monitors/${monId}/runs`, { token: owner.token });
  assert(r.data.ok && r.data.runs.length >= 2, 'monitor run history records each run');

  // ---------- Monitors: site kind ----------
  r = await api('/v1/web/monitors', { method: 'POST', token: owner.token, body: { name: 'Site watch', url: 'https://craftisle.com/', kind: 'site', frequency: 'weekly', runNow: true, config: { mode: 'crawl', maxPages: 2, maxDepth: 0, skipQuery: true } } });
  assert(r.res.status === 201 && r.data.ok && r.data.monitor && r.data.monitor.kind === 'site', 'site monitor created');
  const siteMonId = r.data.monitor.id;
  const childSiteId = r.data.initialRun && r.data.initialRun.siteScanId;
  assert(!!childSiteId, 'site monitor creates a child site scan');
  r = await waitSiteScan(owner.token, childSiteId);
  assert(r.data.siteScan && ['done', 'partial'].includes(r.data.siteScan.status), 'site monitor child scan completes');
  await sleep(300);
  r = await api(`/v1/web/monitors/${siteMonId}`, { token: owner.token });
  assert(r.data.ok && r.data.monitor.lastStatus && r.data.monitor.lastScore != null, 'site monitor receives scan result writeback');
  r = await api(`/v1/web/monitors/${siteMonId}`, { method: 'DELETE', token: owner.token });
  assert(r.data.ok && r.data.deleted === true, 'site monitor deleted');
  r = await api(`/v1/web/monitors/${monId}`, { method: 'DELETE', token: owner.token });
  assert(r.data.ok && r.data.deleted === true, 'single monitor deleted');

  // ---------- Cleanup test scans ----------
  r = await api(`/v1/web/site-scans/${siteId}`, { method: 'DELETE', token: owner.token });
  assert(r.data.ok === true, 'site scan deleted');
  r = await api(`/v1/web/scans/${userScanId}?key=${encodeURIComponent(owner.token)}`, { method: 'DELETE', token: owner.token });
  assert(r.data.ok === true, 'web scan deleted');

  console.log(`\nALL PASSED: ${passed} assertions`);
}

main().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
