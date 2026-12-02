export type ExportFormat = 'svg' | 'png' | 'webp' | 'jpeg';
export type ExportBackground = 'transparent' | 'white' | 'black';

export const FORMATS: { value: ExportFormat; label: string }[] = [
  { value: 'svg', label: 'SVG' },
  { value: 'png', label: 'PNG' },
  { value: 'webp', label: 'WEBP' },
  { value: 'jpeg', label: 'JPEG' },
];

export const BACKGROUNDS: { value: ExportBackground; label: string }[] = [
  { value: 'transparent', label: 'Transparent' },
  { value: 'white', label: 'Solid White' },
  { value: 'black', label: 'Solid Black' },
];

export function availableFormats(style: string, hasRasterResults: boolean) {
  return FORMATS.filter(({ value }) =>
    (style !== 'Animated' || value === 'svg') &&
    (!hasRasterResults || value !== 'svg')
  );
}

export function availableBackgrounds(format: ExportFormat) {
  return BACKGROUNDS.filter(({ value }) =>
    format !== 'svg' && (format !== 'jpeg' || value !== 'transparent')
  );
}

export function backgroundForFormat(format: ExportFormat, background: ExportBackground): ExportBackground {
  return format === 'jpeg' && background === 'transparent' ? 'white' : background;
}

export function formatForStyle(style: string, format: ExportFormat): ExportFormat {
  return style === 'Animated' ? 'svg' : format;
}
