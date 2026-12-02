import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { handleAuth } from './auth.ts';
import { retryPendingDeletions } from './accountDeletion.ts';
import { sessionCookie } from './authSession.ts';

test('account deletion retains the requested record and retries provider failures', async () => {
  const sqlite = new DatabaseSync(':memory:');
  const userId = 'c8f27471-93df-44d1-a03b-e850423e0a40';
  for (const migration of ['0002_auth_accounts.sql', '0003_support_tickets.sql', '0004_billing_profiles.sql', '0005_subscription_checkouts.sql', '0006_account_deletions.sql', '0007_billing_address_fields.sql', '0008_billing_quotes.sql', '0009_one_time_payment_orders.sql', '0010_purchase_history.sql']) sqlite.exec(readFileSync(new URL(`./migrations/${migration}`, import.meta.url), 'utf8'));
  sqlite.prepare('INSERT INTO auth_accounts (user_id, account_id) VALUES (?, ?)').run(userId, '123456789012');
  sqlite.prepare('INSERT INTO billing_profiles (user_id, first_name, last_name, address, plan, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run(userId, 'First', 'Last', 'Address', 'gold', Date.now());
  sqlite.prepare('INSERT INTO support_tickets VALUES (?, ?, ?, ?)').run('ABCDEFGHIJKL', 'person@example.com', 'Issue', Date.now());
  const secret = btoa(String.fromCharCode(...new Uint8Array(32).fill(7)));
  const accessToken = `${btoa('{}').replace(/=+$/, '')}.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).replace(/=+$/, '')}.c2ln`;
  const user = { id: userId, email: 'person@example.com', app_metadata: {}, user_metadata: {}, aud: 'authenticated', created_at: '2025-01-01T00:00:00Z' };
  const database = {
    prepare(query: string) {
      let values: (string | number)[] = [];
      return {
        bind(...args: (string | number)[]) { values = args; return this; },
        async first<T>() { return sqlite.prepare(query).get(...values) as T | null; },
        async all<T>() { return { results: sqlite.prepare(query).all(...values) as T[] }; },
        async run() { return sqlite.prepare(query).run(...values); },
      };
    },
    async batch(statements: { run(): Promise<unknown> }[]) {
      sqlite.exec('BEGIN');
      try { for (const statement of statements) await statement.run(); sqlite.exec('COMMIT'); }
      catch (error) { sqlite.exec('ROLLBACK'); throw error; }
    },
  };
  const env = {
    SUPABASE_URL: 'https://example.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'test-key', SUPABASE_SERVICE_ROLE_KEY: 'service-key', AUTH_SESSION_KEY: secret,
    AUTH_RATE_GATE: { idFromName() { return 'global'; }, get() { return { async fetch() { return new Response(null, { status: 204 }); } }; } }, DB: database,
  };
  const original = globalThis.fetch;
  let providerAvailable = false;
  let adminRequests = 0;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url.endsWith('/user')) return Response.json(user);
    if (url.endsWith(`/admin/users/${userId}`) && init?.method === 'GET') return Response.json({ user });
    if (url.endsWith(`/admin/users/${userId}`) && init?.method === 'DELETE') {
      adminRequests++;
      assert.equal(new Headers(init.headers).get('Authorization'), 'Bearer service-key');
      return providerAvailable ? Response.json({}) : Response.json({ message: 'Unavailable' }, { status: 500 });
    }
    throw new Error('Unexpected provider request');
  };
  try {
    const cookie = (await sessionCookie({ access_token: accessToken, refresh_token: 'refresh' }, 'account', secret)).split(';')[0];
    const deletion = () => new Request('https://example.test/api/auth/delete-account', {
      method: 'POST', headers: { Origin: 'https://example.test', 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.1', Cookie: cookie }, body: JSON.stringify({ reason: ' Moving on ' }),
    });
    sqlite.prepare("INSERT INTO subscription_checkouts (reference, user_id, plan, plan_id, amount, state, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run('reference', userId, 'gold', 'plan_123', 354, 'active', Date.now(), Date.now());
    assert.equal((await handleAuth(deletion(), env)).status, 409);
    sqlite.prepare("UPDATE subscription_checkouts SET state = 'failed' WHERE user_id = ?").run(userId);
    assert.equal((await handleAuth(deletion(), env)).status, 409);
    sqlite.prepare('DELETE FROM subscription_checkouts WHERE user_id = ?').run(userId);
    const purchasedAt = new Date().toISOString();
    sqlite.prepare("INSERT INTO purchases (id, user_id, plan_id, plan_name, plan_snapshot, amount_paid, currency_code, payment_provider, payment_id, payment_status, purchase_status, purchased_at, access_starts_at, access_expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'Razorpay', ?, 'paid', 'active', ?, ?, ?)").run('purchase-id', userId, 1, 'Gold', '{}', 5, 'USD', 'pay_123', purchasedAt, purchasedAt, purchasedAt);
    sqlite.prepare("INSERT INTO purchase_checkouts (reference, user_id, plan, plan_id, amount_minor, currency, purchase_id, payment_id, provider_order_id, state, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'paid', ?, ?)").run('purchase-reference', userId, 'gold', 1, 500, 'USD', 'purchase-id', 'pay_123', 'order_123', Date.now(), Date.now());
    assert.equal((await handleAuth(deletion(), env)).status, 503);
    assert.equal(sqlite.prepare('SELECT state FROM account_deletions').get()?.state, 'pending');
    assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM billing_profiles').get()?.count, 1);
    providerAvailable = true;
    await retryPendingDeletions(env);
    assert.equal(adminRequests, 2);
    const record = sqlite.prepare('SELECT deleted_account_id, user_id, email, reason, state FROM account_deletions').get();
    assert.deepEqual({ ...record }, { deleted_account_id: 'DL-123456789012', user_id: null, email: null, reason: 'Moving on', state: 'complete' });
    for (const table of ['auth_accounts', 'billing_profiles', 'support_tickets', 'subscription_checkouts', 'purchase_checkouts', 'purchases']) assert.equal(sqlite.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get()?.count, 0);
  } finally { globalThis.fetch = original; sqlite.close(); }
});