import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import worker from './worker.ts';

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
const env = { ASSETS: assets, ICONS: icons, DB: db };

function request(path: string, body?: unknown) {
  return new Request(`https://example.test${path}`, body === undefined ? undefined : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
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

test('options endpoint reads the database and reports failures', async () => {
  const response = await worker.fetch(request('/api/export-options'), env);
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).options, [{ art_style: 'Animated', resolution: 0, background: 'original', format: 'svg' }]);
  const failedDb = { prepare() { return { ...db.prepare(), async all<T>(): Promise<{ results: T[] }> { throw new Error('D1 unavailable'); } }; } };
  const failed = await worker.fetch(request('/api/export-options'), { ...env, DB: failedDb });
  assert.equal(failed.status, 503);
});
