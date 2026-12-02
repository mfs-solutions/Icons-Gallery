import { getIconData, iconToHTML, iconToSVG } from '@iconify/utils';
import type { IconifyJSON } from '@iconify/types';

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

export interface LibraryResult {
  id: string;
  iconName: string;
  provider: 'iconify';
  svg: string;
  style: LibraryStyle;
}

export interface LibraryCatalog {
  getCollection(prefix: string): Promise<IconifyJSON>;
}

export async function searchLibrary(query: string, style: LibraryStyle, catalog: LibraryCatalog): Promise<LibraryResult[]> {
  const name = query.trim().toLowerCase().replace(/[\s_-]+/g, '-');
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) return [];
  if (style === 'Filled / Solid' && /(?:^|-)outline(?:-|$)/.test(name)) return [];

  const results: LibraryResult[] = [];
  for (const prefix of STYLE_COLLECTIONS[style]) {
    const collection = await catalog.getCollection(prefix);
    if (collection.prefix !== prefix || !collection.icons || typeof collection.icons !== 'object') {
      throw new Error(`Invalid catalog collection: ${prefix}`);
    }
    const entry = Object.hasOwn(collection.icons, name) ? collection.icons[name]
      : collection.aliases && Object.hasOwn(collection.aliases, name) ? collection.aliases[name]
      : undefined;
    if (!entry || entry.hidden) continue;
    const icon = getIconData(collection, name);
    if (!icon || typeof icon.body !== 'string') throw new Error(`Invalid catalog icon: ${prefix}:${name}`);
    const rendered = iconToSVG(icon, { width: 'auto', height: 'auto' });
    const svg = iconToHTML(rendered.body, rendered.attributes);
    if (style === 'Animated' && !/<(?:animate|animateTransform|animateMotion|set)(?:\s|>)/i.test(svg)) continue;
    const identifier = `${prefix}:${name}`;
    results.push({ id: `iconify-${identifier}`, iconName: identifier, provider: 'iconify', svg, style });
  }
  return results;
}
