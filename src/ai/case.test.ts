import { describe, expect, it } from 'vitest';
import type { SharedLine } from '../core/shared';
import { assembleCase, caseFacts, checkSentence, draftCase, explainMatch, nothingToExplain, plainCase, position, sentencePrompt, sentencesFor, shownMatch, sourceWords } from './case';
import type { TextModel } from './text';

const hall: SharedLine = {
  key: 'l_3_1',
  room: 'Front Door and Entrance Hall',
  item: 'Walls',
  mark: 'scuff',
  words: 'scuffing to wall by socket',
  earlier: [],
  state: { kind: 'already', source: 'earlier tenancy (2022 to 2024), entrance hall, walls', quote: 'Rub marks to paintwork beside power point.', by: 'on_device' },
  amount: 45,
};

const ceiling: SharedLine = {
  key: 'l_7_2',
  room: 'Bedroom One (Front)',
  item: 'Ceiling',
  mark: 'crack',
  words: 'Crack to ceiling at corner above window',
  earlier: [],
  state: { kind: 'worse', source: 'earlier tenancy (2022 to 2024), bedroom one, ceiling', quote: 'Hairline crack to ceiling at corner above window', by: 'on_device', why: 'the earlier record says hairline' },
  amount: 90,
};

const chip: SharedLine = { key: 'l_3_0', room: 'Stairs and Landing', item: 'Walls', mark: 'chip', words: 'Chip to plaster on wall corner by stairs', earlier: [], state: { kind: 'new', reason: 'r', by: 'code' }, amount: 85 };

const SAME = 'Both describe marks on the wall paint: "Rub marks to paintwork" names the same kind of mark as "scuffing", and "beside power point" is the same place as "by socket".';

const model = (...answers: string[]): TextModel => {
  let i = 0;
  return { generate: async () => ({ text: JSON.stringify({ sentence: answers[Math.min(i++, answers.length - 1)] }), source: 'on_device' }) };
};

describe('who argues what', () => {
  it('is decided by code from the party and their view, never by the model', () => {
    expect(position(caseFacts(hall, 'tenant', 'dispute'))).toBe('dispute');
    expect(position(caseFacts(hall, 'landlord', 'agree'))).toBe('drop');
    expect(position(caseFacts(ceiling, 'landlord', 'agree'))).toBe('claim');
    expect(position(caseFacts(chip, 'landlord', 'dispute'))).toBe('drop');
  });

  it('asks the model why the words match, and leaves what changed on a line kept open to code', () => {
    expect(sentencesFor(caseFacts(hall, 'tenant', 'dispute'))).toEqual(['same mark']);
    expect(sentencesFor(caseFacts(ceiling, 'landlord', 'agree'))).toEqual([]);
    // The same words in both reports ("crack to ceiling at corner above window"): nothing for a model to explain.
    expect(sentencesFor(caseFacts(ceiling, 'tenant', 'dispute'))).toEqual([]);
    expect(sentencesFor(caseFacts(chip, 'landlord', 'agree'))).toEqual([]);
    expect(sentencesFor(caseFacts(chip, 'tenant', 'dispute', 'it was there when I moved in'))).toEqual(['own reason']);
    expect(sentencePrompt(caseFacts(hall, 'tenant', 'dispute'), 'same mark')).toContain('Earlier report: "Rub marks to paintwork beside power point."');
  });

  it('asks no model when the describing words are the same in both reports, and hides a stored sentence that sets a word against itself', async () => {
    expect(nothingToExplain('Crack to ceiling at corner above window', 'Hairline crack to ceiling at corner above window.')).toBe(true);
    expect(nothingToExplain('Grease to inner door glass', 'Light grease to inner door glass.')).toBe(true);
    expect(nothingToExplain('scuffing to wall by socket', 'Rub marks to paintwork beside power point.')).toBe(false);
    const said = 'The word "crack" in the check-out report is the same as the word "crack" in the earlier report, and the phrase "corner above window" in the check-out report is the same as the phrase "corner above window" in the earlier report.';
    expect(shownMatch({ sentence: said, src: 'on_device' }, 'Crack to ceiling at corner above window', 'Hairline crack to ceiling at corner above window')).toBeNull();
    const hallSaid = 'The words "scuffing" and "rub marks" both describe a type of mark, while "wall" is the same as "wall".';
    // One pair differs, but "wall" is set against itself (and isn't in the earlier words at all): not shown either.
    expect(shownMatch({ sentence: hallSaid, src: 'on_device' }, 'scuffing to wall by socket', 'Rub marks to paintwork beside power point.')).toBeNull();
    const good = '"Rub marks" is the "scuffing", and "beside power point" is "by socket".';
    expect(shownMatch({ sentence: good, src: 'on_device' }, 'scuffing to wall by socket', 'Rub marks to paintwork beside power point.')?.sentence).toBe(good);
    const asked = await explainMatch({ generate: () => Promise.reject(new Error('should not be called')) }, { room: 'Bedroom One (Front)', item: 'Ceiling', words: 'Crack to ceiling at corner above window', source: 's', quote: 'Hairline crack to ceiling at corner above window' });
    expect(asked).toEqual({ match: null, tries: [], ms: 0 });
  });

  it("names where the earlier record came from without calling it the party's", () => {
    expect(sourceWords('earlier tenancy (2022 to 2024), entrance hall, walls')).toBe("the clerk's report from an earlier tenancy (2022 to 2024)");
    expect(sourceWords("this tenancy's check-in (2024), hall")).toBe("the clerk's check-in report at the start of this tenancy (2024)");
  });
});

describe('code checks a model sentence', () => {
  const f = caseFacts(hall, 'tenant', 'dispute');

  it('passes a sentence grounded in both descriptions', () => {
    expect(checkSentence(SAME, f, 'same mark')).toEqual({ ok: true, problems: [] });
  });

  it('rejects quotes that are in neither report, and numbers not in the facts', () => {
    expect(checkSentence('Both name the same mark: "deep gouge" is "Rub marks to paintwork" by the socket.', f, 'same mark').problems).toContain('quote not in the reports: "deep gouge"');
    expect(checkSentence('Rub marks and scuffing are the same, seen 3 times by the socket.', f, 'same mark').problems).toContain('number not in the facts: 3');
  });

  it('rejects a sentence that takes a side or mentions money', () => {
    expect(checkSentence('Rub marks are scuffing by the socket, so the deduction is unfair.', f, 'same mark').problems.join()).toMatch(/takes a side/);
    expect(checkSentence('Rub marks beside the power point are the scuffing, so it should cost £0.', f, 'same mark').ok).toBe(false);
  });

  it("counts single-quoted words, and lets limescale be a deposit", () => {
    expect(checkSentence("Both reports describe 'rub marks' on a 'wall' near a 'power point' or 'socket'.", f, 'same mark')).toEqual({ ok: true, problems: [] });
    const g = caseFacts({ ...hall, words: 'Limescale', state: { kind: 'already', source: 's', quote: 'Limescale build-up to base of shower screen', by: 'on_device' } }, 'tenant', 'dispute');
    expect(checkSentence("Both reports describe the same mark, 'Limescale', which refers to mineral deposits, at the 'shower screen'.", g, 'same mark').ok).toBe(true);
    expect(checkSentence('Limescale on the shower screen is the same, so the tenancy deposit should be returned.', g, 'same mark').ok).toBe(false);
  });

    it('rejects a sentence that leaves out either description, invents papers or leaves a placeholder', () => {
    expect(checkSentence('These describe the same kind of wear on the paintwork in that hall.', f, 'same mark').problems).toContain("doesn't quote the check-out's words");
    expect(checkSentence('The photos show rub marks and scuffing by the socket are one mark.', f, 'same mark').problems.join()).toMatch(/not in the facts: "photos"/);
    expect(checkSentence('The report dated [date] says rub marks, the same as scuffing by the socket.', f, 'same mark').ok).toBe(false);
  });

  it("keeps the party's own reason only if it keeps their words", () => {
    const g = caseFacts(chip, 'tenant', 'dispute', 'the chip was there when I moved in');
    expect(checkSentence('The chip was already there when I moved in.', g, 'own reason')).toEqual({ ok: true, problems: [] });
    expect(checkSentence('I have never been to this property in my life.', g, 'own reason').problems).toContain("doesn't keep the party's words");
  });
});

describe('the statement code writes around the sentence', () => {
  it('states the position and the amount itself, with the sentence in between', () => {
    const t = assembleCase(caseFacts(hall, 'tenant', 'dispute'), { 'same mark': SAME });
    expect(t).toBe(
      `The check-out report records "scuffing to wall by socket" for Front Door and Entrance Hall, walls. The clerk's report from an earlier tenancy (2022 to 2024) recorded "Rub marks to paintwork beside power point". ${SAME} So the mark was there before this tenancy began, and I dispute the £45 deduction.`,
    );
    expect(assembleCase(caseFacts(hall, 'landlord', 'agree'))).toMatch(/I have dropped the £45 deduction\.$/);
    expect(assembleCase(caseFacts(ceiling, 'landlord', 'agree'))).toMatch(/above window"\. The earlier record says hairline, and the check-out doesn't, so I am claiming the £90 deduction\.$/);
    expect(assembleCase(caseFacts(chip, 'landlord', 'agree'))).toBe('The check-out report records "Chip to plaster on wall corner by stairs" for Stairs and Landing, walls. No earlier report records this mark. I am claiming the £85 deduction.');
  });
});

describe('drafting', () => {
  const f = caseFacts(hall, 'tenant', 'dispute');

  it("keeps the model's sentence when it passes", async () => {
    const d = await draftCase(model(SAME), f);
    expect(d).toMatchObject({ src: 'on_device', sentences: { 'same mark': SAME } });
    expect(d.text).toContain(SAME);
  });

  it('tries again once, then leaves the sentence out', async () => {
    const d = await draftCase(model('The deduction is unfair.'), f);
    expect(d.src).toBe('code');
    expect(d.tries).toHaveLength(2);
    expect(d.text).toBe(plainCase(f));
  });

  it('removes markdown emphasis before checking', async () => {
    const d = await draftCase(model(SAME.replace('"scuffing"', '**"scuffing"**')), f);
    expect(d.sentences['same mark']).toBe(SAME);
  });

  it('calls no model when the line needs no sentence', async () => {
    const d = await draftCase({ generate: () => Promise.reject(new Error('should not be called')) }, caseFacts(chip, 'landlord', 'agree'));
    expect(d).toMatchObject({ src: 'code', tries: [] });
  });
});

import fixture from '../../fixtures/case-checks.json';

describe('the shared case fixture (the iPhone app checks the same file)', () => {
  const lines = Object.fromEntries((fixture.lines as unknown as SharedLine[]).map((l) => [l.key, l]));
  for (const c of fixture.checks)
    it(`${c.ok ? 'passes' : 'rejects'}: ${c.sentence.slice(0, 50)}`, () => {
      const f = caseFacts(lines[c.line], c.party as 'tenant', c.stance as 'dispute', (c as { note?: string }).note);
      expect(checkSentence(c.sentence, f, c.kind as 'same mark')).toEqual({ ok: c.ok, problems: c.problems });
    });
  it('writes the same statements', () => {
    for (const s of fixture.statements) {
      const f = caseFacts(lines[s.line], s.party as 'tenant', s.stance as 'dispute', (s as { note?: string }).note);
      expect(sentencesFor(f)).toEqual(s.asks);
      expect(assembleCase(f, s.sentences)).toBe(s.text);
    }
  });
});
