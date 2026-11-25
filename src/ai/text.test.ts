import { describe, expect, it } from 'vitest';
import { checkClaim, checkEarlier, checkNoteMarks, notePrompt, quoteMentions, readNote, statusFromLayout, worseThan, type TextModel } from './text';

const fake = (answers: (string | 'hang')[]): TextModel => {
  const q = [...answers];
  return {
    async generate(_p, _s, signal) {
      const a = q.shift()!;
      if (a === 'hang') return new Promise((_, rej) => signal.addEventListener('abort', () => rej(new Error('aborted'))));
      return { text: a, source: 'on_device' };
    },
  };
};

const note = 'As Check In + 2x white plastic hooks to opposite wall. 1x small indent caused by door handle.';

describe('checkNoteMarks', () => {
  it('keeps marks whose words are really in the note', () => {
    const raw = JSON.stringify({ marks: [{ mark: 'dent', status: 'new', words: 'small indent caused by door handle' }] });
    expect(checkNoteMarks(raw, note)).toEqual({ ok: true, marks: [{ mark: 'dent', status: 'new', words: 'small indent caused by door handle' }], dropped: 0 });
  });
  it('drops a mark whose words were invented, and counts it', () => {
    const raw = JSON.stringify({ marks: [{ mark: 'crack', status: 'new', words: 'long crack above window' }] });
    expect(checkNoteMarks(raw, note)).toMatchObject({ ok: true, marks: [], dropped: 1 });
  });
  it('drops a mark outside the vocabulary', () => {
    const raw = JSON.stringify({ marks: [{ mark: 'smudge', status: 'new', words: 'white plastic hooks' }] });
    expect(checkNoteMarks(raw, note)).toMatchObject({ marks: [], dropped: 1 });
  });
  it('ignores punctuation and case when matching words', () => {
    const raw = JSON.stringify({ marks: [{ mark: 'fixing left on wall', status: 'new', words: '2X WHITE plastic hooks' }] });
    expect(checkNoteMarks(raw, note)).toMatchObject({ marks: [{ mark: 'fixing left on wall' }] });
  });
  it('rejects text that is not JSON', () => {
    expect(checkNoteMarks('There is a dent.', note)).toEqual({ ok: false, error: 'not valid JSON' });
  });
  it('tells the model how check-in and check-out columns differ', () => {
    expect(notePrompt('walls', 'check-out', note)).toContain('Text after "As Check In +" is new');
  });
});

describe('checkEarlier', () => {
  const earlier = [{ source: '2024 check-out, Bedroom One, Walls', text: 'Light scuffs. Small dent behind door to high level.' }];
  it('accepts "already recorded" when the quote is in the earlier record', () => {
    const raw = JSON.stringify({ verdict: 'already recorded', source: 'x', quote: 'Small dent behind door to high level' });
    expect(checkEarlier(raw, earlier)).toEqual({ verdict: 'already recorded', source: '2024 check-out, Bedroom One, Walls', quote: 'Small dent behind door to high level' });
  });
  it('drops quote marks the model wraps around its quote', () => {
    const raw = JSON.stringify({ verdict: 'already recorded', source: 'x', quote: '"Small dent behind door."' });
    expect(checkEarlier(raw, earlier)).toMatchObject({ verdict: 'already recorded', quote: 'Small dent behind door.' });
  });
  it('downgrades to unclear when the quote is not really there', () => {
    const raw = JSON.stringify({ verdict: 'already recorded', source: 'x', quote: 'dent noted by the door frame' });
    expect(checkEarlier(raw, earlier)).toMatchObject({ verdict: 'unclear', reason: expect.stringContaining('not in any earlier record') });
  });
  it('passes "not recorded" and "unclear" through', () => {
    expect(checkEarlier(JSON.stringify({ verdict: 'not recorded', source: '', quote: '' }), earlier)).toEqual({ verdict: 'not recorded' });
    expect(checkEarlier(JSON.stringify({ verdict: 'unclear', source: '', quote: '' }), earlier)).toEqual({ verdict: 'unclear' });
  });
  it('rejects an unknown verdict or broken JSON', () => {
    expect(checkEarlier('{"verdict":"maybe"}', earlier)).toMatchObject({ verdict: 'invalid' });
    expect(checkEarlier('nope', earlier)).toMatchObject({ verdict: 'invalid' });
  });
});

describe('statusFromLayout (code, not the model, decides new or as before)', () => {
  it('treats everything in the check-in column as already there', () => {
    expect(statusFromLayout('check-in', 'Scuffs and chips', 'chips')).toBe('as before');
  });
  it('splits a check-out entry at "As Check In +"', () => {
    const t = 'Scattered scuffs As Check In + 2x hooks to wall';
    expect(statusFromLayout('check-out', t, '2x hooks to wall')).toBe('new');
    expect(statusFromLayout('check-out', t, 'Scattered scuffs')).toBe('as before');
  });
  it('treats other check-out text as new', () => {
    expect(statusFromLayout('check-out', 'Minor scuff marks in front of oven', 'Minor scuff marks')).toBe('new');
  });
  it('overrides whatever status the model gave', () => {
    const raw = JSON.stringify({ marks: [{ mark: 'chip', status: 'new', words: 'chips to frame' }] });
    expect(checkNoteMarks(raw, 'Chips to frame', 'check-in')).toMatchObject({ marks: [{ status: 'as before' }] });
  });
});

describe('quote must mention the same kind of defect', () => {
  const earlier = [{ source: '2023 report, hall, walls', text: 'A few very minor rubs and transit marks. Hinges are secure.' }];
  it('rejects a real quote about a different defect', () => {
    const raw = JSON.stringify({ verdict: 'already recorded', source: '', quote: 'Hinges are secure' });
    expect(checkEarlier(raw, earlier, 'wear')).toMatchObject({ verdict: 'unclear', reason: 'the quote does not mention a wear' });
  });
  it('rejects rub marks offered as proof of a rawl plug', () => {
    const raw = JSON.stringify({ verdict: 'already recorded', source: '', quote: 'A few very minor rubs and transit marks' });
    expect(checkEarlier(raw, earlier, 'fixing hole')).toMatchObject({ verdict: 'unclear' });
  });
  it('accepts a quote that uses words for the same mark', () => {
    const raw = JSON.stringify({ verdict: 'already recorded', source: '', quote: 'minor rubs and transit marks' });
    expect(checkEarlier(raw, earlier, 'scuff')).toMatchObject({ verdict: 'already recorded' });
  });
  it('knows the clerk words for fixings and dents', () => {
    expect(quoteMentions('fixing hole', '1x painted over rawl plug high level')).toBe(true);
    expect(quoteMentions('dent', 'Small dent behind door')).toBe(true);
    expect(quoteMentions('dirt', 'Light limescale to base of screen')).toBe(true);
    expect(quoteMentions('fixing left on wall', '4 x white hooks to the left hand side')).toBe(true);
  });
});

describe('readNote and checkClaim', () => {
  it('reads a note through the model and checks it', async () => {
    const r = await readNote(fake([JSON.stringify({ marks: [{ mark: 'dent', status: 'new', words: 'small indent' }] })]), 'walls', 'check-out', note);
    expect(r).toMatchObject({ ok: true, marks: [{ mark: 'dent' }], source: 'on_device' });
  });
  it('stops a runaway answer at the time limit', async () => {
    const r = await readNote(fake(['hang']), 'walls', 'check-out', note, 20);
    expect(r).toMatchObject({ ok: false, error: 'no answer within 20 ms' });
  });
  it('does not ask the model when there is no earlier record', async () => {
    const r = await checkClaim(fake([]), 'small indent', 'walls', []);
    expect(r).toMatchObject({ verdict: 'not recorded', reason: 'no earlier record for this item' });
  });
});

describe('worseThan', () => {
  it('flags an earlier record that called the mark small, light or slight', () => {
    expect(worseThan('Crack to ceiling at corner above window', 'Hairline crack to ceiling at corner above window')).toBe('the earlier record says "hairline"');
    expect(worseThan('Grease to inner door glass', 'Light grease to inner door glass')).toBe('the earlier record says "light"');
    expect(worseThan('mould to sealant by bath', 'Slight mould spotting to corner by bath')).toBe('the earlier record says "slight"');
  });
  it('accepts the same size on both dates', () => {
    expect(worseThan('light scratches by window', 'Light scratches by window')).toBeNull();
    expect(worseThan('scuffing to wall by socket', 'Rub marks to paintwork beside power point')).toBeNull();
  });
  it('does not read the light switch as a size', () => {
    expect(worseThan('dirt marks to wall below switch', 'Dirt marks to wall below light switch')).toBeNull();
    expect(worseThan('marks to light fitting', 'Marks to light fitting')).toBeNull();
  });
  it('flags a heavier word or a higher count at check-out', () => {
    expect(worseThan('Heavy staining to carpet', 'Staining to carpet')).toBe('the check-out says "heavy"');
    expect(worseThan('3x screw holes above skirting', '2x plug holes at high level')).toBe('the earlier record counts 2, the check-out 3');
    expect(worseThan('2x screw holes', '3x screw holes')).toBeNull();
  });
  it('reads the whole earlier sentence, so a quote that drops "hairline" still counts as smaller', () => {
    const earlier = [{ source: '2024 check-out, Bedroom One, Ceiling', text: 'Good. | Hairline crack to ceiling at corner above window.' }];
    const raw = JSON.stringify({ verdict: 'already recorded', source: earlier[0].source, quote: 'crack to ceiling at corner above window' });
    expect(checkEarlier(raw, earlier, 'crack', 'Crack to ceiling at corner above window')).toMatchObject({ verdict: 'already recorded', worse: 'the earlier record says "hairline"' });
    expect(checkEarlier(raw, earlier, 'crack', 'Hairline crack to ceiling')).not.toHaveProperty('worse');
  });
});
