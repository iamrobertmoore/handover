// Usage: node scripts/score-photo-check.mjs <photo-check results.json>
// The photo check asks one question per photo: does it show the described mark? Scored against the key's answer:
// "yes" questions name a mark the key records on that photo; "no" questions name a mark it doesn't.
import fs from 'node:fs';

const run = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const by = (expect, shows) => run.results.filter((r) => r.expect === expect && r.shows === shows).length;
const of = (expect) => run.results.filter((r) => r.expect === expect).length;
const pct = (a, b) => `${a} of ${b} (${b ? Math.round((100 * a) / b) : 0}%)`;
const ms = run.results.map((r) => r.ms).sort((a, b) => a - b);
console.log(`run ${run.mode} ${run.at} set ${run.set}: ${run.results.length} questions`);
console.log(`mark is there:     says yes ${pct(by('yes', 'yes'), of('yes'))}, no ${by('yes', 'no')}, unclear ${by('yes', 'unclear')}`);
console.log(`mark is not there: says yes ${pct(by('no', 'yes'), of('no'))} (false yes), no ${by('no', 'no')}, unclear ${by('no', 'unclear')}`);
console.log(`median time per photo: ${ms[Math.floor(ms.length / 2)]} ms`);
const marks = {};
for (const r of run.results.filter((r) => r.expect === 'yes')) (marks[r.mark] ??= [0, 0])[r.shows === 'yes' ? 0 : 1]++;
console.log('yes questions by mark [said yes, did not]:', JSON.stringify(marks));
