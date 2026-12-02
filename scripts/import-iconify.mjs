import { createHash } from 'node:crypto';
import { execFile as execFileCallback } from 'node:child_process';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

const execFile = promisify(execFileCallback);
const root = process.argv[2];
if (!root) throw new Error('Provide the extracted @iconify/json package directory.');
const version = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8')).version;
const directory = path.join(root, 'json');
const files = (await readdir(directory)).filter(file => file.endsWith('.json')).sort();
const wrangler = path.resolve('node_modules/.bin/wrangler');
const { stdout } = await execFile(wrangler, [
  'd1', 'execute', 'icons-gallery-options', '--remote', '--json',
  '--command', 'SELECT prefix, sha256 FROM icon_collections',
], { maxBuffer: 8 * 1024 * 1024 });
const existing = new Map(JSON.parse(stdout)[0].results.map(row => [row.prefix, row.sha256]));
const sqlValue = value => value == null ? 'NULL' : `'${String(value).replaceAll("'", "''")}'`;
let next = 0;
let completed = 0;

async function upload() {
  while (next < files.length) {
    const file = files[next++];
    const prefix = file.slice(0, -5);
    if (!/^[a-z0-9-]+$/.test(prefix)) throw new Error(`Invalid collection prefix: ${prefix}`);
    const source = path.join(directory, file);
    const bytes = await readFile(source);
    const sha = createHash('sha256').update(bytes).digest('hex');
    const data = JSON.parse(bytes.toString('utf8'));
    if (data.prefix !== prefix || !data.icons || !data.info?.name) throw new Error(`Invalid collection: ${prefix}`);
    if (existing.get(prefix) === sha) {
      console.log(`Already indexed: ${prefix}`);
      completed++;
      continue;
    }
    const key = `catalog/${version}/${prefix}.json`;
    await execFile(wrangler, ['r2', 'object', 'put', `icons-gallery-library/${key}`, '--remote', '--file', source, '--content-type', 'application/json'], { maxBuffer: 1024 * 1024 });
    const values = [prefix, data.info.name, data.info.license?.spdx || data.info.license?.title, data.info.license?.url, data.info.author?.name, version, key, sha].map(sqlValue).join(', ');
    await execFile(wrangler, ['d1', 'execute', 'icons-gallery-options', '--remote', '--command',
      `INSERT INTO icon_collections (prefix,name,license,license_url,author,source_version,object_key,sha256) VALUES (${values}) ON CONFLICT(prefix) DO UPDATE SET name=excluded.name,license=excluded.license,license_url=excluded.license_url,author=excluded.author,source_version=excluded.source_version,object_key=excluded.object_key,sha256=excluded.sha256`], { maxBuffer: 1024 * 1024 });
    console.log(`Imported ${++completed}/${files.length}: ${prefix}`);
  }
}

await Promise.all(Array.from({ length: 4 }, upload));
console.log(`Catalog import complete: ${completed} collections from @iconify/json ${version}.`);
