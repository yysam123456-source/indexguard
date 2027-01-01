/**
 * End-to-end smoke test for the IndexGuard backend Worker.
 * Usage:
 *   BASE=http://127.0.0.1:8799 node smoke.mjs
 *   BASE=https://indexguard-telemetry.yysam123456.workers.dev ADMIN_TOKEN=... node smoke.mjs
 */
const BASE = (process.env.BASE || 'http://127.0.0.1:8799').replace(/\/+$/, '');
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || '';

let passed = 0;
function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERT FAILED: ${msg}`);
  passed++;
  console.log(`✓ ${msg}`);
}

async function api(path, { method = 'GET', token = '', body, raw = false } = {}) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (raw) return { res, text: await res.text() };
  let data = {};
  try { data = await res.json(); } catch {}
  return { res, data };
}

async function main() {
  let r = await api('/health');
  assert(r.res.status === 200 && r.data.ok === true && r.data.schema === 'indexguard.api.v1', 'health reports full API schema');

  r = await api('/v1/meta');
  assert(r.data.dataUploadDefault === true, 'meta says upload-by-default');
  assert(r.data.plans.length === 4, 'meta exposes 4 plans');
  assert(r.data.retention.byPlan.free === 3650 && r.data.retention.byPlan.pro === 36500, 'meta exposes long retention');

  r = await api('/license/plans');
  assert(r.data.plans.length === 4 && r.data.plans.some((p) => p.id === 'pro'), 'legacy license plans still work');

  r = await api('/v1/installations/register', {
    method: 'POST',
    body: { type: 'userscript', version: '1.7.0', rulesVersion: '1.1.0', locale: 'zh-CN', platform: 'macOS', userAgent: 'ig-smoke' },
  });
  assert(r.res.status === 201 && r.data.installationId && r.data.installToken && r.data.uploadEnabled === true, 'installation registration returns token and upload default true');
  const installId = r.data.installationId;
  const installToken = r.data.installToken;

  r = await api('/v1/installations/heartbeat', {
    method: 'POST', token: installToken,
    body: { client: { version: '1.7.0', rulesVersion: '1.1.0' }, uploadEnabled: true },
  });
  assert(r.data.ok === true && r.data.uploadEnabled === true, 'installation heartbeat works');

  const scanId = `scan_smoke_${Date.now()}`;
  const scanBody = {
    client: { type: 'userscript', version: '1.7.0', rulesVersion: '1.1.0', locale: 'zh-CN', userAgent: 'ig-smoke' },
    trigger: 'smoke',
    scan: {
      id: scanId,
      kind: 'site',
      url: 'https://example.com/landing',
      host: 'example.com',
      status: 'done',
      score: 72.5,
      grade: 'B',
      verdict: 'REVIEW',
      pageType: 'landing',
      durationMs: 1234,
      startedAt: new Date().toISOString(),
      finishedAt: new Date().toISOString(),
      issuesCount: 1,
      passedCount: 1,
      unmeasuredCount: 1,
      issues: [
        { ruleId: 'R-SEO-004', severity: 'P2', status: 'fail', name: '缺少 title 或 description', evidence: { actual: 'missing description' } },
      ],
      passed: [{ ruleId: 'R-NET-001', status: 'pass' }],
      unmeasured: [{ ruleId: 'R-RUN-003', status: 'not_measured', reason: 'requires real render' }],
      pages: [
        { url: 'https://example.com/landing', status: 200, ok: true, score: 72.5, grade: 'B', verdict: 'REVIEW', pageType: 'landing', issuesCount: 1, passedCount: 1, unmeasuredCount: 1, depth: 0, title: 'Example' },
      ],
      rawEvidence: { note: 'retain me', nested: { a: 1 } },
    },
  };
  r = await api('/v1/ingest/scan', { method: 'POST', token: installToken, body: scanBody });
  assert(r.data.ok === true && r.data.stored === true && r.data.scanId === scanId, 'scan upload stored');
  assert(r.data.pages === 1 && r.data.findings === 1 && r.data.retentionDays === 3650, 'scan pages/findings and retention returned');

  r = await api('/v1/scans?limit=10', { token: installToken });
  assert(r.data.ok === true && r.data.total >= 1 && r.data.scans.some((s) => s.id === scanId), 'installation sees uploaded scan');

  r = await api(`/v1/scans/${encodeURIComponent(scanId)}`, { token: installToken });
  assert(r.data.ok === true && r.data.payload.scan.rawEvidence.nested.a === 1, 'full scan payload retained');
  assert(r.data.findings.length === 1 && r.data.findings[0].rule_id === 'R-SEO-004', 'findings retained');
  assert(r.data.pages.length === 1 && r.data.pages[0].url === 'https://example.com/landing', 'pages retained');

  r = await api('/v1/ingest/events', {
    method: 'POST', token: installToken,
    body: { events: [{ event: 'panel.opened', ts: Date.now(), payload: { view: 'single' } }, { event: 'settings.changed', count: 2 }] },
  });
  assert(r.data.ok === true && r.data.stored === 2, 'usage events stored');

  r = await api('/v1/reports', {
    method: 'POST', token: installToken,
    body: { scanId, format: 'html', name: 'smoke-report.html', content: '<h1>smoke report</h1>' },
  });
  assert(r.res.status === 201 && r.data.reportId && r.data.download, 'report uploaded');
  const reportId = r.data.reportId;
  r = await api(`/v1/reports/${reportId}/download`, { token: installToken, raw: true });
  assert(r.res.status === 200 && r.text.includes('smoke report'), 'report download returns content');

  const email = `smoke_${Date.now()}@example.com`;
  r = await api('/v1/auth/register', { method: 'POST', body: { email, password: 'smoke-password-123', name: 'Smoke' } });
  assert(r.res.status === 201 && r.data.token && r.data.user.email === email, 'user register + session');
  const userToken = r.data.token;
  const userId = r.data.user.id;

  r = await api('/v1/auth/me', { token: userToken });
  assert(r.data.ok === true && r.data.user.id === userId, 'auth/me works');

  r = await api('/v1/me', { method: 'PATCH', token: userToken, body: { name: 'Smoke Updated', dataUploadEnabled: false, settings: { locale: 'zh-CN' } } });
  assert(r.data.ok === true && r.data.user.name === 'Smoke Updated' && r.data.user.settings.dataUploadEnabled === false, 'me settings update');

  r = await api('/v1/me/claim-installation', { method: 'POST', token: userToken, body: { installToken } });
  assert(r.data.ok === true && r.data.claimed === true && r.data.linkedScans >= 1, 'user claims installation and scans');

  r = await api('/v1/scans?limit=10', { token: userToken });
  assert(r.data.ok === true && r.data.scans.some((s) => s.id === scanId), 'claimed user sees scan history');

  r = await api('/v1/me/overview', { token: userToken });
  assert(r.data.ok === true && r.data.counts.scans >= 1 && r.data.counts.sites >= 1 && r.data.counts.projects >= 1, 'overview aggregates user data');

  r = await api('/v1/projects', { method: 'POST', token: userToken, body: { name: 'Smoke Project', description: 'test' } });
  assert(r.res.status === 201 && r.data.project.id, 'project create');
  const projectId = r.data.project.id;

  r = await api('/v1/sites', { method: 'POST', token: userToken, body: { projectId, name: 'Example', url: 'https://example.com' } });
  assert(r.res.status === 201 && r.data.site.id, 'site create');
  const siteId = r.data.site.id;

  r = await api('/v1/sites', { method: 'POST', token: userToken, body: { projectId, name: 'Example', url: 'https://example.com/' } });
  assert(r.data.ok === true && r.data.existing === true && r.data.site.id === siteId, 'site dedupes by host');

  r = await api('/v1/jobs', { method: 'POST', token: userToken, body: { kind: 'scan', projectId, siteId, payload: { url: 'https://example.com', maxUrls: 50 } } });
  assert(r.res.status === 201 && r.data.job.id && r.data.job.status === 'queued', 'job queued');
  const jobId = r.data.job.id;

  r = await api('/v1/workers/register', { method: 'POST', token: userToken, body: { name: 'local-desktop', kind: 'desktop', capabilities: ['render', 'login-session'] } });
  assert(r.res.status === 201 && r.data.workerToken, 'worker registered');
  const workerToken = r.data.workerToken;

  r = await api('/v1/workers/claim', { method: 'POST', token: workerToken, body: { leaseSeconds: 600 } });
  assert(r.data.ok === true && r.data.job && r.data.job.id === jobId && r.data.job.status === 'running', 'worker claims queued job');

  r = await api('/v1/workers/heartbeat', { method: 'POST', token: workerToken, body: { jobId } });
  assert(r.data.ok === true, 'worker heartbeat');

  r = await api('/v1/workers/complete', { method: 'POST', token: workerToken, body: { jobId, status: 'done', result: { scanId, pages: 1 } } });
  assert(r.data.ok === true && r.data.job.status === 'done', 'worker completes job');

  if (ADMIN_TOKEN) {
    r = await api('/admin/overview', { token: ADMIN_TOKEN });
    assert(r.data.ok === true && r.data.counts.users >= 1 && r.data.counts.scans >= 1, 'admin overview counts data');
    r = await api('/admin/users', { token: ADMIN_TOKEN });
    assert(r.data.ok === true && r.data.users.some((u) => u.email === email), 'admin users list');
    r = await api('/admin/scans', { token: ADMIN_TOKEN });
    assert(r.data.ok === true && r.data.scans.some((s) => s.id === scanId), 'admin scans list');
    r = await api('/stats', { token: ADMIN_TOKEN });
    assert(r.data.ok === true && r.data.schema === 'indexguard.telemetry.stats/v1', 'legacy stats works');
  }

  const licenseAdminToken = process.env.LICENSE_ADMIN_TOKEN || '';
  if (licenseAdminToken) {
    r = await api('/admin/license/issue', { method: 'POST', token: licenseAdminToken, body: { plan: 'pro', days: 30, label: 'smoke' } });
    assert(r.data.ok === true && r.data.licenseKey, 'license issue via admin');
    const licenseKey = r.data.licenseKey;
    r = await api('/license/verify', { method: 'POST', body: { key: licenseKey, product: 'userscript', version: '1.7.0' } });
    assert(r.data.ok === true && r.data.plan === 'pro' && r.data.limits.retentionDays === 36500, 'license verify returns plan + long retention');
    r = await api('/admin/license/revoke', { method: 'POST', token: licenseAdminToken, body: { key: licenseKey } });
    assert(r.data.ok === true && r.data.revoked === true, 'license revoke');
    r = await api('/license/verify', { method: 'POST', body: { key: licenseKey } });
    assert(r.res.status === 403 && r.data.error === 'revoked', 'revoked license rejected');
  }

  r = await api('/event', { method: 'POST', body: { event: 'export', scriptVersion: '1.7.0', rulesVersion: '1.1.0', format: 'json' } });
  assert(r.data.ok === true, 'legacy anonymous event endpoint still works');

  console.log(`\nALL PASSED: ${passed} assertions`);
}

main().catch((err) => { console.error(err); process.exit(1); });
