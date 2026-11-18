import { describe, expect, it } from 'vitest';
import { readPhoto } from './read';
const image = { base64: 'AAAA', mimeType: 'image/jpeg' };
const answer = (marks) => JSON.stringify({ room: 'bedroom', items: [{ item: 'walls', condition: 'fair', marks }] });
/** A fake model that returns scripted answers in order, or hangs until aborted. */
function scripted(steps) {
    const queue = [...steps];
    const m = {
        aborted: 0,
        async read(_img, signal) {
            const step = queue.shift();
            if (step instanceof Error)
                throw step;
            if (step === 'hang') {
                return new Promise((_, reject) => signal.addEventListener('abort', () => (m.aborted++, reject(new Error('aborted')))));
            }
            return { text: step, source: 'on_device' };
        },
    };
    return m;
}
describe('readPhoto', () => {
    it('runs two passes and keeps the photo on the device when they agree', async () => {
        const r = await readPhoto(scripted([answer(['fixing hole']), answer(['fixing hole'])]), image);
        expect(r.passes.map((p) => p.kind)).toEqual(['ok', 'ok']);
        expect(r.decision.escalate).toBe(false);
    });
    it('escalates when the two passes disagree on a firm mark', async () => {
        const r = await readPhoto(scripted([answer(['fixing hole']), answer([])]), image);
        expect(r.decision.reasons[0]).toMatchObject({ rule: 'passes_disagree' });
    });
    it('stops a runaway pass at the time limit and aborts the model call', async () => {
        const m = scripted(['hang', answer([])]);
        const r = await readPhoto(m, image, { timeoutMs: 30 });
        expect(r.passes[0].kind).toBe('timeout');
        expect(m.aborted).toBe(1);
        expect(r.decision.escalate).toBe(true);
    });
    it('treats prose instead of JSON as a schema failure', async () => {
        const r = await readPhoto(scripted(['The wall has a hole.', answer(['hole'])]), image);
        expect(r.passes[0]).toMatchObject({ kind: 'schema' });
        expect(r.decision.reasons[0].rule).toBe('schema_failure');
    });
    it('records a model error without throwing', async () => {
        const r = await readPhoto(scripted([new Error('model busy'), answer([])]), image);
        expect(r.passes[0]).toMatchObject({ kind: 'error', message: 'model busy' });
    });
    it('passes flags through to the rules', async () => {
        const r = await readPhoto(scripted([answer([]), answer([])]), image, { flags: [{ item: 'walls', text: 'rawl plug left of window' }] });
        expect(r.decision.reasons).toEqual([{ rule: 'flagged_without_marks', item: 'walls', flag: 'rawl plug left of window' }]);
    });
});
