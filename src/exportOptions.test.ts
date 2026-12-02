import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { parseExportOptions, pickOption } from './exportOptions.ts';

const rows = [
  { art_style: 'Animated', resolution: 0, background: 'original', format: 'svg' },
  { art_style: 'Filled / Solid', resolution: 0, background: 'original', format: 'svg' },
  { art_style: 'Filled / Solid', resolution: 512, background: 'transparent', format: 'png' },
  { art_style: 'Filled / Solid', resolution: 512, background: 'white', format: 'jpeg' },
];

test('options preserve database-defined combinations and select valid fallbacks', () => {
  const options = parseExportOptions(rows);
  assert.equal(pickOption(options, 'Animated', 'png', 512, 'transparent')?.format, 'svg');
  assert.equal(pickOption(options, 'Filled / Solid', 'jpeg', 512, 'transparent')?.background, 'white');
  assert.equal(pickOption(options, 'missing', 'png', 512, 'white'), undefined);
});

test('rejects invalid or incompatible database options', () => {
  assert.throws(() => parseExportOptions([]));
  assert.throws(() => parseExportOptions([{ art_style: 'test', resolution: 512, background: 'transparent', format: 'jpeg' }]));
  assert.throws(() => parseExportOptions([{ art_style: 'test', resolution: 512, background: 'white', format: 'svg' }]));
});
