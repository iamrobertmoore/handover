// Usage: node scripts/score.mjs <key.json> <results.json> [--json out.json]
// Prints the headline figures with their denominators, then every photo, misses included.
import fs from 'node:fs';
import { score } from '../src/eval/score.ts';

const [keyPath, runPath, flag, outPath] = process.argv.slice(2);
if (!keyPath || !runPath) {
  console.error('usage: node scripts/score.mjs <key.json> <results.json> [--json out.json]');
  process.exit(2);
}
const key = JSON.parse(fs.readFileSync(keyPath, 'utf8'));
const run = JSON.parse(fs.readFileSync(runPath, 'utf8'));
const s = score(key, run.results);
const pct = (a, b) => (b ? `${a} of ${b} (${Math.round((100 * a) / b)}%)` : 'n/a');
console.log(`set ${run.set}, mode ${run.mode}, prompt ${run.promptSha256?.slice(0, 12)}, ${run.at}`);
console.log(`valid answers: ${pct(s.schemaValid, s.calls)}; median ${s.medianMs} ms per read`);
console.log(`photos with a clear defect, same kind found: ${pct(s.hitKind, s.withClearMarks)}; same word: ${pct(s.hitStrict, s.withClearMarks)}`);
console.log(`clear defects found on the right item with the right word: ${pct(s.markRecallStrict.found, s.markRecallStrict.of)}`);
console.log(`clean photos given a damage or fixing mark: ${pct(s.falseAlarms, s.clean)}`);
console.log(`photos escalated: ${pct(s.escalated, s.photos)}; misses that were escalated: ${pct(s.missesEscalated.caught, s.missesEscalated.of)}`);
for (const p of s.perPhoto) {
  const tag = p.falseAlarm ? 'FALSE ALARM' : p.keyMarks.some((m) => !m.startsWith('(')) ? (p.hitKind ? 'hit' : 'MISS') : 'clean';
  console.log(`  ${p.photo}  ${tag.padEnd(11)} key=[${p.keyMarks.join(', ')}] model=[${p.modelMarks.join(', ')}]${p.escalated ? ' escalated' : ''}`);
}
if (flag === '--json' && outPath) fs.writeFileSync(outPath, JSON.stringify({ ...s, set: run.set, mode: run.mode, at: run.at, promptSha256: run.promptSha256 }, null, 1));
