import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { parseExportOptions, pickOption } from './src/exportOptions.ts';

test('seeded options cover styles while enforcing SVG and JPEG constraints', () => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(readFileSync(new URL('./migrations/0001_options.sql', import.meta.url), 'utf8'));
    const options = parseExportOptions(db.prepare('SELECT art_style, resolution, background, format FROM export_options').all());
    assert.equal(new Set(options.map(option => option.art_style)).size, 6);
    assert.equal(options.length, 126);
    assert.ok(options.filter(option => option.art_style === 'Animated').every(option => option.format === 'svg'));
    assert.ok(options.filter(option => option.format === 'jpeg').every(option => option.background !== 'transparent'));
    db.prepare("DELETE FROM export_options WHERE art_style = ? AND format = ?").run('Filled / Solid', 'jpeg');
    const updated = parseExportOptions(db.prepare('SELECT art_style, resolution, background, format FROM export_options').all());
    assert.notEqual(pickOption(updated, 'Filled / Solid', 'jpeg', 512, 'white')?.format, 'jpeg');
  } finally {
    db.close();
  }
});
