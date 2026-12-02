import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import worker from './worker.ts';
import { AiGenerationGate } from './aiGenerationGate.ts';

function makeGate() {
  let value: unknown;
  const gate = new AiGenerationGate({ storage: {
    async transaction<T>(callback: (transaction: { get<U>(key: string): Promise<U | undefined>; put<U>(key: string, value: U): Promise<void> }) => Promise<T>) {
      return callback({
        async get<U>() { return value as U | undefined; },
        async put<U>(_key: string, next: U) { value = next; },
      });
    },
  } });
  return { idFromName() { return 'global'; }, get() { return gate; } };
}

const assets = { async fetch() { return new Response('asset'); } };
const icons = {
  async get(key: string) {
    const prefix = key.replace('catalog/', '');
    return { async json<T>(): Promise<T> {
      return { prefix, icons: { home: { body: '<path/>' } } } as T;
    } };
  },
};
const db = {
  prepare() {
    return {
      async all<T>() { return { results: [{ art_style: 'Animated', resolution: 0, background: 'original', format: 'svg' }] as T[] }; },
      bind(prefix: string) { return { async first<T>() { return { object_key: `catalog/${prefix}` } as T; } }; },
    };
  },
};
const env = { ASSETS: assets, ICONS: icons, DB: db, AI_GENERATION_GATE: makeGate() };

function request(path: string, body?: unknown) {
  return new Request(`https://example.test${path}`, body === undefined ? undefined : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.1', Origin: 'https://example.test' },
    body: JSON.stringify(body),
  });
}

test('serves assets and rejects unknown or invalid API requests', async () => {
  assert.equal(await (await worker.fetch(request('/'), env)).text(), 'asset');
  assert.equal((await worker.fetch(request('/api/missing'), env)).status, 404);
  assert.equal((await worker.fetch(request('/api/search-libraries'), env)).status, 405);
  assert.equal((await worker.fetch(request('/api/search-libraries', { query: 'home', artStyle: 'invalid' }), env)).status, 400);
  assert.equal((await worker.fetch(request('/api/search-libraries', {}), env)).status, 400);
  const invalid = new Request('https://example.test/api/search-libraries', { method: 'POST', body: '{' });
  assert.equal((await worker.fetch(invalid, env)).status, 400);
});

test('account pages require a verified session', async () => {
  const response = await worker.fetch(new Request('https://example.test/GENERATEICON/123456789012'), env);
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), 'https://example.test/login');
});

test('countries endpoint returns database names and calling codes and fails closed', async () => {
  const rows = [{ country_name: 'India', iso_code_2: 'IN', mobile_code: '+91' }, { country_name: 'Antigua and Barbuda', iso_code_2: 'AG', mobile_code: '+1268' }];
  const countryDb = { prepare(query: string) {
    assert.match(query, /FROM countries/);
    return { async all<T>() { return { results: rows as T[] }; }, bind() { return { async first<T>() { return null as T | null; } }; } };
  } };
  const response = await worker.fetch(request('/api/countries'), { ...env, DB: countryDb });
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).countries, rows);
  assert.equal((await worker.fetch(request('/api/countries', {}), { ...env, DB: countryDb })).status, 405);
  const unavailable = { prepare() { throw new Error('D1 unavailable'); } };
  assert.equal((await worker.fetch(request('/api/countries'), { ...env, DB: unavailable })).status, 503);
});

test('signup rejects invalid input before contacting Supabase', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('Unexpected Supabase request'); };
  try {
    const response = await worker.fetch(request('/api/auth/signup', { name: '', email: 'not-an-email', password: 'short' }), {
      ...env, SUPABASE_URL: 'https://example.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'test-key',
    });
    assert.equal(response.status, 400);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('signup forwards valid input to Supabase without exposing provider details', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (input, init) => {
    calls++;
    assert.equal(String(input), 'https://example.supabase.co/auth/v1/signup');
    assert.equal(new Headers(init?.headers).get('apikey'), 'test-key');
    const body = JSON.parse(String(init?.body));
    assert.equal(body.email, 'person@example.com');
    assert.equal(body.password, 'password123');
    assert.deepEqual(body.data, { name: 'Person' });
    return Response.json({ id: 'private-provider-data' });
  };
  try {
    const response = await worker.fetch(request('/api/auth/signup', { name: ' Person ', email: ' person@example.com ', password: 'password123' }), {
      ...env, SUPABASE_URL: 'https://example.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'test-key', AUTH_SESSION_KEY: 'test-key',
      AUTH_RATE_GATE: { idFromName() { return 'global'; }, get() { return { async fetch() { return new Response(null, { status: 204 }); } }; } },
    });
    assert.equal(response.status, 200);
    assert.equal(calls, 1);
    assert.equal(JSON.stringify(await response.json()).includes('private-provider-data'), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('signup rejects oversized requests and unknown fields', async () => {
  assert.equal((await worker.fetch(request('/api/auth/signup', { name: 'x'.repeat(5000) }), env)).status, 413);
  assert.equal((await worker.fetch(request('/api/auth/signup', { name: 'Person', email: 'person@example.com', password: 'password123', role: 'admin' }), env)).status, 400);
});

test('search reads the D1 index and R2 collection without external requests', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('Unexpected external request'); };
  try {
    const response = await worker.fetch(request('/api/search-libraries', { query: 'home', artStyle: '3D Illustrations' }), env);
    const result = await response.json();
    assert.equal(response.status, 200);
    assert.deepEqual(result.results.map((icon: { iconName: string }) => icon.iconName), ['withicons-soft3d:home']);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('missing catalog objects report an error rather than an empty result', async () => {
  const response = await worker.fetch(request('/api/search-libraries', { query: 'home', artStyle: '3D Illustrations' }), {
    ...env, ICONS: { async get() { return null; } },
  });
  assert.equal(response.status, 502);
});

test('AI rejects multiple names and unknown fields before contacting providers', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('Unexpected provider request'); };
  try {
    for (const body of [
      { prompt: 'cat, dog' },
      { prompt: 'cat\ndog' },
      { prompt: 'cat', count: 25 },
      { prompt: ['cat', 'dog'] },
    ]) {
      const response = await worker.fetch(request('/api/generate-ai-icon', body), { ...env, GEMINI_API_KEY: 'test-key' });
      assert.equal(response.status, 400);
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('generation gate blocks concurrent requests and limits each client', async () => {
  const gate = makeGate().get();
  const send = (body: object) => gate.fetch(new Request('https://gate.internal/', { method: 'POST', body: JSON.stringify(body) }));
  const first = await send({ action: 'acquire', client: '192.0.2.1' });
  assert.equal(first.status, 200);
  const { token } = await first.json() as { token: string };
  assert.equal((await send({ action: 'acquire', client: '192.0.2.2' })).status, 429);
  await send({ action: 'release', token: 'wrong-token' });
  assert.equal((await send({ action: 'acquire', client: '192.0.2.2' })).status, 429);
  await send({ action: 'release', token });
  for (let count = 1; count < 10; count++) {
    const response = await send({ action: 'acquire', client: '192.0.2.1' });
    assert.equal(response.status, 200);
    const lease = await response.json() as { token: string };
    await send({ action: 'release', token: lease.token });
  }
  assert.equal((await send({ action: 'acquire', client: '192.0.2.1' })).status, 429);
});

test('AI fails closed without a security gate or trusted client IP', async () => {
  const withoutGate = await worker.fetch(request('/api/generate-ai-icon', { prompt: 'home' }), { ...env, AI_GENERATION_GATE: undefined, GEMINI_API_KEY: 'test-key' });
  assert.equal(withoutGate.status, 503);
  const withoutIp = new Request('https://example.test/api/generate-ai-icon', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: 'home' }) });
  assert.equal((await worker.fetch(withoutIp, { ...env, GEMINI_API_KEY: 'test-key' })).status, 503);
});

test('AI rejects oversized bodies and unsupported content types before providers', async () => {
  const oversized = request('/api/generate-ai-icon', { prompt: 'x'.repeat(5000) });
  assert.equal((await worker.fetch(oversized, { ...env, GEMINI_API_KEY: 'test-key' })).status, 413);
  const wrongType = new Request('https://example.test/api/generate-ai-icon', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{}' });
  assert.equal((await worker.fetch(wrongType, { ...env, GEMINI_API_KEY: 'test-key' })).status, 415);
});

test('generation gate applies a global hourly cap across clients', async () => {
  const gate = makeGate().get();
  const send = (body: object) => gate.fetch(new Request('https://gate.internal/', { method: 'POST', body: JSON.stringify(body) }));
  for (let count = 0; count < 30; count++) {
    const response = await send({ action: 'acquire', client: `192.0.2.${count}` });
    assert.equal(response.status, 200);
    const lease = await response.json() as { token: string };
    await send({ action: 'release', token: lease.token });
  }
  assert.equal((await send({ action: 'acquire', client: '192.0.2.31' })).status, 429);
});

test('AI requires a server-side secret and returns image data from Gemini', async () => {
  const missing = await worker.fetch(request('/api/generate-ai-icon', { prompt: 'home' }), env);
  assert.equal(missing.status, 503);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({
    candidates: [{ content: { parts: [{ inlineData: { data: 'aW1hZ2U=', mimeType: 'image/png' } }] } }],
  });
  try {
    const response = await worker.fetch(request('/api/generate-ai-icon', { prompt: 'home', style: 'Filled / Solid' }), {
      ...env, GEMINI_API_KEY: 'test-key',
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { success: true, provider: 'gemini', base64: 'aW1hZ2U=', mimeType: 'image/png' });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('AI falls back to Leonardo when Gemini fails', async () => {
  const originalFetch = globalThis.fetch;
  const calls: string[] = [];
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    calls.push(url);
    if (url.includes('generativelanguage.googleapis.com')) return Response.json({ error: { message: 'unavailable' } }, { status: 503 });
    if (url === 'https://cloud.leonardo.ai/api/rest/v1/generations' && init?.method === 'POST') {
      assert.equal(new Headers(init.headers).get('authorization'), 'Bearer leonardo-test-key');
      return Response.json({ sdGenerationJob: { generationId: 'generation-123' } });
    }
    if (url === 'https://cloud.leonardo.ai/api/rest/v1/generations/generation-123') {
      return Response.json({ generations_by_pk: { status: 'COMPLETE', generated_images: [{ url: 'https://cdn.leonardo.ai/image.png' }] } });
    }
    if (url === 'https://cdn.leonardo.ai/image.png') return new Response('image', { headers: { 'Content-Type': 'image/png' } });
    throw new Error(`Unexpected request: ${url}`);
  };
  try {
    const response = await worker.fetch(request('/api/generate-ai-icon', { prompt: 'home', style: 'Filled / Solid' }), {
      ...env, GEMINI_API_KEY: 'gemini-test-key', LEONARDO_API_KEY: 'leonardo-test-key',
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { success: true, provider: 'leonardo', base64: 'aW1hZ2U=', mimeType: 'image/png' });
    assert.equal(calls.length, 4);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('AI uses Leonardo without a Gemini key and reports provider failures', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url === 'https://cloud.leonardo.ai/api/rest/v1/generations' && init?.method === 'POST') {
      assert.equal(new Headers(init.headers).get('authorization'), 'Bearer leonardo-test-key');
      return Response.json({ sdGenerationJob: { generationId: 'generation-123' } });
    }
    if (url.endsWith('/generations/generation-123')) {
      return Response.json({ generations_by_pk: { status: 'FAILED' } });
    }
    throw new Error(`Unexpected request: ${url}`);
  };
  try {
    const response = await worker.fetch(request('/api/generate-ai-icon', { prompt: 'home' }), {
      ...env, LEONARDO_API_KEY: 'leonardo-test-key',
    });
    assert.equal(response.status, 502);
    assert.deepEqual(await response.json(), { error: 'AI generation failed. Check the provider configuration and quota.' });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('options endpoint reads the database and reports failures', async () => {
  const response = await worker.fetch(request('/api/export-options'), env);
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).options, [{ art_style: 'Animated', resolution: 0, background: 'original', format: 'svg' }]);
  const failedDb = { prepare() { return { ...db.prepare(), async all<T>(): Promise<{ results: T[] }> { throw new Error('D1 unavailable'); } }; } };
  const failed = await worker.fetch(request('/api/export-options'), { ...env, DB: failedDb });
  assert.equal(failed.status, 503);
});
