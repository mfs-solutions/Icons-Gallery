const STYLE_PROMPTS: Record<string, string> = {
  'Colourful Flat Product Illustrations': 'A vibrant colourful flat product illustration representing "%s", clean shapes, modern illustration style, professional product icon, centered on white background',
  'Filled / Solid': 'A solid glyph filled icon representing "%s", solid black vector glyph, minimalist design, centered',
  'Colourful Flat': 'A colourful flat vector icon representing "%s", bold colour palette, clean geometry, centered',
  '3D Illustrations': 'A high-end 3D rendered illustration of "%s", glossy material, studio lighting, smooth clay style, centered',
  'Animated': 'A dynamic vector icon illustration representing "%s", kinetic feel, clean modern styling, centered',
  'Brand Logos': 'An official brand logo vector representation of "%s", minimalist, clean proportions, centered',
};

export function aiPrompt(prompt: string, style: string): string {
  const template = STYLE_PROMPTS[style] || STYLE_PROMPTS['Colourful Flat Product Illustrations'];
  return template.replace('%s', () => prompt);
}
