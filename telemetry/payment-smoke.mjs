// End-to-end payment chain smoke test: registration, login, password change, Creem checkout (monthly/yearly),
// return-from-checkout sync, signed webhooks, portal/cancel/resume, billing history, auth rate limits.
// Usage:
//   1) This file starts an in-process mock Creem API on MOCK_PORT.
//   2) Start worker locally with:
//      wrangler dev --port 8799 --local --var CREEM_API_KEY:creem_test_mock \
//        --var CREEM_WEBHOOK_SECRET:whsec_test --var CREEM_API_BASE:http://127.0.0.1:8798 \
//        --var CREEM_PRODUCT_PRO_MONTHLY:prod_pro_monthly --var CREEM_PRODUCT_PRO_YEARLY:prod_pro_yearly \
//        --var CREEM_PRODUCT_TEAM_MONTHLY:prod_team_monthly --var CREEM_PRODUCT_TEAM_YEARLY:prod_team_yearly
//   3) BASE=http://127.0.0.1:8799 node payment-smoke.mjs
import http from 'node:http';
import crypto from 'node:crypto';

const BASE = (process.env.BASE || 'http://127.0.0.1:8799').replace(/\/+$/, '');
const MOCK_PORT = Number(process.env.MOCK_PORT || 8798);
const WEBHOOK_SECRET = process.env.CREEM_WEBHOOK_SECRET || 'whsec_test';
const stamp = Date.now().toString(36);
const FUTURE = new Date(Date.now() + 30 * 86400 * 1000).toISOString();
const FUTURE2 = new Date(Date.now() + 60 * 86400 * 1000).toISOString();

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
function sign(payload, secret = WEBHOOK_SECRET, key = secret) {
  return crypto.createHmac('sha256', key).update(payload).digest('hex');
}
const PRODUCTS = {
  prod_pro_monthly: { plan: 'pro', cycle: 'monthly', amount: 900 },
  prod_pro_yearly: { plan: 'pro', cycle: 'yearly', amount: 7900 },
  prod_team_monthly: { plan: 'team', cycle: 'monthly', amount: 2900 },
  prod_team_yearly: { plan: 'team', cycle: 'yearly', amount: 29000 },
};

// ---------- in-process mock Creem API ----------
const mock = { checkouts: new Map(), checkoutList: [], subs: new Map(), seq: 0, portalRequests: 0, cancelRequests: [], resumeRequests: [], lastBillingBody: null };
function publicCheckout(c) {
  return { id: c.id, object: 'checkout', status: c.status, checkout_url: c.checkout_url, success_url: c.success_url, metadata: c.metadata, customer: c.customer, product: c.product, order: c.order, subscription: c.subscription };
}
function makeSub(c) {
  const s = {
    id: c._subId, object: 'subscription', product: c.product, customer: c.customer, status: 'active',
    current_period_start_date: new Date().toISOString(), current_period_end_date: FUTURE,
    canceled_at: null, metadata: c.metadata, last_transaction: { id: `tran_${stamp}_${mock.seq}`, amount: c._product.amount, amount_paid: c._product.amount, currency: 'usd', status: 'paid' },
  };
  return s;
}
function completeCheckout(id) {
  const c = mock.checkouts.get(id); if (!c) throw new Error('missing mock checkout ' + id);
  c.status = 'completed';
  const s = makeSub(c); c.subscription = s; c.order = { id: `ord_${stamp}_${mock.seq}`, object: 'order', amount: c._product.amount, amount_paid: c._product.amount, currency: 'usd', status: 'paid' };
  mock.subs.set(s.id, s);
  return c;
}
const server = http.createServer(async (rq, rs) => {
  const chunks = []; for await (const c of rq) chunks.push(c);
  const raw = Buffer.concat(chunks).toString('utf8');
  let body = {}; try { body = raw ? JSON.parse(raw) : {}; } catch (e) {}
  const url = new URL(rq.url, `http://127.0.0.1:${MOCK_PORT}`);
  const send = (code, obj) => { rs.writeHead(code, { 'content-type': 'application/json' }); rs.end(JSON.stringify(obj)); };
  if (!(rq.headers['x-api-key'] || '').startsWith('creem_test_')) return send(401, { error: 'bad mock creem key' });
  if (rq.method === 'POST' && url.pathname === '/v1/checkouts') {
    const prod = PRODUCTS[body.product_id];
    if (!prod) return send(400, { error: 'invalid product_id' });
    if (body.units !== 1) return send(400, { error: 'units must be 1' });
    if (!body.metadata || !body.metadata.user_id || !body.metadata.plan || !body.metadata.cycle) return send(400, { error: 'missing metadata' });
    if (!body.success_url) return send(400, { error: 'missing success_url' });
    const seq = ++mock.seq;
    const id = `chk_test_${stamp}_${seq}`;
    const customer = body.customer && body.customer.id
      ? { id: body.customer.id, object: 'customer', email: body.customer.email || null, name: body.customer.name || null }
      : { id: `cust_test_${stamp}_${seq}`, object: 'customer', email: body.customer && body.customer.email || null, name: body.customer && body.customer.name || null };
    const c = {
      id, object: 'checkout', status: 'pending', checkout_url: `https://checkout.creem.test/${id}`,
      success_url: body.success_url, metadata: body.metadata, customer,
      product: { id: body.product_id, object: 'product', name: `${prod.plan} ${prod.cycle}` },
      order: null, subscription: null, _subId: `sub_test_${stamp}_${seq}`, _product: prod, _request: body,
    };
    mock.checkouts.set(id, c); mock.checkoutList.push(c);
    return send(200, publicCheckout(c));
  }
  if (rq.method === 'GET' && url.pathname === '/v1/checkouts') {
    const c = mock.checkouts.get(url.searchParams.get('checkout_id'));
    if (!c) return send(404, { error: 'checkout not found' });
    return send(200, publicCheckout(c));
  }
  if (rq.method === 'GET' && url.pathname === '/v1/subscriptions') {
    const s = mock.subs.get(url.searchParams.get('subscription_id'));
    if (!s) return send(404, { error: 'subscription not found' });
    return send(200, s);
  }
  let m = url.pathname.match(/^\/v1\/subscriptions\/([^/]+)\/cancel$/);
  if (rq.method === 'POST' && m) {
    const id = decodeURIComponent(m[1]); const s = mock.subs.get(id);
    if (!s) return send(404, { error: 'subscription not found' });
    if (body.mode !== 'scheduled' || body.onExecute !== 'cancel') return send(400, { error: 'cancel must use scheduled + cancel' });
    mock.cancelRequests.push({ id, mode: body.mode, onExecute: body.onExecute });
    s.status = 'scheduled_cancel';
    return send(200, s);
  }
  m = url.pathname.match(/^\/v1\/subscriptions\/([^/]+)\/resume$/);
  if (rq.method === 'POST' && m) {
    const id = decodeURIComponent(m[1]); const s = mock.subs.get(id);
    if (!s) return send(404, { error: 'subscription not found' });
    mock.resumeRequests.push({ id });
    s.status = 'active';
    return send(200, s);
  }
  if (rq.method === 'POST' && url.pathname === '/v1/customers/billing') {
    mock.portalRequests++; mock.lastBillingBody = body;
    if (!body.customer_id) return send(400, { error: 'customer_id required' });
    return send(200, { customer_portal_link: `https://portal.creem.test/session/${body.customer_id}`, expires_at: new Date(Date.now() + 3600 * 1000).toISOString() });
  }
  return send(404, { error: 'mock creem: unknown path ' + rq.method + ' ' + url.pathname });
});
await new Promise((resolve) => server.listen(MOCK_PORT, '127.0.0.1', resolve));

const email = `pay_${stamp}@example.com`;
const p1 = 'OldPass123!'; const p2 = 'NewPass456!';
let token1 = ''; let token2 = ''; let userId = '';
async function webhook(evt, signature = null) {
  const payload = JSON.stringify(evt);
  const headers = { 'content-type': 'application/json' };
  if (signature !== null) headers['creem-signature'] = signature;
  else headers['creem-signature'] = sign(payload);
  return req('/v1/billing/webhook', { method: 'POST', body: payload, headers });
}
function subEvent(id, eventType, obj) { return { id, eventType, created_at: Date.now(), object: obj }; }

// 1) public plan catalog
let r = await req('/v1/billing/plans');
assert(r.data.ok && r.data.checkoutAvailable === true, 'plans: checkoutAvailable true when Creem key + 4 product ids are set');
assert(r.data.provider === 'creem' && r.data.cycles && r.data.cycles.join(',') === 'monthly,yearly', 'plans: Creem provider + monthly/yearly cycles advertised');
const proPlan = (r.data.plans || []).find((p) => p.id === 'pro');
const teamPlan = (r.data.plans || []).find((p) => p.id === 'team');
assert(proPlan && proPlan.priceMonthlyCents === 900 && proPlan.priceYearlyCents === 7900, 'plans: Pro $9/mo and $79/yr');
assert(teamPlan && teamPlan.priceMonthlyCents === 2900 && teamPlan.priceYearlyCents === 29000, 'plans: Team $29/mo and $290/yr');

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

// 4) checkout Pro monthly -> pending does not activate; completed sync activates
r = await req('/v1/billing/checkout', { method: 'POST', token: token1, body: { plan: 'pro', cycle: 'monthly' } });
assert(r.data.ok && r.data.url && r.data.id && r.data.productId === 'prod_pro_monthly', 'checkout: Pro monthly session created with Creem product id');
let checkout = mock.checkoutList[mock.checkoutList.length - 1];
assert(checkout && checkout._request.product_id === 'prod_pro_monthly' && checkout._request.units === 1, 'checkout: sends product_id + units=1 to Creem');
assert(checkout._request.metadata.user_id === userId && checkout._request.metadata.plan === 'pro' && checkout._request.metadata.cycle === 'monthly', 'checkout: metadata user/plan/cycle attached');
assert(/\/account\?billing=success/.test(checkout._request.success_url) && !/CHECKOUT_SESSION_ID/.test(checkout._request.success_url), 'checkout: success URL returns to account without Stripe placeholder');
assert(checkout._request.customer && checkout._request.customer.email === email && !checkout._request.customer.id, 'checkout: first purchase sends customer email');
const firstCheckoutId = r.data.id;
r = await req('/v1/billing/me?checkout_id=' + encodeURIComponent(firstCheckoutId), { token: token1 });
assert(r.data.ok && r.data.plan === 'free' && r.data.sync && r.data.sync.paid === false, 'billing/me: pending checkout does not activate');
completeCheckout(firstCheckoutId);
r = await req('/v1/billing/me?checkout_id=' + encodeURIComponent(firstCheckoutId), { token: token1 });
assert(r.data.ok && r.data.plan === 'pro' && r.data.subscription && r.data.subscription.provider === 'creem' && r.data.subscription.status === 'active' && r.data.subscription.cycle === 'monthly', 'billing/me: completed checkout sync activates Pro monthly');
assert(r.data.planInfo && r.data.planInfo.id === 'pro' && r.data.portalAvailable === true, 'billing/me: planInfo + portalAvailable');
r = await req('/v1/auth/me', { token: token1 });
assert(r.data.user && r.data.user.plan === 'pro', 'auth/me: user plan upgraded to pro');
r = await req('/v1/billing/checkout', { method: 'POST', token: token1, body: { plan: 'pro', cycle: 'monthly' } });
assert(r.res.status === 409 && r.data.error === 'already_subscribed', 'checkout: duplicate active subscription blocked');
r = await req('/v1/billing/checkout', { method: 'POST', token: token1, body: { plan: 'team', cycle: 'monthly' } });
assert(r.res.status === 409 && r.data.error === 'manage_existing_subscription', 'checkout: active subscriber switching plan is sent to management');

// 5) signed Creem webhooks: past_due, idempotency, scheduled_cancel, canceled
const subId = checkout.subscription.id;
const customerId = checkout.customer.id;
let ev = subEvent(`evt_past_${stamp}`, 'subscription.past_due', { id: subId, object: 'subscription', status: 'past_due', customer: checkout.customer, product: checkout.product, current_period_end_date: FUTURE, metadata: { user_id: userId, plan: 'pro', cycle: 'monthly' } });
r = await webhook(ev);
assert(r.data.ok && r.data.received && r.data.plan === 'pro', 'webhook: subscription.past_due keeps Pro access');
r = await req('/v1/billing/me', { token: token1 });
assert(r.data.subscription && r.data.subscription.status === 'past_due', 'webhook: local subscription status past_due');
r = await webhook(ev);
assert(r.data.ok && r.data.duplicate === true, 'webhook: duplicate event id is idempotent');
ev = subEvent(`evt_sched_${stamp}`, 'subscription.scheduled_cancel', { id: subId, object: 'subscription', status: 'scheduled_cancel', customer: checkout.customer, product: checkout.product, current_period_end_date: FUTURE, metadata: { user_id: userId, plan: 'pro', cycle: 'monthly' } });
r = await webhook(ev);
assert(r.data.ok && r.data.plan === 'pro', 'webhook: scheduled_cancel keeps Pro until period end');
r = await req('/v1/billing/me', { token: token1 });
assert(r.data.plan === 'pro' && r.data.subscription.status === 'scheduled_cancel' && r.data.subscription.cancelAtPeriodEnd === true, 'webhook: scheduled_cancel local state');
ev = subEvent(`evt_cancel_${stamp}`, 'subscription.canceled', { id: subId, object: 'subscription', status: 'canceled', customer: checkout.customer, product: checkout.product, current_period_end_date: FUTURE, metadata: { user_id: userId, plan: 'pro', cycle: 'monthly' } });
r = await webhook(ev);
assert(r.data.ok && r.data.plan === 'free', 'webhook: subscription.canceled downgrades to free');
r = await req('/v1/billing/me', { token: token1 });
assert(r.data.plan === 'free' && r.data.subscription && r.data.subscription.status === 'canceled', 'webhook: local state downgraded + canceled');

// 6) checkout Pro yearly with existing customer
r = await req('/v1/billing/checkout', { method: 'POST', token: token1, body: { plan: 'pro', cycle: 'yearly' } });
assert(r.data.ok && r.data.url && r.data.productId === 'prod_pro_yearly', 'checkout: Pro yearly session created after cancellation');
checkout = mock.checkoutList[mock.checkoutList.length - 1];
assert(checkout._request.product_id === 'prod_pro_yearly' && checkout._request.customer.id === customerId && !checkout._request.customer.email, 'checkout: returning customer reused by customer id');
const yearlyCheckoutId = r.data.id;
completeCheckout(yearlyCheckoutId);
r = await req('/v1/billing/me?checkout_id=' + encodeURIComponent(yearlyCheckoutId), { token: token1 });
assert(r.data.plan === 'pro' && r.data.subscription.cycle === 'yearly' && r.data.subscription.status === 'active', 'billing/me: yearly checkout sync activates Pro yearly');

// 7) portal + cancel/resume
r = await req('/v1/billing/portal', { method: 'POST', token: token1 });
assert(r.data.ok && r.data.url && mock.portalRequests === 1 && mock.lastBillingBody.customer_id === customerId && mock.lastBillingBody.subscription_id, 'portal: creates Creem customer portal link');
r = await req('/v1/billing/cancel', { method: 'POST', token: token1 });
assert(r.data.ok && r.data.cancelAtPeriodEnd === true && mock.cancelRequests.length === 1 && mock.cancelRequests[0].mode === 'scheduled' && mock.cancelRequests[0].onExecute === 'cancel', 'cancel: schedules scheduled cancel via Creem');
r = await req('/v1/billing/me', { token: token1 });
assert(r.data.subscription && r.data.subscription.cancelAtPeriodEnd === true && r.data.subscription.status === 'scheduled_cancel', 'cancel: local subscription marked cancelAtPeriodEnd');
r = await req('/v1/billing/resume', { method: 'POST', token: token1 });
assert(r.data.ok && r.data.cancelAtPeriodEnd === false && mock.resumeRequests.length === 1, 'resume: resumes subscription via Creem');
r = await req('/v1/billing/me', { token: token1 });
assert(r.data.subscription && r.data.subscription.cancelAtPeriodEnd === false && r.data.subscription.status === 'active', 'resume: local subscription updated');

// 8) subscription.paid refreshes period end + history includes events
const yearlySubId = checkout.subscription.id;
ev = subEvent(`evt_paid_${stamp}`, 'subscription.paid', { id: yearlySubId, object: 'subscription', status: 'active', customer: checkout.customer, product: checkout.product, current_period_end_date: FUTURE2, metadata: { user_id: userId, plan: 'pro', cycle: 'yearly' }, last_transaction: { id: `tran_paid_${stamp}`, amount: 7900, amount_paid: 7900, currency: 'usd', status: 'paid' } });
r = await webhook(ev);
assert(r.data.ok && r.data.plan === 'pro', 'webhook: subscription.paid keeps Pro active');
r = await req('/v1/billing/me', { token: token1 });
assert(r.data.subscription.status === 'active' && r.data.subscription.currentPeriodEnd && Date.parse(r.data.subscription.currentPeriodEnd) >= Date.parse(FUTURE2.slice(0, 10)), 'webhook: subscription.paid records period end + active status');
assert(Array.isArray(r.data.billingEvents) && r.data.billingEvents.length >= 8, 'billing/me: billing history populated');
assert(r.data.billingEvents.some((e) => e.provider === 'creem' && e.event_type === 'checkout.created') && r.data.billingEvents.some((e) => e.provider === 'creem' && e.event_type === 'subscription.past_due'), 'billing history: checkout + subscription events recorded with creem provider');

// 9) second account: checkout.completed webhook activates Team, refund revokes, active restores, unpaid revokes
const teamEmail = `team_${stamp}@example.com`;
r = await req('/v1/auth/register', { method: 'POST', body: { email: teamEmail, password: p1, name: 'Team Tester' } });
assert(r.res.status === 201 && r.data.token, 'register: second account for Team webhook flow');
const teamToken = r.data.token; const teamUserId = r.data.user.id;
r = await req('/v1/billing/checkout', { method: 'POST', token: teamToken, body: { plan: 'team', cycle: 'monthly' } });
assert(r.data.ok && r.data.productId === 'prod_team_monthly', 'checkout: Team monthly session created');
const teamCheckout = mock.checkoutList[mock.checkoutList.length - 1];
completeCheckout(teamCheckout.id);
const teamCheckoutObj = publicCheckout(mock.checkouts.get(teamCheckout.id));
ev = { id: `evt_team_chk_${stamp}`, eventType: 'checkout.completed', created_at: Date.now(), object: teamCheckoutObj };
r = await webhook(ev);
assert(r.data.ok && r.data.plan === 'team', 'webhook: checkout.completed activates Team');
r = await req('/v1/auth/me', { token: teamToken });
assert(r.data.user && r.data.user.plan === 'team', 'auth/me: user plan upgraded to team');
const teamSubId = teamCheckoutObj.subscription.id;
ev = { id: `evt_team_refund_${stamp}`, eventType: 'refund.created', created_at: Date.now(), object: { id: `ref_${stamp}`, object: 'refund', status: 'succeeded', refund_amount: 2900, refund_currency: 'usd', subscription: teamSubId, customer: teamCheckoutObj.customer } };
r = await webhook(ev);
assert(r.data.ok && r.data.plan === 'free', 'webhook: refund.created succeeds -> downgrade to free');
ev = subEvent(`evt_team_active_${stamp}`, 'subscription.active', { id: teamSubId, object: 'subscription', status: 'active', customer: teamCheckoutObj.customer, product: teamCheckoutObj.product, current_period_end_date: FUTURE, metadata: { user_id: teamUserId, plan: 'team', cycle: 'monthly' } });
r = await webhook(ev);
assert(r.data.ok && r.data.plan === 'team', 'webhook: subscription.active restores Team');
ev = subEvent(`evt_team_unpaid_${stamp}`, 'subscription.unpaid', { id: teamSubId, object: 'subscription', status: 'unpaid', customer: teamCheckoutObj.customer, product: teamCheckoutObj.product, current_period_end_date: FUTURE, metadata: { user_id: teamUserId, plan: 'team', cycle: 'monthly' } });
r = await webhook(ev);
assert(r.data.ok && r.data.plan === 'free', 'webhook: subscription.unpaid downgrades to free');
ev = { id: `evt_dispute_${stamp}`, eventType: 'dispute.created', created_at: Date.now(), object: { id: `dp_${stamp}`, object: 'dispute', amount: 2900, currency: 'usd', subscription: teamSubId, customer: teamCheckoutObj.customer } };
r = await webhook(ev);
assert(r.data.ok && r.data.received, 'webhook: dispute.created accepted and recorded');

// 10) invalid signatures
const badEvt = { id: `evt_bad_${stamp}`, eventType: 'checkout.completed', created_at: Date.now(), object: { metadata: { user_id: userId, plan: 'team' } } };
r = await webhook(badEvt, 'deadbeef');
assert(r.res.status === 400 && r.data.error === 'invalid_signature', 'webhook: bad signature rejected');
r = await req('/v1/billing/webhook', { method: 'POST', body: JSON.stringify(badEvt), headers: { 'creem-signature': '' } });
assert(r.res.status === 400 && r.data.error === 'invalid_signature', 'webhook: missing signature rejected');
const badJson = '{"id":"evt_bad_json","eventType":"checkout.completed"';
r = await req('/v1/billing/webhook', { method: 'POST', body: badJson, headers: { 'creem-signature': sign(badJson) } });
assert(r.res.status === 400 && r.data.error === 'invalid_json', 'webhook: malformed JSON rejected');

// 11) login rate limiting
const rlEmail = `rl_${stamp}@example.com`;
let last;
for (let i = 0; i < 15; i++) last = await req('/v1/auth/login', { method: 'POST', body: { email: rlEmail, password: 'wrong-password' } });
r = await req('/v1/auth/login', { method: 'POST', body: { email: rlEmail, password: 'wrong-password' } });
assert(last && last.res.status === 401 && r.res.status === 429 && r.data.error === 'too_many_attempts', 'login: rate limited after repeated failures');

console.log(`\nPayment chain smoke (Creem): ${passed} passed, ${failed} failed`);
server.close();
if (failed) process.exit(1);
