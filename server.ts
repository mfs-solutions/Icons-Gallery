import express from 'express';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';
import path from 'path';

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

// Synonym expansion map for robust keyword search
const SYNONYM_MAP: Record<string, string[]> = {
  smartphone: ['smartphone', 'phone', 'cellphone', 'mobile-phone', 'device'],
  smartphones: ['smartphone', 'phone', 'cellphone', 'mobile-phone', 'device'],
  mobile: ['mobile', 'cellphone', 'smartphone', 'phone', 'cell'],
  laptop: ['laptop', 'computer', 'notebook', 'pc', 'portable-computer'],
  laptops: ['laptop', 'computer', 'notebook', 'pc', 'portable-computer'],
  home: ['home', 'house', 'building', 'residential', 'homepage'],
  setting: ['setting', 'settings', 'gear', 'cog', 'preferences', 'configure', 'tools'],
  settings: ['setting', 'settings', 'gear', 'cog', 'preferences', 'configure', 'tools'],
};

// Robust Iconify search with synonym expansion
async function searchIconifyRobust(query: string, limit = 30) {
  try {
    const cleanQ = query.toLowerCase().trim();
    const searchTerms = SYNONYM_MAP[cleanQ] || [cleanQ];
    
    const allIdentifiers = new Set<string>();

    for (const term of searchTerms) {
      const searchUrl = `https://api.iconify.design/search?query=${encodeURIComponent(term)}&limit=${limit}`;
      const response = await fetch(searchUrl);
      if (response.ok) {
        const data = await response.json();
        const icons = data.icons || [];
        icons.forEach((ic: string) => allIdentifiers.add(ic));
      }
    }

    const identifiersArr = Array.from(allIdentifiers).slice(0, 35);
    const results = [];

    for (const fullIconName of identifiersArr) {
      const [prefix, name] = fullIconName.includes(':') ? fullIconName.split(':') : ['mdi', fullIconName];
      const svgUrl = `https://api.iconify.design/${prefix}/${name}.svg`;
      try {
        const svgRes = await fetch(svgUrl);
        if (svgRes.ok) {
          const svgText = await svgRes.text();
          results.push({
            id: `iconify-${fullIconName}-${Date.now()}`,
            iconName: fullIconName,
            provider: 'iconify',
            svg: svgText,
            style: 'vector'
          });
        }
      } catch (e) {
        // skip failed fetch
      }
    }

    return results;
  } catch (e) {
    console.error('Iconify robust search error:', e);
    return [];
  }
}

// Simple Icons search for brand logos
async function searchSimpleIcons(query: string) {
  try {
    const listRes = await fetch('https://raw.githubusercontent.com/simple-icons/simple-icons/develop/_data/simple-icons.json');
    if (!listRes.ok) return [];
    const data = await listRes.json();
    const q = query.toLowerCase().trim();
    const matches = (data.icons || []).filter((item: any) => 
      item.title.toLowerCase().includes(q) || item.slug.toLowerCase().includes(q)
    ).slice(0, 15);

    const results = [];
    for (const m of matches) {
      const slug = m.slug;
      const svgUrl = `https://cdn.jsdelivr.net/npm/simple-icons@v11/icons/${slug}.svg`;
      try {
        const svgRes = await fetch(svgUrl);
        if (svgRes.ok) {
          const svgText = await svgRes.text();
          results.push({
            id: `simple-icons-${slug}-${Date.now()}`,
            iconName: m.title,
            provider: 'simpleIcons',
            svg: svgText,
            style: 'brand'
          });
        }
      } catch (e) {}
    }
    return results;
  } catch (e) {
    return [];
  }
}

// Multi-Library Search Endpoint with Interleaved / Mixed Results
app.post('/api/search-libraries', async (req, res) => {
  try {
    const { query, artStyle = 'Colourful Flat Product Illustrations' } = req.body;
    if (!query) {
      return res.status(400).json({ error: 'Query is required' });
    }

    const [iconifyResults, brandResults] = await Promise.all([
      searchIconifyRobust(query, 30),
      searchSimpleIcons(query)
    ]);

    // Interleave / mix results round-robin (e.g. Iconify, SimpleIcons, Iconify, SimpleIcons...)
    const mixedResults: any[] = [];
    const maxLength = Math.max(iconifyResults.length, brandResults.length);
    for (let i = 0; i < maxLength; i++) {
      if (i < iconifyResults.length) mixedResults.push(iconifyResults[i]);
      if (i < brandResults.length) mixedResults.push(brandResults[i]);
    }

    // Deduplicate by iconName while preserving mixed order
    const seen = new Set();
    const uniqueMixedResults = mixedResults.filter(item => {
      if (seen.has(item.iconName)) return false;
      seen.add(item.iconName);
      return true;
    });

    res.json({
      success: true,
      found: uniqueMixedResults.length > 0,
      results: uniqueMixedResults
    });
  } catch (error: any) {
    console.error('Library search error:', error);
    res.status(500).json({ error: error.message || 'Internal server error during library search' });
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
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  }

  app.listen(port, () => {
    console.log(`Server running on http://localhost:${port}`);
  });
}

startServer();
