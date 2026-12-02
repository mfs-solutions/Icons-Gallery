import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { availableBackgrounds, availableFormats, backgroundForFormat, formatForStyle } from './exportOptions.ts';

test('animated library exports only offer SVG', () => {
  assert.deepEqual(availableFormats('Animated', false).map(option => option.value), ['svg']);
});

test('other styles offer all formats, except SVG when raster results are present', () => {
  for (const style of ['Colourful Flat Product Illustrations', 'Filled / Solid', 'Colourful Flat', '3D Illustrations', 'Brand Logos']) {
    assert.deepEqual(availableFormats(style, false).map(option => option.value), ['svg', 'png', 'webp', 'jpeg']);
    assert.deepEqual(availableFormats(style, true).map(option => option.value), ['png', 'webp', 'jpeg']);
  }
});

test('JPEG excludes transparency while raster formats support it', () => {
  assert.deepEqual(availableBackgrounds('jpeg').map(option => option.value), ['white', 'black']);
  assert.deepEqual(availableBackgrounds('svg'), []);
  for (const format of ['png', 'webp'] as const) {
    assert.deepEqual(availableBackgrounds(format).map(option => option.value), ['transparent', 'white', 'black']);
  }
});

test('switching to JPEG replaces transparency but preserves supported backgrounds', () => {
  assert.equal(backgroundForFormat('jpeg', 'transparent'), 'white');
  assert.equal(backgroundForFormat('jpeg', 'black'), 'black');
  assert.equal(backgroundForFormat('png', 'transparent'), 'transparent');
});

test('switching to Animated selects SVG, while other styles preserve the format', () => {
  assert.equal(formatForStyle('Animated', 'png'), 'svg');
  assert.equal(formatForStyle('Filled / Solid', 'jpeg'), 'jpeg');
});
