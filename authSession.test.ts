import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { clearSessionCookie, readSession, sessionCookie } from './authSession.ts';

test('session cookies are encrypted, host-only and purpose-bound', async () => {
  const secret = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
  const tokens = { access_token: 'access-token', refresh_token: 'refresh-token' };
  const cookie = await sessionCookie(tokens, 'recovery', secret);
  assert.match(cookie, /Secure; HttpOnly; SameSite=Strict/);
  assert.doesNotMatch(cookie, /access-token|refresh-token|Domain=/);
  const request = new Request('https://example.test', { headers: { Cookie: cookie.split(';')[0] } });
  assert.deepEqual(await readSession(request, 'recovery', secret), tokens);
  const forged = new Request('https://example.test', { headers: { Cookie: cookie.split(';')[0].replace('__Host-ig-recovery', '__Host-ig-account') } });
  assert.equal(await readSession(forged, 'account', secret), null);
  assert.match(clearSessionCookie('recovery'), /Max-Age=0/);
});

test('invalid and tampered session cookies are rejected', async () => {
  const secret = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
  const cookie = await sessionCookie({ access_token: 'access', refresh_token: 'refresh' }, 'account', secret);
  const value = cookie.split(';')[0];
  const changed = value.slice(0, -2) + (value.at(-2) === 'A' ? 'B' : 'A') + value.at(-1);
  assert.equal(await readSession(new Request('https://example.test', { headers: { Cookie: changed } }), 'account', secret), null);
  assert.equal(await readSession(new Request('https://example.test'), 'account', secret), null);
});

test('session expiry is enforced even when a client replays a cookie', async () => {
  const secret = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
  const cookie = await sessionCookie({ access_token: 'access', refresh_token: 'refresh' }, 'recovery', secret);
  const now = Date.now;
  Date.now = () => now() + 901000;
  try {
    assert.equal(await readSession(new Request('https://example.test', { headers: { Cookie: cookie.split(';')[0] } }), 'recovery', secret), null);
  } finally {
    Date.now = now;
  }
});

test('session cookies do not include extra provider session data', async () => {
  const secret = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
  const session = { access_token: 'access', refresh_token: 'refresh', user: { metadata: 'x'.repeat(5000) } };
  const cookie = await sessionCookie(session, 'account', secret);
  assert.ok(cookie.length < 4096);
  assert.deepEqual(await readSession(new Request('https://example.test', { headers: { Cookie: cookie.split(';')[0] } }), 'account', secret), { access_token: 'access', refresh_token: 'refresh' });
});