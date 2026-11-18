import { describe, expect, it } from 'vitest';
import { MARK_KINDS } from '../core/vocabulary';
import { KIND, score } from './score';
const key = [
    { photo: 'a.jpg', subject: 'room surface', clean: false, items: [{ item: 'walls', marks: ['fixing hole'], certainty: 'clear' }] },
    { photo: 'b.jpg', subject: 'room surface', clean: false, items: [{ item: 'carpet', marks: ['stain'], certainty: 'clear' }] },
    { photo: 'c.jpg', subject: 'room surface', clean: true, items: [{ item: 'walls', marks: [], certainty: 'clear' }] },
    { photo: 'd.jpg', subject: 'room surface', clean: false, items: [{ item: 'walls', marks: ['scuff'], certainty: 'faint' }] },
];
const ok = { kind: 'ok', ms: 6000 };
const run = [
    { photo: 'a.jpg', passes: [ok, ok], escalate: false, merged: { walls: [{ mark: 'fixing hole', seen: 2, of: 2 }] } },
    { photo: 'b.jpg', passes: [ok, { kind: 'timeout', ms: 20000 }], escalate: true, merged: { carpet: [] } },
    { photo: 'c.jpg', passes: [ok, ok], escalate: true, merged: { walls: [{ mark: 'hole', seen: 1, of: 2 }] } },
    { photo: 'd.jpg', passes: [ok, ok], escalate: false, merged: { walls: [] } },
];
describe('score', () => {
    const s = score(key, run);
    it('keeps the kind table in step with the app vocabulary', () => {
        expect(KIND).toEqual(MARK_KINDS);
    });
    it('counts photos with clear marks the model found, by word and by kind', () => {
        expect(s.withClearMarks).toBe(2);
        expect(s.hitStrict).toBe(1);
        expect(s.hitKind).toBe(1);
        expect(s.markRecallStrict).toEqual({ found: 1, of: 2 });
    });
    it('does not count faint marks against the model', () => {
        expect(s.perPhoto.find((p) => p.photo === 'd.jpg').keyMarks).toEqual(['(scuff)']);
    });
    it('counts a firm mark on a clean photo as a false alarm', () => {
        expect(s.falseAlarms).toBe(1);
    });
    it('reports schema validity, latency, escalations and misses caught by escalation', () => {
        expect(s.schemaValid).toBe(7);
        expect(s.calls).toBe(8);
        expect(s.medianMs).toBe(6000);
        expect(s.escalated).toBe(2);
        expect(s.missesEscalated).toEqual({ caught: 1, of: 1 });
    });
    it('fails loudly when a photo has no result', () => {
        expect(() => score(key, run.slice(1))).toThrow('no result for a.jpg');
    });
});
