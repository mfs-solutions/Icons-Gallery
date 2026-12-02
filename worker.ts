import { GoogleGenAI } from '@google/genai/web';
import { aiPrompt } from './aiPrompt.ts';
import { isLibraryStyle, searchLibrary } from './librarySearch.ts';
import type { IconifyJSON } from '@iconify/types';

interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  ICONS: { get(key: string): Promise<{ json<T>(): Promise<T> } | null> };
  DB: { prepare(query: string): {
    all<T>(): Promise<{ results: T[] }>;
    bind(value: string): { first<T>(): Promise<T | null> };
  } };
  GEMINI_API_KEY?: string;
  GEMINI_IMAGE_MODEL?: string;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const pathname = new URL(request.url).pathname;
    if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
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

    let body: unknown;
    try {
      body = await request.json();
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
    if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 200 || !isLibraryStyle(style)) {
      return Response.json({ error: 'A valid prompt and art style are required.' }, { status: 400 });
    }
    if (!env.GEMINI_API_KEY) {
      return Response.json({ error: 'AI generation is not configured. Set the GEMINI_API_KEY Worker secret.' }, { status: 503 });
    }

    try {
      const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
      const response = await ai.models.generateContent({
        model: env.GEMINI_IMAGE_MODEL || 'gemini-3.1-flash-lite-image',
        contents: { parts: [{ text: aiPrompt(prompt, style) }] },
      });
      const image = response.candidates?.[0]?.content?.parts?.find(part => part.inlineData?.data)?.inlineData;
      if (!image?.data) {
        return Response.json({ error: 'Failed to generate AI icon image from model.' }, { status: 502 });
      }
      return Response.json({ success: true, provider: 'gemini', base64: image.data, mimeType: image.mimeType || 'image/png' });
    } catch (error) {
      console.error('Gemini AI generation error:', error);
      return Response.json({ error: 'AI generation failed. Check the model, API key and quota.' }, { status: 502 });
    }
  },
};
