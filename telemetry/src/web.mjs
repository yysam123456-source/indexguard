// IndexGuard Web workbench backend: server-side single/site scans, monitors, shares, teams, billing hooks.
// Everything here runs on Cloudflare Workers + D1 without requiring any client download.
import { RULES_DOC, THRESHOLDS_DOC, evaluate, RULES_VERSION, FIX_TEMPLATES } from './engine.mjs';
import { probeUrl, discoverSiteUrls, isPublicUrl, normalizeHttpUrl, parseRobots, parseSitemap, isDisallowedByRobots, fetchDocument, extractHtml, countCjk } from './probe.mjs';
import { buildDiagnosis } from './diagnosis.mjs';

// 把浏览器运行期探测到的指标（runtime / perf / gdir 三个子对象）合进服务端静态 metrics。
// 只认这三个子对象，避免调用方覆盖 http/content/seo 等服务端已实测的字段。
function mergeRuntimeMetrics(base, patch) {
  const out = JSON.parse(JSON.stringify(base || {}));
  if (!patch || typeof patch !== 'object') return out;
  let touched = 0;
  for (const section of ['runtime', 'perf', 'gdir']) {
    const src = patch[section];
    if (!src || typeof src !== 'object' || Array.isArray(src)) continue;
    out[section] = out[section] && typeof out[section] === 'object' ? out[section] : {};
    for (const [k, v] of Object.entries(src)) {
      if (v === undefined) continue;
      if (['string', 'number', 'boolean'].includes(typeof v) || v === null) { out[section][k] = v; touched += 1; }
    }
  }
  // 另外两个静态探针没采集、但浏览器侧能如实观测的标量字段（白名单）
  if (patch.http && typeof patch.http.tlsExpiryDays === 'number') { out.http = out.http || {}; out.http.tlsExpiryDays = patch.http.tlsExpiryDays; touched += 1; }
  if (patch.content && typeof patch.content.dynamicChunk404 === 'number') { out.content = out.content || {}; out.content.dynamicChunk404 = patch.content.dynamicChunk404; touched += 1; }
  out.meta = out.meta || {};
  out.meta.runtimeMerged = touched;
  return out;
}

const PLAN_LIMITS = {
  free: { sitePages: 50, defaultSitePages: 50, monitors: 1, concurrentSite: 1, siteScansPerDay: 5, singlePerHour: 60, team: false, priceMonthly: 0, priceYearly: 0 },
  pro: { sitePages: 50000, defaultSitePages: 10000, monitors: 25, concurrentSite: 3, siteScansPerDay: 50, singlePerHour: 600, team: false, priceMonthly: 900, priceYearly: 7900 },
  team: { sitePages: 50000, defaultSitePages: 10000, monitors: 100, concurrentSite: 10, siteScansPerDay: 200, singlePerHour: 1200, team: true, priceMonthly: 2900, priceYearly: 29000 },
  enterprise: { sitePages: 50000, defaultSitePages: 10000, monitors: 500, concurrentSite: 30, siteScansPerDay: 1000, singlePerHour: 3000, team: true, priceMonthly: null, priceYearly: null },
};
const FREQ_MS = { '6h': 21600000, daily: 86400000, weekly: 604800000 };
const SITE_STATUS_ACTIVE = new Set(['queued', 'discovering', 'running']);
const BATCH_RULE_IDS = new Set(RULES_DOC.rules.filter((r) => r.scope === 'batch').map((r) => r.id));

function timingSafeEqualStr(a, b) {
  const x = String(a || ''); const y = String(b || '');
  if (x.length !== y.length) return false;
  let d = 0; for (let i = 0; i < x.length; i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return d === 0;
}
function toHex(buf) { return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join(''); }
async function hmacHex(secret, text) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return toHex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)));
}
function cleanTags(list) {
  if (!Array.isArray(list)) return [];
  return list.map((x) => String(x || '').trim().slice(0, 120)).filter(Boolean).slice(0, 20);
}

export function createWeb(ctx) {
  const {
    json, readJsonBody, resolveAuth, requireUserAuth, authUserId, authInstallationId, getUserPlan, LICENSE_PLANS,
    cleanText, cleanId, cleanInt, cleanVersion, nowIso, addDays, randomHex, sha256Hex, jsonText, safeJson,
    ensureSiteForUser, ensureDefaultProject, sanitizeUrlForStorage, hostFromUrl, originFromUrl,
    retentionDaysForPlan, normalizeTopRules, cleanString, PAGE_TYPES, GRADES, VERDICTS,
  } = ctx;

  async function optionalAuth(request, env) { try { return await resolveAuth(request, env); } catch (e) { return null; } }
  function limitsForPlan(planId) { return PLAN_LIMITS[planId] || PLAN_LIMITS.free; }
  function dayStartIso() { return nowIso().slice(0, 10) + 'T00:00:00.000Z'; }

  async function insertEvent(env, userId, event, payload, expiresAt = null, extra = {}) {
    const now = nowIso();
    try {
      await env.DB.prepare(
        `INSERT INTO events(id, installation_id, user_id, event, payload_json, session_id, client_version, rules_version, plan, locale, country, created_at, expires_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`
      ).bind(
        `evt_${crypto.randomUUID()}`, extra.installationId || null, userId || null, event, jsonText(payload || {}, 4000),
        null, 'web-1.0.0', RULES_VERSION, extra.plan || 'free', extra.locale || 'web', extra.country || null, now, expiresAt
      ).run();
    } catch (e) { console.error('insertEvent failed', e); }
  }

  async function insertScanSummary(env, opts) {
    const now = opts.createdAt || nowIso();
    const plan = opts.plan || 'free';
    const expiresAt = addDays(now, retentionDaysForPlan(plan));
    const severity = opts.severity || {};
    const topRules = normalizeTopRules(opts.topRules || []);
    try {
      await env.DB.prepare(
        `INSERT INTO scans(id, user_id, installation_id, project_id, site_id, kind, trigger_source, url, host, status,
           score, grade, verdict, page_type, rules_version, script_version, issues_count, passed_count, unmeasured_count,
           severity_json, duration_ms, pages_count, pages_ok, pages_failed, pages_skipped, size_bucket, top_rules_json,
           error_category, has_sitemap, crawl_depth_max, started_at, finished_at, client_ts, created_at, expires_at, country, user_agent)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
      ).bind(
        opts.id || `scan_${crypto.randomUUID()}`, opts.userId || null, opts.installationId || null, opts.projectId || null, opts.siteId || null,
        opts.kind || 'single', opts.triggerSource || 'web', opts.url || null, opts.host || null, opts.status || 'done',
        Number.isFinite(opts.score) ? opts.score : null, opts.grade || '', opts.verdict || '', opts.pageType || 'unknown',
        RULES_VERSION, 'web-1.0.0', opts.issuesCount || 0, opts.passedCount || 0, opts.unmeasuredCount || 0,
        jsonText(severity, 2000), opts.durationMs || 0, opts.pagesCount || 1, opts.pagesOk ?? opts.pagesCount ?? 1,
        opts.pagesFailed || 0, opts.pagesSkipped || 0, opts.sizeBucket || '1', jsonText(topRules, 4000),
        opts.errorCategory || null, opts.hasSitemap == null ? null : (opts.hasSitemap ? 1 : 0), opts.crawlDepthMax ?? null,
        opts.startedAt || now, opts.finishedAt || now, null, now, expiresAt, opts.country || null, 'web-1.0.0'
      ).run();
    } catch (e) { console.error('insertScanSummary failed', e); }
  }

  function severityFromIssues(issues) {
    const out = {};
    for (const it of issues || []) {
      const s = it.severity || 'other';
      out[s] = (out[s] || 0) + 1;
    }
    return out;
  }
  function topRulesFromIssues(issues) {
    const map = new Map();
    for (const it of issues || []) {
      const cur = map.get(it.ruleId) || { ruleId: it.ruleId, severity: it.severity || 'other', count: 0 };
      cur.count += 1; map.set(it.ruleId, cur);
    }
    return [...map.values()].sort((a, b) => b.count - a.count);
  }
  function gradeFromScore(score) { return score >= 80 ? 'A' : score >= 65 ? 'B' : score >= 50 ? 'C' : 'D'; }
  function publicWebScan(row, withReport = true) {
    if (!row) return null;
    const out = {
      id: row.id, userId: row.user_id || null, url: row.url, finalUrl: row.final_url || row.url, host: row.host || '',
      pageType: row.page_type, status: row.status, score: row.score, grade: row.grade || '', verdict: row.verdict || '',
      issuesCount: row.issues_count || 0, passedCount: row.passed_count || 0, unmeasuredCount: row.unmeasured_count || 0,
      coveragePct: row.coverage_pct || 0, triggerSource: row.trigger_source || 'web', durationMs: row.duration_ms || 0,
      errorCategory: row.error_category || null, isPublic: !!row.is_public, shareToken: row.is_public ? row.share_token : null,
      createdAt: row.created_at, expiresAt: row.expires_at || null,
    };
    if (withReport) {
      out.report = safeJson(row.report_json, null);
      out.diagnostics = safeJson(row.diagnostics_json, {});
      out.metrics = out.report && out.report.metrics ? out.report.metrics : safeJson(row.diagnostics_json, {}).metrics || null;
    }
    return out;
  }
  function publicSiteScan(row, includeSummary = true) {
    if (!row) return null;
    const out = {
      id: row.id, userId: row.user_id, projectId: row.project_id || null, siteId: row.site_id || null, name: row.name || '',
      url: row.url, host: row.host || '', mode: row.mode, status: row.status, config: safeJson(row.config_json, {}),
      discoveredCount: row.discovered_count || 0, pagesTotal: row.pages_total || 0, pagesDone: row.pages_done || 0,
      pagesOk: row.pages_ok || 0, pagesFailed: row.pages_failed || 0, pagesSkipped: row.pages_skipped || 0,
      currentUrl: row.current_url || null, avgScore: row.avg_score, grade: row.grade || '', verdict: row.verdict || '',
      issuesTotal: row.issues_total || 0, isPublic: !!row.is_public, shareToken: row.is_public ? row.share_token : null,
      siteMeta: safeJson(row.site_meta_json, {}), error: row.error || null, monitorId: row.monitor_id || null,
      createdAt: row.created_at, startedAt: row.started_at || null, finishedAt: row.finished_at || null, updatedAt: row.updated_at,
      expiresAt: row.expires_at || null,
    };
    if (includeSummary) out.summary = safeJson(row.summary_json, {});
    return out;
  }
  function creemProductFor(env, plan, cycle) {
    const suffix = cycle === 'yearly' ? 'YEARLY' : 'MONTHLY';
    const key = `CREEM_PRODUCT_${plan.toUpperCase()}_${suffix}`;
    const fallback = cycle === 'monthly' ? env[`CREEM_PRODUCT_${plan.toUpperCase()}`] : '';
    return env[key] || fallback || '';
  }
  function creemConfigured(env) {
    if (!env.CREEM_API_KEY) return false;
    return ['pro', 'team'].every((plan) => ['monthly', 'yearly'].every((cycle) => !!creemProductFor(env, plan, cycle)));
  }
  function creemPlanForProduct(env, productId) {
    if (!productId) return null;
    for (const plan of ['pro', 'team']) {
      for (const cycle of ['monthly', 'yearly']) {
        if (creemProductFor(env, plan, cycle) === productId) return { plan, cycle };
      }
    }
    return null;
  }
  async function publicPlanInfo(env) {
    const plans = Object.keys(LICENSE_PLANS).map((id) => ({
      ...ctx.publicPlan(id),
      web: limitsForPlan(id),
      priceMonthlyCents: limitsForPlan(id).priceMonthly,
      priceYearlyCents: limitsForPlan(id).priceYearly,
    }));
    const checkoutAvailable = creemConfigured(env);
    return {
      plans,
      checkoutAvailable,
      portalAvailable: false,
      provider: 'creem',
      currency: 'usd',
      cycles: ['monthly', 'yearly'],
      earlyAccess: !checkoutAvailable,
      licenseRedemption: true,
    };
  }

  const CREEM_DEFAULT_API_BASE = 'https://api.creem.io';
  function creemApiBase(env) { return String(env.CREEM_API_BASE || CREEM_DEFAULT_API_BASE).replace(/\/+$/, ''); }
  async function creemRequest(env, method, path, body) {
    const opts = { method, headers: { 'x-api-key': env.CREEM_API_KEY, accept: 'application/json' } };
    if (body !== undefined && body !== null) {
      opts.headers['content-type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    let res;
    try { res = await fetch(creemApiBase(env) + path, opts); } catch (e) { return { ok: false, network: true, status: 0, data: null }; }
    let data = null; try { data = await res.json(); } catch (e) {}
    return { ok: res.ok, status: res.status, data: data || {} };
  }
  function creemError(data, fallback) {
    const e = data && data.error;
    if (typeof e === 'string') return cleanText(e, 300);
    if (e && typeof e === 'object') return cleanText(e.message || e.code || fallback, 300);
    return cleanText((data && data.message) || fallback, 300);
  }
  function idOf(v) { return v && typeof v === 'object' ? (v.id || '') : (v || ''); }
  function isoFromUnix(sec) { const n = Number(sec); return Number.isFinite(n) && n > 0 ? new Date(n * 1000).toISOString() : null; }
  function isoFromTime(v) {
    if (v === undefined || v === null || v === '') return null;
    if (typeof v === 'number') return isoFromUnix(v > 1e12 ? v / 1000 : v);
    const d = Date.parse(String(v));
    return Number.isFinite(d) ? new Date(d).toISOString() : null;
  }
  function publicSubscription(row) {
    if (!row) return null;
    return {
      provider: row.provider || 'creem', plan: row.plan || 'free', cycle: row.cycle || 'monthly', status: row.status || 'none',
      currentPeriodEnd: row.current_period_end || null, cancelAtPeriodEnd: !!row.cancel_at_period_end,
      hasSubscription: !!row.subscription_id, hasCustomer: !!row.customer_id, updatedAt: row.updated_at || null,
    };
  }
  async function getSubscriptionRow(env, userId) {
    try { return await env.DB.prepare('SELECT * FROM billing_subscriptions WHERE user_id = ? LIMIT 1').bind(userId).first(); } catch (e) { return null; }
  }
  async function getSubscriptionByCreem(env, subscriptionId, customerId) {
    try {
      if (subscriptionId) { const r = await env.DB.prepare('SELECT * FROM billing_subscriptions WHERE subscription_id = ? LIMIT 1').bind(subscriptionId).first(); if (r) return r; }
      if (customerId) { const r = await env.DB.prepare('SELECT * FROM billing_subscriptions WHERE customer_id = ? LIMIT 1').bind(customerId).first(); if (r) return r; }
    } catch (e) {}
    return null;
  }
  async function upsertSubscription(env, row) {
    const now = nowIso();
    const existing = await getSubscriptionRow(env, row.user_id);
    const merged = {
      user_id: row.user_id, provider: 'creem',
      customer_id: row.customer_id || (existing && existing.customer_id) || null,
      subscription_id: row.subscription_id || (existing && existing.subscription_id) || null,
      plan: row.plan || (existing && existing.plan) || 'free',
      cycle: row.cycle || (existing && existing.cycle) || 'monthly',
      status: row.status || (existing && existing.status) || 'none',
      current_period_end: row.current_period_end !== undefined ? row.current_period_end : ((existing && existing.current_period_end) || null),
      cancel_at_period_end: row.cancel_at_period_end !== undefined ? (row.cancel_at_period_end ? 1 : 0) : ((existing && existing.cancel_at_period_end) || 0),
    };
    if (existing) {
      await env.DB.prepare(
        `UPDATE billing_subscriptions SET provider = ?, customer_id = ?, subscription_id = ?, plan = ?, cycle = ?, status = ?,
           current_period_end = ?, cancel_at_period_end = ?, updated_at = ? WHERE user_id = ?`
      ).bind(merged.provider, merged.customer_id, merged.subscription_id, merged.plan, merged.cycle, merged.status, merged.current_period_end, merged.cancel_at_period_end, now, merged.user_id).run();
    } else {
      await env.DB.prepare(
        `INSERT INTO billing_subscriptions(user_id, provider, customer_id, subscription_id, plan, cycle, status, current_period_end, cancel_at_period_end, created_at, updated_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?)`
      ).bind(merged.user_id, merged.provider, merged.customer_id, merged.subscription_id, merged.plan, merged.cycle, merged.status, merged.current_period_end, merged.cancel_at_period_end, now, now).run();
    }
    return merged;
  }
  async function insertBillingEvent(env, opts) {
    try {
      await env.DB.prepare('INSERT INTO billing_events(id, user_id, provider, event_type, plan, amount_cents, currency, external_id, meta_json, created_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
        .bind(`bil_${crypto.randomUUID()}`, opts.userId || null, opts.provider || 'creem', opts.eventType || '', opts.plan || null, opts.amountCents ?? null, opts.currency || 'usd', opts.externalId || null, jsonText(opts.meta || {}, 2000), nowIso()).run();
    } catch (e) { console.error('insertBillingEvent', e); }
  }
  async function setUserPlan(env, userId, plan) {
    if (!userId || !LICENSE_PLANS[plan]) return;
    await env.DB.prepare('UPDATE users SET plan = ?, updated_at = ? WHERE id = ?').bind(plan, nowIso(), userId).run();
  }
  function effectivePlanForStatus(plan, status, periodEnd) {
    if (!LICENSE_PLANS[plan]) return 'free';
    const s = String(status || '').toLowerCase();
    if (s === 'active' || s === 'trialing' || s === 'past_due' || s === 'paid') return plan;
    if (s === 'scheduled_cancel') return (periodEnd && Date.parse(periodEnd) > Date.now()) ? plan : 'free';
    if (s === 'canceled' || s === 'expired' || s === 'unpaid' || s === 'paused' || s === 'refunded') return 'free';
    return plan;
  }
  function creemMeta(obj) {
    return (obj && obj.metadata) || (obj && obj.subscription && obj.subscription.metadata) || {};
  }
  function creemAmountInfo(obj) {
    const order = (obj && obj.order) || {};
    const tx = (obj && (obj.last_transaction || obj.transaction)) || {};
    const raw = order.amount_paid ?? order.amount ?? tx.amount_paid ?? tx.amount ?? obj.amount ?? obj.refund_amount ?? null;
    const n = Number(raw);
    const currency = order.currency || tx.currency || obj.currency || obj.refund_currency || 'usd';
    return { amountCents: Number.isFinite(n) ? n : null, currency: String(currency).toLowerCase().slice(0, 8) };
  }
  function creemPlanCycle(env, obj, existing, meta) {
    const productId = idOf(obj && obj.product) || (obj && obj.product && (obj.product.product_id || obj.product.id)) || (obj && obj.product_id) || (obj && obj.subscription && obj.subscription.product && obj.subscription.product.id) || (obj && obj.items && obj.items[0] && obj.items[0].product_id) || '';
    const mapped = creemPlanForProduct(env, productId);
    const m = meta || {};
    const rawPlan = m.plan || m.planId || '';
    const plan = (LICENSE_PLANS[rawPlan] && rawPlan !== 'free' && rawPlan !== 'enterprise') ? rawPlan : (mapped && mapped.plan) || (existing && existing.plan) || '';
    const rawCycle = m.cycle || '';
    const cycle = (rawCycle === 'yearly' || rawCycle === 'monthly') ? rawCycle : ((mapped && mapped.cycle) || (existing && existing.cycle) || 'monthly');
    const userId = m.user_id || m.userId || (existing && existing.user_id) || '';
    return { userId, plan, cycle };
  }
  async function applyCreemCheckout(env, checkout, source) {
    if (!checkout || checkout.status !== 'completed') return { applied: false };
    const meta = creemMeta(checkout);
    const subObj = checkout.subscription && typeof checkout.subscription === 'object' ? checkout.subscription : null;
    const subId = idOf(checkout.subscription) || idOf(subObj);
    const customerId = idOf(checkout.customer) || idOf(subObj && subObj.customer);
    let existing = null;
    try { existing = await getSubscriptionByCreem(env, subId, customerId); } catch (e) {}
    const pc = creemPlanCycle(env, checkout, existing, meta);
    let userId = pc.userId;
    let plan = pc.plan;
    if (!userId && existing) userId = existing.user_id;
    if (!plan && existing) plan = existing.plan;
    const cycle = pc.cycle;
    if (!userId || !LICENSE_PLANS[plan] || plan === 'free' || plan === 'enterprise') return { applied: false, userId, plan, cycle };
    const status = String((subObj && subObj.status) || 'active').toLowerCase();
    const periodEnd = subObj ? isoFromTime(subObj.current_period_end_date || subObj.next_transaction_date) : null;
    const isSameSub = existing && existing.subscription_id && subId && existing.subscription_id === subId && existing.plan === plan && existing.status === status && (existing.current_period_end || null) === (periodEnd || null);
    if (isSameSub) return { applied: false, userId, plan, cycle, alreadyActive: true };
    await upsertSubscription(env, {
      user_id: userId, customer_id: customerId || null, subscription_id: subId || null,
      plan, cycle, status, current_period_end: periodEnd, cancel_at_period_end: status === 'scheduled_cancel' ? 1 : 0,
    });
    const effective = effectivePlanForStatus(plan, status, periodEnd);
    await setUserPlan(env, userId, effective);
    if (source === 'sync') {
      const amt = creemAmountInfo(checkout);
      await insertBillingEvent(env, { userId, provider: 'creem', eventType: 'checkout.completed', plan, amountCents: amt.amountCents, currency: amt.currency, externalId: checkout.id || null, meta: { cycle, source: 'return_sync' } });
    }
    return { applied: true, plan: effective, checkoutPlan: plan, cycle, userId };
  }

  // ---------- billing (Creem) ----------
  async function handleBillingPlans(request, env) { return json({ ok: true, ...(await publicPlanInfo(env)) }); }
  async function handleBillingCheckout(request, env) {
    const { auth, error } = await requireUserAuth(request, env);
    if (error) return error;
    const { data, error: bodyErr } = await readJsonBody(request, 8 * 1024);
    if (bodyErr) return bodyErr;
    const plan = data.plan === 'pro' || data.plan === 'team' ? data.plan : '';
    if (!plan) return json({ ok: false, error: 'invalid_plan' }, 400);
    const cycle = data.cycle === 'yearly' ? 'yearly' : 'monthly';
    if (!creemConfigured(env)) {
      return json({
        ok: false, error: 'billing_not_configured',
        message: 'Creem checkout is not configured on this deployment yet. Redeem an early-access license key below or contact support.',
        licenseRedemption: '/v1/billing/redeem', plans: await publicPlanInfo(env),
      }, 503);
    }
    const existing = await getSubscriptionRow(env, auth.user.id);
    if (existing && existing.subscription_id && ['active', 'trialing', 'past_due', 'scheduled_cancel'].includes(existing.status)) {
      if (existing.plan === plan && existing.cycle === cycle) return json({ ok: false, error: 'already_subscribed', subscription: publicSubscription(existing) }, 409);
      return json({ ok: false, error: 'manage_existing_subscription', message: 'You already have an active subscription. Open the billing portal to change your plan or billing cycle.', subscription: publicSubscription(existing) }, 409);
    }
    const limits = limitsForPlan(plan);
    const amount = cycle === 'yearly' ? limits.priceYearly : limits.priceMonthly;
    if (!Number.isFinite(amount) || amount <= 0) return json({ ok: false, error: 'invalid_plan' }, 400);
    const productId = creemProductFor(env, plan, cycle);
    if (!productId) return json({ ok: false, error: 'billing_not_configured', message: 'Missing Creem product id for this plan.' }, 503);
    const origin = originFromUrl(request.url) || 'https://indexguard.example';
    const customer = existing && existing.customer_id ? { id: existing.customer_id } : { email: auth.user.email, ...(auth.user.name ? { name: auth.user.name } : {}) };
    const body = {
      request_id: `ig_${crypto.randomUUID()}`,
      product_id: productId,
      units: 1,
      customer,
      success_url: `${origin}/account?billing=success&plan=${plan}&cycle=${cycle}`,
      metadata: { user_id: auth.user.id, plan, cycle },
    };
    const res = await creemRequest(env, 'POST', '/v1/checkouts', body);
    if (!res.ok || !res.data.id || !res.data.checkout_url) {
      if (res.network) return json({ ok: false, error: 'creem_unreachable' }, 502);
      return json({ ok: false, error: 'creem_error', message: creemError(res.data, 'Creem checkout request failed') }, 502);
    }
    await insertBillingEvent(env, { userId: auth.user.id, provider: 'creem', eventType: 'checkout.created', plan, amountCents: amount, currency: 'usd', externalId: res.data.id, meta: { cycle, url: res.data.checkout_url || '', productId } });
    return json({ ok: true, url: res.data.checkout_url, id: res.data.id, plan, cycle, amountCents: amount, productId });
  }
  async function handleBillingPortal(request, env) {
    const { auth, error } = await requireUserAuth(request, env);
    if (error) return error;
    if (!env.CREEM_API_KEY) return json({ ok: false, error: 'billing_not_configured' }, 503);
    const sub = await getSubscriptionRow(env, auth.user.id);
    if (!sub || !sub.customer_id) return json({ ok: false, error: 'no_billing_account' }, 404);
    const body = { customer_id: sub.customer_id };
    if (sub.subscription_id) body.subscription_id = sub.subscription_id;
    const res = await creemRequest(env, 'POST', '/v1/customers/billing', body);
    if (!res.ok || !res.data.customer_portal_link) return json({ ok: false, error: 'creem_error', message: creemError(res.data, 'Unable to open billing portal') }, 502);
    return json({ ok: true, url: res.data.customer_portal_link, expiresAt: res.data.expires_at || null });
  }
  async function creemUpdateCancel(request, env, cancel) {
    const { auth, error } = await requireUserAuth(request, env);
    if (error) return error;
    if (!env.CREEM_API_KEY) return json({ ok: false, error: 'billing_not_configured' }, 503);
    const sub = await getSubscriptionRow(env, auth.user.id);
    if (!sub || !sub.subscription_id) return json({ ok: false, error: 'no_subscription' }, 404);
    if (cancel) {
      if (!['active', 'trialing', 'past_due', 'scheduled_cancel'].includes(sub.status)) return json({ ok: false, error: 'subscription_not_active' }, 409);
      if (sub.status !== 'scheduled_cancel') {
        const res = await creemRequest(env, 'POST', `/v1/subscriptions/${encodeURIComponent(sub.subscription_id)}/cancel`, { mode: 'scheduled', onExecute: 'cancel' });
        if (!res.ok) return json({ ok: false, error: 'creem_error', message: creemError(res.data, 'Creem cancel request failed') }, 502);
        const data = res.data || {};
        const periodEnd = isoFromTime(data.current_period_end_date) || sub.current_period_end || null;
        sub.status = String(data.status || 'scheduled_cancel').toLowerCase();
        sub.current_period_end = periodEnd;
      }
      const updated = await upsertSubscription(env, { user_id: auth.user.id, status: 'scheduled_cancel', cancel_at_period_end: 1, current_period_end: sub.current_period_end || null });
      await insertBillingEvent(env, { userId: auth.user.id, provider: 'creem', eventType: 'subscription.cancel_scheduled', plan: sub.plan, amountCents: 0, currency: 'usd', externalId: sub.subscription_id, meta: {} });
      return json({ ok: true, subscription: publicSubscription(updated), cancelAtPeriodEnd: true });
    }
    if (!['scheduled_cancel', 'paused'].includes(sub.status)) return json({ ok: false, error: 'subscription_not_canceled' }, 409);
    const res = await creemRequest(env, 'POST', `/v1/subscriptions/${encodeURIComponent(sub.subscription_id)}/resume`, {});
    if (!res.ok) return json({ ok: false, error: 'creem_error', message: creemError(res.data, 'Creem resume request failed') }, 502);
    const data = res.data || {};
    const periodEnd = isoFromTime(data.current_period_end_date) || sub.current_period_end || null;
    const updated = await upsertSubscription(env, { user_id: auth.user.id, status: String(data.status || 'active').toLowerCase(), cancel_at_period_end: 0, current_period_end: periodEnd });
    await setUserPlan(env, auth.user.id, sub.plan);
    await insertBillingEvent(env, { userId: auth.user.id, provider: 'creem', eventType: 'subscription.resumed', plan: sub.plan, amountCents: 0, currency: 'usd', externalId: sub.subscription_id, meta: {} });
    return json({ ok: true, subscription: publicSubscription(updated), cancelAtPeriodEnd: false });
  }
  async function handleBillingRedeem(request, env) {
    const { auth, error } = await requireUserAuth(request, env);
    if (error) return error;
    const { data, error: bodyErr } = await readJsonBody(request, 8 * 1024);
    if (bodyErr) return bodyErr;
    const key = String(data.licenseKey || data.key || '').trim().toUpperCase();
    if (!/^IG1(?:-[A-Z2-9]{4}){6}$/.test(key)) return json({ ok: false, error: 'invalid_license_key' }, 400);
    const hash = await sha256Hex(key);
    const lic = await env.DB.prepare('SELECT * FROM licenses WHERE key_hash = ? LIMIT 1').bind(hash).first();
    if (!lic) return json({ ok: false, error: 'license_not_found' }, 404);
    if (lic.revoked) return json({ ok: false, error: 'license_revoked' }, 403);
    if (lic.expires_at && Date.parse(lic.expires_at) < Date.now()) return json({ ok: false, error: 'license_expired' }, 403);
    const externalId = hash.slice(0, 40);
    const used = await env.DB.prepare("SELECT user_id FROM billing_events WHERE provider = 'license' AND event_type = 'license.redeemed' AND external_id = ? LIMIT 1").bind(externalId).first();
    if (used && used.user_id !== auth.user.id) return json({ ok: false, error: 'license_already_redeemed' }, 409);
    const plan = lic.plan;
    if (!LICENSE_PLANS[plan]) return json({ ok: false, error: 'invalid_license_plan' }, 400);
    const now = nowIso();
    await env.DB.batch([
      env.DB.prepare('UPDATE users SET plan = ?, updated_at = ? WHERE id = ?').bind(plan, now, auth.user.id),
      env.DB.prepare('UPDATE licenses SET last_verified_at = ? WHERE key_hash = ?').bind(now, hash),
      env.DB.prepare('INSERT INTO billing_events(id, user_id, provider, event_type, plan, amount_cents, currency, external_id, meta_json, created_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
        .bind(`bil_${crypto.randomUUID()}`, auth.user.id, 'license', 'license.redeemed', plan, 0, 'usd', externalId, jsonText({ label: lic.label || '' }, 1000), now),
    ]);
    return json({ ok: true, plan, planInfo: await publicPlanInfo(env), message: 'License redeemed; your plan is now ' + plan + '.' });
  }
  async function handleBillingWebhook(request, env) {
    if (!env.CREEM_WEBHOOK_SECRET) return json({ ok: false, error: 'billing_not_configured' }, 503);
    const payload = await request.text();
    const sig = (request.headers.get('creem-signature') || '').trim().toLowerCase();
    const expected = await hmacHex(env.CREEM_WEBHOOK_SECRET, payload);
    if (!sig || !timingSafeEqualStr(expected, sig)) return json({ ok: false, error: 'invalid_signature' }, 400);
    let evt; try { evt = JSON.parse(payload); } catch (e) { return json({ ok: false, error: 'invalid_json' }, 400); }
    const evtId = cleanText(evt.id || '', 200);
    const type = cleanText(evt.eventType || evt.type || 'webhook', 100);
    if (!evtId) return json({ ok: false, error: 'missing_event_id' }, 400);
    const seen = await env.DB.prepare('SELECT id FROM webhook_events WHERE id = ? LIMIT 1').bind(evtId).first().catch(() => null);
    if (seen) return json({ ok: true, received: true, duplicate: true, type });
    const obj = evt.object || {};
    const subId = type.startsWith('checkout.') ? idOf(obj.subscription) : (type.startsWith('subscription.') ? idOf(obj.id) : idOf(obj.subscription));
    const customerId = idOf(obj.customer) || idOf(obj.subscription && obj.subscription.customer);
    const meta = creemMeta(obj);
    let existing = null;
    try { existing = await getSubscriptionByCreem(env, subId, customerId); } catch (e) {}
    const pc = creemPlanCycle(env, obj, existing, meta);
    let userId = pc.userId;
    let planForEvent = pc.plan || (existing && existing.plan) || '';
    const cycle = pc.cycle || 'monthly';
    let appliedPlan = null;
    const periodEnd = isoFromTime(obj.current_period_end_date || (obj.subscription && obj.subscription.current_period_end_date) || obj.next_transaction_date);
    if (type === 'checkout.completed') {
      const r = await applyCreemCheckout(env, obj, 'webhook');
      if (r.userId) userId = r.userId;
      if (r.plan) appliedPlan = r.plan;
      if (r.checkoutPlan) planForEvent = r.checkoutPlan;
      else if (r.plan && LICENSE_PLANS[r.plan]) planForEvent = r.plan;
    } else if (type === 'subscription.active' || type === 'subscription.paid' || type === 'subscription.trialing' || type === 'subscription.update') {
      if (userId) {
        const status = String(obj.status || (type === 'subscription.trialing' ? 'trialing' : type === 'subscription.paid' ? 'active' : 'active')).toLowerCase();
        const subPlan = planForEvent || 'pro';
        await upsertSubscription(env, {
          user_id: userId, customer_id: customerId || null, subscription_id: subId || null, plan: subPlan, cycle, status,
          current_period_end: periodEnd, cancel_at_period_end: status === 'scheduled_cancel' ? 1 : 0,
        });
        const effective = effectivePlanForStatus(subPlan, status, periodEnd);
        await setUserPlan(env, userId, effective);
        appliedPlan = effective;
        planForEvent = subPlan;
      }
    } else if (type === 'subscription.scheduled_cancel') {
      if (userId) {
        const subPlan = planForEvent || 'pro';
        await upsertSubscription(env, { user_id: userId, customer_id: customerId || null, subscription_id: subId || null, plan: subPlan, cycle, status: 'scheduled_cancel', current_period_end: periodEnd, cancel_at_period_end: 1 });
        const effective = effectivePlanForStatus(subPlan, 'scheduled_cancel', periodEnd);
        planForEvent = subPlan;
        await setUserPlan(env, userId, effective);
        appliedPlan = effective;
      }
    } else if (type === 'subscription.canceled' || type === 'subscription.expired' || type === 'subscription.unpaid' || type === 'subscription.paused') {
      if (userId) {
        const status = type.slice('subscription.'.length);
        await upsertSubscription(env, { user_id: userId, customer_id: customerId || null, subscription_id: subId || null, plan: planForEvent, cycle, status, current_period_end: periodEnd, cancel_at_period_end: 0 });
        await setUserPlan(env, userId, 'free');
        appliedPlan = 'free';
      }
    } else if (type === 'subscription.past_due') {
      if (userId) {
        const subPlan = planForEvent || 'pro';
        await upsertSubscription(env, { user_id: userId, customer_id: customerId || null, subscription_id: subId || null, plan: subPlan, cycle, status: 'past_due', current_period_end: periodEnd, cancel_at_period_end: 0 });
        const effective = effectivePlanForStatus(subPlan, 'past_due', periodEnd);
        planForEvent = subPlan;
        await setUserPlan(env, userId, effective);
        appliedPlan = effective;
      }
    } else if (type === 'refund.created') {
      if (userId && subId && String(obj.status || '').toLowerCase() === 'succeeded') {
        await upsertSubscription(env, { user_id: userId, customer_id: customerId || null, subscription_id: subId || null, plan: planForEvent, cycle, status: 'refunded', cancel_at_period_end: 0 });
        await setUserPlan(env, userId, 'free');
        appliedPlan = 'free';
      }
    } else if (type === 'dispute.created') {
      // Record the dispute for manual handling; entitlement changes are handled by subscription lifecycle events.
    }
    const now = nowIso();
    try {
      await env.DB.prepare('INSERT OR IGNORE INTO webhook_events(id, provider, type, received_at, processed_at, payload_json) VALUES(?,?,?,?,?,?)')
        .bind(evtId, 'creem', type, now, now, jsonText({ type, userId: userId || null, plan: planForEvent || null, subscription: subId || null, status: obj.status || null }, 1000)).run();
    } catch (e) { console.error('webhook idempotency insert', e); }
    const amt = creemAmountInfo(obj);
    await insertBillingEvent(env, {
      userId: userId || null, provider: 'creem', eventType: type, plan: appliedPlan || planForEvent || null,
      amountCents: amt.amountCents, currency: amt.currency, externalId: evtId,
      meta: { cycle, status: obj.status || null, cancelAtPeriodEnd: !!obj.cancel_at_period_end, subscription: subId || null },
    });
    return json({ ok: true, received: true, type, plan: appliedPlan || planForEvent || null });
  }
  async function handleBillingMe(request, env) {
    const { auth, error } = await requireUserAuth(request, env);
    if (error) return error;
    let plan = auth.user.plan || 'free';
    const reqUrl = new URL(request.url);
    const checkoutId = cleanText(reqUrl.searchParams.get('checkout_id') || reqUrl.searchParams.get('session_id') || '', 200);
    let syncState = null;
    if (checkoutId && /^[A-Za-z0-9_]+$/.test(checkoutId) && env.CREEM_API_KEY) {
      const cres = await creemRequest(env, 'GET', `/v1/checkouts?checkout_id=${encodeURIComponent(checkoutId)}`);
      if (cres.ok && cres.data && cres.data.metadata && (cres.data.metadata.user_id === auth.user.id || cres.data.metadata.userId === auth.user.id)) {
        let checkout = cres.data;
        if (checkout.status === 'completed' && checkout.subscription && typeof checkout.subscription === 'string') {
          const sres = await creemRequest(env, 'GET', `/v1/subscriptions?subscription_id=${encodeURIComponent(checkout.subscription)}`);
          if (sres.ok && sres.data) checkout = { ...checkout, subscription: sres.data };
        }
        const applied = await applyCreemCheckout(env, checkout, 'sync');
        syncState = { paid: checkout.status === 'completed', applied: !!applied.applied, checkoutStatus: checkout.status || null };
        plan = applied.applied ? applied.plan : await getUserPlan(env, auth.user.id);
      } else {
        syncState = { paid: false, applied: false, error: 'checkout_not_found_or_forbidden' };
      }
    }
    const info = await publicPlanInfo(env);
    let sub = await getSubscriptionRow(env, auth.user.id);
    const events = await env.DB.prepare('SELECT id, provider, event_type, plan, amount_cents, currency, external_id, created_at FROM billing_events WHERE user_id = ? ORDER BY created_at DESC LIMIT 30').bind(auth.user.id).all();
    return json({
      ok: true, plan, planInfo: info.plans.find((p) => p.id === plan) || info.plans[0],
      checkoutAvailable: info.checkoutAvailable, portalAvailable: !!(env.CREEM_API_KEY && sub && sub.customer_id),
      licenseRedemption: true, currency: info.currency,
      subscription: publicSubscription(sub), billingEvents: events.results || [], sync: syncState,
    });
  }

  // ---------- single page web scan ----------
  async function handleWebScan(request, env, url) {
    const auth = await optionalAuth(request, env);
    const userId = authUserId(auth);
    const installationId = authInstallationId(auth);
    const plan = userId ? await getUserPlan(env, userId) : 'free';
    const planLimits = limitsForPlan(plan);
    const { data, error } = await readJsonBody(request, 64 * 1024);
    if (error) return error;
    const norm = normalizeHttpUrl(data.url);
    if (!norm) return json({ ok: false, error: 'invalid_url', message: 'Enter a full http(s) URL, e.g. https://example.com/page' }, 400);
    const pub = isPublicUrl(norm);
    if (!pub.ok) return json({ ok: false, error: pub.reason, message: 'Only public http(s) URLs can be scanned.' }, 400);
    const ip = request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
    const ipHash = (await sha256Hex(ip + '|indexguard-web-v1')).slice(0, 48);
    const editorKey = request.headers.get('x-ig-editor-key') || '';
    const isEditor = !!(env.IG_EDITOR_KEY && editorKey && timingSafeEqualStr(editorKey, env.IG_EDITOR_KEY));
    const oneHourAgo = new Date(Date.now() - 3600000).toISOString();
    const recent = userId
      ? await env.DB.prepare("SELECT COUNT(*) AS n FROM web_scans WHERE user_id = ? AND created_at > ?").bind(userId, oneHourAgo).first()
      : await env.DB.prepare('SELECT COUNT(*) AS n FROM web_scans WHERE user_id IS NULL AND ip_hash = ? AND created_at > ?').bind(ipHash, oneHourAgo).first();
    const limitPerHour = planLimits.singlePerHour;
    if (!isEditor && (recent?.n || 0) >= limitPerHour) return json({ ok: false, error: 'rate_limited', limit: limitPerHour, window: '1h', retryAfterSec: 900 }, 429);

    const pageType = ['website', 'landing', 'game', 'tool'].includes(data.pageType) ? data.pageType : 'website';
    const overrides = (data.overrides && typeof data.overrides === 'object' && !Array.isArray(data.overrides)) ? data.overrides : {};
    const editorRuntime = isEditor && data.runtime && typeof data.runtime === 'object' ? data.runtime : null;
    // consecutive failures for stability rule: check last 2 scans of same URL
    let consecutiveFailures = 0;
    try {
      const prev = await env.DB.prepare("SELECT status FROM web_scans WHERE url = ? ORDER BY created_at DESC LIMIT 2").bind(norm).all();
      for (const r of prev.results || []) { if (r.status === 'failed') consecutiveFailures += 1; else break; }
    } catch (e) {}
    const startedAt = nowIso(); const t0 = Date.now();
    let result;
    try {
      result = await probeUrl(norm, {
        pageType, overrides, sampleSitemap: data.sampleSitemap !== false, sampleSize: 5,
        consecutiveFailures, timeoutMs: data.timeoutMs || 18000,
      });
    } catch (e) { result = { ok: false, error: 'probe_exception', message: String(e && e.message || e).slice(0, 200) }; }
    const durationMs = Date.now() - t0;
    const host = hostFromUrl(result && result.finalUrl || norm);
    const accessToken = `igv_${randomHex(24)}`;
    const accessHash = await sha256Hex(accessToken);
    const id = `wscan_${crypto.randomUUID()}`;
    const expiresAt = addDays(nowIso(), retentionDaysForPlan(plan));
    const site = userId ? await ensureSiteForUser(env, userId, norm, host, nowIso()) : null;
    let projectId = site ? site.project_id : null;
    if (userId && !projectId) { const p = await ensureDefaultProject(env, userId, nowIso()); projectId = p.id; }

    if (!result || !result.ok) {
      const errCategory = (result && result.error) || 'probe_exception';
      await env.DB.prepare(
        `INSERT INTO web_scans(id, user_id, installation_id, url, final_url, host, page_type, status, score, grade, verdict,
          issues_count, passed_count, unmeasured_count, coverage_pct, access_token_hash, report_json, diagnostics_json,
          duration_ms, ip_hash, trigger_source, error_category, created_at, expires_at, updated_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
      ).bind(id, userId, installationId, norm, null, host, pageType, 'failed', null, '', '', 0, 0, 0, 0, accessHash,
        jsonText({ error: errCategory, message: result && result.message || '' }, 4000), jsonText({ error: errCategory }, 4000),
        durationMs, ipHash, 'web', errCategory, nowIso(), expiresAt, nowIso()).run();
      await insertEvent(env, userId, 'web.scan.failed', { scanId: id, host, error: errCategory, durationMs }, expiresAt, { plan });
      return json({ ok: false, error: errCategory, message: result && result.message || 'Failed to fetch the URL', scanId: id, accessToken }, 200);
    }

    let report = result.report;
    let metrics = result.metrics;
    let deviceTier = 'T0';
    if (editorRuntime) {
      metrics = mergeRuntimeMetrics(result.metrics, editorRuntime);
      metrics.meta = metrics.meta || {};
      metrics.meta.runtimeMergedFrom = 'browser';
      report = evaluate(metrics, RULES_DOC, THRESHOLDS_DOC, { mode: 'single', deviceTier: 'T2', overrides });
      deviceTier = 'T2';
    }
    // 诊断层：硬门槛结论 + 发现项清单 + 覆盖率；覆盖率不足 100% 不出分
    const diagnosis = buildDiagnosis(report, RULES_DOC, {
      status: (metrics.http && metrics.http.status) || (report.issues || []).reduce((acc, i) => { const m = (i.evidence && i.evidence.metrics || []).find((x) => x.path === 'http.status'); return acc || (m ? Number(m.value) : 0); }, 0),
      title: result.extra && result.extra.title,
    });
    report.rawScore = report.score;
    report.rawGrade = report.grade;
    report.diagnosis = diagnosis;
    report.score = diagnosis.score;
    report.grade = diagnosis.score == null ? '' : report.grade;
    const diagnostics = {
      title: result.extra.title, headers: result.extra.headers, redirectHistory: result.extra.redirectHistory,
      sitemapUrl: result.extra.sitemapUrl, htmlBytes: result.extra.htmlBytes, internalLinkCount: (result.extra.internalLinks || []).length,
      engine: editorRuntime ? 'server-static+browser-runtime' : 'server-static', rulesVersion: RULES_VERSION, deviceTier, metrics,
      limitations: [
        'Runtime-only signals (WebGPU/WebGL, FPS, first frame, console errors, long tasks, touch) are not measured by the server static probe.',
        'TLS certificate expiry is not measured by the server probe.',
      ],
    };
    const severity = severityFromIssues(report.issues);
    const topRules = topRulesFromIssues(report.issues);
    await env.DB.prepare(
      `INSERT INTO web_scans(id, user_id, installation_id, url, final_url, host, page_type, status, score, grade, verdict,
        issues_count, passed_count, unmeasured_count, coverage_pct, access_token_hash, report_json, diagnostics_json,
        duration_ms, ip_hash, trigger_source, created_at, expires_at, updated_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    ).bind(id, userId, installationId, norm, result.finalUrl, host, pageType, 'done', report.score, report.grade,
      report.admission ? report.admission.verdict : '', report.counts.failed, report.counts.passed, report.counts.notMeasured,
      report.coveragePct, accessHash, jsonText(report, 300000), jsonText(diagnostics, 120000), durationMs, ipHash, 'web',
      nowIso(), expiresAt, nowIso()).run();
    await insertScanSummary(env, {
      id: `scan_${id}`, userId, installationId, projectId, siteId: site ? site.id : null, kind: 'single', triggerSource: 'web',
      url: norm, host, status: 'done', score: report.score, grade: report.grade, verdict: report.admission?.verdict || '',
      pageType, issuesCount: report.counts.failed, passedCount: report.counts.passed, unmeasuredCount: report.counts.notMeasured,
      severity, durationMs, pagesCount: 1, pagesOk: 1, pagesFailed: 0, pagesSkipped: 0, sizeBucket: '1', topRules,
      hasSitemap: result.metrics.seo.sitemapStatus === 200, crawlDepthMax: 0, startedAt, finishedAt: nowIso(), plan,
      country: request.headers.get('cf-ipcountry') || null,
    });
    await insertEvent(env, userId, 'web.scan.completed', {
      scanId: id, host, score: report.score, grade: report.grade, issues: report.counts.failed, coverage: report.coveragePct,
      pageType, durationMs, engine: 'server-static', topRules: topRules.slice(0, 10),
    }, expiresAt, { plan, country: request.headers.get('cf-ipcountry') || null });
    return json({
      ok: true, scanId: id, accessToken, report, diagnostics, metrics: result.metrics,
      summary: {
        id, url: norm, finalUrl: result.finalUrl, host, pageType, score: report.score, grade: report.grade,
        verdict: report.admission?.verdict || '', issues: report.counts.failed, passed: report.counts.passed,
        notMeasured: report.counts.notMeasured, coveragePct: report.coveragePct, durationMs,
        diagnosis: {
          verdict: diagnosis.verdict, blockers: diagnosis.counts.blockers, risks: diagnosis.counts.risks,
          advisories: diagnosis.counts.advisories, unmeasured: diagnosis.unmeasured.count,
          needsBrowser: diagnosis.unmeasured.needsBrowser, coveragePct: diagnosis.coverage.pct,
          full: diagnosis.coverage.full, score: diagnosis.score, reasons: diagnosis.reasons,
          blocked: !!(diagnosis.blocked && diagnosis.blocked.detected), blockedReason: (diagnosis.blocked && diagnosis.blocked.reason) || '',
        },
      },
    }, 201);
  }

  async function loadWebScan(request, env, id, url) {
    const auth = await optionalAuth(request, env);
    const row = await env.DB.prepare('SELECT * FROM web_scans WHERE id = ? LIMIT 1').bind(id).first();
    if (!row) return { error: json({ ok: false, error: 'scan_not_found' }, 404) };
    let allowed = false;
    if (auth) {
      const uid = authUserId(auth);
      if (uid && row.user_id === uid) allowed = true;
      if (auth.type === 'installation' && row.installation_id === auth.installation.id) allowed = true;
      if (auth.type === 'user' && row.installation_id && await ctx.userIdOwnsInstallation(env, auth.user.id, row.installation_id)) allowed = true;
    }
    const key = cleanText(url.searchParams.get('key') || '', 200) || (request.headers.get('x-scan-key') || '');
    if (!allowed && key && row.access_token_hash) allowed = timingSafeEqualStr(await sha256Hex(key), row.access_token_hash);
    if (!allowed) return { error: json({ ok: false, error: 'forbidden' }, 403) };
    return { row, auth };
  }

  async function handleListWebScans(request, env, url) {
    const auth = await optionalAuth(request, env);
    const uid = authUserId(auth);
    if (!uid) return json({ ok: false, error: 'auth_required' }, 401);
    const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 50, 1), 200);
    const offset = Math.max(Number(url.searchParams.get('offset')) || 0, 0);
    const rows = await env.DB.prepare(
      `SELECT id, url, final_url, host, page_type, status, score, grade, verdict, issues_count, passed_count,
              unmeasured_count, coverage_pct, trigger_source, duration_ms, error_category, is_public, share_token, created_at, expires_at
       FROM web_scans WHERE user_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?`
    ).bind(uid, limit, offset).all();
    return json({ ok: true, scans: (rows.results || []).map((r) => publicWebScan(r, false)) });
  }

  async function handleWebScanItem(request, env, id, method, url) {
    const loaded = await loadWebScan(request, env, id, url);
    if (loaded.error) return loaded.error;
    const { row, auth } = loaded;
    if (method === 'GET') return json({ ok: true, scan: publicWebScan(row, true) });
    if (method === 'DELETE') {
      const uid = authUserId(auth);
      if (!uid || row.user_id !== uid) return json({ ok: false, error: 'forbidden' }, 403);
      await env.DB.prepare('DELETE FROM web_scans WHERE id = ?').bind(id).run();
      return json({ ok: true, deleted: true });
    }
    return json({ ok: false, error: 'method_not_allowed' }, 405);
  }

  async function handleWebScanShare(request, env, id, method, url) {
    const loaded = await loadWebScan(request, env, id, url);
    if (loaded.error) return loaded.error;
    const { row } = loaded;
    if (method === 'POST') {
      let token = row.share_token;
      if (!token || !row.is_public) token = `shr_${randomHex(16)}`;
      await env.DB.prepare('UPDATE web_scans SET is_public = 1, share_token = ?, updated_at = ? WHERE id = ?').bind(token, nowIso(), id).run();
      return json({ ok: true, shared: true, shareToken: token, sharePath: `/share/scan/${token}` });
    }
    if (method === 'DELETE') {
      await env.DB.prepare('UPDATE web_scans SET is_public = 0, share_token = NULL, updated_at = ? WHERE id = ?').bind(nowIso(), id).run();
      return json({ ok: true, shared: false });
    }
    return json({ ok: false, error: 'method_not_allowed' }, 405);
  }

  async function handlePublicScan(request, env, token) {
    const row = await env.DB.prepare('SELECT * FROM web_scans WHERE share_token = ? AND is_public = 1 LIMIT 1').bind(token).first();
    if (!row) return json({ ok: false, error: 'share_not_found' }, 404);
    const scan = publicWebScan(row, true);
    delete scan.shareToken;
    return json({ ok: true, scan });
  }

  // ---------- site scans ----------
  function siteConfigFromBody(data, limits) {
    const mode = ['auto', 'sitemap', 'crawl'].includes(data.mode) ? data.mode : 'auto';
    let maxPages = data.maxPages == null ? limits.defaultSitePages : cleanInt(data.maxPages, 1, 50000);
    maxPages = Math.min(maxPages, limits.sitePages);
    return {
      mode, maxPages, maxDepth: data.maxDepth == null ? 3 : cleanInt(data.maxDepth, 0, 10),
      include: cleanTags(data.include), exclude: cleanTags(data.exclude),
      skipQuery: data.skipQuery !== false, includeSubdomains: data.includeSubdomains === true,
      pageType: ['website', 'landing', 'game', 'tool'].includes(data.pageType) ? data.pageType : 'website',
      pageTimeoutMs: cleanInt(data.pageTimeoutMs || 15000, 5000, 25000),
      sitemapFiles: 8,
    };
  }
  function siteAllowed(config, baseHost, raw, startUrl) {
    let u; try { u = new URL(raw, startUrl); } catch (e) { return false; }
    if (!/^https?:$/.test(u.protocol)) return false;
    const host = u.hostname.toLowerCase();
    const okHost = config.includeSubdomains ? (host === baseHost || host.endsWith('.' + baseHost)) : host === baseHost;
    if (!okHost) return false;
    if (config.skipQuery && u.search) return false;
    if (u.pathname.match(/\.(?:jpg|jpeg|png|gif|svg|webp|ico|pdf|zip|rar|7z|mp4|mp3|avi|mov|css|js|json|xml|txt|woff2?|ttf|eot)$/i)) return false;
    const path = u.pathname + u.search;
    const wm = (pat, val) => new RegExp('^' + String(pat).replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$').test(val);
    if (config.include.length && !config.include.some((p) => wm(p, path))) return false;
    if (config.exclude.length && config.exclude.some((p) => wm(p, path))) return false;
    u.hash = '';
    return u.href;
  }

  async function insertSitePages(env, scanId, entries) {
    if (!entries.length) return;
    // D1 allows at most 100 bound parameters per statement: 20 rows x 5 columns per INSERT.
    const stmts = [];
    const list = entries.slice(0, 60000);
    for (let i = 0; i < list.length; i += 20) {
      const chunk = list.slice(i, i + 20);
      const placeholders = chunk.map(() => '(?,?,?,?,?)').join(',');
      const params = [];
      for (const e of chunk) params.push(scanId, e.loc, e.depth || 0, 'pending', e.expanded ? 1 : 0);
      stmts.push(env.DB.prepare('INSERT OR IGNORE INTO site_scan_pages(scan_id, url, depth, status, expanded) VALUES ' + placeholders).bind(...params));
    }
    for (let i = 0; i < stmts.length; i += 100) await env.DB.batch(stmts.slice(i, i + 100));
  }

  async function initSiteDiscovery(env, scan) {
    const config = safeJson(scan.config_json, {});
    const now = nowIso();
    await env.DB.prepare("UPDATE site_scans SET status = 'discovering', started_at = COALESCE(started_at, ?), updated_at = ? WHERE id = ?").bind(now, now, scan.id).run();
    const startObj = new URL(scan.url);
    const baseHost = startObj.hostname.toLowerCase();
    // robots + sitemap (bounded)
    let robots = { groups: [], sitemaps: [], star: null, disallowAll: false }; let robotsStatus = 0;
    try { const r = await fetchDocument(startObj.origin + '/robots.txt', { timeoutMs: 10000 }); robotsStatus = r.status || 0; if (r.ok) robots = parseRobots(r.html || ''); } catch (e) {}
    let sitemapStatus = 0, sitemapIsIndex = false, sitemapFiles = 0, sitemapTotal = 0, sitemapLastmod = 0, sitemapCrossHost = 0, sitemapDisallowed = 0;
    const entries = []; const seen = new Set();
    function add(u, depth, expanded) {
      const loc = siteAllowed(config, baseHost, u, scan.url);
      if (!loc || seen.has(loc)) return;
      seen.add(loc);
      if (entries.length >= config.maxPages) return;
      entries.push({ loc, depth, expanded: !!expanded });
    }
    add(scan.url, 0, false);
    let sitemapProvidedMany = false;
    if (config.mode !== 'crawl') {
      const candidates = [...(robots.sitemaps || []).map((s) => { try { return new URL(s, startObj.origin).href; } catch (e) { return ''; } }).filter(Boolean), startObj.origin + '/sitemap.xml'];
      const visited = new Set(); const queue = candidates.map((loc) => ({ loc, depth: 0 }));
      let sitemapCount = 0;
      while (queue.length && sitemapFiles < (config.sitemapFiles || 8) && sitemapTotal < config.maxPages) {
        const item = queue.shift(); if (!item || visited.has(item.loc) || item.depth > 2) continue; visited.add(item.loc);
        const pub = isPublicUrl(item.loc); if (!pub.ok) continue;
        const host = pub.url.hostname.toLowerCase();
        if (host !== baseHost && !config.includeSubdomains) continue;
        try {
          const r = await fetchDocument(item.loc, { timeoutMs: 12000 });
          if (sitemapStatus === 0) sitemapStatus = r.status || 0;
          if (!r.ok) continue;
          sitemapFiles += 1;
          const parsed = parseSitemap(r.html || '');
          if (parsed.isIndex) {
            sitemapIsIndex = true;
            for (const sm of parsed.sitemaps) { let child; try { child = new URL(sm.loc, item.loc).href; } catch (e) { continue; } if (!visited.has(child)) queue.push({ loc: child, depth: item.depth + 1 }); }
          } else {
            sitemapCount += parsed.urls.length;
            for (const entry of parsed.urls) {
              let eu; try { eu = new URL(entry.loc, item.loc); } catch (e) { continue; }
              sitemapTotal += 1; if (entry.lastmod) sitemapLastmod += 1;
              if (eu.hostname !== baseHost) sitemapCrossHost += 1;
              if (isDisallowedByRobots(robots, eu.href)) { sitemapDisallowed += 1; continue; }
              add(eu.href, 1, config.mode === 'sitemap');
            }
          }
        } catch (e) {}
        if (entries.length > config.maxPages) break;
      }
      sitemapProvidedMany = sitemapCount >= 200;
    }
    // If we have a large sitemap, skip link crawling to avoid fetching every page twice; mark sitemap entries as expanded.
    const sitemapEntriesOnly = config.mode === 'sitemap' || (config.mode === 'auto' && sitemapProvidedMany);
    const finalEntries = entries.map((e) => ({ ...e, expanded: sitemapEntriesOnly ? true : e.expanded }));
    // If sitemap-only mode yielded only start URL, mark expanded so scan proceeds.
    if (sitemapEntriesOnly) finalEntries.forEach((e) => { e.expanded = true; });
    await insertSitePages(env, scan.id, finalEntries);
    const siteMeta = {
      robotsStatus, sitemapStatus, robotsDisallowAll: robots.disallowAll, sitemapDisallowed,
      sitemapIsIndex, sitemapExpanded: !sitemapIsIndex, sitemapCrossHost, sitemap3xx: 0, sitemapSampled: 0, sitemapDead: 0,
      sitemapUrlCount: sitemapTotal, sitemapLastmodCount: sitemapLastmod, robots,
    };
    const totalRow = await env.DB.prepare('SELECT COUNT(*) AS n FROM site_scan_pages WHERE scan_id = ?').bind(scan.id).first();
    const total = totalRow?.n || 0;
    const unexpanded = await env.DB.prepare('SELECT COUNT(*) AS n FROM site_scan_pages WHERE scan_id = ? AND expanded = 0').bind(scan.id).first();
    const nextStatus = (unexpanded?.n || 0) > 0 ? 'discovering' : 'running';
    const beforeUpdate = await env.DB.prepare('SELECT status FROM site_scans WHERE id = ? LIMIT 1').bind(scan.id).first();
    if (beforeUpdate && beforeUpdate.status === 'cancelled') return { status: 'cancelled', total, siteMeta, config };
    await env.DB.prepare(
      'UPDATE site_scans SET status = ?, discovered_count = ?, pages_total = ?, site_meta_json = ?, updated_at = ? WHERE id = ? AND status != ?'
    ).bind(nextStatus, total, total, jsonText(siteMeta, 60000), nowIso(), scan.id, 'cancelled').run();
    return { status: nextStatus, total, siteMeta, config };
  }

  async function expandDiscoveryBatch(env, scan, siteMeta, config, deadline, subBudget) {
    const startObj = new URL(scan.url); const baseHost = startObj.hostname.toLowerCase();
    let addedTotal = 0; let expandedCount = 0;
    while (Date.now() < deadline && subBudget.used < subBudget.max) {
      const rows = await env.DB.prepare(
        "SELECT id, url, depth FROM site_scan_pages WHERE scan_id = ? AND expanded = 0 AND status = 'pending' ORDER BY id LIMIT 4"
      ).bind(scan.id).all();
      const batch = rows.results || [];
      if (!batch.length) break;
      // If page limit reached, stop expanding.
      const totalRow = await env.DB.prepare('SELECT COUNT(*) AS n FROM site_scan_pages WHERE scan_id = ?').bind(scan.id).first();
      if ((totalRow?.n || 0) >= config.maxPages) {
        await env.DB.prepare('UPDATE site_scan_pages SET expanded = 1 WHERE scan_id = ? AND expanded = 0').bind(scan.id).run();
        break;
      }
      const updateStmts = [];
      const newEntries = [];
      const seenNew = new Set();
      for (const page of batch) {
        updateStmts.push(env.DB.prepare('UPDATE site_scan_pages SET expanded = 1 WHERE id = ?').bind(page.id));
        expandedCount += 1;
        if (page.depth >= config.maxDepth) continue;
        subBudget.used += 1;
        let doc = null;
        try { doc = await fetchDocument(page.url, { timeoutMs: Math.min(config.pageTimeoutMs || 15000, 12000) }); } catch (e) {}
        if (!doc || doc.error || !/html/i.test(doc.contentType || '')) continue;
        const info = extractHtml(doc.html, doc.finalUrl || page.url);
        for (const link of info.internalLinks) {
          const loc = siteAllowed(config, baseHost, link, scan.url);
          if (!loc || seenNew.has(loc)) continue;
          if (isDisallowedByRobots(siteMeta.robots, loc)) continue;
          seenNew.add(loc);
          newEntries.push({ loc, depth: Math.min(page.depth + 1, config.maxDepth), expanded: false });
          if ((totalRow?.n || 0) + newEntries.length >= config.maxPages) break;
        }
        if ((totalRow?.n || 0) + newEntries.length >= config.maxPages) break;
      }
      await env.DB.batch(updateStmts);
      if (newEntries.length) {
        await insertSitePages(env, scan.id, newEntries);
        addedTotal += newEntries.length;
        subBudget.used += 1;
      }
    }
    const counts = await env.DB.prepare(
      "SELECT COUNT(*) AS total, SUM(CASE WHEN expanded = 0 AND status = 'pending' THEN 1 ELSE 0 END) AS unexpanded FROM site_scan_pages WHERE scan_id = ?"
    ).bind(scan.id).first();
    await env.DB.prepare('UPDATE site_scans SET discovered_count = ?, pages_total = ?, updated_at = ? WHERE id = ?')
      .bind(counts?.total || 0, counts?.total || 0, nowIso(), scan.id).run();
    if (!(counts?.unexpanded || 0)) {
      await env.DB.prepare("UPDATE site_scans SET status = 'running', updated_at = ? WHERE id = ?").bind(nowIso(), scan.id).run();
      return { done: true, added: addedTotal, total: counts?.total || 0 };
    }
    return { done: false, added: addedTotal, total: counts?.total || 0 };
  }

  async function scanPendingBatch(env, scan, siteMeta, config, subBudget) {
    const rows = await env.DB.prepare(
      "SELECT id, url, depth FROM site_scan_pages WHERE scan_id = ? AND status = 'pending' ORDER BY id LIMIT 4"
    ).bind(scan.id).all();
    const batch = rows.results || [];
    if (!batch.length) return { processed: 0 };
    const now = nowIso();
    await env.DB.batch(batch.map((p) => env.DB.prepare("UPDATE site_scan_pages SET status = 'running', started_at = ? WHERE id = ?").bind(now, p.id)));
    subBudget.used += batch.length;
    const results = await Promise.all(batch.map(async (p) => {
      try {
        const r = await probeUrl(p.url, {
          pageType: config.pageType || 'website', siteMeta, sampleSitemap: false,
          timeoutMs: Math.min(config.pageTimeoutMs || 15000, 15000),
        });
        return { page: p, result: r };
      } catch (e) { return { page: p, result: { ok: false, error: 'probe_exception', message: String(e && e.message || e).slice(0, 160) } }; }
    }));
    const finished = nowIso();
    const stmts = []; let ok = 0; let failed = 0; let issuesSum = 0;
    for (const { page, result } of results) {
      if (result && result.ok) {
        ok += 1;
        const issues = result.report.issues || [];
        const top = topRulesFromIssues(issues).slice(0, 8);
        issuesSum += issues.length;
        stmts.push(env.DB.prepare(
          `UPDATE site_scan_pages SET status = 'done', http_status = ?, score = ?, grade = ?, issues_count = ?, top_issues_json = ?,
             title = ?, ttfb_ms = ?, words_cjk = ?, words_latin = ?, error = NULL, finished_at = ? WHERE id = ?`
        ).bind(result.status, result.report.score, result.report.grade, issues.length, jsonText(top, 4000),
          cleanText(result.extra.title || '', 300), result.metrics.http.ttfbMs, result.metrics.content.wordsCjk,
          result.metrics.content.wordsLatin, finished, page.id));
      } else {
        failed += 1;
        stmts.push(env.DB.prepare(
          "UPDATE site_scan_pages SET status = 'failed', error = ?, http_status = NULL, finished_at = ? WHERE id = ?"
        ).bind(cleanText((result && (result.error || result.message)) || 'failed', 200), finished, page.id));
      }
    }
    await env.DB.batch(stmts);
    // bump counters
    const progress = await env.DB.prepare(
      `SELECT COUNT(*) AS done, SUM(CASE WHEN status = 'done' THEN 1 ELSE 0 END) AS ok,
              SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed,
              SUM(issues_count) AS issues FROM site_scan_pages WHERE scan_id = ? AND status IN ('done','failed')`
    ).bind(scan.id).first();
    await env.DB.prepare(
      'UPDATE site_scans SET pages_done = ?, pages_ok = ?, pages_failed = ?, issues_total = ?, current_url = ?, updated_at = ? WHERE id = ?'
    ).bind(progress?.done || 0, progress?.ok || 0, progress?.failed || 0, progress?.issues || 0, batch[batch.length - 1].url, nowIso(), scan.id).run();
    return { processed: batch.length, ok, failed, issues: issuesSum };
  }

  async function finalizeSiteScan(env, scan) {
    const siteMeta = safeJson(scan.site_meta_json, {});
    const config = safeJson(scan.config_json, {});
    const agg = await env.DB.prepare(
      `SELECT COUNT(*) AS total, SUM(CASE WHEN status = 'done' THEN 1 ELSE 0 END) AS ok,
              SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed,
              AVG(CASE WHEN status = 'done' THEN score END) AS avg_score,
              SUM(issues_count) AS issues, MAX(depth) AS max_depth,
              SUM(CASE WHEN status = 'done' AND ((words_cjk > 0 AND words_cjk < 300) OR (words_cjk = 0 AND words_latin < 150)) THEN 1 ELSE 0 END) AS thin
       FROM site_scan_pages WHERE scan_id = ?`
    ).bind(scan.id).first();
    const total = agg?.total || 0; const ok = agg?.ok || 0; const failed = agg?.failed || 0;
    const avg = agg?.avg_score == null ? null : Math.round(Number(agg.avg_score) * 10) / 10;
    const issuesTotal = agg?.issues || 0;
    const dup = await env.DB.prepare(
      "SELECT title, COUNT(*) AS c FROM site_scan_pages WHERE scan_id = ? AND status = 'done' AND title != '' GROUP BY title ORDER BY c DESC LIMIT 1"
    ).bind(scan.id).first();
    const maxDupTitlePages = dup && dup.c > 1 ? dup.c : 1;
    const thinShare = ok > 0 ? (agg?.thin || 0) / ok : 0;
    const siteMetrics = {
      meta: { pageType: 'website', lang: 'latin', tier: 'T0', url: scan.url, scannedAt: nowIso() },
      seo: {
        sitemapUrlCount: siteMeta.sitemapUrlCount || 0, sitemapLastmodCount: siteMeta.sitemapLastmodCount || 0,
        robotsStatus: siteMeta.robotsStatus ?? 0, sitemapStatus: siteMeta.sitemapStatus ?? 0, robotsDisallowAll: !!siteMeta.robotsDisallowAll,
        sitemapDisallowed: siteMeta.sitemapDisallowed || 0, sitemapIsIndex: !!siteMeta.sitemapIsIndex, sitemapExpanded: siteMeta.sitemapExpanded !== false,
        sitemapCrossHost: siteMeta.sitemapCrossHost || 0, sitemap3xx: siteMeta.sitemap3xx || 0, sitemapSampled: siteMeta.sitemapSampled || 0, sitemapDead: siteMeta.sitemapDead || 0,
      },
      site: { maxDepth: agg?.max_depth || 0, maxDupTitlePages, thinShare: Math.round(thinShare * 1000) / 1000 },
    };
    let batchIssues = [];
    try {
      const rep = evaluate(siteMetrics, RULES_DOC, THRESHOLDS_DOC, { mode: 'batch', deviceTier: 'T0' });
      batchIssues = (rep.issues || []).filter((i) => BATCH_RULE_IDS.has(i.ruleId)).map((i) => ({
        ruleId: i.ruleId, name: i.name, severity: i.severity, impact: i.impact, layer: i.layer, evidence: i.evidence, verify: i.verify,
      }));
    } catch (e) { console.error('batch eval failed', e); }
    // aggregate top issues from a sample of pages
    const sampled = await env.DB.prepare(
      "SELECT top_issues_json FROM site_scan_pages WHERE scan_id = ? AND status = 'done' ORDER BY issues_count DESC LIMIT 500"
    ).bind(scan.id).all();
    const topMap = new Map();
    for (const r of sampled.results || []) {
      const arr = safeJson(r.top_issues_json, []) || [];
      for (const it of arr) {
        if (!it || !it.ruleId) continue;
        const cur = topMap.get(it.ruleId) || { ruleId: it.ruleId, severity: it.severity || 'other', count: 0 };
        cur.count += Number(it.count) || 1; topMap.set(it.ruleId, cur);
      }
    }
    const topRules = [...topMap.values()].sort((a, b) => b.count - a.count).slice(0, 30);
    const totalIssues = issuesTotal + batchIssues.length;
    const grade = avg == null ? '' : gradeFromScore(avg);
    const verdict = failed > 0 || totalIssues > 0 ? 'REVIEW' : 'ADMIT';
    const status = failed > 0 ? 'partial' : 'done';
    const finished = nowIso();
    const summary = {
      batchIssues, topRules, avgScore: avg, grade, pagesSampleSize: Math.min(ok, 500),
      slowestPages: (await env.DB.prepare(
        "SELECT url, ttfb_ms, score, grade, issues_count, http_status FROM site_scan_pages WHERE scan_id = ? AND status = 'done' ORDER BY COALESCE(ttfb_ms,0) DESC LIMIT 10"
      ).bind(scan.id).all()).results || [],
      severities: (() => {
        const out = {}; for (const r of topRules) { const s = r.severity || 'other'; out[s] = (out[s] || 0) + r.count; } return out;
      })(),
      limitations: ['Site scans use the server static probe for each page; runtime-only checks (WebGPU/WebGL, FPS, first frame, console errors) are not measured.', 'Link-graph orphan share is not computed on the server (no page link table is stored); the corresponding batch rule is left unmeasured.'],
    };
    await env.DB.prepare(
      `UPDATE site_scans SET status = ?, pages_total = ?, pages_done = ?, pages_ok = ?, pages_failed = ?, discovered_count = ?,
         avg_score = ?, grade = ?, verdict = ?, issues_total = ?, summary_json = ?, finished_at = ?, updated_at = ? WHERE id = ?`
    ).bind(status, total, ok + failed, ok, failed, total, avg, grade, verdict, totalIssues, jsonText(summary, 60000), finished, finished, scan.id).run();
    await insertScanSummary(env, {
      id: `scan_${scan.id}`, userId: scan.user_id, projectId: scan.project_id, siteId: scan.site_id, kind: 'site', triggerSource: scan.monitor_id ? 'monitor' : 'web',
      url: scan.url, host: scan.host, status, score: avg, grade, verdict, pageType: config.pageType || 'website',
      issuesCount: totalIssues, passedCount: Math.max(0, ok * 20 - totalIssues), unmeasuredCount: ok * 10,
      severity: summary.severities, durationMs: scan.started_at ? Math.max(0, Date.now() - Date.parse(scan.started_at)) : 0,
      pagesCount: total, pagesOk: ok, pagesFailed: failed, pagesSkipped: 0, sizeBucket: ctx.sizeBucketForPages ? ctx.sizeBucketForPages(total) : '1',
      topRules, hasSitemap: (siteMeta.sitemapUrlCount || 0) > 0, crawlDepthMax: agg?.max_depth || 0,
      startedAt: scan.started_at || scan.created_at, finishedAt: finished, plan: await getUserPlan(env, scan.user_id),
    });
    await insertEvent(env, scan.user_id, 'web.site.completed', {
      siteScanId: scan.id, host: scan.host, status, pages: total, ok, failed, avgScore: avg, grade, issues: totalIssues,
    }, addDays(finished, retentionDaysForPlan(await getUserPlan(env, scan.user_id))), { plan: await getUserPlan(env, scan.user_id) });
    if (scan.monitor_id) {
      try {
        await env.DB.prepare(
          "UPDATE monitors SET last_run_at = ?, last_status = ?, last_score = ?, last_grade = ?, last_site_scan_id = ?, updated_at = ? WHERE id = ?"
        ).bind(finished, status === 'done' ? 'ok' : 'partial', avg, grade, scan.id, finished, scan.monitor_id).run();
        await env.DB.prepare(
          "UPDATE monitor_runs SET status = ?, score = ?, grade = ?, issues_count = ?, created_at = COALESCE(created_at, ?) WHERE site_scan_id = ?"
        ).bind(status === 'done' ? 'ok' : 'partial', avg, grade, totalIssues, finished, scan.id).run();
      } catch (e) {}
    }
  }

  async function processSiteScan(env, scanId, opts = {}) {
    const deadline = Date.now() + Math.min(Math.max(Number(opts.timeBudgetMs) || 15000, 2000), 24000);
    const subBudget = { used: 0, max: opts.maxSubrequests || 30 };
    let scan = await env.DB.prepare('SELECT * FROM site_scans WHERE id = ? LIMIT 1').bind(scanId).first();
    if (!scan) return null;
    if (['done', 'partial', 'failed', 'cancelled'].includes(scan.status)) return scan;
    try {
      let config = safeJson(scan.config_json, {});
      let siteMeta = safeJson(scan.site_meta_json, {});
      if (scan.status === 'queued') {
        const init = await initSiteDiscovery(env, scan);
        scan = await env.DB.prepare('SELECT * FROM site_scans WHERE id = ? LIMIT 1').bind(scanId).first();
        config = init.config; siteMeta = init.siteMeta;
        if (scan.status === 'running') {
          // status may already be running; fall through to scan loop
        }
      }
      // Refresh config/siteMeta for existing rows
      if (Object.keys(siteMeta).length === 0) siteMeta = safeJson(scan.site_meta_json, {});
      if (Object.keys(config).length === 0) config = safeJson(scan.config_json, {});
      // Loop: expand discovery and scan pending pages until budget or done
      while (Date.now() < deadline && subBudget.used < subBudget.max) {
        scan = await env.DB.prepare('SELECT status FROM site_scans WHERE id = ? LIMIT 1').bind(scanId).first();
        if (!scan || ['cancelled', 'failed', 'done', 'partial'].includes(scan.status)) return await env.DB.prepare('SELECT * FROM site_scans WHERE id = ? LIMIT 1').bind(scanId).first();
        if (scan.status === 'discovering') {
          const r = await expandDiscoveryBatch(env, { ...scan, id: scanId, url: (await env.DB.prepare('SELECT url FROM site_scans WHERE id=?').bind(scanId).first()).url }, siteMeta, config, deadline, subBudget);
          if (!r.done) { if (Date.now() >= deadline) break; continue; }
          // switch to running, continue loop
        }
        const pending = await env.DB.prepare("SELECT COUNT(*) AS n FROM site_scan_pages WHERE scan_id = ? AND status = 'pending'").bind(scanId).first();
        if ((pending?.n || 0) > 0) {
          const res = await scanPendingBatch(env, { id: scanId }, siteMeta, config, subBudget);
          if (!res.processed) break;
          if (Date.now() >= deadline) break;
          continue;
        }
        break;
      }
      // Finalize only if no pending/running pages and not discovering
      const cur = await env.DB.prepare('SELECT * FROM site_scans WHERE id = ? LIMIT 1').bind(scanId).first();
      if (!cur) return null;
      if (['cancelled', 'failed', 'done', 'partial'].includes(cur.status)) return cur;
      const remaining = await env.DB.prepare("SELECT COUNT(*) AS n FROM site_scan_pages WHERE scan_id = ? AND status IN ('pending','running')").bind(scanId).first();
      const unexp = await env.DB.prepare("SELECT COUNT(*) AS n FROM site_scan_pages WHERE scan_id = ? AND expanded = 0 AND status = 'pending'").bind(scanId).first();
      if ((remaining?.n || 0) === 0 && cur.status === 'running' && !(unexp?.n || 0)) {
        await finalizeSiteScan(env, cur);
      } else if (cur.status === 'running' && (remaining?.n || 0) > 0) {
        await env.DB.prepare('UPDATE site_scans SET updated_at = ? WHERE id = ?').bind(nowIso(), scanId).run();
      }
      return await env.DB.prepare('SELECT * FROM site_scans WHERE id = ? LIMIT 1').bind(scanId).first();
    } catch (e) {
      console.error('processSiteScan error', e && e.stack || e);
      await env.DB.prepare("UPDATE site_scans SET status = 'failed', error = ?, updated_at = ? WHERE id = ? AND status != 'cancelled'")
        .bind(cleanText(String(e && e.message || e), 500), nowIso(), scanId).run();
      return await env.DB.prepare('SELECT * FROM site_scans WHERE id = ? LIMIT 1').bind(scanId).first();
    }
  }

  async function createSiteScanForUser(env, userId, data, waitUntil, monitorId = null) {
    const plan = await getUserPlan(env, userId);
    const limits = limitsForPlan(plan);
    const norm = normalizeHttpUrl(data.url || data.siteUrl || '');
    if (!norm) return { error: json({ ok: false, error: 'invalid_url' }, 400) };
    const pub = isPublicUrl(norm); if (!pub.ok) return { error: json({ ok: false, error: pub.reason }, 400) };
    const requestedPages = data.maxPages == null ? limits.defaultSitePages : cleanInt(data.maxPages, 1, 50000);
    if (data.maxPages != null && requestedPages > limits.sitePages) {
      return { error: json({ ok: false, error: 'plan_limit_pages', message: `Your ${plan} plan allows up to ${limits.sitePages} pages per site scan. Upgrade to Pro for 10,000+ pages (up to 50,000).`, plan, limit: limits.sitePages, requiredPlan: plan === 'free' ? 'pro' : 'team' }, 403) };
    }
    if (!monitorId) {
      const dayCount = await env.DB.prepare('SELECT COUNT(*) AS n FROM site_scans WHERE user_id = ? AND created_at > ?').bind(userId, dayStartIso()).first();
      if ((dayCount?.n || 0) >= limits.siteScansPerDay) return { error: json({ ok: false, error: 'daily_site_scan_limit', limit: limits.siteScansPerDay, requiredPlan: plan === 'free' ? 'pro' : 'team' }, 429) };
      const active = await env.DB.prepare("SELECT COUNT(*) AS n FROM site_scans WHERE user_id = ? AND status IN ('queued','discovering','running')").bind(userId).first();
      if ((active?.n || 0) >= limits.concurrentSite) return { error: json({ ok: false, error: 'concurrent_site_scan_limit', limit: limits.concurrentSite, active: active?.n || 0, message: 'Wait for the active site scan to finish or upgrade for more concurrency.' }, 429) };
    }
    const config = siteConfigFromBody(data, limits);
    const host = hostFromUrl(norm);
    const now = nowIso();
    const site = await ensureSiteForUser(env, userId, norm, host, now);
    const project = site ? { id: site.project_id } : await ensureDefaultProject(env, userId, now);
    const id = `sscan_${crypto.randomUUID()}`;
    const name = cleanText(data.name || site?.name || host, 160) || host;
    const expiresAt = addDays(now, retentionDaysForPlan(plan));
    await env.DB.prepare(
      `INSERT INTO site_scans(id, user_id, project_id, site_id, name, url, host, mode, status, config_json, monitor_id, created_at, updated_at, expires_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    ).bind(id, userId, project.id, site ? site.id : null, name, norm, host, config.mode, 'queued', jsonText(config, 8000), monitorId || null, now, now, expiresAt).run();
    await insertEvent(env, userId, 'web.site.started', { siteScanId: id, host, mode: config.mode, maxPages: config.maxPages, plan }, expiresAt, { plan });
    const task = processSiteScan(env, id, { timeBudgetMs: 20000 }).catch((e) => console.error('bg site scan failed', e));
    if (typeof waitUntil === 'function') waitUntil(task); else task;
    return { id, row: await env.DB.prepare('SELECT * FROM site_scans WHERE id = ?').bind(id).first() };
  }

  async function handleCreateSiteScan(request, env, waitUntil) {
    const { auth, error } = await requireUserAuth(request, env);
    if (error) return error;
    const { data, error: bodyErr } = await readJsonBody(request, 64 * 1024);
    if (bodyErr) return bodyErr;
    const created = await createSiteScanForUser(env, auth.user.id, data, waitUntil, null);
    if (created.error) return created.error;
    return json({ ok: true, siteScan: publicSiteScan(created.row, false) }, 201);
  }

  async function handleListSiteScans(request, env, url) {
    const { auth, error } = await requireUserAuth(request, env);
    if (error) return error;
    const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 50, 1), 200);
    const rows = await env.DB.prepare('SELECT * FROM site_scans WHERE user_id = ? ORDER BY created_at DESC LIMIT ?').bind(auth.user.id, limit).all();
    return json({ ok: true, siteScans: (rows.results || []).map((r) => publicSiteScan(r, false)) });
  }

  async function ownSiteScan(request, env, id) {
    const { auth, error } = await requireUserAuth(request, env);
    if (error) return { error };
    const row = await env.DB.prepare('SELECT * FROM site_scans WHERE id = ? AND user_id = ? LIMIT 1').bind(id, auth.user.id).first();
    if (!row) return { error: json({ ok: false, error: 'site_scan_not_found' }, 404) };
    return { row, auth };
  }

  async function handleSiteScanItem(request, env, id, method, url, waitUntil, action = '') {
    const own = await ownSiteScan(request, env, id);
    if (own.error) return own.error;
    let row = own.row;
    if (action === 'step' && method === 'POST') {
      row = await processSiteScan(env, id, { timeBudgetMs: 7000, maxSubrequests: 12 });
      return json({ ok: true, siteScan: publicSiteScan(row) });
    }
    if (action === 'cancel' && method === 'POST') {
      await env.DB.prepare("UPDATE site_scans SET status = 'cancelled', finished_at = ?, updated_at = ? WHERE id = ? AND status IN ('queued','discovering','running')").bind(nowIso(), nowIso(), id).run();
      row = await env.DB.prepare('SELECT * FROM site_scans WHERE id = ?').bind(id).first();
      await insertEvent(env, own.auth.user.id, 'web.site.cancelled', { siteScanId: id });
      return json({ ok: true, siteScan: publicSiteScan(row, false) });
    }
    if (action === 'retry-failed' && method === 'POST') {
      await env.DB.prepare("UPDATE site_scan_pages SET status = 'pending', error = NULL, http_status = NULL, score = NULL, grade = '', issues_count = 0, finished_at = NULL WHERE scan_id = ? AND status = 'failed'").bind(id).run();
      await env.DB.prepare("UPDATE site_scans SET status = 'running', error = NULL, finished_at = NULL, updated_at = ? WHERE id = ?").bind(nowIso(), id).run();
      const task = processSiteScan(env, id, { timeBudgetMs: 20000 }).catch(() => {});
      if (typeof waitUntil === 'function') waitUntil(task); else task;
      row = await env.DB.prepare('SELECT * FROM site_scans WHERE id = ?').bind(id).first();
      return json({ ok: true, siteScan: publicSiteScan(row, false) });
    }
    if (action === 'share') {
      if (method === 'POST') {
        let token = row.share_token; if (!token || !row.is_public) token = `shr_${randomHex(16)}`;
        await env.DB.prepare('UPDATE site_scans SET is_public = 1, share_token = ?, updated_at = ? WHERE id = ?').bind(token, nowIso(), id).run();
        return json({ ok: true, shared: true, shareToken: token, sharePath: `/share/site/${token}` });
      }
      if (method === 'DELETE') {
        await env.DB.prepare('UPDATE site_scans SET is_public = 0, share_token = NULL, updated_at = ? WHERE id = ?').bind(nowIso(), id).run();
        return json({ ok: true, shared: false });
      }
    }
    if (action === 'pages' && method === 'GET') {
      const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 100, 1), 500);
      const offset = Math.max(Number(url.searchParams.get('offset')) || 0, 0);
      const status = cleanText(url.searchParams.get('status') || '', 20);
      let rows;
      if (status) rows = await env.DB.prepare('SELECT id, url, depth, status, http_status, score, grade, issues_count, top_issues_json, title, ttfb_ms, error, finished_at FROM site_scan_pages WHERE scan_id = ? AND status = ? ORDER BY issues_count DESC, id ASC LIMIT ? OFFSET ?').bind(id, status, limit, offset).all();
      else rows = await env.DB.prepare('SELECT id, url, depth, status, http_status, score, grade, issues_count, top_issues_json, title, ttfb_ms, error, finished_at FROM site_scan_pages WHERE scan_id = ? ORDER BY issues_count DESC, id ASC LIMIT ? OFFSET ?').bind(id, limit, offset).all();
      return json({ ok: true, pages: (rows.results || []).map((p) => ({ ...p, topIssues: safeJson(p.top_issues_json, []) || [] })) });
    }
    if (method === 'GET') {
      const pages = await env.DB.prepare(
        "SELECT url, depth, status, http_status, score, grade, issues_count, top_issues_json, title, ttfb_ms FROM site_scan_pages WHERE scan_id = ? ORDER BY issues_count DESC, id ASC LIMIT 50"
      ).bind(id).all();
      return json({ ok: true, siteScan: publicSiteScan(row), topPages: (pages.results || []).map((p) => ({ ...p, topIssues: safeJson(p.top_issues_json, []) || [] })) });
    }
    if (method === 'DELETE') {
      await env.DB.batch([env.DB.prepare('DELETE FROM site_scan_pages WHERE scan_id = ?').bind(id), env.DB.prepare('DELETE FROM site_scans WHERE id = ?').bind(id)]);
      return json({ ok: true, deleted: true });
    }
    return json({ ok: false, error: 'method_not_allowed' }, 405);
  }

  async function handlePublicSiteScan(request, env, token) {
    const row = await env.DB.prepare('SELECT * FROM site_scans WHERE share_token = ? AND is_public = 1 LIMIT 1').bind(token).first();
    if (!row) return json({ ok: false, error: 'share_not_found' }, 404);
    const pages = await env.DB.prepare(
      "SELECT url, depth, status, http_status, score, grade, issues_count, top_issues_json, title, ttfb_ms FROM site_scan_pages WHERE scan_id = ? ORDER BY issues_count DESC, id ASC LIMIT 100"
    ).bind(row.id).all();
    const scan = publicSiteScan(row); delete scan.shareToken;
    return json({ ok: true, siteScan: scan, topPages: (pages.results || []).map((p) => ({ ...p, topIssues: safeJson(p.top_issues_json, []) || [] })) });
  }

  // ---------- monitors ----------
  function publicMonitor(row) {
    if (!row) return null;
    return {
      id: row.id, userId: row.user_id, projectId: row.project_id || null, siteId: row.site_id || null, name: row.name || '',
      url: row.url, host: row.host || '', kind: row.kind, frequency: row.frequency, enabled: !!row.enabled,
      config: safeJson(row.config_json, {}), webhookUrl: row.webhook_url || null, alertOn: row.alert_on,
      nextRunAt: row.next_run_at || null, lastRunAt: row.last_run_at || null, lastStatus: row.last_status || null,
      lastScore: row.last_score, lastGrade: row.last_grade || '', lastScanId: row.last_scan_id || null, lastSiteScanId: row.last_site_scan_id || null,
      consecutiveFailures: row.consecutive_failures || 0, createdAt: row.created_at, updatedAt: row.updated_at,
    };
  }
  async function sendWebhook(monitor, payload) {
    if (!monitor.webhook_url) return false;
    try {
      const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 8000);
      const res = await fetch(monitor.webhook_url, {
        method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': 'IndexGuardMonitor/1.0' },
        body: JSON.stringify(payload), signal: ctrl.signal,
      });
      clearTimeout(timer);
      try { if (res.body) await res.body.cancel(); } catch (e) {}
      return res.ok;
    } catch (e) { return false; }
  }
  async function runSingleMonitor(env, monitor, opts = {}) {
    const startedAt = nowIso(); const t0 = Date.now();
    const result = await probeUrl(monitor.url, {
      pageType: safeJson(monitor.config_json, {}).pageType || 'website', sampleSitemap: false,
      timeoutMs: 18000, consecutiveFailures: monitor.consecutive_failures || 0,
    });
    const finished = nowIso(); const durationMs = Date.now() - t0;
    const plan = await getUserPlan(env, monitor.user_id);
    const expiresAt = addDays(finished, retentionDaysForPlan(plan));
    const host = monitor.host || hostFromUrl(monitor.url);
    let status = 'failed', score = null, grade = '', issues = 0, scanId = null, nextConsecutive = (monitor.consecutive_failures || 0) + 1;
    if (result && result.ok) {
      status = (result.report.grade === 'D' || result.report.vetoed) ? 'alert' : 'ok';
      score = result.report.score; grade = result.report.grade; issues = result.report.counts.failed; nextConsecutive = 0;
      const id = `wscan_${crypto.randomUUID()}`; scanId = id;
      const report = result.report;
      const diagnostics = { title: result.extra.title, headers: result.extra.headers, engine: 'server-static', rulesVersion: RULES_VERSION, deviceTier: 'T0', metrics: result.metrics, monitorId: monitor.id };
      await env.DB.prepare(
        `INSERT INTO web_scans(id, user_id, url, final_url, host, page_type, status, score, grade, verdict, issues_count, passed_count,
          unmeasured_count, coverage_pct, report_json, diagnostics_json, duration_ms, trigger_source, created_at, expires_at, updated_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
      ).bind(id, monitor.user_id, monitor.url, result.finalUrl, host, 'website', 'done', score, grade, report.admission?.verdict || '',
        issues, report.counts.passed, report.counts.notMeasured, report.coveragePct, jsonText(report, 300000), jsonText(diagnostics, 120000),
        durationMs, 'monitor', finished, expiresAt, finished).run();
      await insertScanSummary(env, {
        id: `scan_${id}`, userId: monitor.user_id, projectId: monitor.project_id, siteId: monitor.site_id, kind: 'single', triggerSource: 'monitor',
        url: monitor.url, host, status: 'done', score, grade, verdict: report.admission?.verdict || '', pageType: 'website',
        issuesCount: issues, passedCount: report.counts.passed, unmeasuredCount: report.counts.notMeasured, severity: severityFromIssues(report.issues),
        durationMs, pagesCount: 1, pagesOk: 1, topRules: topRulesFromIssues(report.issues), plan, startedAt, finishedAt: finished,
      });
    } else {
      const id = `wscan_${crypto.randomUUID()}`; scanId = id;
      const err = (result && (result.error || result.message)) || 'probe_failed';
      await env.DB.prepare(
        `INSERT INTO web_scans(id, user_id, url, host, page_type, status, report_json, diagnostics_json, duration_ms, trigger_source, error_category, created_at, expires_at, updated_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
      ).bind(id, monitor.user_id, monitor.url, host, 'website', 'failed', jsonText({ error: err }, 2000), jsonText({ error: err }, 2000), durationMs, 'monitor', err, finished, expiresAt, finished).run();
    }
    const prevScore = monitor.last_score == null ? null : Number(monitor.last_score);
    const drop = prevScore != null && score != null ? prevScore - score : 0;
    const thresholdDrop = Number(safeJson(monitor.config_json, {}).regressionDrop ?? 5);
    const alert = status === 'failed' || status === 'alert' || drop >= thresholdDrop || nextConsecutive >= 2;
    let alertSent = false;
    if (alert) {
      alertSent = await sendWebhook(monitor, {
        event: 'monitor.alert', monitorId: monitor.id, name: monitor.name, url: monitor.url, status, score, grade,
        previousScore: prevScore, drop, issuesCount: issues, consecutiveFailures: nextConsecutive, scanId, checkedAt: finished,
      });
    }
    const runId = `mrun_${crypto.randomUUID()}`;
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO monitor_runs(id, monitor_id, user_id, status, score, grade, issues_count, scan_id, alert_sent, error, duration_ms, created_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`
      ).bind(runId, monitor.id, monitor.user_id, status, score, grade, issues, scanId, alertSent ? 1 : 0, status === 'failed' ? 'probe_failed' : null, durationMs, finished),
      env.DB.prepare(
        `UPDATE monitors SET last_run_at = ?, last_status = ?, last_score = ?, last_grade = ?, last_scan_id = ?, consecutive_failures = ?, updated_at = ? WHERE id = ?`
      ).bind(finished, status, score, grade, scanId, nextConsecutive, finished, monitor.id),
    ]);
    return { status, score, grade, issues, scanId, alertSent, consecutiveFailures: nextConsecutive };
  }
  async function runMonitor(env, monitor, waitUntil) {
    if (monitor.kind === 'site') {
      const created = await createSiteScanForUser(env, monitor.user_id, { ...safeJson(monitor.config_json, {}), url: monitor.url, name: monitor.name }, waitUntil, monitor.id);
      if (created.error) {
        const runId = `mrun_${crypto.randomUUID()}`;
        await env.DB.prepare('INSERT INTO monitor_runs(id, monitor_id, user_id, status, error, created_at) VALUES(?,?,?,?,?,?)')
          .bind(runId, monitor.id, monitor.user_id, 'failed', 'site_scan_create_failed', nowIso()).run();
        await env.DB.prepare('UPDATE monitors SET last_run_at = ?, last_status = ?, consecutive_failures = consecutive_failures + 1, updated_at = ? WHERE id = ?')
          .bind(nowIso(), 'failed', nowIso(), monitor.id).run();
        return { status: 'failed', error: 'site_scan_create_failed' };
      }
      const runId = `mrun_${crypto.randomUUID()}`;
      await env.DB.batch([
        env.DB.prepare('INSERT INTO monitor_runs(id, monitor_id, user_id, status, site_scan_id, created_at) VALUES(?,?,?,?,?,?)')
          .bind(runId, monitor.id, monitor.user_id, 'queued', created.id, nowIso()),
        env.DB.prepare('UPDATE monitors SET last_run_at = ?, last_status = ?, last_site_scan_id = ?, updated_at = ? WHERE id = ?')
          .bind(nowIso(), 'queued', created.id, nowIso(), monitor.id),
      ]);
      return { status: 'queued', siteScanId: created.id };
    }
    return await runSingleMonitor(env, monitor);
  }
  async function handleCreateMonitor(request, env, waitUntil) {
    const { auth, error } = await requireUserAuth(request, env);
    if (error) return error;
    const { data, error: bodyErr } = await readJsonBody(request, 32 * 1024);
    if (bodyErr) return bodyErr;
    const plan = await getUserPlan(env, auth.user.id); const limits = limitsForPlan(plan);
    const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM monitors WHERE user_id = ?').bind(auth.user.id).first();
    if ((count?.n || 0) >= limits.monitors) return json({ ok: false, error: 'monitor_limit', limit: limits.monitors, requiredPlan: plan === 'free' ? 'pro' : 'team' }, 403);
    const norm = normalizeHttpUrl(data.url); if (!norm) return json({ ok: false, error: 'invalid_url' }, 400);
    const pub = isPublicUrl(norm); if (!pub.ok) return json({ ok: false, error: pub.reason }, 400);
    const kind = data.kind === 'site' ? 'site' : 'single';
    const frequency = ['6h', 'daily', 'weekly'].includes(data.frequency) ? data.frequency : 'daily';
    let webhookUrl = '';
    if (data.webhookUrl) { const w = normalizeHttpUrl(data.webhookUrl); const wp = w ? isPublicUrl(w) : { ok: false }; if (!wp.ok) return json({ ok: false, error: 'invalid_webhook_url' }, 400); webhookUrl = w; }
    const config = { ...(data.config && typeof data.config === 'object' ? data.config : {}) };
    if (kind === 'site') {
      const c = siteConfigFromBody({ ...config, url: norm }, limits);
      Object.assign(config, c);
    }
    const now = nowIso();
    const nextRunAt = new Date(Date.now() + FREQ_MS[frequency]).toISOString();
    const host = hostFromUrl(norm);
    const site = await ensureSiteForUser(env, auth.user.id, norm, host, now);
    const id = `mon_${crypto.randomUUID()}`;
    const name = cleanText(data.name || host, 160) || host;
    await env.DB.prepare(
      `INSERT INTO monitors(id, user_id, project_id, site_id, name, url, host, kind, frequency, enabled, config_json, webhook_url, alert_on, next_run_at, created_at, updated_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    ).bind(id, auth.user.id, site ? site.project_id : null, site ? site.id : null, name, norm, host, kind, frequency, 1,
      jsonText(config, 12000), webhookUrl || null, 'regression_or_failure', nextRunAt, now, now).run();
    await insertEvent(env, auth.user.id, 'web.monitor.created', { monitorId: id, kind, frequency, host }, null, { plan });
    let run = null;
    if (data.runNow === true) {
      const row = await env.DB.prepare('SELECT * FROM monitors WHERE id = ?').bind(id).first();
      run = await runMonitor(env, row, waitUntil);
    }
    const row = await env.DB.prepare('SELECT * FROM monitors WHERE id = ?').bind(id).first();
    return json({ ok: true, monitor: publicMonitor(row), initialRun: run }, 201);
  }
  async function handleListMonitors(request, env) {
    const { auth, error } = await requireUserAuth(request, env);
    if (error) return error;
    const rows = await env.DB.prepare('SELECT * FROM monitors WHERE user_id = ? ORDER BY created_at DESC LIMIT 200').bind(auth.user.id).all();
    const runs = await env.DB.prepare(
      `SELECT r.* FROM monitor_runs r JOIN monitors m ON m.id = r.monitor_id WHERE m.user_id = ? ORDER BY r.created_at DESC LIMIT 100`
    ).bind(auth.user.id).all();
    return json({ ok: true, monitors: (rows.results || []).map(publicMonitor), runs: runs.results || [] });
  }
  async function ownMonitor(request, env, id) {
    const { auth, error } = await requireUserAuth(request, env);
    if (error) return { error };
    const row = await env.DB.prepare('SELECT * FROM monitors WHERE id = ? AND user_id = ? LIMIT 1').bind(id, auth.user.id).first();
    if (!row) return { error: json({ ok: false, error: 'monitor_not_found' }, 404) };
    return { row, auth };
  }
  async function handleMonitorItem(request, env, id, method, waitUntil, action = '') {
    const own = await ownMonitor(request, env, id);
    if (own.error) return own.error;
    const row = own.row;
    if (action === 'run' && method === 'POST') {
      const run = await runMonitor(env, row, waitUntil);
      const updated = await env.DB.prepare('SELECT * FROM monitors WHERE id = ?').bind(id).first();
      return json({ ok: true, run, monitor: publicMonitor(updated) });
    }
    if (action === 'runs' && method === 'GET') {
      const runs = await env.DB.prepare('SELECT * FROM monitor_runs WHERE monitor_id = ? ORDER BY created_at DESC LIMIT 100').bind(id).all();
      return json({ ok: true, runs: runs.results || [] });
    }
    if (method === 'GET') return json({ ok: true, monitor: publicMonitor(row) });
    if (method === 'PATCH' || method === 'POST') {
      const { data, error: bodyErr } = await readJsonBody(request, 32 * 1024);
      if (bodyErr) return bodyErr;
      const patch = {};
      if (typeof data.name === 'string') patch.name = cleanText(data.name, 160);
      if (typeof data.enabled === 'boolean') patch.enabled = data.enabled ? 1 : 0;
      if (data.frequency && FREQ_MS[data.frequency]) patch.frequency = data.frequency;
      if (typeof data.url === 'string') { const n = normalizeHttpUrl(data.url); if (!n || !isPublicUrl(n).ok) return json({ ok: false, error: 'invalid_url' }, 400); patch.url = n; patch.host = hostFromUrl(n); }
      if (typeof data.webhookUrl === 'string') {
        if (!data.webhookUrl.trim()) patch.webhook_url = null;
        else { const w = normalizeHttpUrl(data.webhookUrl); if (!w || !isPublicUrl(w).ok) return json({ ok: false, error: 'invalid_webhook_url' }, 400); patch.webhook_url = w; }
      }
      if (data.config && typeof data.config === 'object') patch.config_json = jsonText(data.config, 12000);
      if (data.frequency && FREQ_MS[data.frequency]) patch.next_run_at = new Date(Date.now() + FREQ_MS[data.frequency]).toISOString();
      if (data.runNow === true) { const run = await runMonitor(env, row, waitUntil); }
      const keys = Object.keys(patch);
      if (keys.length) {
        const sets = keys.map((k) => `${k} = ?`).join(', ');
        await env.DB.prepare(`UPDATE monitors SET ${sets}, updated_at = ? WHERE id = ?`).bind(...keys.map((k) => patch[k]), nowIso(), id).run();
      }
      const updated = await env.DB.prepare('SELECT * FROM monitors WHERE id = ?').bind(id).first();
      return json({ ok: true, monitor: publicMonitor(updated) });
    }
    if (method === 'DELETE') {
      await env.DB.batch([env.DB.prepare('DELETE FROM monitor_runs WHERE monitor_id = ?').bind(id), env.DB.prepare('DELETE FROM monitors WHERE id = ?').bind(id)]);
      return json({ ok: true, deleted: true });
    }
    return json({ ok: false, error: 'method_not_allowed' }, 405);
  }

  async function runDueMonitors(env, waitUntil) {
    const now = nowIso();
    const due = await env.DB.prepare("SELECT * FROM monitors WHERE enabled = 1 AND next_run_at IS NOT NULL AND next_run_at <= ? ORDER BY next_run_at ASC LIMIT 20").bind(now).all();
    const results = [];
    for (const m of due.results || []) {
      try {
        const run = await runMonitor(env, m, waitUntil);
        const next = new Date(Date.now() + (FREQ_MS[m.frequency] || FREQ_MS.daily)).toISOString();
        await env.DB.prepare('UPDATE monitors SET next_run_at = ?, updated_at = ? WHERE id = ?').bind(next, nowIso(), m.id).run();
        results.push({ id: m.id, ok: true, run });
      } catch (e) {
        results.push({ id: m.id, ok: false, error: String(e && e.message || e).slice(0, 120) });
      }
    }
    return results;
  }

  // ---------- team members ----------
  async function handleTeam(request, env, url, method) {
    const { auth, error } = await requireUserAuth(request, env);
    if (error) return error;
    const plan = await getUserPlan(env, auth.user.id); const limits = limitsForPlan(plan);
    const projectId = cleanId(url.searchParams.get('projectId') || '') || null;
    if (method === 'GET') {
      if (!projectId) return json({ ok: false, error: 'projectId_required' }, 400);
      const proj = await env.DB.prepare('SELECT id FROM projects WHERE id = ? AND user_id = ? LIMIT 1').bind(projectId, auth.user.id).first();
      if (!proj) return json({ ok: false, error: 'project_not_found' }, 404);
      const rows = await env.DB.prepare(
        `SELECT tm.id, tm.project_id, tm.user_id, tm.email, tm.role, tm.created_at, u.name FROM team_members tm LEFT JOIN users u ON u.id = tm.user_id WHERE tm.project_id = ? ORDER BY tm.created_at ASC`
      ).bind(projectId).all();
      return json({ ok: true, teamEnabled: limits.team, members: rows.results || [], plan });
    }
    if (method === 'POST') {
      if (!limits.team) return json({ ok: false, error: 'plan_required', requiredPlan: 'team', message: 'Team collaboration is available on the Team plan and above.' }, 402);
      const { data, error: bodyErr } = await readJsonBody(request, 16 * 1024);
      if (bodyErr) return bodyErr;
      const pid = cleanId(data.projectId || '') || '';
      const email = cleanText(data.email, 254).toLowerCase();
      const role = ['viewer', 'editor', 'admin'].includes(data.role) ? data.role : 'viewer';
      if (!pid || !email) return json({ ok: false, error: 'project_and_email_required' }, 400);
      const proj = await env.DB.prepare('SELECT id FROM projects WHERE id = ? AND user_id = ? LIMIT 1').bind(pid, auth.user.id).first();
      if (!proj) return json({ ok: false, error: 'project_not_found' }, 404);
      const user = await env.DB.prepare('SELECT id, email, name FROM users WHERE email = ? LIMIT 1').bind(email).first();
      if (!user) return json({ ok: false, error: 'user_not_registered', message: 'Invitee must register an IndexGuard account first, then you can add them by email.' }, 404);
      if (user.id === auth.user.id) return json({ ok: false, error: 'cannot_add_self' }, 400);
      const id = `tm_${crypto.randomUUID()}`;
      await env.DB.prepare('INSERT OR IGNORE INTO team_members(id, project_id, user_id, email, role, invited_by, created_at) VALUES(?,?,?,?,?,?,?)')
        .bind(id, pid, user.id, email, role, auth.user.id, nowIso()).run();
      const rows = await env.DB.prepare('SELECT tm.id, tm.project_id, tm.user_id, tm.email, tm.role, tm.created_at, u.name FROM team_members tm LEFT JOIN users u ON u.id = tm.user_id WHERE tm.project_id = ?').bind(pid).all();
      return json({ ok: true, members: rows.results || [] }, 201);
    }
    if (method === 'DELETE') {
      const memberId = cleanId(url.searchParams.get('id') || '') || '';
      if (!memberId) return json({ ok: false, error: 'member_id_required' }, 400);
      const row = await env.DB.prepare('SELECT tm.id, tm.project_id FROM team_members tm JOIN projects p ON p.id = tm.project_id WHERE tm.id = ? AND p.user_id = ? LIMIT 1').bind(memberId, auth.user.id).first();
      if (!row) return json({ ok: false, error: 'member_not_found' }, 404);
      await env.DB.prepare('DELETE FROM team_members WHERE id = ?').bind(memberId).run();
      return json({ ok: true, deleted: true });
    }
    return json({ ok: false, error: 'method_not_allowed' }, 405);
  }

  // ---------- web overview / data ----------
  async function handleWebOverview(request, env) {
    const { auth, error } = await requireUserAuth(request, env);
    if (error) return error;
    const uid = auth.user.id; const plan = auth.user.plan || 'free'; const limits = limitsForPlan(plan);
    const [webScans, siteScans, monitors, teams, recent, recentSite, recentMon] = await Promise.all([
      env.DB.prepare('SELECT COUNT(*) AS n FROM web_scans WHERE user_id = ?').bind(uid).first(),
      env.DB.prepare('SELECT COUNT(*) AS n FROM site_scans WHERE user_id = ?').bind(uid).first(),
      env.DB.prepare('SELECT COUNT(*) AS n FROM monitors WHERE user_id = ?').bind(uid).first(),
      env.DB.prepare('SELECT COUNT(*) AS n FROM team_members WHERE user_id = ?').bind(uid).first(),
      env.DB.prepare('SELECT id, url, final_url, host, status, score, grade, verdict, issues_count, coverage_pct, created_at FROM web_scans WHERE user_id = ? ORDER BY created_at DESC LIMIT 8').bind(uid).all(),
      env.DB.prepare('SELECT id, url, host, status, pages_done, pages_total, avg_score, grade, issues_total, created_at FROM site_scans WHERE user_id = ? ORDER BY created_at DESC LIMIT 8').bind(uid).all(),
      env.DB.prepare('SELECT id, name, url, kind, frequency, enabled, last_status, last_score, last_run_at FROM monitors WHERE user_id = ? ORDER BY created_at DESC LIMIT 8').bind(uid).all(),
    ]);
    return json({
      ok: true, user: ctx.publicUser(auth.user), plan, limits,
      counts: { webScans: webScans?.n || 0, siteScans: siteScans?.n || 0, monitors: monitors?.n || 0, sharedProjects: teams?.n || 0 },
      recentScans: recent.results || [], recentSiteScans: recentSite.results || [], recentMonitors: recentMon.results || [],
    });
  }

  async function handleWebStats(request, env) {
    // public aggregate stats for landing/social proof (no individual data)
    const [scans, sites, monitors, benchmarks] = await Promise.all([
      env.DB.prepare('SELECT COUNT(*) AS n FROM web_scans').first(),
      env.DB.prepare('SELECT COUNT(*) AS n FROM site_scans').first(),
      env.DB.prepare('SELECT COUNT(*) AS n FROM monitors').first(),
      env.DB.prepare("SELECT dimension, bucket, metric, value, n FROM benchmarks_daily WHERE day = (SELECT MAX(day) FROM benchmarks_daily) ORDER BY dimension, bucket, metric LIMIT 100").all(),
    ]);
    return json({ ok: true, totals: { webScans: scans?.n || 0, siteScans: sites?.n || 0, monitors: monitors?.n || 0 }, benchmarks: benchmarks.results || [] });
  }

  // ---------- scheduled / cleanup ----------
  async function cleanupExpiredWeb(env) {
    const now = nowIso();
    try {
      await env.DB.batch([
        env.DB.prepare('DELETE FROM web_scans WHERE expires_at IS NOT NULL AND expires_at < ?').bind(now),
        env.DB.prepare('DELETE FROM site_scans WHERE expires_at IS NOT NULL AND expires_at < ?').bind(now),
        env.DB.prepare('DELETE FROM events WHERE expires_at IS NOT NULL AND expires_at < ?').bind(now),
      ]);
    } catch (e) { console.error('cleanupExpiredWeb', e); }
  }
  async function onScheduled(env, ctx) {
    await cleanupExpiredWeb(env);
    const results = await runDueMonitors(env, ctx && ctx.waitUntil ? (p) => ctx.waitUntil(p) : null);
    // resume site jobs that were interrupted / left active (chunked; max 5 per cron tick)
    try {
      const active = await env.DB.prepare("SELECT id FROM site_scans WHERE status IN ('queued','discovering','running') ORDER BY updated_at ASC LIMIT 5").all();
      for (const r of active.results || []) {
        const p = processSiteScan(env, r.id, { timeBudgetMs: 15000 }).catch(() => {});
        if (ctx && ctx.waitUntil) ctx.waitUntil(p); else await p;
      }
    } catch (e) {}
    return { monitors: results };
  }

  // ---------- router ----------
  async function handle(request, env, url, path, method, waitUntil) {
    // 自有域名的 SEO 入口文件（此前 sitemap.xml 404，被 IndexGuard 自己判 R-SEO-006）
    if (method === 'GET' && path === '/robots.txt') {
      return new Response('User-agent: *\nAllow: /\nSitemap: https://indexguard.craftisle.com/sitemap.xml\n', { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
    }
    if (method === 'GET' && path === '/sitemap.xml') {
      const origin = 'https://indexguard.craftisle.com';
      const urls = ['/', '/scan', '/site', '/monitors', '/history', '/pricing', '/benchmarks', '/team', '/account'];
      const body = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + urls.map((u) => '  <url><loc>' + origin + u + '</loc></url>').join('\n') + '\n</urlset>\n';
      return new Response(body, { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
    }
    // static app shell
    const appPaths = ['/', '/app', '/scan', '/site', '/monitors', '/history', '/pricing', '/benchmarks', '/team', '/account'];
    const isShare = path.startsWith('/share/');
    if (method === 'GET' && (appPaths.includes(path) || isShare || path.startsWith('/app/'))) {
      const { WEB_HTML } = await import('./web-app.mjs');
      return new Response(WEB_HTML, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' } });
    }
    if (!env.DB) return null;
    // web scans
    if (path === '/v1/web/scan' && method === 'POST') return await handleWebScan(request, env, url);
    if (path === '/v1/web/scans' && method === 'GET') return await handleListWebScans(request, env, url);
    let m = path.match(/^\/v1\/web\/scans\/([^/]+)$/);
    if (m) return await handleWebScanItem(request, env, decodeURIComponent(m[1]), method, url);
    m = path.match(/^\/v1\/web\/scans\/([^/]+)\/share$/);
    if (m) return await handleWebScanShare(request, env, decodeURIComponent(m[1]), method, url);
    m = path.match(/^\/v1\/web\/public\/scan\/([^/]+)$/);
    if (m && method === 'GET') return await handlePublicScan(request, env, decodeURIComponent(m[1]));
    // site scans
    if (path === '/v1/web/site-scans' && method === 'POST') return await handleCreateSiteScan(request, env, waitUntil);
    if (path === '/v1/web/site-scans' && method === 'GET') return await handleListSiteScans(request, env, url);
    m = path.match(/^\/v1\/web\/site-scans\/([^/]+)$/);
    if (m) return await handleSiteScanItem(request, env, decodeURIComponent(m[1]), method, url, waitUntil, '');
    m = path.match(/^\/v1\/web\/site-scans\/([^/]+)\/(step|cancel|retry-failed|share|pages)$/);
    if (m) return await handleSiteScanItem(request, env, decodeURIComponent(m[1]), method, url, waitUntil, m[2]);
    m = path.match(/^\/v1\/web\/public\/site\/([^/]+)$/);
    if (m && method === 'GET') return await handlePublicSiteScan(request, env, decodeURIComponent(m[1]));
    // monitors
    if (path === '/v1/web/monitors' && method === 'POST') return await handleCreateMonitor(request, env, waitUntil);
    if (path === '/v1/web/monitors' && method === 'GET') return await handleListMonitors(request, env);
    m = path.match(/^\/v1\/web\/monitors\/([^/]+)$/);
    if (m) return await handleMonitorItem(request, env, decodeURIComponent(m[1]), method, waitUntil, '');
    m = path.match(/^\/v1\/web\/monitors\/([^/]+)\/(run|runs)$/);
    if (m) return await handleMonitorItem(request, env, decodeURIComponent(m[1]), method, waitUntil, m[2]);
    // team
    if (path === '/v1/web/team') return await handleTeam(request, env, url, method);
    // overview / stats
    if (path === '/v1/web/overview' && method === 'GET') return await handleWebOverview(request, env);
    if (path === '/v1/web/stats' && method === 'GET') return await handleWebStats(request, env);
    // billing
    if (path === '/v1/billing/plans' && method === 'GET') return await handleBillingPlans(request, env);
    if (path === '/v1/billing/checkout' && method === 'POST') return await handleBillingCheckout(request, env);
    if (path === '/v1/billing/redeem' && method === 'POST') return await handleBillingRedeem(request, env);
    if (path === '/v1/billing/webhook' && method === 'POST') return await handleBillingWebhook(request, env);
    if (path === '/v1/billing/me' && method === 'GET') return await handleBillingMe(request, env);
    if (path === '/v1/billing/portal' && method === 'POST') return await handleBillingPortal(request, env);
    if (path === '/v1/billing/cancel' && method === 'POST') return await creemUpdateCancel(request, env, true);
    if (path === '/v1/billing/resume' && method === 'POST') return await creemUpdateCancel(request, env, false);
    return null;
  }

  return {
    handle, processSiteScan, runDueMonitors, runMonitor, onScheduled, cleanupExpiredWeb,
    handlePublicScan, handlePublicSiteScan, publicPlanInfo,
  };
}

export { PLAN_LIMITS, FREQ_MS };
