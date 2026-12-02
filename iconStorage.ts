import type { LibraryResult } from './librarySearch.ts';

export interface IconBucket {
  put(
    key: string,
    value: string,
    options: {
      onlyIf: Headers;
      httpMetadata: { contentType: string };
      customMetadata: Record<string, string>;
    },
  ): Promise<unknown>;
}

export async function saveLibraryIcons(bucket: IconBucket, icons: LibraryResult[]): Promise<void> {
  await Promise.all(icons.map(async icon => {
    const key = `icons/${icon.iconName}.svg`;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        await bucket.put(key, icon.svg, {
          onlyIf: new Headers({ 'If-None-Match': '*' }),
          httpMetadata: { contentType: 'image/svg+xml' },
          customMetadata: { libraryId: icon.iconName, style: icon.style },
        });
        return;
      } catch (error) {
        if (attempt === 3) {
          console.error(`Failed to store library icon ${icon.iconName} after ${attempt} attempts:`, error);
          return;
        }
        await new Promise(resolve => setTimeout(resolve, attempt * 250));
      }
    }
  }));
}
