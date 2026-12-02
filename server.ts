import express from 'express';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { isLibraryStyle, searchLibrary } from './librarySearch.ts';

dotenv.config();

const app = express();
app.use(express.json({ limit: '50mb' }));

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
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
    const results = await searchLibrary(query, artStyle);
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
app.post('/api/generate-ai-icon', async (req, res) => {
  try {
    const { prompt, style = 'Colourful Flat Product Illustrations' } = req.body;
    if (!prompt) {
      return res.status(400).json({ error: 'Prompt is required' });
    }

    const stylePromptMap: Record<string, string> = {
      'Colourful Flat Product Illustrations': 'A vibrant colourful flat product illustration representing "%s", clean shapes, modern illustration style, professional product icon, centered on white background',
      'Filled / Solid': 'A solid glyph filled icon representing "%s", solid black vector glyph, minimalist design, centered',
      'Colourful Flat': 'A colourful flat vector icon representing "%s", bold colour palette, clean geometry, centered',
      '3D Illustrations': 'A high-end 3D rendered illustration of "%s", glossy material, studio lighting, smooth clay style, centered',
      'Animated': 'A dynamic vector icon illustration representing "%s", kinetic feel, clean modern styling, centered',
      'Brand Logos': 'An official brand logo vector representation of "%s", minimalist, clean proportions, centered',
    };

    const template = stylePromptMap[style] || stylePromptMap['Colourful Flat Product Illustrations'];
    const finalPrompt = template.replace('%s', prompt);

    const response = await ai.models.generateContent({
      model: process.env.GEMINI_IMAGE_MODEL || 'gemini-3.1-flash-lite-image',
      contents: {
        parts: [
          {
            text: finalPrompt,
          },
        ],
      },
    });

    let imageBase64 = null;
    let mimeType = 'image/png';

    const parts = response.candidates?.[0]?.content?.parts;
    if (parts) {
      for (const part of parts) {
        if (part.inlineData?.data) {
          imageBase64 = part.inlineData.data;
          mimeType = part.inlineData.mimeType || 'image/png';
          break;
        }
      }
    }

    if (!imageBase64) {
      return res.status(500).json({ error: 'Failed to generate AI icon image from model.' });
    }

    res.json({ success: true, provider: 'gemini', base64: imageBase64, mimeType });
  } catch (error: any) {
    console.error('Explicit Gemini AI Generation Error:', error);
    let errMsg = error.message || 'Internal server error during AI generation';
    if (errMsg.includes('RESOURCE_EXHAUSTED') || errMsg.includes('quota')) {
      errMsg = 'API Quota Exceeded (Resource Exhausted). Please check your API key in Settings > Secrets or upgrade to a paid tier.';
    }
    res.status(500).json({ error: errMsg });
  }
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
