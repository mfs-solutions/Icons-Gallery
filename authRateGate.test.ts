import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { AuthRateGate } from './authRateGate.ts';

test('auth rate gate limits clients without sharing AI generation quota', async () => {
  let value: unknown;
  const gate = new AuthRateGate({ storage: { async transaction(callback) {
    return callback({ async get<T>() { return value as T | undefined; }, async put<T>(_key: string, next: T) { value = next; } });
  } } });
  const send = (client: string) => gate.fetch(new Request('https://gate.internal/', { method: 'POST', body: JSON.stringify({ client }) }));
  for (let count = 0; count < 20; count++) assert.equal((await send('192.0.2.1')).status, 204);
  assert.equal((await send('192.0.2.1')).status, 429);
  assert.equal((await send('192.0.2.2')).status, 204);
});

test('code sends are limited to one per email per minute across clients', async () => {
  let value: unknown;
  const gate = new AuthRateGate({ storage: { async transaction(callback) {
    return callback({ async get<T>() { return value as T | undefined; }, async put<T>(_key: string, next: T) { value = next; } });
  } } });
  const send = (client: string, emailHash: string) => gate.fetch(new Request('https://gate.internal/', { method: 'POST', body: JSON.stringify({ client, emailHash }) }));
  const now = Date.now;
  try {
    assert.equal((await send('192.0.2.1', 'a'.repeat(64))).status, 204);
    assert.equal((await send('192.0.2.2', 'a'.repeat(64))).status, 429);
    assert.equal((await send('192.0.2.2', 'b'.repeat(64))).status, 204);
    Date.now = () => now() + 60001;
    assert.equal((await send('192.0.2.2', 'a'.repeat(64))).status, 204);
  } finally { Date.now = now; }
});