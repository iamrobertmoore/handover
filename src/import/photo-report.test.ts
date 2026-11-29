import { describe, expect, it } from 'vitest';
import type { ImageModel } from '../ai/photo-check';
import { earlierRecordsFor } from '../core/match';
import { withVia } from '../core/review';
import { agree, entryId, GATE_PROMPT, parseCheck, parseEntries, readPage, toReport, type Entry, type PageReading } from './photo-report';
import { SAMPLE_CHECK_OUT } from '../app/sample';

const hall: Entry = { room: 'Entrance Hall', item: 'Walls', atCheckIn: 'Painted white. Good condition.', atCheckOut: 'Rub marks to paintwork beside power point.' };
const sw: Entry = { room: 'Entrance Hall', item: 'Light switch', atCheckIn: 'White plastic. Working.', atCheckOut: 'Grime to wall beneath switch.' };
const invented: Entry = { room: 'Hallway', item: 'Mirror', atCheckIn: '', atCheckOut: 'small crack' };

/** A fake on-device model: answers the page check and each read from a script, in order. */
function scripted(gate: object, reads: object[]): { gate: ImageModel; read: ImageModel; calls: string[] } {
  const calls: string[] = [];
  let n = 0;
  return {
    calls,
    gate: { generate: async (p) => (calls.push(p === GATE_PROMPT ? 'gate' : 'other'), { text: JSON.stringify(gate), source: 'on_device' }) },
    read: { generate: async () => (calls.push('read'), { text: JSON.stringify(reads[n++] ?? { entries: [] }), source: 'on_device' }) },
  };
}
const page = { page: 1, name: 'p1.jpg', mimeType: 'image/jpeg', base64: 'AAAA' };
const signal = new AbortController().signal;

describe('safeguard 1: the page check', () => {
  it('drops a page that is not an inventory table without reading it', async () => {
    const m = scripted({ inventory: false, rooms: [], checkIn: '', checkOut: '' }, [{ entries: [invented] }]);
    const r = await readPage(m.gate, m.read, page, signal);
    expect(r.kept).toBe(false);
    expect(r.entries).toEqual([]);
    expect(m.calls).toEqual(['gate']);
  });
  it('drops a page the check cannot answer, rather than guess', async () => {
    const bad: ImageModel = { generate: async () => ({ text: 'not json', source: 'on_device' }) };
    const r = await readPage(bad, bad, page, signal);
    expect(r.kept).toBe(false);
  });
  it('reads only well-formed answers and dates', () => {
    expect(parseCheck('{"inventory":true,"rooms":["Hall",""],"checkIn":"2022-09-01","checkOut":"28 Aug 2024"}')).toEqual({ inventory: true, rooms: ['Hall'], checkIn: '2022-09-01', checkOut: '' });
    expect(parseCheck('{"rooms":[]}')).toBeNull();
    expect(parseEntries('{"entries":[{"room":"Hall","item":"","atCheckIn":"x","atCheckOut":""}]}')).toEqual([]);
  });
  it("drops the clerk's reference number from room and item names, not from the notes", () => {
    expect(parseEntries('{"entries":[{"room":"5 Kitchen","item":"5.2 Oven","atCheckIn":"2 shelves.","atCheckOut":"3x marks."}]}')).toEqual([
      { room: 'Kitchen', item: 'Oven', atCheckIn: '2 shelves.', atCheckOut: '3x marks.' },
    ]);
  });
});

describe('safeguard 2: two reads must agree', () => {
  it('keeps what both reads give word for word, ignoring case and punctuation, and counts the rest', () => {
    const second = [{ ...hall, atCheckOut: 'rub marks to paintwork beside power point' }, sw];
    expect(agree([hall, sw, invented], second)).toEqual({ kept: [hall, sw], dropped: 1 });
  });
  it('drops an entry whose words differ between the reads', () => {
    expect(agree([hall], [{ ...hall, atCheckOut: 'Rub marks beside power point.' }])).toEqual({ kept: [], dropped: 2 });
  });
  it('keeps a repeated entry only as often as both reads have it', () => {
    expect(agree([sw, sw], [sw]).kept).toEqual([sw]);
  });
  it('runs the check, then two reads, on an inventory page', async () => {
    const m = scripted({ inventory: true, rooms: ['Entrance Hall'], checkIn: '2022-09-01', checkOut: '2024-08-28' }, [{ entries: [hall, invented] }, { entries: [hall] }]);
    const r = await readPage(m.gate, m.read, page, signal);
    expect(m.calls).toEqual(['gate', 'read', 'read']);
    expect(r).toMatchObject({ kept: true, entries: [hall], dropped: 1 });
  });
});

describe('safeguard 3: only what a person ticked becomes the earlier record', () => {
  const readings: PageReading[] = [
    { page: 1, name: 'p1', check: { inventory: true, rooms: [], checkIn: '2022-09-01', checkOut: '2024-08-28' }, kept: true, entries: [hall, sw], dropped: 0, ms: 1 },
    { page: 2, name: 'p2', check: { inventory: true, rooms: [], checkIn: '', checkOut: '' }, kept: true, entries: [{ ...sw, item: 'Walls ' }], dropped: 0, ms: 1 },
  ];
  it('leaves out every unticked entry', () => {
    const r = toReport(readings, new Set([entryId(1, 0)]), { checkIn: '2022-09-01', checkOut: '2024-08-28' });
    expect(r.rooms.flatMap((x) => x.items.map((i) => i.name))).toEqual(['Walls']);
    expect(toReport(readings, new Set(), { checkIn: '', checkOut: '' }).rooms).toEqual([]);
  });
  it('keeps one room across pages and remembers the page of each item', () => {
    const r = toReport(readings, new Set([entryId(1, 0), entryId(1, 1), entryId(2, 0)]), { checkIn: '2022-09-01', checkOut: '2024-08-28' });
    expect(r.rooms).toHaveLength(1);
    expect(r.rooms[0].items.map((i) => i.readFrom?.page)).toEqual([1, 1, 2]);
    expect(r.format).toBe('photo');
  });
});

describe('provenance: a strike quoting a photographed page says so', () => {
  const readings: PageReading[] = [{ page: 3, name: 'p3', check: null, kept: true, entries: [hall], dropped: 0, ms: 1 }];
  const earlier = toReport(readings, new Set([entryId(3, 0)]), { checkIn: '2022-09-01', checkOut: '2024-08-28' });
  const records = earlierRecordsFor(SAMPLE_CHECK_OUT, '2', '2.1', [earlier]);
  const fromPhoto = records.find((r) => r.via)!;
  it('marks the earlier record, but keeps the prompt-facing source unchanged', () => {
    expect(fromPhoto.via).toBe('read by Gemini Nano from a photo of page 3');
    expect(fromPhoto.source).toBe('earlier tenancy (2022 to 2024), entrance hall, walls');
  });
  it('adds it to the strike, and only to a strike', () => {
    const s = withVia({ kind: 'already', source: fromPhoto.source, quote: 'Rub marks to paintwork beside power point', by: 'on_device' }, records);
    expect(s.kind === 'already' && s.source).toBe('earlier tenancy (2022 to 2024), entrance hall, walls (read by Gemini Nano from a photo of page 3)');
    expect(withVia({ kind: 'new', reason: 'x', by: 'code' }, records)).toEqual({ kind: 'new', reason: 'x', by: 'code' });
  });
});
