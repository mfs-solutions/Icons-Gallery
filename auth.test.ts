import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { handleAuth } from './auth.ts';
import { sessionCookie } from './authSession.ts';

const secret = btoa(String.fromCharCode(...new Uint8Array(32).fill(7)));
const env = {
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'test-key',
  AUTH_SESSION_KEY: secret,
  AUTH_RATE_GATE: { idFromName() { return 'global'; }, get() { return { async fetch() { return new Response(null, { status: 204 }); } }; } },
  DB: { prepare() { throw new Error('Unexpected database access'); } },
};

function request(action: string, body: object, origin = 'https://example.test') {
  return new Request(`https://example.test/api/auth/${action}`, {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.1' }, body: JSON.stringify(body),
  });
}

test('auth rejects invalid input and cross-origin requests before provider access', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('Unexpected provider request'); };
  try {
    assert.equal((await handleAuth(request('signup', { name: '', email: 'invalid', password: 'short' }), env)).status, 400);
    assert.equal((await handleAuth(request('verify', { email: 'person@example.com', flow: 'reset', code: 'not-code' }), env)).status, 400);
    assert.equal((await handleAuth(request('recover', { email: 'person@example.com' }, 'https://attacker.test'), env)).status, 403);
    assert.equal((await handleAuth(request('signup', { name: 'Person', email: 'person@example.com', password: 'password123', role: 'admin' }), env)).status, 400);
    assert.equal((await handleAuth(request('billing-quote', { plan: 'gold', firstName: '', lastName: 'Person', address: 'Address' }), env)).status, 400);
    assert.equal((await handleAuth(request('billing-quote', { plan: 'gold', firstName: 'A', lastName: 'Person', address: 'Address', amount: 1 }), env)).status, 400);
    assert.equal((await handleAuth(request('billing-quote', { plan: 'gold', firstName: 'A', lastName: 'Person', address: 'Address' }, 'https://attacker.test'), env)).status, 403);
    assert.equal((await handleAuth(request('payment-status', { status: 'success' }), env)).status, 400);
    assert.equal((await handleAuth(request('payment-status', {}, 'https://attacker.test'), env)).status, 403);
    assert.equal((await handleAuth(request('profile', { name: ' ' }), env)).status, 400);
    assert.equal((await handleAuth(request('profile', { name: 'Person', email: 'other@example.com' }), env)).status, 400);
  } finally { globalThis.fetch = original; }
});

test('auth signup uses Supabase without returning provider data', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    assert.equal(String(url), 'https://example.supabase.co/auth/v1/signup');
    assert.equal(new Headers(init?.headers).get('apikey'), 'test-key');
    const body = JSON.parse(String(init?.body));
    assert.equal(body.email, 'person@example.com');
    assert.equal(body.data.name, 'Person');
    return Response.json({ id: 'private-id', email: 'person@example.com' });
  };
  try {
    const response = await handleAuth(request('signup', { name: ' Person ', email: ' person@example.com ', password: 'password123' }), env);
    assert.equal(response.status, 200);
    assert.equal(JSON.stringify(await response.json()).includes('private-id'), false);
  } finally { globalThis.fetch = original; }
});

test('password reset requires a recovery cookie, not an account cookie', async () => {
  const cookie = await sessionCookie({ access_token: 'access', refresh_token: 'refresh' }, 'account', secret);
  const response = await handleAuth(new Request('https://example.test/api/auth/new-password', {
    method: 'POST', headers: { Origin: 'https://example.test', 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.1', Cookie: cookie.split(';')[0] }, body: JSON.stringify({ password: 'password123' }),
  }), env);
  assert.equal(response.status, 401);
});

test('auth fails closed without a rate limiter or client address', async () => {
  assert.equal((await handleAuth(request('recover', { email: 'person@example.com' }), { ...env, AUTH_RATE_GATE: undefined })).status, 503);
  const noAddress = new Request('https://example.test/api/auth/recover', { method: 'POST', headers: { Origin: 'https://example.test', 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'person@example.com' }) });
  assert.equal((await handleAuth(noAddress, env)).status, 503);
});

test('verified signup creates a persistent account and recovery authorization is single-use', async () => {
  const original = globalThis.fetch;
  const token = `${btoa('{}').replace(/=+$/, '')}.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).replace(/=+$/, '')}.c2ln`;
  const user = { id: 'user-id', email: 'person@example.com', app_metadata: {}, user_metadata: { name: 'Person' }, aud: 'authenticated', created_at: '2025-01-01T00:00:00Z' };
  let account = '';
  let logoutFails = false;
  const nonces = new Set<string>();
  const testEnv = { ...env, DB: { prepare(query: string) {
    let values: (string | number)[] = [];
    return {
      bind(...args: (string | number)[]) { values = args; return this; },
      async run() {
        if (query.startsWith('INSERT OR IGNORE INTO auth_accounts')) account ||= String(values[1]);
        if (query.startsWith('INSERT INTO auth_recovery_tokens')) nonces.add(String(values[0]));
      },
      async first<T>() {
        if (query.startsWith('SELECT account_id')) return (account ? { account_id: account } : null) as T | null;
        if (query.startsWith('SELECT mobile_code')) return { mobile_code: '+91', currency_code_3: 'USD', currency_symbol: '$', final_gold_price: 3, final_platinum_price: 10 } as T;
        if (query.startsWith('SELECT id, plan_name')) return { id: values[0] === 'Gold' ? 1 : 2, plan_name: values[0], duration_days: 30, plan_details: null } as T;
        if (query.startsWith('INSERT INTO billing_profiles')) return { user_id: values[0] } as T;
        if (query.startsWith('DELETE FROM auth_recovery_tokens')) return (nonces.delete(String(values[0])) ? { nonce: values[0] } : null) as T | null;
        return null;
      },
    };
  } } };
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url.endsWith('/verify')) return Response.json({ access_token: token, refresh_token: 'refresh', expires_in: 3600, token_type: 'bearer', user });
    if (url.endsWith('/user')) {
      if (init?.method === 'PUT') {
        const body = JSON.parse(String(init.body));
        if (body.data?.name) user.user_metadata.name = body.data.name;
      }
      return Response.json(user);
    }
    if (url.includes('/logout')) return logoutFails ? Response.json({ error: 'provider unavailable' }, { status: 500 }) : new Response(null, { status: 204 });
    throw new Error(`Unexpected provider request: ${url} ${init?.method}`);
  };
  try {
    const signup = await handleAuth(request('verify', { email: user.email, flow: 'signup', code: '123456' }), testEnv);
    assert.equal(signup.status, 200);
    assert.match((await signup.json()).accountId, /^\d{12}$/);
    assert.match(signup.headers.get('set-cookie') || '', /__Host-ig-account=/);
    const accountCookie = (signup.headers.get('set-cookie') || '').split(';')[0];
    const session = await handleAuth(new Request('https://example.test/api/auth/session', { headers: { 'CF-Connecting-IP': '192.0.2.1', Cookie: accountCookie } }), testEnv);
    assert.equal(session.status, 200);
    assert.deepEqual((await session.json()).profile, { name: 'Person', email: 'person@example.com' });
    const updateProfile = (cookie: string) => new Request('https://example.test/api/auth/profile', {
      method: 'POST', headers: { Origin: 'https://example.test', 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.1', Cookie: cookie }, body: JSON.stringify({ name: ' Updated Person ' }),
    });
    assert.equal((await handleAuth(updateProfile(''), testEnv)).status, 401);
    const updated = await handleAuth(updateProfile(accountCookie), testEnv);
    assert.equal(updated.status, 200);
    assert.equal((await updated.json()).name, 'Updated Person');
    const updatedSession = await handleAuth(new Request('https://example.test/api/auth/session', { headers: { 'CF-Connecting-IP': '192.0.2.1', Cookie: accountCookie } }), testEnv);
    assert.equal((await updatedSession.json()).profile.name, 'Updated Person');
    const logout = () => new Request('https://example.test/api/auth/logout', { method: 'POST', headers: { Origin: 'https://example.test', 'CF-Connecting-IP': '192.0.2.1', Cookie: accountCookie } });
    logoutFails = true;
    assert.equal((await handleAuth(logout(), testEnv)).status, 502);
    logoutFails = false;
    assert.equal((await handleAuth(logout(), testEnv)).status, 200);
    const billing = (plan: string, cookie = accountCookie) => new Request('https://example.test/api/auth/billing-quote', {
      method: 'POST', headers: { Origin: 'https://example.test', 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.1', Cookie: cookie }, body: JSON.stringify({ plan, firstName: 'Test', lastName: 'Person', country: 'IN', phone: '9876543210', addressLine1: '123 Example Street', addressLine2: '', city: 'Kannur', state: 'Kerala', postalCode: '670702' }),
    });
    assert.equal((await handleAuth(billing('gold', ''), testEnv)).status, 401);
    const gold = await (await handleAuth(billing('gold'), testEnv)).json();
    assert.deepEqual({ plan: gold.plan, currency: gold.currency, currencySymbol: gold.currencySymbol, price: gold.price, formattedPrice: gold.formattedPrice, amount: gold.amount }, { plan: 'gold', currency: 'USD', currencySymbol: '$', price: 3, formattedPrice: '3.00', amount: 300 });
    const platinum = await (await handleAuth(billing('platinum'), testEnv)).json();
    assert.deepEqual({ plan: platinum.plan, currency: platinum.currency, currencySymbol: platinum.currencySymbol, price: platinum.price, formattedPrice: platinum.formattedPrice, amount: platinum.amount }, { plan: 'platinum', currency: 'USD', currencySymbol: '$', price: 10, formattedPrice: '10.00', amount: 1000 });
    const paymentStatus = (cookie: string) => new Request('https://example.test/api/auth/payment-status', {
      method: 'POST', headers: { Origin: 'https://example.test', 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.1', Cookie: cookie }, body: '{}',
    });
    assert.equal((await handleAuth(paymentStatus(''), testEnv)).status, 401);
    const status = await handleAuth(paymentStatus(accountCookie), testEnv);
    assert.equal(status.status, 503);
    assert.equal((await status.json()).error, 'Payment verification is not configured.');
    const recovery = await handleAuth(request('verify', { email: user.email, flow: 'reset', code: '123456' }), testEnv);
    assert.equal(recovery.status, 200);
    const cookie = (recovery.headers.get('set-cookie') || '').split(';')[0];
    const changePassword = () => new Request('https://example.test/api/auth/new-password', {
      method: 'POST', headers: { Origin: 'https://example.test', 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.1', Cookie: cookie }, body: JSON.stringify({ password: 'new-password-123' }),
    });
    assert.equal((await handleAuth(changePassword(), testEnv)).status, 200);
    assert.equal((await handleAuth(changePassword(), testEnv)).status, 401);
  } finally { globalThis.fetch = original; }
});