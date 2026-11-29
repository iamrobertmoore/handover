// The code gaps the 95-pair synthetic key showed (29 Nov), checked against the answers its runs recorded. These fixes
// were made after seeing the key's results, so they are regression tests, not a measurement.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkEarlier, differentPlace, vagueRecord } from '../ai/text';
import { noEarlierMention } from '../core/review';
import { lineFor, type Pair } from './pairs';

const pairs = (JSON.parse(readFileSync('src/eval/pairs-v1.json', 'utf8')) as { pairs: Pair[] }).pairs;
const pair = (id: string) => pairs.find((p) => p.id === id)!;
const device = JSON.parse(readFileSync('src/eval/pairs-results/results-device-2026-11-29T09-54-19-504Z.json', 'utf8')) as {
  results: { id: string; quote?: string }[];
};
const recordedQuote = (id: string) => device.results.find((r) => r.id === id)!.quote!;
const recheck = (id: string) => {
  const p = pair(id);
  return checkEarlier(JSON.stringify({ verdict: 'already recorded', source: '', quote: recordedQuote(id) }), p.earlier, lineFor(p).mark!, p.claim);
};

describe('gaps the larger key showed', () => {
  it('sends the same kind of mark in another place to a person (Nano struck all three)', () => {
    for (const id of ['P77', 'P82', 'P84']) expect(recheck(id).verdict, id).toBe('unclear');
    expect(differentPlace('Crack to floor tile by basin', 'Cracked wall tile above bath')).toMatch(/bath/);
    expect(differentPlace('Chip to bath panel', 'Chip to bath enamel by plug hole')).toMatch(/enamel/);
    expect(differentPlace('Crack to ceiling above bed', 'Crack to ceiling by window')).toMatch(/window/);
  });
  it('still matches the same place said in other words', () => {
    expect(differentPlace('scuffing to wall by socket', 'Rub marks to paintwork beside power point')).toBeNull();
    expect(differentPlace('mould to sealant by bath', 'Mildew to silicone seal along bath')).toBeNull();
    expect(differentPlace('Screw holes to wall above bed', 'Fitting holes above bed head')).toBeNull();
    expect(recheck('P18').verdict).toBe('already recorded');
  });
  it('treats "in areas" as vague (both models struck the grout line)', () => {
    expect(vagueRecord('Grime to grout around shower', 'Grout dirty in areas')).toMatch(/in areas/);
    expect(recheck('P91').verdict).toBe('unclear');
  });
  it('knows the clerk words code used to miss, so a model is asked instead of the line standing as new', () => {
    for (const id of ['P33', 'P34', 'P35', 'P36', 'P37']) expect(noEarlierMention(lineFor(pair(id))), id).toBe(false);
  });
});
