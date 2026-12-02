import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import worker from './worker.ts';

const assets = {
  async fetch() { return new Response('asset'); },
};

function request(path: string, body?: unknown) {
  return new Request(`https://example.test${path}`, body === undefined ? undefined : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

test('serves assets and rejects unknown or invalid API requests', async () => {
  assert.equal(await (await worker.fetch(request('/'), { ASSETS: assets })).text(), 'asset');
  assert.equal((await worker.fetch(request('/api/missing'), { ASSETS: assets })).status, 404);
  assert.equal((await worker.fetch(request('/api/search-libraries'), { ASSETS: assets })).status, 405);
  assert.equal((await worker.fetch(request('/api/search-libraries', { query: 'home', artStyle: 'invalid' }), { ASSETS: assets })).status, 400);
  assert.equal((await worker.fetch(request('/api/search-libraries', {}), { ASSETS: assets })).status, 400);
  const invalid = new Request('https://example.test/api/search-libraries', { method: 'POST', body: '{' });
  assert.equal((await worker.fetch(invalid, { ASSETS: assets })).status, 400);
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
    const response = await worker.fetch(request('/api/search-libraries', { query: 'home', artStyle: '3D Illustrations' }), { ASSETS: assets });
    const result = await response.json();
    assert.equal(response.status, 200);
    assert.deepEqual(result.results.map((icon: { iconName: string }) => icon.iconName), ['withicons-soft3d:home']);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('AI requires a server-side secret and returns image data from Gemini', async () => {
  const missing = await worker.fetch(request('/api/generate-ai-icon', { prompt: 'home' }), { ASSETS: assets });
  assert.equal(missing.status, 503);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({
    candidates: [{ content: { parts: [{ inlineData: { data: 'aW1hZ2U=', mimeType: 'image/png' } }] } }],
  });
  try {
    const response = await worker.fetch(request('/api/generate-ai-icon', { prompt: 'home', style: 'Filled / Solid' }), {
      ASSETS: assets,
      GEMINI_API_KEY: 'test-key',
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { success: true, provider: 'gemini', base64: 'aW1hZ2U=', mimeType: 'image/png' });
  } finally {
    globalThis.fetch = originalFetch;
  }
});
