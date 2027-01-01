// End-to-end payment chain smoke test: registration, login, password change, Stripe checkout (monthly/yearly),
// return-from-checkout sync, signed webhooks, portal/cancel/resume, billing history, auth rate limits.
// Usage:
//   1) Start telemetry/mock-stripe.mjs (or run this file: it starts the mock Stripe API on MOCK_PORT)
//   2) Start worker locally with:
//      wrangler dev --port 8799 --local --var STRIPE_SECRET_KEY:sk_test_mock --var STRIPE_WEBHOOK_SECRET:whsec_test \
//        --var STRIPE_API_BASE:http://127.0.0.1:8798
//   3) BASE=http://127.0.0.1:8799 node payment-smoke.mjs
import http from 'node:http';
import crypto from 'node:crypto';

const BASE = (process.env.BASE || 'http://127.0.0.1:8799').replace(/\/+$/, '');
const MOCK_PORT = Number(process.env.MOCK_PORT || 8798);
const WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET || 'whsec_test';
const stamp = Date.now().toString(36);

let passed = 0; let failed = 0;
function assert(cond, label) {
  if (cond) { passed++; console.log('PASS', label); }
  else { failed++; console.log('FAIL', label); }
}
async function req(path, opts = {}) {
  const headers = { 'content-type': 'application/json', ...(opts.headers || {}) };
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  const res = await fetch(BASE + path, { method: opts.method || 'GET', headers, body: opts.body == null ? undefined : (typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body)) });
  let data = null; try { data = await res.json(); } catch (e) {}
  return { res, data: data || {} };
}
function sign(payload, secret = WEBHOOK_SECRET, ts = Math.floor(Date.now() / 1000)) {
  const sig = crypto.createHmac('sha256', secret).update(`${ts}.${payload}`).digest('hex');
  return `t=${ts},v1=${sig}`;
}

// ---------- in-process mock Stripe API ----------
const mock = { sessions: new Map(), portalRequests: 0, subUpdates: [], checkouts: [], seq: 0 };
const server = http.createServer(async (rq, rs) => {
  const chunks = []; for await (const c of rq) chunks.push(c);
  const raw = Buffer.concat(chunks).toString('utf8');
  const form = new URLSearchParams(raw);
  const url = new URL(rq.url, `http://127.0.0.1:${MOCK_PORT}`);
  const send = (code, obj) => { rs.writeHead(code, { 'content-type': 'application/json' }); rs.end(JSON.stringify(obj)); };
  if (!(rq.headers.authorization || '').startsWith('Bearer sk_test_')) return send(401, { error: { message: 'bad mock stripe key' } });
  if (rq.method === 'POST' && url.pathname === '/v1/checkout/sessions') {
    const id = `cs_test_${stamp}_${++mock.seq}`;
    const hasPrice = !!form.get('line_items[0][price]');
    const hasPriceData = !!form.get('line_items[0][price_data][unit_amount]');
    if (!hasPrice && !hasPriceData) return send(400, { error: { message: 'missing price or price_data' } });
    const metadata = {};
    for (const [k, v] of form.entries()) { const m = k.match(/^metadata\[(.+)\]$/); if (m) metadata[m[1]] = v; }
    const subMeta = {};
    for (const [k, v] of form.entries()) { const m = k.match(/^subscription_data\[metadata\]\[(.+)\]$/); if (m) subMeta[m[1]] = v; }
    const amount = Number(form.get('line_items[0][price_data][unit_amount]') || 0);
    const interval = form.get('line_items[0][price_data][recurring][interval]') || 'month';
    const s = {
      id, object: 'checkout.session', url: `https://checkout.stripe.test/${id}`,
      metadata, subscription_metadata: subMeta, customer_email: form.get('customer_email') || null,
      customer: form.get('customer') || `cus_test_${stamp}`, subscription: `sub_test_${stamp}_${mock.seq}`,
      payment_status: 'paid', status: 'complete', amount_total: amount, currency: 'usd',
      mode: form.get('mode'), client_reference_id: form.get('client_reference_id') || null,
      success_url: form.get('success_url'), cancel_url: form.get('cancel_url'),
      _raw: Object.fromEntries(form.entries()), _interval: interval,
    };
    mock.checkouts.push(s); mock.sessions.set(id, s);
    return send(200, { id, object: 'checkout.session', url: s.url });
  }
  let m = url.pathname.match(/^\/v1\/checkout\/sessions\/([^/]+)$/);
  if (rq.method === 'GET' && m) {
    const s = mock.sessions.get(decodeURIComponent(m[1]));
    if (!s) return send(404, { error: { message: 'No such checkout session' } });
    return send(200, { id: s.id, object: s.object, metadata: s.metadata, client_reference_id: s.client_reference_id, customer: s.customer, subscription: s.subscription, payment_status: s.payment_status, status: s.status, amount_total: s.amount_total, currency: s.currency, mode: s.mode });
  }
  if (rq.method === 'POST' && url.pathname === '/v1/billing_portal/sessions') {
    mock.portalRequests++;
    return send(200, { id: `bps_${stamp}`, object: 'billing_portal.session', url: 'https://billing.stripe.test/session/portal_mock', customer: form.get('customer'), return_url: form.get('return_url') });
  }
  m = url.pathname.match(/^\/v1\/subscriptions\/([^/]+)$/);
  if (rq.method === 'POST' && m) {
    const subId = decodeURIComponent(m[1]); const cancel = form.get('cancel_at_period_end') === 'true';
    mock.subUpdates.push({ id: subId, cancel_at_period_end: cancel });
    return send(200, { id: subId, object: 'subscription', status: 'active', cancel_at_period_end: cancel });
  }
  return send(404, { error: { message: 'mock stripe: unknown path ' + rq.method + ' ' + url.pathname } });
});
await new Promise((resolve) => server.listen(MOCK_PORT, '127.0.0.1', resolve));

const email = `pay_${stamp}@example.com`;
const p1 = 'OldPass123!'; const p2 = 'NewPass456!';
let token1 = ''; let token2 = ''; let userId = '';

// 1) public plan catalog
let r = await req('/v1/billing/plans');
assert(r.data.ok && r.data.checkoutAvailable === true, 'plans: checkoutAvailable true when STRIPE_SECRET_KEY is set');
assert(r.data.cycles && r.data.cycles.join(',') === 'monthly,yearly', 'plans: monthly + yearly cycles advertised');
const proPlan = (r.data.plans || []).find((p) => p.id === 'pro');
const teamPlan = (r.data.plans || []).find((p) => p.id === 'team');
assert(proPlan && proPlan.priceMonthlyCents === 900 && proPlan.priceYearlyCents === 7900, 'plans: Pro $9/mo and $79/yr');
assert(teamPlan && teamPlan.priceMonthlyCents === 2900, 'plans: Team $29/mo');

// 2) register + validation + duplicate
r = await req('/v1/auth/register', { method: 'POST', body: { email, password: 'short', name: 'Pay Tester' } });
assert(r.res.status === 400 && r.data.error === 'password_too_short', 'register: weak password rejected');
r = await req('/v1/auth/register', { method: 'POST', body: { email, password: p1, name: 'Pay Tester' } });
assert(r.res.status === 201 && r.data.ok && r.data.token && r.data.user && r.data.user.plan === 'free', 'register: creates free account + session');
token1 = r.data.token; userId = r.data.user.id;
r = await req('/v1/auth/register', { method: 'POST', body: { email, password: p1, name: 'Dup' } });
assert(r.res.status === 409 && r.data.error === 'email_already_registered', 'register: duplicate email rejected');
r = await req('/v1/auth/login', { method: 'POST', body: { email, password: 'wrong-password' } });
assert(r.res.status === 401 && r.data.error === 'invalid_credentials', 'login: wrong password rejected');
r = await req('/v1/auth/login', { method: 'POST', body: { email, password: p1 } });
assert(r.data.ok && r.data.token, 'login: second session created');
token2 = r.data.token;

// 3) password change (invalidates other sessions, keeps current)
r = await req('/v1/auth/change-password', { method: 'POST', token: token1, body: { currentPassword: 'nope-nope', newPassword: p2 } });
assert(r.res.status === 403 && r.data.error === 'invalid_current_password', 'change-password: wrong current password rejected');
r = await req('/v1/auth/change-password', { method: 'POST', token: token1, body: { currentPassword: p1, newPassword: p2 } });
assert(r.data.ok && r.data.passwordChanged, 'change-password: updated with correct current password');
r = await req('/v1/auth/me', { token: token1 });
assert(r.data.ok, 'change-password: current session stays valid');
r = await req('/v1/auth/me', { token: token2 });
assert(r.res.status === 401, 'change-password: other sessions signed out');
r = await req('/v1/auth/login', { method: 'POST', body: { email, password: p1 } });
assert(r.res.status === 401, 'change-password: old password no longer works');
r = await req('/v1/auth/login', { method: 'POST', body: { email, password: p2 } });
assert(r.data.ok && r.data.token, 'change-password: new password works');
token2 = r.data.token;

// 4) checkout Pro monthly
r = await req('/v1/billing/checkout', { method: 'POST', token: token1, body: { plan: 'pro', cycle: 'monthly' } });
assert(r.data.ok && r.data.url && r.data.id, 'checkout: Pro monthly session created');
let checkout = mock.checkouts[mock.checkouts.length - 1];
assert(checkout && checkout._raw['line_items[0][price_data][unit_amount]'] === '900' && checkout._interval === 'month', 'checkout: inline price 900 cents / month');
assert(checkout.metadata.user_id === userId && checkout.metadata.plan === 'pro' && checkout.metadata.cycle === 'monthly', 'checkout: metadata user/plan/cycle attached');
assert(checkout.client_reference_id === userId && /\/account\?billing=success/.test(checkout.success_url) && /session_id=\{CHECKOUT_SESSION_ID\}/.test(checkout.success_url), 'checkout: success URL returns to account with session id');
assert(checkout.customer_email === email && !checkout._raw.customer, 'checkout: first purchase uses customer_email');
const firstSessionId = r.data.id;

// 5) return from checkout sync (before webhook)
r = await req('/v1/billing/me?session_id=' + encodeURIComponent(firstSessionId), { token: token1 });
assert(r.data.ok && r.data.plan === 'pro' && r.data.subscription && r.data.subscription.status === 'active' && r.data.subscription.cycle === 'monthly', 'billing/me: return sync activates Pro monthly');
assert(r.data.planInfo && r.data.planInfo.id === 'pro' && r.data.portalAvailable === true, 'billing/me: planInfo + portalAvailable');
r = await req('/v1/auth/me', { token: token1 });
assert(r.data.user && r.data.user.plan === 'pro', 'auth/me: user plan upgraded to pro');
r = await req('/v1/billing/checkout', { method: 'POST', token: token1, body: { plan: 'pro', cycle: 'monthly' } });
assert(r.res.status === 409 && r.data.error === 'already_subscribed', 'checkout: duplicate active subscription blocked');
r = await req('/v1/billing/checkout', { method: 'POST', token: token1, body: { plan: 'team', cycle: 'monthly' } });
assert(r.res.status === 409 && r.data.error === 'manage_existing_subscription', 'checkout: active subscriber switching plan is sent to management');

// 6) signed webhooks: updated past_due, duplicate, deleted
const subId = checkout.subscription;
const future = Math.floor(Date.now() / 1000) + 30 * 86400;
let ev = JSON.stringify({ id: `evt_upd_${stamp}`, type: 'customer.subscription.updated', data: { object: { id: subId, object: 'subscription', customer: checkout.customer, status: 'past_due', current_period_end: future, cancel_at_period_end: false, metadata: { user_id: userId, plan: 'pro', cycle: 'monthly' } } } });
r = await req('/v1/billing/webhook', { method: 'POST', body: ev, headers: { 'stripe-signature': sign(ev) } });
assert(r.data.ok && r.data.received && r.data.plan === 'pro', 'webhook: subscription.updated past_due keeps Pro access');
r = await req('/v1/billing/me', { token: token1 });
assert(r.data.subscription && r.data.subscription.status === 'past_due', 'webhook: local subscription status past_due');
r = await req('/v1/billing/webhook', { method: 'POST', body: ev, headers: { 'stripe-signature': sign(ev) } });
assert(r.data.ok && r.data.duplicate === true, 'webhook: duplicate event id is idempotent');

ev = JSON.stringify({ id: `evt_del_${stamp}`, type: 'customer.subscription.deleted', data: { object: { id: subId, object: 'subscription', customer: checkout.customer, status: 'canceled', metadata: { user_id: userId, plan: 'pro' } } } });
r = await req('/v1/billing/webhook', { method: 'POST', body: ev, headers: { 'stripe-signature': sign(ev) } });
assert(r.data.ok && r.data.plan === 'free', 'webhook: subscription.deleted downgrades to free');
r = await req('/v1/billing/me', { token: token1 });
assert(r.data.plan === 'free' && r.data.subscription && r.data.subscription.status === 'canceled', 'webhook: local state downgraded + canceled');

// 7) checkout Pro yearly with existing customer
r = await req('/v1/billing/checkout', { method: 'POST', token: token1, body: { plan: 'pro', cycle: 'yearly' } });
assert(r.data.ok && r.data.url, 'checkout: Pro yearly session created after cancellation');
checkout = mock.checkouts[mock.checkouts.length - 1];
assert(checkout._raw['line_items[0][price_data][unit_amount]'] === '7900' && checkout._interval === 'year', 'checkout: inline price 7900 cents / year');
assert(checkout._raw.customer === `cus_test_${stamp}` && !checkout._raw.customer_email, 'checkout: returning customer reused by customer id');
const yearlySessionId = r.data.id;
r = await req('/v1/billing/me?session_id=' + encodeURIComponent(yearlySessionId), { token: token1 });
assert(r.data.plan === 'pro' && r.data.subscription.cycle === 'yearly' && r.data.subscription.status === 'active', 'billing/me: yearly checkout sync activates Pro yearly');

// 8) portal + cancel/resume
r = await req('/v1/billing/portal', { method: 'POST', token: token1 });
assert(r.data.ok && r.data.url && mock.portalRequests === 1, 'portal: creates Stripe billing portal session');
r = await req('/v1/billing/cancel', { method: 'POST', token: token1 });
assert(r.data.ok && r.data.cancelAtPeriodEnd === true && mock.subUpdates[mock.subUpdates.length - 1].cancel_at_period_end === true, 'cancel: schedules cancel_at_period_end on Stripe');
r = await req('/v1/billing/me', { token: token1 });
assert(r.data.subscription && r.data.subscription.cancelAtPeriodEnd === true, 'cancel: local subscription marked cancelAtPeriodEnd');
r = await req('/v1/billing/resume', { method: 'POST', token: token1 });
assert(r.data.ok && r.data.cancelAtPeriodEnd === false && mock.subUpdates[mock.subUpdates.length - 1].cancel_at_period_end === false, 'resume: clears cancel_at_period_end on Stripe');
r = await req('/v1/billing/me', { token: token1 });
assert(r.data.subscription && r.data.subscription.cancelAtPeriodEnd === false, 'resume: local subscription updated');

// 9) invoice.paid reactivates past_due + history includes events
ev = JSON.stringify({ id: `evt_inv_${stamp}`, type: 'invoice.paid', data: { object: { id: `in_test_${stamp}`, object: 'invoice', subscription: checkout.subscription, customer: checkout.customer, amount_paid: 7900, currency: 'usd', lines: { data: [{ period: { end: future } }] } } } });
r = await req('/v1/billing/webhook', { method: 'POST', body: ev, headers: { 'stripe-signature': sign(ev) } });
assert(r.data.ok && r.data.plan === 'pro', 'webhook: invoice.paid keeps Pro active');
r = await req('/v1/billing/me', { token: token1 });
assert(r.data.subscription.status === 'active' && r.data.subscription.currentPeriodEnd, 'webhook: invoice.paid records period end + active status');
assert(Array.isArray(r.data.billingEvents) && r.data.billingEvents.length >= 5, 'billing/me: billing history populated');
assert(r.data.billingEvents.some((e) => e.event_type === 'checkout.created') && r.data.billingEvents.some((e) => e.event_type === 'customer.subscription.updated'), 'billing history: checkout + subscription events recorded');

// 10) invalid signatures
ev = JSON.stringify({ id: `evt_bad_${stamp}`, type: 'checkout.session.completed', data: { object: { metadata: { user_id: userId, plan: 'team' } } } });
r = await req('/v1/billing/webhook', { method: 'POST', body: ev, headers: { 'stripe-signature': 't=1,v1=deadbeef' } });
assert(r.res.status === 400 && r.data.error === 'invalid_signature', 'webhook: bad signature rejected');
r = await req('/v1/billing/webhook', { method: 'POST', body: ev, headers: { 'stripe-signature': sign(ev, WEBHOOK_SECRET, Math.floor(Date.now() / 1000) - 3600) } });
assert(r.res.status === 400 && r.data.error === 'invalid_signature_timestamp', 'webhook: expired timestamp rejected');

// 11) login rate limiting
const rlEmail = `rl_${stamp}@example.com`;
let last;
for (let i = 0; i < 15; i++) last = await req('/v1/auth/login', { method: 'POST', body: { email: rlEmail, password: 'wrong-password' } });
r = await req('/v1/auth/login', { method: 'POST', body: { email: rlEmail, password: 'wrong-password' } });
assert(last && last.res.status === 401 && r.res.status === 429 && r.data.error === 'too_many_attempts', 'login: rate limited after repeated failures');

console.log(`\nPayment chain smoke: ${passed} passed, ${failed} failed`);
server.close();
if (failed) process.exit(1);
