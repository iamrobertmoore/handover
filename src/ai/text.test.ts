import { describe, expect, it } from 'vitest';
import { checkClaim, checkEarlier, checkNoteMarks, notePrompt, readNote, type TextModel } from './text';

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
