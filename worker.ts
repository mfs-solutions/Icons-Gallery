import { GoogleGenAI } from '@google/genai/web';
import { aiPrompt } from './aiPrompt.ts';
import { handleAuth } from './auth.ts';
import { handleRazorpayWebhook } from './razorpayWebhook.ts';
import { retryPendingDeletions } from './accountDeletion.ts';
import { isLibraryStyle, searchLibrary } from './librarySearch.ts';
import type { IconifyJSON } from '@iconify/types';
export { AiGenerationGate } from './aiGenerationGate.ts';
export { AuthRateGate } from './authRateGate.ts';

interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  ICONS: { get(key: string): Promise<{ json<T>(): Promise<T> } | null> };
  DB: { prepare(query: string): {
    all<T>(): Promise<{ results: T[] }>;
    bind(value: string): { first<T>(): Promise<T | null> };
  } };
  GEMINI_API_KEY?: string;
  GEMINI_IMAGE_MODEL?: string;
  LEONARDO_API_KEY?: string;
  SUPABASE_URL?: string;
  SUPABASE_PUBLISHABLE_KEY?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  AUTH_SESSION_KEY?: string;
  RAZORPAY_KEY_ID?: string;
  RAZORPAY_KEY_SECRET?: string;
  RAZORPAY_GOLD_PLAN_ID?: string;
  RAZORPAY_PLATINUM_PLAN_ID?: string;
  RAZORPAY_CHECKOUT_ENABLED?: string;
  RAZORPAY_WEBHOOK_SECRET?: string;
  AUTH_RATE_GATE?: { idFromName(name: string): unknown; get(id: unknown): { fetch(request: Request): Promise<Response> } };
  AI_GENERATION_GATE?: { idFromName(name: string): unknown; get(id: unknown): { fetch(request: Request): Promise<Response> } };
}

async function generateWithLeonardo(prompt: string, apiKey: string) {
  const endpoint = 'https://cloud.leonardo.ai/api/rest/v1/generations';
  const headers = { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' };
  const signal = AbortSignal.timeout(120000);
  const creation = await fetch(endpoint, {
    method: 'POST', headers, signal,
    body: JSON.stringify({ prompt, width: 1024, height: 1024, num_images: 1 }),
  });
  if (!creation.ok) throw new Error('Leonardo generation request failed');
  const created = await creation.json() as { sdGenerationJob?: { generationId?: string } };
  const generationId = created.sdGenerationJob?.generationId;
  if (!generationId) throw new Error('Leonardo did not return a generation ID');

  for (let attempt = 0; attempt < 30; attempt++) {
    const response = await fetch(`${endpoint}/${encodeURIComponent(generationId)}`, { headers, signal });
    if (!response.ok) throw new Error('Leonardo generation status request failed');
    const result = await response.json() as { generations_by_pk?: { status?: string; generated_images?: { url?: string }[] } };
    if (result.generations_by_pk?.status === 'FAILED') throw new Error('Leonardo generation failed');
    if (result.generations_by_pk?.status === 'COMPLETE') {
      const url = result.generations_by_pk.generated_images?.[0]?.url;
      if (!url || new URL(url).protocol !== 'https:') throw new Error('Leonardo returned an invalid image URL');
      const image = await fetch(url, { signal });
      if (!image.ok) throw new Error('Leonardo image download failed');
      const bytes = new Uint8Array(await image.arrayBuffer());
      let binary = '';
      for (let offset = 0; offset < bytes.length; offset += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
      }
      return { success: true, provider: 'leonardo', base64: btoa(binary), mimeType: image.headers.get('Content-Type')?.split(';')[0] || 'image/png' };
    }
    if (signal.aborted) throw new Error('Leonardo generation timed out');
    await new Promise(resolve => setTimeout(resolve, 2000));
  }
  throw new Error('Leonardo generation timed out');
}

export default {
  async scheduled(_event: unknown, env: Env, context: { waitUntil(promise: Promise<unknown>): void }) {
    context.waitUntil(retryPendingDeletions(env));
  },
  async fetch(request: Request, env: Env): Promise<Response> {
    const pathname = new URL(request.url).pathname;
    const accountPath = /^\/GENERATEICON\/(\d{12})\/?$/.exec(pathname);
    if (accountPath) {
      const sessionUrl = new URL('/api/auth/session', request.url);
      const session = await handleAuth(new Request(sessionUrl, { headers: request.headers }), env);
      if (!session.ok) return Response.redirect(new URL('/login', request.url), 302);
      const { accountId } = await session.json() as { accountId: string };
      if (accountId !== accountPath[1]) return Response.redirect(new URL('/generateicons', request.url), 302);
      const asset = await env.ASSETS.fetch(request);
      const response = new Response(asset.body, asset);
      response.headers.set('Cache-Control', 'no-store');
      const cookie = session.headers.get('Set-Cookie');
      if (cookie) response.headers.append('Set-Cookie', cookie);
      return response;
    }
    if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    if (pathname === '/api/razorpay/webhook') return handleRazorpayWebhook(request, env);
    if (pathname.startsWith('/api/auth/')) return handleAuth(request, env);
    if (pathname === '/api/countries') {
      if (request.method !== 'GET') return Response.json({ error: 'Method not allowed.' }, { status: 405, headers: { Allow: 'GET' } });
      try {
        const { results } = await env.DB.prepare('SELECT country_name, iso_code_2, mobile_code FROM countries ORDER BY country_name COLLATE NOCASE').all<{ country_name: string; iso_code_2: string; mobile_code: string | null }>();
        if (!results.length) throw new Error('Countries are not configured');
        return Response.json({ countries: results }, { headers: { 'Cache-Control': 'no-store' } });
      } catch {
        return Response.json({ error: 'Unable to load countries. Please try again.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
      }
    }
    if (pathname === '/api/export-options') {
      if (request.method !== 'GET') return Response.json({ error: 'Method not allowed.' }, { status: 405, headers: { Allow: 'GET' } });
      try {
        const { results } = await env.DB.prepare('SELECT art_style, resolution, background, format FROM export_options ORDER BY rowid').all();
        if (!results.length) throw new Error('No export options configured');
        return Response.json({ options: results });
      } catch (error) {
        console.error('Export options error:', error);
        return Response.json({ error: 'Unable to load export options.' }, { status: 503 });
      }
    }
    if (pathname !== '/api/search-libraries' && pathname !== '/api/generate-ai-icon') {
      return Response.json({ error: 'API endpoint not found.' }, { status: 404 });
    }
    if (request.method !== 'POST') {
      return Response.json({ error: 'Method not allowed.' }, { status: 405, headers: { Allow: 'POST' } });
    }

    if (pathname === '/api/generate-ai-icon' && !request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
      return Response.json({ error: 'Content-Type must be application/json.' }, { status: 415 });
    }
    let body: unknown;
    try {
      if (pathname === '/api/generate-ai-icon') {
        const reader = request.body?.getReader();
        let length = 0;
        let text = '';
        const decoder = new TextDecoder();
        if (reader) {
          while (true) {
            const chunk = await reader.read();
            if (chunk.done) break;
            length += chunk.value.byteLength;
            if (length > 4096) {
              await reader.cancel();
              return Response.json({ error: 'Request body is too large.' }, { status: 413 });
            }
            text += decoder.decode(chunk.value, { stream: true });
          }
        }
        body = JSON.parse(text + decoder.decode());
      } else {
        body = await request.json();
      }
    } catch {
      return Response.json({ error: 'Invalid JSON body.' }, { status: 400 });
    }
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      return Response.json({ error: 'A JSON object is required.' }, { status: 400 });
    }
    const input = body as Record<string, unknown>;

    if (pathname === '/api/search-libraries') {
      const { query, artStyle = 'Colourful Flat Product Illustrations' } = input;
      if (typeof query !== 'string' || !query.trim() || query.length > 200) {
        return Response.json({ error: 'Query must be a non-empty string of at most 200 characters.' }, { status: 400 });
      }
      if (!isLibraryStyle(artStyle)) {
        return Response.json({ error: 'Unsupported art style.' }, { status: 400 });
      }
      try {
        const results = await searchLibrary(query, artStyle, {
          async getCollection(prefix) {
            const row = await env.DB.prepare('SELECT object_key FROM icon_collections WHERE prefix = ?').bind(prefix).first<{ object_key: string }>();
            if (!row?.object_key) throw new Error(`Catalog index missing for ${prefix}`);
            const object = await env.ICONS.get(row.object_key);
            if (!object) throw new Error(`Catalog object missing for ${prefix}: ${row.object_key}`);
            return object.json<IconifyJSON>();
          },
        });
        return Response.json({ success: true, found: results.length > 0, results });
      } catch (error) {
        console.error('Library search error:', error);
        return Response.json({ error: 'Icon library search failed. Please try again.' }, { status: 502 });
      }
    }

    const { prompt, style = 'Colourful Flat Product Illustrations' } = input;
    if (Object.keys(input).some(key => key !== 'prompt' && key !== 'style') ||
        typeof prompt !== 'string' || !prompt.trim() || prompt.length > 200 || /[,\r\n]/.test(prompt) || !isLibraryStyle(style)) {
      return Response.json({ error: 'Provide exactly one icon name and a valid art style.' }, { status: 400 });
    }
    if (!env.GEMINI_API_KEY && !env.LEONARDO_API_KEY) {
      return Response.json({ error: 'AI generation is not configured. Set a provider Worker secret.' }, { status: 503 });
    }

    const client = request.headers.get('CF-Connecting-IP');
    if (!client || !env.AI_GENERATION_GATE) {
      return Response.json({ error: 'AI generation security is not configured.' }, { status: 503 });
    }
    const gate = env.AI_GENERATION_GATE.get(env.AI_GENERATION_GATE.idFromName('global'));
    let token: string;
    try {
      const admission = await gate.fetch(new Request('https://gate.internal/', {
        method: 'POST', body: JSON.stringify({ action: 'acquire', client }),
      }));
      if (admission.status === 429) return Response.json({ error: 'Generation is busy or rate limit exceeded.' }, { status: 429, headers: { 'Retry-After': admission.headers.get('Retry-After') || '60' } });
      if (!admission.ok) throw new Error('Gate unavailable');
      const result = await admission.json() as { token?: string };
      if (!result.token) throw new Error('Gate returned no lease');
      token = result.token;
    } catch {
      return Response.json({ error: 'AI generation security is unavailable.' }, { status: 503 });
    }

    try {
      const finalPrompt = aiPrompt(prompt, style);
      if (env.GEMINI_API_KEY) {
        try {
        const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
        const response = await ai.models.generateContent({
          model: env.GEMINI_IMAGE_MODEL || 'gemini-3.1-flash-lite-image',
          contents: { parts: [{ text: finalPrompt }] },
          config: { abortSignal: AbortSignal.timeout(30000) },
        });
        const image = response.candidates?.[0]?.content?.parts?.find(part => part.inlineData?.data)?.inlineData;
        if (!image?.data) throw new Error('Gemini returned no image');
        return Response.json({ success: true, provider: 'gemini', base64: image.data, mimeType: image.mimeType || 'image/png' });
        } catch {
          console.error('Gemini AI generation failed.');
        }
      }
      if (env.LEONARDO_API_KEY) {
        try {
          return Response.json(await generateWithLeonardo(finalPrompt, env.LEONARDO_API_KEY));
        } catch {
          console.error('Leonardo AI generation failed.');
        }
      }
      return Response.json({ error: 'AI generation failed. Check the provider configuration and quota.' }, { status: 502 });
    } finally {
      try {
        await gate.fetch(new Request('https://gate.internal/', { method: 'POST', body: JSON.stringify({ action: 'release', token }) }));
      } catch {
        console.error('AI generation lease release failed.');
      }
    }
  },
};
