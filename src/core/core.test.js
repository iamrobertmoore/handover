import { describe, expect, it } from 'vitest';
import { diffInspections } from './diff';
import { decide, explain } from './escalation';
import { recordConsent, summarise } from './ledger';
import { noteSchema, parseNote } from './note';
import { ITEMS, MARKS, ROOMS, isFirmMark, kindOf } from './vocabulary';
const note = (items, room = 'bedroom') => ({ room, items: items.map(([item, marks]) => ({ item, condition: 'good', marks })) });
const ok = (n) => ({ kind: 'ok', note: n, ms: 5000 });
const reading = (photoId, room, items) => ({ photoId, room, note: note(items) });
describe('vocabulary', () => {
    it('has no duplicates', () => {
        for (const list of [ROOMS, ITEMS, MARKS])
            expect(new Set(list).size).toBe(list.length);
    });
    it('classifies fixings and damage as firm, wear and dirt as soft', () => {
        expect(isFirmMark('fixing hole')).toBe(true);
        expect(isFirmMark('crack')).toBe(true);
        expect(isFirmMark('scuff')).toBe(false);
        expect(isFirmMark('dirt')).toBe(false);
        expect(kindOf('adhesive residue')).toBe('cleaning');
    });
});
describe('noteSchema', () => {
    it('constrains every field to the vocabulary', () => {
        const s = noteSchema();
        expect(s.properties.room.enum).toEqual([...ROOMS]);
        expect(s.properties.items.items.properties.marks.items.enum).toEqual([...MARKS]);
        expect(s.properties.items.maxItems).toBe(6);
    });
});
describe('parseNote', () => {
    it('accepts a valid note and de-duplicates marks', () => {
        const r = parseNote(JSON.stringify({ room: 'kitchen', items: [{ item: 'walls', condition: 'fair', marks: ['scuff', 'scuff'] }] }));
        expect(r.ok && r.note.items[0].marks).toEqual(['scuff']);
    });
    it('rejects text that is not JSON', () => {
        expect(parseNote('The wall looks fine.')).toEqual({ ok: false, errors: ['not valid JSON'] });
    });
    it('rejects a mark outside the vocabulary instead of guessing', () => {
        const r = parseNote(JSON.stringify({ room: 'kitchen', items: [{ item: 'walls', condition: 'fair', marks: ['smudge'] }] }));
        expect(r.ok).toBe(false);
        expect(!r.ok && r.errors[0]).toContain('smudge');
    });
    it('rejects an unknown room, an unknown item and an empty list', () => {
        expect(parseNote(JSON.stringify({ room: 'attic', items: [{ item: 'walls', condition: 'good', marks: [] }] })).ok).toBe(false);
        expect(parseNote(JSON.stringify({ room: 'kitchen', items: [{ item: 'chandelier', condition: 'good', marks: [] }] })).ok).toBe(false);
        expect(parseNote(JSON.stringify({ room: 'kitchen', items: [] })).ok).toBe(false);
    });
    it('rejects more items than the schema allows', () => {
        const items = Array.from({ length: 7 }, () => ({ item: 'walls', condition: 'good', marks: [] }));
        expect(parseNote(JSON.stringify({ room: 'kitchen', items })).ok).toBe(false);
    });
});
describe('decide (escalation rules)', () => {
    it('keeps a photo on the device when two passes agree on the firm marks', () => {
        const d = decide([ok(note([['walls', ['fixing hole', 'scuff']]])), ok(note([['walls', ['fixing hole']]]))]);
        expect(d.escalate).toBe(false);
        expect(d.merged.get('walls')).toEqual([
            { mark: 'fixing hole', seen: 2, of: 2 },
            { mark: 'scuff', seen: 1, of: 2 },
        ]);
    });
    it('ignores disagreement on soft marks such as dirt and wear', () => {
        expect(decide([ok(note([['carpet', ['dirt']]])), ok(note([['carpet', ['wear']]]))]).escalate).toBe(false);
    });
    it('escalates when the passes disagree on a firm mark', () => {
        const d = decide([ok(note([['walls', ['fixing hole']]])), ok(note([['walls', []]]))]);
        expect(d.reasons).toEqual([{ rule: 'passes_disagree', item: 'walls', marks: ['fixing hole'] }]);
    });
    it('escalates on a schema failure, a timeout or an error', () => {
        expect(decide([{ kind: 'schema', errors: ['not valid JSON'], ms: 900 }]).reasons[0].rule).toBe('schema_failure');
        expect(decide([ok(note([['walls', []]])), { kind: 'timeout', ms: 20000 }]).escalate).toBe(true);
        expect(decide([{ kind: 'error', message: 'model busy', ms: 1 }]).escalate).toBe(true);
    });
    it('escalates when a person flagged an item and the model saw nothing on it', () => {
        const d = decide([ok(note([['walls', []]])), ok(note([['walls', []]]))], [{ item: 'walls', text: '1x fitment hole' }]);
        expect(d.reasons).toEqual([{ rule: 'flagged_without_marks', item: 'walls', flag: '1x fitment hole' }]);
    });
    it('does not escalate a flag the model confirmed', () => {
        const d = decide([ok(note([['walls', ['fixing hole']]])), ok(note([['walls', ['fixing hole']]]))], [{ item: 'walls', text: 'holes' }]);
        expect(d.escalate).toBe(false);
    });
    it('explains every rule in plain words', () => {
        expect(explain({ rule: 'passes_disagree', item: 'walls', marks: ['crack'] })).toBe('Two on-device reads disagree about crack on the walls.');
        expect(explain({ rule: 'flagged_without_marks', item: 'carpet', flag: 'stain by bed' })).toContain('"stain by bed"');
        expect(explain({ rule: 'schema_failure', detail: 'not valid JSON' })).toContain('not valid JSON');
    });
});
describe('diffInspections', () => {
    const checkIn = [
        reading('in-1', 'Front bedroom', [['walls', ['scuff']], ['carpet', []]]),
        reading('in-2', 'Kitchen', [['worktop', ['stain']]]),
    ];
    const checkOut = [
        reading('out-1', 'Front bedroom', [['walls', ['scuff', 'fixing hole']], ['carpet', []]]),
        reading('out-2', 'front bedroom ', [['walls', ['fixing hole']]]),
        reading('out-3', 'Kitchen', [['worktop', []]]),
        reading('out-4', 'Bathroom', [['tiles', ['crack']]]),
    ];
    const lines = diffInspections(checkIn, checkOut);
    const line = (room, item) => lines.find((l) => l.room.toLowerCase() === room.toLowerCase() && l.item === item);
    it('reports a new mark with every check-out photo that shows it', () => {
        const l = line('Front bedroom', 'walls');
        expect(l.status).toBe('changed');
        expect(l.added).toEqual([{ mark: 'fixing hole', kind: 'fixing', photos: ['out-1', 'out-2'] }]);
        expect(l.carried).toEqual(['scuff']);
        expect(l.evidence).toEqual({ checkIn: ['in-1'], checkOut: ['out-1', 'out-2'] });
    });
    it('treats a mark already there at check-in as carried, not new', () => {
        expect(line('Front bedroom', 'walls').added.map((a) => a.mark)).not.toContain('scuff');
    });
    it('reports marks that are gone (cleaned or repaired)', () => {
        expect(line('Kitchen', 'worktop')).toMatchObject({ status: 'unchanged', gone: ['stain'], added: [] });
    });
    it('never attributes a mark on an item with no check-in photo', () => {
        expect(line('Bathroom', 'tiles').status).toBe('no_baseline');
    });
    it('lists changed lines first', () => {
        expect(lines[0].status).toBe('changed');
        expect(lines.at(-1).status).toBe('unchanged');
    });
    it('flags items photographed at check-in but not at check-out', () => {
        const l = diffInspections([reading('in-9', 'Hall', [['door', []]])], []);
        expect(l[0].status).toBe('not_rechecked');
    });
});
describe('ledger', () => {
    const reasons = [{ rule: 'passes_disagree', item: 'walls', marks: ['crack'] }];
    const entries = [
        { photoId: 'p1', room: 'Kitchen', route: { where: 'on_device' } },
        { photoId: 'p2', room: 'Kitchen', route: { where: 'on_device' } },
        { photoId: 'p3', room: 'Kitchen', route: { where: 'awaiting_consent', reasons } },
    ];
    it('counts what stayed on the device and says why anything did not', () => {
        const [k] = summarise(entries);
        expect(k).toMatchObject({ room: 'Kitchen', onDevice: 2, awaitingConsent: 1, sentWithConsent: 0 });
        expect(k.why).toEqual(['p3: Two on-device reads disagree about crack on the walls.']);
    });
    it('only sends a photo to the cloud after someone consents, and records who', () => {
        const sent = recordConsent(entries[2], 'tenant', true, '2026-11-17T18:00:00Z');
        expect(sent.route).toMatchObject({ where: 'cloud', consentBy: 'tenant' });
        const kept = recordConsent(entries[2], 'tenant', false, '2026-11-17T18:00:00Z');
        expect(kept.route.where).toBe('kept_on_device');
        expect(() => recordConsent(entries[0], 'tenant', true, 'now')).toThrow();
    });
});
