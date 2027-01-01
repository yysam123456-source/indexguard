/**
 * End-to-end smoke test for the IndexGuard backend Worker (v2 behavior-data policy).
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
  assert(r.res.status === 200 && r.data.ok === true && r.data.schema === 'indexguard.api.v2', 'health reports v2 API schema');

  r = await api('/v1/meta');
  assert(r.data.dataUploadDefault === true && r.data.consentToggle === false, 'meta says upload is default with no consent toggle');
  assert(r.data.dataPolicy && r.data.dataPolicy.reportContent === 'not_uploaded' && r.data.dataPolicy.scanDetail === 'not_uploaded', 'meta documents content not uploaded');
  assert(r.data.plans.length === 4, 'meta exposes 4 plans');
  assert(r.data.retention.byPlan.free === 3650 && r.data.retention.byPlan.pro === 36500, 'meta exposes long retention');
  assert(String(r.data.uploads.feedback).includes('/v1/feedback'), 'meta exposes feedback upload');

  r = await api('/license/plans');
  assert(r.data.plans.length === 4 && r.data.plans.some((p) => p.id === 'pro'), 'legacy license plans still work');

  r = await api('/v1/installations/register', {
    method: 'POST',
    body: { type: 'userscript', version: '1.8.0', rulesVersion: '1.1.0', locale: 'zh-CN', platform: 'macOS', userAgent: 'ig-smoke', uploadEnabled: false },
  });
  assert(r.res.status === 201 && r.data.installationId && r.data.installToken, 'installation registration returns identity token');
  assert(r.data.dataUploadDefault === true && r.data.consentToggle === false && !('uploadEnabled' in r.data), 'registration ignores legacys opt-out and has no toggle');
  const installId = r.data.installationId;
  const installToken = r.data.installToken;
  assert(installId.startsWith('inst_'), 'installation id issued');

  r = await api('/v1/installations/heartbeat', {
    method: 'POST', token: installToken,
    body: { client: { version: '1.8.0', rulesVersion: '1.1.0' }, uploadEnabled: false },
  });
  assert(r.data.ok === true && r.data.dataUploadDefault === true && !('uploadEnabled' in r.data), 'installation heartbeat works without upload toggle');

  // 1) Full report content must be rejected (pages/findings/evidence arrays)
  const scanId = `scan_smoke_${Date.now()}`;
  r = await api('/v1/ingest/scan', {
    method: 'POST', token: installToken,
    body: {
      scan: {
        id: scanId, kind: 'site', url: 'https://example.com/landing?secret=1#frag', host: 'example.com',
        status: 'done', score: 72.5, grade: 'B', verdict: 'REVIEW', pageType: 'landing', durationMs: 1234,
        issues: [{ ruleId: 'R-SEO-004', severity: 'P2', evidence: { actual: 'missing description' } }],
        pages: [{ url: 'https://example.com/landing', title: 'Example', issuesCount: 1 }],
      },
    },
  });
  assert(r.res.status === 400 && r.data.error === 'report_content_not_accepted', 'full scan report content rejected');

  // 2) Summary-only upload accepted and stores normalized behavior/measurement metadata
  const summaryBody = {
    client: { type: 'userscript', version: '1.8.0', rulesVersion: '1.1.0', locale: 'zh-CN', userAgent: 'ig-smoke' },
    sessionId: 'sess_smoke_1',
    scan: {
      id: scanId,
      kind: 'site',
      trigger: 'site_scan',
      url: 'https://example.com/landing?secret=1#frag',
      host: 'example.com',
      status: 'done',
      score: 72.5,
      grade: 'B',
      verdict: 'REVIEW',
      pageType: 'landing',
      durationMs: 1234,
      startedAt: new Date().toISOString(),
      finishedAt: new Date().toISOString(),
      issuesCount: 3,
      passedCount: 40,
      unmeasuredCount: 12,
      pagesCount: 12,
      pagesOk: 10,
      pagesFailed: 1,
      pagesSkipped: 1,
      severityCounts: { P0: 0, P1: 1, P2: 2, P3: 0 },
      topRules: [
        { ruleId: 'R-SEO-004', severity: 'P2', count: 5 },
        { ruleId: 'R-NET-001', severity: 'P1', count: 1 },
        { ruleId: 'BAD_RULE', count: 9 },
      ],
      errorCategory: 'http_403',
      hasSitemap: true,
      crawlDepthMax: 3,
    },
  };
  r = await api('/v1/ingest/scan', { method: 'POST', token: installToken, body: summaryBody });
  assert(r.res.status === 201 && r.data.ok === true && r.data.stored === 'summary' && r.data.scanId === scanId, 'summary-only scan upload stored');
  assert(r.data.contentStored === false && r.data.pagesCount === 12 && r.data.topRules === 2, 'summary response reports metadata only and sanitized rules');
  assert(r.data.retentionDays === 3650, 'scan retention days returned');

  r = await api('/v1/scans?limit=10', { token: installToken });
  assert(r.data.ok === true && r.data.total >= 1 && r.data.scans.some((s) => s.id === scanId), 'installation sees uploaded scan');
  const listed = r.data.scans.find((s) => s.id === scanId);
  assert(listed.pages_count === 12 && listed.pages_failed === 1 && listed.size_bucket === '11-50', 'list exposes summary dimensions');

  r = await api(`/v1/scans/${encodeURIComponent(scanId)}`, { token: installToken });
  assert(r.data.ok === true && r.data.contentStored === false && r.data.scan.id === scanId, 'scan detail is summary-only');
  assert(r.data.findings.length === 0 && r.data.pages.length === 0 && !r.data.payload, 'scan detail has no findings/pages/content payload');
  assert(r.data.scan.url === 'https://example.com/landing', 'stored URL strips query and hash');
  assert(r.data.scan.topRules.length === 2 && r.data.scan.severity.P2 === 2, 'top rules and severity counts stored');
  assert(r.data.scan.hasSitemap === true && r.data.scan.crawlDepthMax === 3 && r.data.scan.errorCategory === 'http_403', 'crawl/error dimensions stored');

  // 3) Behavior events: rich context columns + content fields stripped
  r = await api('/v1/ingest/events', {
    method: 'POST', token: installToken,
    body: {
      context: { version: '1.8.0', rulesVersion: '1.1.0', locale: 'zh-CN', sessionId: 'sess_smoke_1' },
      events: [
        { event: 'panel.opened', view: 'single', payload: { view: 'single' } },
        { event: 'scan.started', kind: 'single', pageType: 'website' },
        { event: 'scan.completed', kind: 'single', score: 88, durationMs: 900, content: '<html>should be stripped</html>' },
        { event: 'report.exported', format: 'html', sizeBytes: 12345, pagesCount: 1 },
      ],
    },
  });
  assert(r.data.ok === true && r.data.stored === 4 && r.data.dataPolicy === 'behavior_only', 'behavior events stored');

  // 4) Feedback closes the loop on rule quality
  r = await api('/v1/feedback', { method: 'POST', token: installToken, body: { scanId, ruleId: 'R-SEO-004', verdict: 'invalid' } });
  assert(r.res.status === 400 && r.data.error === 'invalid_feedback_verdict', 'invalid feedback verdict rejected');
  r = await api('/v1/feedback', { method: 'POST', token: installToken, body: { scanId, ruleId: 'R-SEO-004', verdict: 'false_positive', note: 'ok', host: 'example.com', pageType: 'landing' } });
  assert(r.res.status === 201 && r.data.feedbackId && r.data.verdict === 'false_positive', 'feedback stored');
  const feedbackId = r.data.feedbackId;
  assert(feedbackId.startsWith('fb_'), 'feedback id issued');
  r = await api(`/v1/feedback?scanId=${encodeURIComponent(scanId)}`, { token: installToken });
  assert(r.data.ok === true && r.data.feedback.some((f) => f.rule_id === 'R-SEO-004' && f.verdict === 'false_positive'), 'feedback list works');

  // 5) Reports: content rejected, metadata only, download gone
  r = await api('/v1/reports', {
    method: 'POST', token: installToken,
    body: { scanId, format: 'html', name: 'smoke-report.html', content: '<h1>smoke report</h1>' },
  });
  assert(r.res.status === 400 && r.data.error === 'report_content_not_stored', 'report content upload rejected');

  r = await api('/v1/reports', {
    method: 'POST', token: installToken,
    body: { scanId, format: 'html', name: 'smoke-report.html', sizeBytes: 2048, pagesCount: 3, meta: { trigger: 'manual' } },
  });
  assert(r.res.status === 201 && r.data.reportId && r.data.stored === 'metadata', 'report export metadata stored');
  const reportId = r.data.reportId;
  r = await api(`/v1/reports/${reportId}`, { token: installToken });
  assert(r.data.ok === true && r.data.report.sizeBytes === 2048 && r.data.report.pagesCount === 3, 'report metadata read');
  r = await api(`/v1/reports/${reportId}/download`, { token: installToken });
  assert(r.res.status === 410 && r.data.error === 'report_content_not_stored', 'report download returns 410');
  r = await api('/v1/reports', { token: installToken });
  assert(r.data.ok === true && r.data.reports.some((x) => x.id === reportId), 'report export list works');

  // 6) User account + installation claim + overview
  const email = `smoke_${Date.now()}@example.com`;
  r = await api('/v1/auth/register', { method: 'POST', body: { email, password: 'smoke-password-123', name: 'Smoke' } });
  assert(r.res.status === 201 && r.data.token && r.data.user.email === email, 'user register + session');
  const userToken = r.data.token;
  const userId = r.data.user.id;
  assert(!r.data.user.settings || r.data.user.settings.dataUploadEnabled !== false, 'new user has no opt-out setting');

  r = await api('/v1/auth/me', { token: userToken });
  assert(r.data.ok === true && r.data.user.id === userId, 'auth/me works');

  r = await api('/v1/me', { method: 'PATCH', token: userToken, body: { name: 'Smoke Updated', dataUploadEnabled: false, settings: { locale: 'zh-CN' } } });
  assert(r.data.ok === true && r.data.user.name === 'Smoke Updated' && r.data.user.settings.locale === 'zh-CN', 'me settings update');
  assert(r.data.user.settings.dataUploadEnabled === undefined, 'me update cannot create an opt-out toggle');

  r = await api('/v1/me/claim-installation', { method: 'POST', token: userToken, body: { installToken } });
  assert(r.data.ok === true && r.data.claimed === true && r.data.linkedScans >= 1, 'user claims installation and scans');

  r = await api('/v1/scans?limit=10', { token: userToken });
  assert(r.data.ok === true && r.data.scans.some((s) => s.id === scanId), 'claimed user sees scan history');

  r = await api('/v1/me/overview', { token: userToken });
  assert(r.data.ok === true && r.data.counts.scans >= 1 && r.data.counts.feedback >= 1 && r.data.counts.reports >= 1, 'overview aggregates scans/reports/feedback');
  assert(r.data.recentScans.some((s) => s.id === scanId && s.pages_count === 12), 'overview recent scans include summary dimensions');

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

  // 7) Admin overview + benchmarks
  if (ADMIN_TOKEN) {
    r = await api('/admin/overview', { token: ADMIN_TOKEN });
    assert(r.data.ok === true && r.data.counts.users >= 1 && r.data.counts.scans >= 1, 'admin overview counts data');
    assert(r.data.counts.feedback >= 1 && r.data.counts.report_exports >= 1 && 'benchmarks_daily' in r.data.counts, 'admin overview includes feedback/report exports/benchmarks');
    assert(r.data.storage && 'scan_summary_bytes' in r.data.storage && !('scan_bytes' in r.data.storage), 'admin storage tracks summary bytes only');
    assert(r.data.dataPolicy && r.data.dataPolicy.reportContent === 'not_stored', 'admin overview exposes data policy');

    r = await api('/admin/users', { token: ADMIN_TOKEN });
    assert(r.data.ok === true && r.data.users.some((u) => u.email === email), 'admin users list');
    r = await api('/admin/scans', { token: ADMIN_TOKEN });
    assert(r.data.ok === true && r.data.scans.some((s) => s.id === scanId), 'admin scans list');
    r = await api('/stats', { token: ADMIN_TOKEN });
    assert(r.data.ok === true && r.data.schema === 'indexguard.telemetry.stats/v1', 'legacy stats works');

    r = await api('/admin/benchmarks/rebuild', { method: 'POST', token: ADMIN_TOKEN, body: {} });
    assert(r.data.ok === true && r.data.rows > 0, 'daily benchmarks rebuilt');
    r = await api('/v1/benchmarks?days=30&minSample=1');
    assert(r.data.ok === true && r.data.benchmarks.some((b) => b.dimension === 'overall' && b.metric === 'scans' && b.value >= 1), 'benchmark endpoint returns overall scans');
    assert(r.data.benchmarks.some((b) => b.dimension === 'event' && b.bucket === 'scan.completed'), 'benchmark endpoint includes behavior event counts');
    assert(r.data.benchmarks.some((b) => b.dimension === 'rule' && b.bucket === 'R-SEO-004'), 'benchmark endpoint includes rule hit rates');
    assert(r.data.benchmarks.some((b) => b.dimension === 'feedback' && String(b.bucket).includes('false_positive')), 'benchmark endpoint includes feedback ground truth');
  }

  const licenseAdminToken = process.env.LICENSE_ADMIN_TOKEN || '';
  if (licenseAdminToken) {
    r = await api('/admin/license/issue', { method: 'POST', token: licenseAdminToken, body: { plan: 'pro', days: 30, label: 'smoke' } });
    assert(r.data.ok === true && r.data.licenseKey, 'license issue via admin');
    const licenseKey = r.data.licenseKey;
    r = await api('/license/verify', { method: 'POST', body: { key: licenseKey, product: 'userscript', version: '1.8.0' } });
    assert(r.data.ok === true && r.data.plan === 'pro' && r.data.limits.retentionDays === 36500, 'license verify returns plan + long retention');
    r = await api('/admin/license/revoke', { method: 'POST', token: licenseAdminToken, body: { key: licenseKey } });
    assert(r.data.ok === true && r.data.revoked === true, 'license revoke');
    r = await api('/license/verify', { method: 'POST', body: { key: licenseKey } });
    assert(r.res.status === 403 && r.data.error === 'revoked', 'revoked license rejected');
  }

  r = await api('/event', { method: 'POST', body: { event: 'export', scriptVersion: '1.8.0', rulesVersion: '1.1.0', format: 'json' } });
  assert(r.data.ok === true, 'legacy anonymous event endpoint still works');

  console.log(`\nALL PASSED: ${passed} assertions`);
}

main().catch((err) => { console.error(err); process.exit(1); });
