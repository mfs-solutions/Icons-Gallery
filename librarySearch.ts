const STYLE_COLLECTIONS = {
  'Colourful Flat Product Illustrations': ['streamline-plump-color', 'streamline-kameleon-color'],
  'Filled / Solid': ['mdi', 'fa6-solid'],
  'Colourful Flat': ['flat-color-icons', 'streamline-color'],
  '3D Illustrations': ['withicons-soft3d'],
  'Animated': ['line-md'],
  'Brand Logos': ['simple-icons', 'logos'],
} as const;

export type LibraryStyle = keyof typeof STYLE_COLLECTIONS;

export function isLibraryStyle(value: unknown): value is LibraryStyle {
  return typeof value === 'string' && Object.hasOwn(STYLE_COLLECTIONS, value);
}

interface SearchResponse {
  icons: string[];
}

export interface LibraryResult {
  id: string;
  iconName: string;
  provider: 'iconify';
  svg: string;
  style: LibraryStyle;
}

export async function searchLibrary(query: string, style: LibraryStyle, fetcher: typeof fetch = fetch): Promise<LibraryResult[]> {
  const term = query.trim().toLowerCase();
  const normalizedTerm = term.replace(/[\s_-]+/g, '-');
  const allowedPrefixes: readonly string[] = STYLE_COLLECTIONS[style];
  const identifiers = new Set<string>();

  const url = new URL('https://api.iconify.design/search');
  url.searchParams.set('query', term);
  url.searchParams.set('prefixes', allowedPrefixes.join(','));
  url.searchParams.set('limit', '999');
  const response = await fetcher(url, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`Iconify search failed (${response.status}).`);
  const data: SearchResponse = await response.json();
  if (!Array.isArray(data.icons)) throw new Error('Iconify returned an invalid search response.');
  for (const identifier of data.icons) {
    if (typeof identifier !== 'string') continue;
    const match = /^([a-z0-9-]+):([a-z0-9-]+)$/.exec(identifier);
    if (!match || !allowedPrefixes.includes(match[1])) continue;
    if (match[2] !== normalizedTerm) continue;
    if (style === 'Filled / Solid' && /(?:^|-)outline(?:-|$)/.test(match[2])) continue;
    identifiers.add(identifier);
  }

  const icons = Array.from(identifiers).slice(0, 35);
  const results = await Promise.all(icons.map(async identifier => {
    const [prefix, name] = identifier.split(':');
    const response = await fetcher(`https://api.iconify.design/${prefix}/${name}.svg`, {
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error(`Iconify could not load ${identifier} (${response.status}).`);
    const svg = await response.text();
    if (!/<svg(?:\s|>)/i.test(svg)) throw new Error(`Iconify returned invalid SVG for ${identifier}.`);
    if (style === 'Animated' && !/<(?:animate|animateTransform|animateMotion|set)(?:\s|>)/i.test(svg)) return null;
    return { id: `iconify-${identifier}`, iconName: identifier, provider: 'iconify' as const, svg, style };
  }));
  return results.filter((result): result is LibraryResult => result !== null);
}
