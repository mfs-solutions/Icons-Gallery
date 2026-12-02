import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import type { IconifyJSON } from '@iconify/types';
import { isLibraryStyle, searchLibrary, type LibraryStyle } from './librarySearch.ts';

test('each style searches only its curated collections', async () => {
  const cases: [LibraryStyle, string[]][] = [
    ['Colourful Flat Product Illustrations', ['streamline-plump-color', 'streamline-kameleon-color']],
    ['Filled / Solid', ['mdi', 'fa6-solid']],
    ['Colourful Flat', ['flat-color-icons', 'streamline-color']],
    ['3D Illustrations', ['withicons-soft3d']],
    ['Animated', ['line-md']],
    ['Brand Logos', ['simple-icons', 'logos']],
  ];
  for (const [style, expected] of cases) {
    const requested: string[] = [];
    const results = await searchLibrary('home', style, {
      async getCollection(prefix) {
        requested.push(prefix);
        return { prefix, icons: { home: { body: '<path/><animate attributeName="opacity"/>' } } };
      },
    });
    assert.deepEqual(requested, expected);
    assert.deepEqual(results.map(result => result.iconName), expected.map(prefix => `${prefix}:home`));
    assert.ok(results.every(result => result.style === style));
  }
});

test('search resolves exact names and aliases including transformations and dimensions', async () => {
  const collection: IconifyJSON = {
    prefix: 'withicons-soft3d', width: 24, height: 32,
    icons: { home: { body: '<path d="M1 2"/>' }, 'home-office': { body: '<path/>' } },
    aliases: { 'mobile-phone': { parent: 'home', hFlip: true } },
  };
  const catalog = { async getCollection() { return collection; } };
  const results = await searchLibrary(' Mobile_Phone ', '3D Illustrations', catalog);
  assert.equal(results[0].iconName, 'withicons-soft3d:mobile-phone');
  assert.match(results[0].svg, /viewBox="0 0 24 32"/);
  assert.match(results[0].svg, /scale\(-1[ ,]1\)/);
  assert.deepEqual(await searchLibrary('house', '3D Illustrations', catalog), []);
  assert.deepEqual(await searchLibrary('mobile', '3D Illustrations', catalog), []);
});

test('animated results exclude static icons, and filled results exclude outlines', async () => {
  const catalog = { async getCollection(prefix: string): Promise<IconifyJSON> {
    return { prefix, icons: { home: { body: '<path/>' }, 'home-outline': { body: '<path/>' } } };
  } };
  assert.deepEqual(await searchLibrary('home', 'Animated', catalog), []);
  assert.deepEqual(await searchLibrary('home outline', 'Filled / Solid', catalog), []);
});

test('catalog failures and broken aliases are not reported as no results', async () => {
  await assert.rejects(searchLibrary('home', 'Brand Logos', { async getCollection() { throw new Error('unavailable'); } }), /unavailable/);
  await assert.rejects(searchLibrary('home', '3D Illustrations', {
    async getCollection() { return { prefix: 'withicons-soft3d', icons: {}, aliases: { home: { parent: 'missing' } } }; },
  }), /Invalid catalog icon/);
});

test('rejects unknown styles', () => {
  assert.equal(isLibraryStyle('Brand Logos'), true);
  assert.equal(isLibraryStyle('toString'), false);
  assert.equal(isLibraryStyle('Unknown'), false);
});
