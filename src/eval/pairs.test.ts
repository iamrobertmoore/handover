import { describe, expect, it } from 'vitest';
import key from './pairs-v1.json';
import { lineFor, resultFor, runPairs, summarise, type Pair } from './pairs';
import { noEarlierMention } from '../core/review';
import { quoteMentions, worseThan, type TextModel } from '../ai/text';
import { isMark } from '../core/vocabulary';

const pairs = key.pairs as Pair[];

describe('the synthetic key', () => {
  it('has 95 made-up pairs with unique ids, a known mark and a truth', () => {
    expect(pairs).toHaveLength(95);
    expect(new Set(pairs.map((p) => p.id)).size).toBe(95);
    for (const p of pairs) {
      expect(isMark(p.mark), p.id).toBe(true);
      expect(['on record', 'milder', 'not on record', 'maybe']).toContain(p.truth);
      expect(p.earlier.length, p.id).toBeGreaterThan(0);
    }
    expect(key.about).toMatch(/made up/);
  });

  it("names each claim's mark in the claim's own words, as a line in the app must", () => {
    for (const p of pairs) expect(quoteMentions(p.mark, p.claim), p.id).toBe(true);
  });

  it('is settled by code exactly where the key says no earlier record has a word for the mark', () => {
    // The five "outside code word list" pairs were settled by code in the 29 Nov runs; code has known those clerk
    // words since (abrasion, nick, black spotting, scrape, impact damage), so a model is asked on them now.
    for (const p of pairs) {
      const byCode = noEarlierMention(lineFor(p));
      const expected = p.group.startsWith('not on record, no earlier word');
      expect(byCode, `${p.id} ${p.group}`).toBe(expected);
    }
  });

  it('has a milder earlier sentence code can see on every "recorded smaller" pair', () => {
    for (const p of pairs.filter((x) => x.truth === 'milder')) {
      const said = p.earlier.map((r) => r.text).join(' ');
      expect(worseThan(p.claim, said), p.id).not.toBeNull();
    }
  });
});

describe('scoring', () => {
  const answer = (verdict: string, quote = '', source = '') => JSON.stringify({ verdict, source, quote });
  const fixed = (text: string): TextModel => ({ generate: async () => ({ text, source: 'in_cloud' }) });

  it('scores the same way as the sample key', async () => {
    const p = pairs.find((x) => x.id === 'P01')!;
    const ok = await runPairs([p], fixed(answer('already recorded', 'Rub marks to emulsion beside power point', p.earlier[1].source)), 'cloud', () => {});
    expect(ok.results[0]).toMatchObject({ id: 'P01', got: 'already', outcome: 'right' });
    const miss = await runPairs([p], fixed(answer('not recorded')), 'cloud', () => {});
    expect(miss.results[0].outcome).toBe('missed');
  });

  it('counts a strike on a mark no earlier record has as a wrong strike, and a made-up quote never strikes', async () => {
    const trap = pairs.find((x) => x.claim === 'Dent to door frame at hinge side')!; // the handle side is not the hinge side
    const struck = await runPairs([trap], fixed(answer('already recorded', 'Dent to door frame at handle side', trap.earlier[0].source)), 'cloud', () => {});
    expect(struck.results[0].outcome).toBe('wrong strike');
    const madeUp = await runPairs([trap], fixed(answer('already recorded', 'Dent to door frame at hinge side', trap.earlier[0].source)), 'cloud', () => {});
    expect(madeUp.results[0].got).toBe('look');
  });

  it('summarises by truth and group, and leaves code-settled pairs out of the model time', () => {
    const rs = [
      resultFor(pairs[0], { kind: 'already', source: 's', quote: 'q', by: 'cloud' }, 900),
      resultFor(pairs.find((x) => x.group.startsWith('not on record, no earlier word'))!, { kind: 'new', reason: 'no earlier record mentions a burn', by: 'code' }, 0),
    ];
    const s = summarise(rs);
    expect(s.counts.right).toBe(2);
    expect(s.settledByCode).toBe(1);
    expect(s.medianMs).toBe(900);
    expect(s.byTruth['on record']).toEqual({ n: 1, right: 1 });
  });
});
