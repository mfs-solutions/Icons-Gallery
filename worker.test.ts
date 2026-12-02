import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import worker from './worker.ts';

const assets = {
  async fetch() { return new Response('asset'); },
};
const icons = { async put() { return null; } };
const context = { waitUntil(promise: Promise<unknown>) { void promise; } };
const db = { prepare() { return { async all<T>() { return { results: [{ art_style: 'Animated', resolution: 0, background: 'original', format: 'svg' }] as T[] }; } }; } };
const env = { ASSETS: assets, ICONS: icons, DB: db };

function request(path: string, body?: unknown) {
  return new Request(`https://example.test${path}`, body === undefined ? undefined : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

test('serves assets and rejects unknown or invalid API requests', async () => {
  assert.equal(await (await worker.fetch(request('/'), env, context)).text(), 'asset');
  assert.equal((await worker.fetch(request('/api/missing'), env, context)).status, 404);
  assert.equal((await worker.fetch(request('/api/search-libraries'), env, context)).status, 405);
  assert.equal((await worker.fetch(request('/api/search-libraries', { query: 'home', artStyle: 'invalid' }), env, context)).status, 400);
  assert.equal((await worker.fetch(request('/api/search-libraries', {}), env, context)).status, 400);
  const invalid = new Request('https://example.test/api/search-libraries', { method: 'POST', body: '{' });
  assert.equal((await worker.fetch(invalid, env, context)).status, 400);
});

test('search returns exact matches from the selected collection', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async input => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    if (url.pathname === '/search') {
      return Response.json({ icons: ['withicons-soft3d:home', 'withicons-soft3d:home-office'] });
    }
    return new Response('<svg><path/></svg>');
  };
  try {
    const response = await worker.fetch(request('/api/search-libraries', { query: 'home', artStyle: '3D Illustrations' }), env, context);
    const result = await response.json();
    assert.equal(response.status, 200);
    assert.deepEqual(result.results.map((icon: { iconName: string }) => icon.iconName), ['withicons-soft3d:home']);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('AI requires a server-side secret and returns image data from Gemini', async () => {
  const missing = await worker.fetch(request('/api/generate-ai-icon', { prompt: 'home' }), env, context);
  assert.equal(missing.status, 503);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({
    candidates: [{ content: { parts: [{ inlineData: { data: 'aW1hZ2U=', mimeType: 'image/png' } }] } }],
  });
  try {
    const response = await worker.fetch(request('/api/generate-ai-icon', { prompt: 'home', style: 'Filled / Solid' }), {
      ASSETS: assets,
      ICONS: icons,
      DB: db,
      GEMINI_API_KEY: 'test-key',
    }, context);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { success: true, provider: 'gemini', base64: 'aW1hZ2U=', mimeType: 'image/png' });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('search returns without waiting for storage and schedules every result', async () => {
  const originalFetch = globalThis.fetch;
  const pending: Promise<unknown>[] = [];
  let release: (() => void) | undefined;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const keys: string[] = [];
  globalThis.fetch = async input => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    if (url.pathname === '/search') {
      return Response.json({ icons: ['simple-icons:github', 'logos:github'] });
    }
    return new Response('<svg><path/></svg>');
  };
  try {
    const response = await worker.fetch(request('/api/search-libraries', { query: 'github', artStyle: 'Brand Logos' }), {
      ASSETS: assets,
      DB: db,
      ICONS: { async put(key) { keys.push(key); await gate; return null; } },
    }, { waitUntil(promise) { pending.push(promise); } });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).results.length, 2);
    assert.deepEqual(keys.sort(), ['icons/logos:github.svg', 'icons/simple-icons:github.svg']);
    assert.equal(pending.length, 1);
    release?.();
    await Promise.all(pending);
  } finally {
    release?.();
    globalThis.fetch = originalFetch;
  }
});

test('options endpoint reads the database and reports failures', async () => {
  const response = await worker.fetch(request('/api/export-options'), env, context);
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).options, [{ art_style: 'Animated', resolution: 0, background: 'original', format: 'svg' }]);
  const failedDb = { prepare() { return { async all<T>(): Promise<{ results: T[] }> { throw new Error('D1 unavailable'); } }; } };
  const failed = await worker.fetch(request('/api/export-options'), { ...env, DB: failedDb }, context);
  assert.equal(failed.status, 503);
});
