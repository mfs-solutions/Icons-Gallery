export type ExportFormat = 'svg' | 'png' | 'webp' | 'jpeg';
export type ExportBackground = 'transparent' | 'white' | 'black';
export interface ExportOption {
  art_style: string;
  resolution: number;
  background: ExportBackground | 'original';
  format: ExportFormat;
}

export function parseExportOptions(data: unknown): ExportOption[] {
  if (!Array.isArray(data) || data.length === 0) throw new Error('No export options are configured.');
  return data.map(item => {
    if (!item || typeof item !== 'object' || typeof item.art_style !== 'string' || !item.art_style.trim() ||
      !['svg', 'png', 'webp', 'jpeg'].includes(item.format) ||
      !['original', 'transparent', 'white', 'black'].includes(item.background) ||
      !Number.isInteger(item.resolution) ||
      (item.format === 'svg'
        ? item.resolution !== 0 || item.background !== 'original'
        : item.resolution <= 0 || item.background === 'original' || (item.format === 'jpeg' && item.background === 'transparent'))) {
      throw new Error('The server returned invalid export options.');
    }
    return item as ExportOption;
  });
}

export function pickOption(options: ExportOption[], style: string, format: ExportFormat, dimension: number, background: ExportBackground): ExportOption | undefined {
  const candidates = options.filter(option => option.art_style === style);
  return candidates.find(o => o.format === format && o.resolution === dimension && o.background === background)
    ?? candidates.find(o => o.format === format && o.resolution === dimension)
    ?? candidates.find(o => o.format === format && o.background === background)
    ?? candidates.find(o => o.format === format)
    ?? candidates.find(o => o.format === 'png' && o.resolution === dimension && o.background === background)
    ?? candidates[0];
}
