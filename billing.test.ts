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
  db.exec(readFileSync(new URL('./migrations/0009_one_time_payment_orders.sql', import.meta.url), 'utf8'));
  db.exec(readFileSync(new URL('./migrations/0010_purchase_history.sql', import.meta.url), 'utf8'));
  db.exec("CREATE TABLE countries (iso_code_2 TEXT PRIMARY KEY, mobile_code TEXT, currency_code_3 TEXT, currency_symbol TEXT, final_gold_price REAL, final_platinum_price REAL); INSERT INTO countries VALUES ('IN', '+91', 'INR', '₹', 491.19, 982.38), ('GB', '+44', 'GBP', '£', 4.50, 9.00), ('AG', '+1268', 'XCD', 'EC$', 8.00, 16.00)");
  db.prepare('INSERT INTO auth_accounts (user_id, account_id) VALUES (?, ?)').run('verified-user', '123456789012');
  const secret = btoa(String.fromCharCode(...new Uint8Array(32).fill(7)));
  const token = `${btoa('{}').replace(/=+$/, '')}.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).replace(/=+$/, '')}.c2ln`;
  const user = { id: 'verified-user', email: 'person@example.com', app_metadata: {}, user_metadata: {}, aud: 'authenticated', created_at: '2025-01-01T00:00:00Z' };
  const env = {
    SUPABASE_URL: 'https://example.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'test-key', AUTH_SESSION_KEY: secret,
    AUTH_RATE_GATE: { idFromName() { return 'global'; }, get() { return { async fetch() { return new Response(null, { status: 204 }); } }; } },
    DB: { prepare(query: string) { return { bind(...values: (string | number)[]) { return { async first<T>() { return db.prepare(query).get(...values) as T | null; }, async all<T>() { return { results: db.prepare(query).all(...values) as T[] }; }, async run() { return db.prepare(query).run(...values); } }; } }; } },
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
    db.prepare('UPDATE countries SET final_gold_price = NULL WHERE iso_code_2 = ?').run('IN');
    assert.equal((await handleAuth(quote('First'), env)).status, 503);
    db.prepare('UPDATE countries SET final_gold_price = 491.19 WHERE iso_code_2 = ?').run('IN');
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

test('one-time payments use country final prices and can be manually repeated', async () => {
  const db = new DatabaseSync(':memory:');
  for (const migration of ['0002_auth_accounts.sql', '0004_billing_profiles.sql', '0005_subscription_checkouts.sql', '0006_account_deletions.sql', '0007_billing_address_fields.sql', '0008_billing_quotes.sql', '0009_one_time_payment_orders.sql', '0010_purchase_history.sql']) db.exec(readFileSync(new URL(`./migrations/${migration}`, import.meta.url), 'utf8'));
  db.exec("CREATE TABLE countries (iso_code_2 TEXT PRIMARY KEY, mobile_code TEXT, currency_code_3 TEXT, currency_symbol TEXT, final_gold_price REAL, final_platinum_price REAL); INSERT INTO countries VALUES ('IN', '+91', 'INR', '₹', 491.19, 982.38)");
  db.prepare('INSERT INTO auth_accounts (user_id, account_id) VALUES (?, ?)').run('verified-user', '123456789012');
  const secret = btoa(String.fromCharCode(...new Uint8Array(32).fill(7)));
  const accessToken = `${btoa('{}').replace(/=+$/, '')}.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).replace(/=+$/, '')}.c2ln`;
  const user = { id: 'verified-user', email: 'person@example.com', app_metadata: {}, user_metadata: {}, aud: 'authenticated', created_at: '2025-01-01T00:00:00Z' };
  const env = {
    SUPABASE_URL: 'https://example.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'test-key', AUTH_SESSION_KEY: secret,
    RAZORPAY_KEY_ID: 'test-id', RAZORPAY_KEY_SECRET: 'test-secret', RAZORPAY_WEBHOOK_SECRET: 'webhook-secret', RAZORPAY_CHECKOUT_ENABLED: 'true',
    AUTH_RATE_GATE: { idFromName() { return 'global'; }, get() { return { async fetch() { return new Response(null, { status: 204 }); } }; } },
    DB: { prepare(query: string) { return { bind(...values: (string | number)[]) { return { async first<T>() { return db.prepare(query).get(...values) as T | null; }, async all<T>() { return { results: db.prepare(query).all(...values) as T[] }; }, async run() { return db.prepare(query).run(...values); } }; } }; } },
  };
  const original = globalThis.fetch;
  let created = 0;
  let failNextCreate = true;
  let orderId = 'order_123';
  let paymentId = 'pay_123';
  let orderStatus = 'created';
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url.endsWith('/user')) return Response.json(user);
    if (url.endsWith('/orders') && init?.method === 'POST') {
      created++;
      if (failNextCreate) { failNextCreate = false; throw new Error('Temporary Razorpay error'); }
      const body = JSON.parse(String(init.body));
      return Response.json({ id: orderId, amount: body.amount, amount_paid: 0, amount_due: body.amount, currency: body.currency, status: 'created', receipt: body.receipt });
    }
    if (url.endsWith(`/orders/${orderId}`)) return Response.json({ id: orderId, amount: 49119, amount_paid: orderStatus === 'paid' ? 49119 : 0, amount_due: orderStatus === 'paid' ? 0 : 49119, currency: 'INR', status: orderStatus, receipt: 'receipt' });
    if (url.endsWith(`/payments/${paymentId}`)) return Response.json({ id: paymentId, order_id: orderId, created_at: 1796169600, amount: 49119, amount_refunded: 0, currency: 'INR', status: 'captured', captured: true });
    throw new Error(`Unexpected provider request: ${url}`);
  };
  try {
    const cookie = (await sessionCookie({ access_token: accessToken, refresh_token: 'refresh' }, 'account', secret)).split(';')[0];
    const post = (action: string, body: object) => new Request(`https://example.test/api/auth/${action}`, {
      method: 'POST', headers: { Origin: 'https://example.test', 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.1', Cookie: cookie }, body: JSON.stringify(body),
    });
    const quoteResponse = await handleAuth(post('billing-quote', billingInput), env);
    assert.equal(quoteResponse.status, 200);
    const quote = await quoteResponse.json();
    assert.deepEqual({ currency: quote.currency, currencySymbol: quote.currencySymbol, price: quote.price, formattedPrice: quote.formattedPrice }, { currency: 'INR', currencySymbol: '₹', price: 491.19, formattedPrice: '491.19' });
    assert.equal((await handleAuth(post('payment-checkout', { quoteId: '00000000-0000-4000-8000-000000000000' }), env)).status, 409);
    db.prepare('UPDATE billing_profiles SET quote_time = ? WHERE user_id = ?').run(Date.now() - 900001, user.id);
    assert.equal((await handleAuth(post('payment-checkout', { quoteId: quote.quoteId }), env)).status, 409);
    db.prepare('UPDATE billing_profiles SET quote_time = ? WHERE user_id = ?').run(Date.now(), user.id);
    assert.equal((await handleAuth(post('payment-checkout', { quoteId: quote.quoteId }), env)).status, 503);
    assert.equal(db.prepare('SELECT state FROM purchase_checkouts WHERE user_id = ?').get(user.id)?.state, 'failed');
    const checkout = await handleAuth(post('payment-checkout', { quoteId: quote.quoteId }), env);
    assert.equal(checkout.status, 200);
    assert.deepEqual(await checkout.json(), { keyId: 'test-id', orderId, name: 'First Person', email: 'person@example.com', contact: '+919876543210' });
    assert.equal((await handleAuth(post('payment-checkout', { quoteId: quote.quoteId }), env)).status, 200);
    assert.equal(created, 2);
    assert.equal((await handleAuth(post('payment-verify', { orderId, paymentId, signature: '0'.repeat(64) }), env)).status, 400);
    const signature = createHmac('sha256', env.RAZORPAY_KEY_SECRET).update(`${orderId}|${paymentId}`).digest('hex');
    orderStatus = 'paid';
    const verified = await handleAuth(post('payment-verify', { orderId, paymentId, signature }), env);
    assert.equal(verified.status, 200);
    assert.deepEqual(await verified.json(), { status: 'success', plan: 'gold', startDate: '2026-12-02' });
    const checkoutRow = db.prepare('SELECT state, plan_id, purchase_id, payment_id, provider_order_id FROM purchase_checkouts WHERE user_id = ?').get(user.id);
    assert.deepEqual({ state: checkoutRow?.state, plan_id: checkoutRow?.plan_id, payment_id: checkoutRow?.payment_id, provider_order_id: checkoutRow?.provider_order_id }, { state: 'paid', plan_id: 1, payment_id: paymentId, provider_order_id: orderId });
    assert.ok(typeof checkoutRow?.purchase_id === 'string');
    const purchasesResponse = await handleAuth(new Request('https://example.test/api/auth/purchases', { headers: { 'CF-Connecting-IP': '192.0.2.1', Cookie: cookie } }), env);
    assert.equal(purchasesResponse.status, 200);
    const purchaseHistory = await purchasesResponse.json();
    assert.equal(purchaseHistory.purchases.length, 1);
    assert.deepEqual({ plan_id: purchaseHistory.purchases[0].plan_id, plan_name: purchaseHistory.purchases[0].plan_name, amount_paid: purchaseHistory.purchases[0].amount_paid, currency_code: purchaseHistory.purchases[0].currency_code, payment_status: purchaseHistory.purchases[0].payment_status, purchase_status: purchaseHistory.purchases[0].purchase_status }, { plan_id: 1, plan_name: 'Gold', amount_paid: 491.19, currency_code: 'INR', payment_status: 'paid', purchase_status: 'active' });

    db.prepare("UPDATE purchase_checkouts SET state = 'created', payment_id = NULL WHERE user_id = ?").run(user.id);
    const body = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: paymentId, order_id: orderId } } } });
    const webhookSignature = createHmac('sha256', env.RAZORPAY_WEBHOOK_SECRET).update(body).digest('hex');
    const webhook = (signatureValue: string) => new Request('https://example.test/api/razorpay/webhook', { method: 'POST', headers: { 'x-razorpay-event-id': 'event_123', 'x-razorpay-signature': signatureValue }, body });
    assert.equal((await handleRazorpayWebhook(webhook('0'.repeat(64)), env)).status, 401);
    assert.equal(db.prepare('SELECT state FROM purchase_checkouts WHERE user_id = ?').get(user.id)?.state, 'created');
    assert.equal((await handleRazorpayWebhook(webhook(webhookSignature), env)).status, 204);
    assert.equal(db.prepare('SELECT state FROM purchase_checkouts WHERE user_id = ?').get(user.id)?.state, 'paid');
    assert.equal((await handleRazorpayWebhook(webhook(webhookSignature), env)).status, 204);
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM razorpay_webhook_events').get()?.count, 1);

    const nextQuote = await (await handleAuth(post('billing-quote', billingInput), env)).json();
    orderId = 'order_456';
    paymentId = 'pay_456';
    orderStatus = 'created';
    const nextCheckout = await handleAuth(post('payment-checkout', { quoteId: nextQuote.quoteId }), env);
    assert.equal(nextCheckout.status, 200);
    assert.equal((await nextCheckout.json()).orderId, orderId);
    assert.equal(created, 3);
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