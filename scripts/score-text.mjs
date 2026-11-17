// Usage: node scripts/score-text.mjs <dir with key-notes.json, key-claims.json> <results.json>
// Notes: mark-level precision and recall (word only, and word plus new/as-before), and exact matches.
// Claims: the full table of key answer against model answer, so wrong "already recorded" calls are visible.
import fs from 'node:fs';
import path from 'node:path';

const [dir, runPath] = process.argv.slice(2);
if (!dir || !runPath) {
  console.error('usage: node scripts/score-text.mjs <key dir> <results.json>');
  process.exit(2);
}
const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const keyNotes = read(path.join(dir, 'key-notes.json'));
const keyClaims = read(path.join(dir, 'key-claims.json'));
const run = read(runPath);
const pct = (a, b) => (b ? `${a} of ${b} (${Math.round((100 * a) / b)}%)` : 'n/a');

const byId = (xs) => new Map(xs.map((x) => [x.id, x]));
const notes = byId(run.notes);
let tpW = 0, fpW = 0, fnW = 0, tpS = 0, fpS = 0, fnS = 0, exact = 0, failed = 0;
const noteLines = [];
for (const k of keyNotes) {
  const r = notes.get(k.id);
  if (!r) throw new Error(`no result for note ${k.id}`);
  if (!r.ok) failed++;
  const got = r.ok ? r.marks : [];
  const words = (xs) => new Set(xs.map((m) => m.mark));
  const pairs = (xs) => new Set(xs.map((m) => `${m.mark}/${m.status}`));
  for (const [kw, gw, inc] of [[words(k.marks), words(got), 'W'], [pairs(k.marks), pairs(got), 'S']]) {
    const tp = [...gw].filter((x) => kw.has(x)).length;
    if (inc === 'W') { tpW += tp; fpW += gw.size - tp; fnW += kw.size - tp; } else { tpS += tp; fpS += gw.size - tp; fnS += kw.size - tp; }
  }
  const same = pairs(k.marks).size === pairs(got).size && [...pairs(got)].every((x) => pairs(k.marks).has(x));
  if (same) exact++;
  if (!same) noteLines.push(`  ${k.id}: key=[${[...pairs(k.marks)].join(', ')}] model=[${[...pairs(got)].join(', ')}]${r.ok ? '' : ` FAILED ${r.error}`}`);
}
console.log(`run ${run.mode} ${run.at} prompt ${run.promptSha256?.slice(0, 12)}`);
console.log(`NOTES (${keyNotes.length}): failed ${failed}; exact match ${pct(exact, keyNotes.length)}`);
console.log(`  mark words: precision ${pct(tpW, tpW + fpW)}, recall ${pct(tpW, tpW + fnW)}`);
console.log(`  mark + new/as before: precision ${pct(tpS, tpS + fpS)}, recall ${pct(tpS, tpS + fnS)}`);
noteLines.forEach((l) => console.log(l));

const claims = byId(run.claims);
const map = { 'already recorded': 'yes', 'not recorded': 'no', unclear: 'unclear', invalid: 'invalid' };
const table = {};
const claimLines = [];
for (const k of keyClaims) {
  const r = claims.get(k.id);
  if (!r) throw new Error(`no result for claim ${k.id}`);
  const m = map[r.verdict] ?? 'invalid';
  table[`${k.earlier}->${m}`] = (table[`${k.earlier}->${m}`] ?? 0) + 1;
  if (m !== k.earlier) claimLines.push(`  ${k.id} key=${k.earlier} model=${m} | ${k.claim.slice(0, 60)}${r.quote ? ` | quoted: ${r.quote.slice(0, 50)}` : ''}${r.reason ? ` | ${r.reason}` : ''}`);
}
const n = (a, b) => table[`${a}->${b}`] ?? 0;
const yes = keyClaims.filter((k) => k.earlier === 'yes').length;
const saidYes = Object.entries(table).filter(([k]) => k.endsWith('->yes')).reduce((s, [, v]) => s + v, 0);
console.log(`CLAIMS (${keyClaims.length}): key yes ${yes}, no ${keyClaims.filter((k) => k.earlier === 'no').length}, unclear ${keyClaims.filter((k) => k.earlier === 'unclear').length}`);
console.log(`  "already recorded" found: ${pct(n('yes', 'yes'), yes)}; when the model says "already recorded" it is right: ${pct(n('yes', 'yes'), saidYes)}`);
console.log(`  wrongly said "already recorded" on a key "no": ${n('no', 'yes')}; invalid answers: ${Object.entries(table).filter(([k]) => k.endsWith('->invalid')).reduce((s, [, v]) => s + v, 0)}`);
console.log(`  table (key->model): ${JSON.stringify(table)}`);
claimLines.forEach((l) => console.log(l));
