import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { createHmac } from 'node:crypto';
import { handleAuth } from './auth.ts';
import { sessionCookie } from './authSession.ts';
import { handleRazorpayWebhook } from './razorpayWebhook.ts';

const billingInput = { plan: 'gold', firstName: 'First', lastName: 'Person', country: 'IN', phone: '9876543210', addressLine1: 'Example Street', addressLine2: '', city: 'Kannur', state: 'Kerala', postalCode: '670702' };

test('billing details are saved and retrieved for the verified user only', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('./migrations/0002_auth_accounts.sql', import.meta.url), 'utf8'));
  db.exec(readFileSync(new URL('./migrations/0004_billing_profiles.sql', import.meta.url), 'utf8'));
  db.exec(readFileSync(new URL('./migrations/0005_subscription_checkouts.sql', import.meta.url), 'utf8'));
  db.exec(readFileSync(new URL('./migrations/0006_account_deletions.sql', import.meta.url), 'utf8'));
  db.exec(readFileSync(new URL('./migrations/0007_billing_address_fields.sql', import.meta.url), 'utf8'));
  db.exec(readFileSync(new URL('./migrations/0008_billing_quotes.sql', import.meta.url), 'utf8'));
  db.exec("CREATE TABLE countries (iso_code_2 TEXT PRIMARY KEY, mobile_code TEXT, exchange_rate REAL, platform_charge REAL, currency_code_3 TEXT, currency_symbol TEXT); INSERT INTO countries VALUES ('IN', '+91', 92.5984, 3, 'INR', '₹'), ('GB', '+44', 0.7674, 3, 'GBP', '£'), ('AG', '+1268', 2.7, 3, 'XCD', 'EC$')");
  db.prepare('INSERT INTO auth_accounts (user_id, account_id) VALUES (?, ?)').run('verified-user', '123456789012');
  const secret = btoa(String.fromCharCode(...new Uint8Array(32).fill(7)));
  const token = `${btoa('{}').replace(/=+$/, '')}.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).replace(/=+$/, '')}.c2ln`;
  const user = { id: 'verified-user', email: 'person@example.com', app_metadata: {}, user_metadata: {}, aud: 'authenticated', created_at: '2025-01-01T00:00:00Z' };
  const env = {
    SUPABASE_URL: 'https://example.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'test-key', AUTH_SESSION_KEY: secret,
    AUTH_RATE_GATE: { idFromName() { return 'global'; }, get() { return { async fetch() { return new Response(null, { status: 204 }); } }; } },
    DB: { prepare(query: string) { return { bind(...values: (string | number)[]) { return { async first<T>() { return db.prepare(query).get(...values) as T | null; }, async run() { return db.prepare(query).run(...values); } }; } }; } },
  };
  const original = globalThis.fetch;
  globalThis.fetch = async input => {
    if (String(input).endsWith('/user')) return Response.json(user);
    throw new Error('Unexpected provider request');
  };
  try {
    const cookie = (await sessionCookie({ access_token: token, refresh_token: 'refresh' }, 'account', secret)).split(';')[0];
    const quote = (firstName: string, overrides: object = {}) => new Request('https://example.test/api/auth/billing-quote', {
      method: 'POST', headers: { Origin: 'https://example.test', 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.1', Cookie: cookie }, body: JSON.stringify({ ...billingInput, firstName, lastName: ' Person ', addressLine1: ' 123 Example Street ', ...overrides }),
    });
    assert.equal((await handleAuth(quote(''), env)).status, 400);
    assert.equal((await handleAuth(quote('First', { country: 'XX' }), env)).status, 400);
    assert.equal((await handleAuth(quote('First', { phone: '123' }), env)).status, 400);
    assert.equal((await handleAuth(quote('First', { phone: '9876543210 ext. 123' }), env)).status, 400);
    assert.equal((await handleAuth(quote('First', { phone: '+442071838750' }), env)).status, 400);
    assert.equal((await handleAuth(quote('First', { email: 'forged@example.com' }), env)).status, 400);
    assert.equal((await handleAuth(quote('First', { addressLine1: 'Road\nOther' }), env)).status, 400);
    db.prepare('UPDATE countries SET platform_charge = NULL WHERE iso_code_2 = ?').run('IN');
    assert.equal((await handleAuth(quote('First'), env)).status, 503);
    db.prepare('UPDATE countries SET platform_charge = 3 WHERE iso_code_2 = ?').run('IN');
    assert.equal((await handleAuth(quote('First', { country: 'GB', phone: '2071838750' }), env)).status, 200);
    assert.equal((await handleAuth(quote(' First '), env)).status, 200);
    const details = () => new Request('https://example.test/api/auth/billing-details', { headers: { 'CF-Connecting-IP': '192.0.2.1', Cookie: cookie } });
    const response = await (await handleAuth(details(), env)).json();
    assert.equal(response.email, 'person@example.com');
    assert.deepEqual(response.billing, { firstName: 'First', lastName: 'Person', country: 'IN', phone: '+919876543210', addressLine1: '123 Example Street', addressLine2: '', city: 'Kannur', state: 'Kerala', postalCode: '670702', plan: 'gold' });
    user.id = 'other-user';
    assert.equal((await (await handleAuth(details(), env)).json()).billing, null);
  } finally { globalThis.fetch = original; db.close(); }
});

test('checkout is bound to the account and only verified captured payments succeed', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('./migrations/0002_auth_accounts.sql', import.meta.url), 'utf8'));
  db.exec(readFileSync(new URL('./migrations/0004_billing_profiles.sql', import.meta.url), 'utf8'));
  db.exec(readFileSync(new URL('./migrations/0005_subscription_checkouts.sql', import.meta.url), 'utf8'));
  db.exec(readFileSync(new URL('./migrations/0006_account_deletions.sql', import.meta.url), 'utf8'));
  db.exec(readFileSync(new URL('./migrations/0007_billing_address_fields.sql', import.meta.url), 'utf8'));
  db.exec(readFileSync(new URL('./migrations/0008_billing_quotes.sql', import.meta.url), 'utf8'));
  db.exec("CREATE TABLE countries (iso_code_2 TEXT PRIMARY KEY, mobile_code TEXT, exchange_rate REAL, platform_charge REAL, currency_code_3 TEXT, currency_symbol TEXT); INSERT INTO countries VALUES ('IN', '+91', 92.5984, 3, 'INR', '₹')");
  db.prepare('INSERT INTO auth_accounts (user_id, account_id) VALUES (?, ?)').run('verified-user', '123456789012');
  const secret = btoa(String.fromCharCode(...new Uint8Array(32).fill(7)));
  const accessToken = `${btoa('{}').replace(/=+$/, '')}.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).replace(/=+$/, '')}.c2ln`;
  const user = { id: 'verified-user', email: 'person@example.com', app_metadata: {}, user_metadata: {}, aud: 'authenticated', created_at: '2025-01-01T00:00:00Z' };
  const env = {
    SUPABASE_URL: 'https://example.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'test-key', AUTH_SESSION_KEY: secret,
    RAZORPAY_KEY_ID: 'test-id', RAZORPAY_KEY_SECRET: 'test-secret', RAZORPAY_WEBHOOK_SECRET: 'webhook-secret', RAZORPAY_GOLD_PLAN_ID: 'plan_123', RAZORPAY_CHECKOUT_ENABLED: 'true',
    AUTH_RATE_GATE: { idFromName() { return 'global'; }, get() { return { async fetch() { return new Response(null, { status: 204 }); } }; } },
    DB: { prepare(query: string) { return { bind(...values: (string | number)[]) { return { async first<T>() { return db.prepare(query).get(...values) as T | null; }, async run() { return db.prepare(query).run(...values); } }; } }; } },
  };
  const original = globalThis.fetch;
  let created = 0;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url.endsWith('/user')) return Response.json(user);
    if (url.endsWith('/plans/plan_123')) return Response.json({ id: 'plan_123', period: 'monthly', interval: 1, item: { amount: 28613, currency: 'INR' } });
    if (url.endsWith('/subscriptions') && init?.method === 'POST') { created++; return Response.json({ id: 'sub_123', plan_id: 'plan_123', status: 'created' }); }
    if (url.endsWith('/subscriptions/sub_123')) return Response.json({ id: 'sub_123', plan_id: 'plan_123', status: 'active', start_at: 1796169600 });
    if (url.includes('/invoices?')) return Response.json({ items: [{ id: 'inv_123', subscription_id: 'sub_123', payment_id: 'pay_123', status: 'paid', amount: 28613, amount_paid: 28613, amount_due: 0, currency: 'INR' }] });
    if (url.endsWith('/payments/pay_123')) return Response.json({ id: 'pay_123', invoice_id: 'inv_123', amount: 28613, amount_refunded: 0, currency: 'INR', status: 'captured', captured: true });
    throw new Error('Unexpected provider request');
  };
  try {
    const cookie = (await sessionCookie({ access_token: accessToken, refresh_token: 'refresh' }, 'account', secret)).split(';')[0];
    const post = (action: string, body: object) => new Request(`https://example.test/api/auth/${action}`, {
      method: 'POST', headers: { Origin: 'https://example.test', 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.1', Cookie: cookie }, body: JSON.stringify(body),
    });
    const quoteResponse = await handleAuth(post('billing-quote', billingInput), env);
    assert.equal(quoteResponse.status, 200);
    const quote = await quoteResponse.json();
    assert.deepEqual({ currency: quote.currency, currencySymbol: quote.currencySymbol, amount: quote.amount, platformCharge: quote.platformCharge, total: quote.total }, { currency: 'INR', currencySymbol: '₹', amount: 27780, platformCharge: 833, total: 28613 });
    assert.equal((await handleAuth(post('payment-checkout', { quoteId: '00000000-0000-4000-8000-000000000000' }), env)).status, 409);
    db.prepare('UPDATE billing_profiles SET quote_time = ? WHERE user_id = ?').run(Date.now() - 900001, user.id);
    assert.equal((await handleAuth(post('payment-checkout', { quoteId: quote.quoteId }), env)).status, 409);
    db.prepare('UPDATE billing_profiles SET quote_time = ? WHERE user_id = ?').run(Date.now(), user.id);
    const checkout = await handleAuth(post('payment-checkout', { quoteId: quote.quoteId }), env);
    assert.equal(checkout.status, 200);
    assert.deepEqual(await checkout.json(), { keyId: 'test-id', subscriptionId: 'sub_123', name: 'First Person', email: 'person@example.com', contact: '+919876543210' });
    assert.equal((await handleAuth(post('payment-checkout', { quoteId: quote.quoteId }), env)).status, 200);
    assert.equal(created, 1);
    db.prepare('UPDATE countries SET exchange_rate = ? WHERE iso_code_2 = ?').run(93, 'IN');
    const changedQuote = await (await handleAuth(post('billing-quote', billingInput), env)).json();
    assert.equal((await handleAuth(post('payment-checkout', { quoteId: quote.quoteId }), env)).status, 409);
    assert.equal((await handleAuth(post('payment-checkout', { quoteId: changedQuote.quoteId }), env)).status, 409);
    assert.equal(created, 1);
    assert.equal((await handleAuth(post('payment-verify', { paymentId: 'pay_123', signature: '0'.repeat(64) }), env)).status, 400);
    const signature = createHmac('sha256', env.RAZORPAY_KEY_SECRET).update('pay_123|sub_123').digest('hex');
    const verified = await handleAuth(post('payment-verify', { paymentId: 'pay_123', signature }), env);
    assert.equal(verified.status, 200);
    assert.deepEqual(await verified.json(), { status: 'success', plan: 'gold', startDate: '2026-12-02' });
    assert.equal(db.prepare('SELECT state FROM subscription_checkouts WHERE user_id = ?').get(user.id)?.state, 'active');
    db.prepare("UPDATE subscription_checkouts SET state = 'created' WHERE user_id = ?").run(user.id);
    const body = JSON.stringify({ event: 'subscription.charged', payload: { subscription: { entity: { id: 'sub_123' } } } });
    const webhookSignature = createHmac('sha256', env.RAZORPAY_WEBHOOK_SECRET).update(body).digest('hex');
    const webhook = (signature: string) => new Request('https://example.test/api/razorpay/webhook', { method: 'POST', headers: { 'x-razorpay-event-id': 'event_123', 'x-razorpay-signature': signature }, body });
    assert.equal((await handleRazorpayWebhook(webhook('0'.repeat(64)), env)).status, 401);
    assert.equal(db.prepare('SELECT state FROM subscription_checkouts WHERE user_id = ?').get(user.id)?.state, 'created');
    assert.equal((await handleRazorpayWebhook(webhook(webhookSignature), env)).status, 204);
    assert.equal(db.prepare('SELECT state FROM subscription_checkouts WHERE user_id = ?').get(user.id)?.state, 'active');
    assert.equal((await handleRazorpayWebhook(webhook(webhookSignature), env)).status, 204);
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM razorpay_webhook_events').get()?.count, 1);
    user.id = 'other-user';
    assert.equal((await handleAuth(post('payment-status', {}), env)).status, 404);
  } finally { globalThis.fetch = original; db.close(); }
});

test('billing address migration preserves existing address data', () => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(readFileSync(new URL('./migrations/0004_billing_profiles.sql', import.meta.url), 'utf8'));
    db.prepare('INSERT INTO billing_profiles (user_id, first_name, last_name, address, plan, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run('user', 'First', 'Last', 'Existing address', 'gold', 1);
    db.exec(readFileSync(new URL('./migrations/0007_billing_address_fields.sql', import.meta.url), 'utf8'));
    const saved = db.prepare('SELECT address, address_line1, country, phone_e164 FROM billing_profiles WHERE user_id = ?').get('user');
    assert.deepEqual({ ...saved }, { address: 'Existing address', address_line1: 'Existing address', country: '', phone_e164: '' });
  } finally { db.close(); }
});