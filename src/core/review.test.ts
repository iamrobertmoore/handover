import { describe, expect, it } from 'vitest';
import type { ImportedReport, ReportRoom } from '../import/types';
import type { TextModel } from '../ai/text';
import { checkLine, claimText, linesForNote, noEarlierMention, notesToRead, stateFrom, tally, UNREAD, type Check, type ClaimLine } from './review';

const room = (ref: string, name: string, items: [string, string, string, string][]): ReportRoom => ({
  ref,
  name,
  photos: [{ id: 'p1', ref: items[0]?.[0] ?? null, page: 3 }],
  items: items.map(([r, n, i, o]) => ({ ref: r, name: n, atCheckIn: i, atCheckOut: o })),
});
const report = (date: string, rooms: ReportRoom[]): ImportedReport => ({
  format: 'inventorybase', kind: 'check_out', title: 't', checkInDate: null, checkOutDate: date, rooms, unplaced: [], warnings: [],
});

const now = report('2026-09-22', [
  room('14', 'BEDROOM ONE', [
    ['14.1', 'Walls', 'Chips by door frame', 'As Check In + 1x small indent behind door'],
    ['14.2', 'Ceiling', 'Good', 'As Check In'],
    ['14.3', 'Blind', 'Good', ''],
    ['14.4', 'Door', 'Good', 'Please refer to supporting documents'],
  ]),
]);
const before = report('2024-09-17', [room('12', 'Bedroom One', [['12.2', 'Walls', 'Good', 'Small dent behind door to high level']])]);

const answers = (xs: string[], source = 'on_device'): TextModel => {
  const q = [...xs];
  return { generate: async () => ({ text: q.shift()!, source }) };
};

describe('notesToRead', () => {
  it('skips "As Check In" alone, empty cells and "refer to supporting documents"', () => {
    expect(notesToRead(now).map((n) => n.itemRef)).toEqual(['14.1']);
  });
  it('skips sections for meters, keys, alarms and summaries, and alarm items inside rooms', () => {
    const r = report('2026-09-22', [
      room('1', 'METERS', [['1.1', 'Gas', '', 'Reading: 9704.80 ft3']]),
      room('3', 'CLEANING SUMMARY', [['3.1', 'Kitchen', '', 'Clean with minimal notes.']]),
      room('9', 'KITCHEN', [['9.1', 'Smoke alarm', '', 'Did not bleep when tested.'], ['9.2', 'Worktop', 'Good', 'Burn mark by hob']]),
    ]);
    expect(notesToRead(r).map((n) => n.itemRef)).toEqual(['9.2']);
  });
  it('keeps the photos captioned with the item', () => {
    expect(notesToRead(now)[0].photos.map((p) => p.id)).toEqual(['p1']);
  });
});

describe('linesForNote', () => {
  it('makes a line for each new mark, with the earlier records for that item, and logs an on-device read', async () => {
    const log: Check[] = [];
    const model = answers([JSON.stringify({ marks: [
      { mark: 'dent', status: 'new', words: 'small indent behind door' },
      { mark: 'scuff', status: 'new', words: 'scuffs everywhere' },
    ] })]);
    const lines = await linesForNote(model, notesToRead(now)[0], now, [before], (c) => log.push(c));
    expect(lines.map((l) => [l.mark, l.words])).toEqual([['dent', 'small indent behind door']]);
    expect(lines[0].earlier.map((r) => r.source)).toEqual(["this tenancy's check-in (2026), bedroom one, walls", "earlier tenancy (2024), bedroom one, walls"]);
    expect(log).toMatchObject([{ where: 'on_device', step: 'read note', sent: 0, outcome: '1 marks' }]);
  });
  it('joins two marks of the same kind on one item into one line', async () => {
    const model = answers([JSON.stringify({ marks: [
      { mark: 'dent', status: 'new', words: '1x small indent' },
      { mark: 'dent', status: 'new', words: 'indent behind door' },
    ] })]);
    const lines = await linesForNote(model, notesToRead(now)[0], now, [before], () => {});
    expect(lines.map((l) => l.words)).toEqual(['1x small indent indent behind door']);
  });
  it('keeps one line when the model gives the same words two kinds, preferring the kind the words name', async () => {
    const model = answers([JSON.stringify({ marks: [
      { mark: 'scuff', status: 'new', words: 'small indent behind door' },
      { mark: 'dent', status: 'new', words: 'small indent behind door' },
    ] })]);
    const lines = await linesForNote(model, notesToRead(now)[0], now, [before], () => {});
    expect(lines.map((l) => l.mark)).toEqual(['dent']);
  });
  it('drops a mark whose words do not name that kind of defect', async () => {
    const model = answers([JSON.stringify({ marks: [{ mark: 'dirt', status: 'new', words: 'small indent behind door' }] })]);
    expect(await linesForNote(model, notesToRead(now)[0], now, [before], () => {})).toEqual([]);
  });
  it('tries a note twice, then keeps it as one line for a person rather than dropping it', async () => {
    const log: Check[] = [];
    const lines = await linesForNote(answers(['not json', 'not json']), notesToRead(now)[0], now, [before], (c) => log.push(c));
    expect(log).toHaveLength(2);
    expect(lines).toMatchObject([{ mark: null, words: 'As Check In + 1x small indent behind door', state: { kind: 'look', reason: UNREAD } }]);
  });
  it('uses the second read when the first one fails', async () => {
    const lines = await linesForNote(answers(['not json', JSON.stringify({ marks: [{ mark: 'dent', status: 'new', words: 'small indent behind door' }] })]), notesToRead(now)[0], now, [before], () => {});
    expect(lines.map((l) => l.mark)).toEqual(['dent']);
  });
  it('labels the check-in column with the year this tenancy began', async () => {
    const withCheckIn = { ...now, checkInDate: '2024-09-02' };
    const lines = await linesForNote(answers([JSON.stringify({ marks: [{ mark: 'dent', status: 'new', words: 'small indent behind door' }] })]), notesToRead(withCheckIn)[0], withCheckIn, [before], () => {});
    expect(lines[0].earlier[0].source).toBe("this tenancy's check-in (2024), bedroom one, walls");
  });
});

const line = (over: Partial<ClaimLine> = {}): ClaimLine => ({
  id: '14.1-0', roomRef: '14', room: 'BEDROOM ONE', itemRef: '14.1', item: 'Walls', mark: 'dent', words: 'small indent behind door',
  note: 'As Check In + 1x small indent behind door', photos: [],
  earlier: [{ source: "earlier tenancy (2024), bedroom one, walls", text: 'Good | Small dent behind door to high level' }],
  state: { kind: 'checking' }, ...over,
});

describe('checkLine', () => {
  it('strikes a line whose quote is really in an earlier record', async () => {
    const log: Check[] = [];
    const s = await checkLine(answers([JSON.stringify({ verdict: 'already recorded', source: '', quote: 'Small dent behind door' })]), line(), 'on_device', (c) => log.push(c));
    expect(s).toEqual({ kind: 'already', source: "earlier tenancy (2024), bedroom one, walls", quote: 'Small dent behind door', by: 'on_device', src: 'on_device' });
    expect(log[0]).toMatchObject({ where: 'on_device', sent: 0 });
  });
  it('asks for a person when the quote is invented', async () => {
    const s = await checkLine(answers([JSON.stringify({ verdict: 'already recorded', source: '', quote: 'dent by the window' })]), line(), 'on_device', () => {});
    expect(s.kind).toBe('look');
  });
  it('counts the characters a cloud check sends, and who consented', async () => {
    const log: Check[] = [];
    await checkLine(answers([JSON.stringify({ verdict: 'not recorded', source: '', quote: '' })], 'in_cloud'), line(), 'cloud', (c) => log.push(c), 'tenant');
    expect(log[0]).toMatchObject({ where: 'cloud', sent: claimText(line()).length, consentBy: 'tenant' });
  });
  it('lets a line stand, without asking any model, when no earlier record uses a word for that kind of defect', async () => {
    const log: Check[] = [];
    const s = await checkLine(answers([]), line({ mark: 'burn', words: 'burn mark right of hob' }), 'on_device', (c) => log.push(c));
    expect(s).toEqual({ kind: 'new', reason: 'no earlier record mentions a burn', by: 'code' });
    expect(log).toEqual([]);
  });
  it('asks the model when an earlier record mentions the same kind of defect, even somewhere else', () => {
    expect(noEarlierMention(line({ mark: 'hole', words: '3x screw holes above skirting', earlier: [{ source: 's', text: '2x plug holes at high level' }] }))).toBe(false);
  });
  it('never asks a model about a note the device could not read', async () => {
    const s = await checkLine(answers([]), line({ mark: null, state: { kind: 'look', reason: UNREAD } }), 'on_device', () => {});
    expect(s).toEqual({ kind: 'look', reason: UNREAD });
  });
  it('lets a line with no earlier record stand without asking any model', async () => {
    const log: Check[] = [];
    const s = await checkLine(answers([]), line({ earlier: [] }), 'on_device', (c) => log.push(c));
    expect(s).toEqual({ kind: 'new', reason: 'no earlier record for this item', by: 'code' });
    expect(log).toEqual([]);
  });
});

describe('stateFrom and tally', () => {
  it('turns a broken answer into a line for a person to look at', () => {
    expect(stateFrom({ verdict: 'invalid', error: 'no answer within 20000 ms', ms: 20000 }, 'on_device')).toEqual({ kind: 'look', reason: 'no usable answer (no answer within 20000 ms)' });
  });
  it('counts lines by what they show', () => {
    const t = tally([line(), line({ state: { kind: 'already', source: 's', quote: 'q', by: 'on_device' } }), line({ state: { kind: 'new', reason: 'r', by: 'cloud' } }), line({ state: { kind: 'look', reason: 'r' } }), line({ state: { kind: 'worse', source: 's', quote: 'q', by: 'on_device', why: 'w' } })]);
    expect(t).toEqual({ listed: 5, already: 1, worse: 1, stands: 1, look: 1, checking: 1 });
  });
  it('never strikes a line whose earlier record called the mark smaller', () => {
    expect(stateFrom({ verdict: 'already recorded', source: 's', quote: 'q', worse: 'the earlier record says "hairline"', ms: 1, answeredBy: 'on_device' }, 'on_device')).toEqual({
      kind: 'worse',
      source: 's',
      quote: 'q',
      by: 'on_device',
      why: 'the earlier record says "hairline"',
      src: 'on_device',
    });
  });
});

describe('checkLine in the cloud', () => {
  it('marks a line the cloud could not settle either, so it does not look untouched', async () => {
    const cloud: TextModel = { generate: async () => ({ text: JSON.stringify({ verdict: 'unclear', source: '', quote: '' }), source: 'cloud' }) };
    const l = line({ mark: 'stain', words: '3x brown stains to floor', earlier: [{ source: 'earlier tenancy (2024), living room, floor', text: 'Some marking throughout.' }] });
    expect(await checkLine(cloud, l, 'cloud', () => {}, 'tenant')).toMatchObject({ kind: 'look', reason: 'an earlier record may cover it', by: 'cloud' });
  });
});

describe('where an answer came from', () => {
  it('follows what Firebase AI Logic reports, not where it was sent', () => {
    expect(stateFrom({ verdict: 'already recorded', source: 's', quote: 'q', ms: 1, answeredBy: 'in_cloud' }, 'on_device')).toMatchObject({ by: 'cloud', src: 'in_cloud' });
    expect(stateFrom({ verdict: 'already recorded', source: 's', quote: 'q', ms: 1, answeredBy: 'on_device' }, 'cloud')).toMatchObject({ by: 'on_device', src: 'on_device' });
  });
});
