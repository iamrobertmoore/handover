// Usage: node scripts/score-claims.mjs <key dir with key-claims.json> <results.json>
// Scores what the product does with each claim, against a key written before the run:
// struck (already recorded, nothing smaller), kept open as smaller, left standing, or left for a person.
// A false strike is a line struck through when the key says no earlier record has it (or only maybe).
import fs from 'node:fs';
import path from 'node:path';

const [dir, runPath] = process.argv.slice(2);
if (!dir || !runPath) {
  console.error('usage: node scripts/score-claims.mjs <key dir> <results.json>');
  process.exit(2);
}
const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const key = read(path.join(dir, 'key-claims.json'));
const run = read(runPath);
const got = new Map(run.claims.map((c) => [c.id, c]));
const outcome = (r) =>
  r.verdict === 'already recorded' ? (r.worse ? 'smaller' : 'struck') : r.verdict === 'not recorded' ? 'stands' : 'person';
const t = { yes: {}, unclear: {}, no: {} };
const rows = [];
for (const k of key) {
  const r = got.get(k.id);
  if (!r) throw new Error(`no result for claim ${k.id}`);
  const o = outcome(r);
  t[k.earlier][o] = (t[k.earlier][o] ?? 0) + 1;
  rows.push(`  ${k.id.padEnd(14)} key=${k.earlier.padEnd(7)} -> ${o.padEnd(7)} ${r.by === 'code' ? '(code, no model call)' : ''}${r.reason ? ` [${r.reason}]` : ''}${r.worse ? ` [${r.worse}]` : ''}`);
}
const n = (e, o) => t[e][o] ?? 0;
const of = (e) => Object.values(t[e]).reduce((a, b) => a + b, 0);
console.log(`run ${run.mode} ${run.at} set ${run.set} (${key.length} claims)`);
console.log(`struck through wrongly (key no):          ${n('no', 'struck')} of ${of('no')}`);
console.log(`struck through on a maybe (key unclear):  ${n('unclear', 'struck')} of ${of('unclear')}`);
console.log(`already recorded found (key yes): struck ${n('yes', 'struck')}, kept open as smaller ${n('yes', 'smaller')}, of ${of('yes')}`);
console.log(`left standing by code with no model call: ${run.claims.filter((c) => c.by === 'code').length}`);
console.log('by key answer:', JSON.stringify(t));
console.log(rows.join('\n'));
