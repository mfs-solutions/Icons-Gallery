import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { handleAuth } from './auth.ts';

test('support tickets are validated and saved before a token is returned', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('./migrations/0003_support_tickets.sql', import.meta.url), 'utf8'));
  let gateName = '';
  const env = {
    SUPABASE_URL: 'https://example.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'test-key', AUTH_SESSION_KEY: 'test-key',
    AUTH_RATE_GATE: { idFromName(name: string) { gateName = name; return name; }, get() { return { async fetch() { return new Response(null, { status: 204 }); } }; } },
    DB: { prepare(query: string) { return { bind(...values: (string | number)[]) { return { async first<T>() { return db.prepare(query).get(...values) as T | null; } }; } }; } },
  };
  const request = (body: object, origin = 'https://example.test') => new Request('https://example.test/api/auth/support-ticket', {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.1' }, body: JSON.stringify(body),
  });
  try {
    assert.equal((await handleAuth(request({ email: 'invalid', issue: 'Problem' }), env)).status, 400);
    assert.equal((await handleAuth(request({ email: 'person@example.com', issue: ' ' }), env)).status, 400);
    assert.equal((await handleAuth(request({ email: 'person@example.com', issue: 'Problem', token: 'FORGEDTOKEN1' }), env)).status, 400);
    assert.equal((await handleAuth(request({ email: 'person@example.com', issue: 'Problem' }, 'https://attacker.test'), env)).status, 403);
    const response = await handleAuth(request({ email: ' person@example.com ', issue: ' Problem details ' }), env);
    assert.equal(response.status, 201);
    assert.equal(gateName, 'support-tickets');
    const { token } = await response.json();
    assert.match(token, /^[A-Z0-9]{12}$/);
    const saved = db.prepare('SELECT email, issue FROM support_tickets WHERE token = ?').get(token);
    assert.equal(saved?.email, 'person@example.com');
    assert.equal(saved?.issue, 'Problem details');
    const failed = await handleAuth(request({ email: 'person@example.com', issue: 'Problem' }), { ...env, DB: { prepare() { throw new Error('Database unavailable'); } } });
    assert.equal(failed.status, 503);
    assert.equal(Object.hasOwn(await failed.json(), 'token'), false);
  } finally { db.close(); }
});