import express from 'express';
import { createServer as createViteServer } from 'vite';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { isLibraryStyle, searchLibrary } from './librarySearch.ts';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import type { IconifyJSON } from '@iconify/types';

dotenv.config();

const app = express();
app.use(express.json({ limit: '50mb' }));
app.use('/api/auth', (_req, res) => {
  res.status(503).json({ error: 'Account service is available through the Cloudflare Worker only.' });
});
app.get(/^\/GENERATEICON\/\d{12}\/?$/, (_req, res) => {
  res.redirect(302, '/login');
});

const optionsDb = new DatabaseSync(':memory:');
optionsDb.exec(readFileSync(new URL('./migrations/0001_options.sql', import.meta.url), 'utf8'));
app.get('/api/export-options', (_req, res) => {
  try {
    res.json({ options: optionsDb.prepare('SELECT art_style, resolution, background, format FROM export_options ORDER BY rowid').all() });
  } catch (error) {
    console.error('Export options error:', error);
    res.status(503).json({ error: 'Unable to load export options.' });
  }
});

app.post('/api/search-libraries', async (req, res) => {
  try {
    const { query, artStyle = 'Colourful Flat Product Illustrations' } = req.body;
    if (typeof query !== 'string' || !query.trim() || query.length > 200) {
      return res.status(400).json({ error: 'Query must be a non-empty string of at most 200 characters.' });
    }
    if (!isLibraryStyle(artStyle)) {
      return res.status(400).json({ error: 'Unsupported art style.' });
    }
    const results = await searchLibrary(query, artStyle, {
      async getCollection(prefix) {
        const catalogDir = process.env.ICONIFY_CATALOG_DIR;
        if (!catalogDir) throw new Error('Set ICONIFY_CATALOG_DIR to the extracted @iconify/json package directory.');
        return JSON.parse(await readFile(path.join(catalogDir, 'json', `${prefix}.json`), 'utf8')) as IconifyJSON;
      },
    });
    res.json({
      success: true,
      found: results.length > 0,
      results
    });
  } catch (error) {
    console.error('Library search error:', error);
    res.status(502).json({ error: 'Icon library search failed. Please try again.' });
  }
});

// Explicit Google AI Generation Endpoint (ONLY triggered by "Generate Using AI")
app.post('/api/generate-ai-icon', (_req, res) => {
  res.status(503).json({ error: 'AI generation is available through the Cloudflare Worker only.' });
});

async function startServer() {
  const isProduction = process.env.NODE_ENV === 'production';
  const port = process.env.PORT || 3000;

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = fileURLToPath(new URL('./dist', import.meta.url));
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, () => {
    console.log(`Server running on http://localhost:${port}`);
  });
}

startServer();
