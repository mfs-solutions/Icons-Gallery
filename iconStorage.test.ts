import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { saveLibraryIcons, type IconBucket } from './iconStorage.ts';
import type { LibraryResult } from './librarySearch.ts';

const icon: LibraryResult = {
  id: 'iconify-mdi:home',
  iconName: 'mdi:home',
  provider: 'iconify',
  svg: '<svg><path/></svg>',
  style: 'Filled / Solid',
};

test('repeated and concurrent searches store one object per library ID', async () => {
  const objects = new Map<string, string>();
  const bucket: IconBucket = {
    async put(key, value, options) {
      assert.equal(options.onlyIf.get('If-None-Match'), '*');
      assert.equal(options.httpMetadata.contentType, 'image/svg+xml');
      assert.equal(options.customMetadata.libraryId, icon.iconName);
      if (objects.has(key)) return null;
      objects.set(key, value);
      return { key };
    },
  };
  await Promise.all([saveLibraryIcons(bucket, [icon]), saveLibraryIcons(bucket, [icon])]);
  await saveLibraryIcons(bucket, [icon]);
  assert.deepEqual([...objects.entries()], [['icons/mdi:home.svg', icon.svg]]);
});

test('different library IDs store separate icons', async () => {
  const keys: string[] = [];
  const bucket: IconBucket = { async put(key) { keys.push(key); return {}; } };
  await saveLibraryIcons(bucket, [icon, { ...icon, iconName: 'fa6-solid:home' }]);
  assert.deepEqual(keys.sort(), ['icons/fa6-solid:home.svg', 'icons/mdi:home.svg']);
});

test('transient storage failures are retried', async () => {
  let attempts = 0;
  const bucket: IconBucket = {
    async put() {
      attempts++;
      if (attempts === 1) throw new Error('Temporary error');
      return {};
    },
  };
  await saveLibraryIcons(bucket, [icon]);
  assert.equal(attempts, 2);
});
