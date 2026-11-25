// Regenerates HandoverTests/Parity.json from the web app's TypeScript. Run from repo/: node ios/scripts/make-parity.mjs
import { build } from 'rolldown';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(mkdtempSync(join(tmpdir(), 'parity-')), 'parity.mjs');
await build({ input: join(here, 'parity-cases.ts'), output: { file: out, format: 'esm' }, platform: 'node', logLevel: 'warn' });
const json = execFileSync('node', [out], { encoding: 'utf8' });
writeFileSync(join(here, '../HandoverTests/Parity.json'), json);
console.log(`wrote ${JSON.parse(json).mentions.length} mention cases`);
