import { describe, expect, it } from 'vitest';
import { loadSample, SAMPLE_CHECK_OUT, SAMPLE_EARLIER } from './sample';
const photos = [
    { file: 'dent-2024.jpg', report: 'earlier', ref: '8.1' },
    { file: 'dent-2026.jpg', report: 'check-out', ref: '7.1' },
    { file: 'missing.jpg', report: 'check-out', ref: '2.1' },
];
const get = async (url) => (url.endsWith('missing.jpg') ? new Response(null, { status: 404 }) : new Response(new Uint8Array([1, 2, 3])));
describe('loadSample', () => {
    it('puts each photo in its room, captioned with its item, and leaves out one it cannot fetch', async () => {
        const { target, earlier } = await loadSample(photos, get);
        expect(earlier.rooms.find((r) => r.ref === '8').photos).toMatchObject([{ ref: '8.1', bytes: new Uint8Array([1, 2, 3]) }]);
        expect(target.rooms.find((r) => r.ref === '7').photos).toMatchObject([{ ref: '7.1' }]);
        expect(target.rooms.find((r) => r.ref === '2').photos).toEqual([]);
    });
    it('runs on text alone with no photos, without changing the reports', async () => {
        const { target, earlier } = await loadSample([], get);
        expect(target.rooms.map((r) => r.items)).toEqual(SAMPLE_CHECK_OUT.rooms.map((r) => r.items));
        expect(earlier.rooms.every((r) => r.photos.length === 0)).toBe(true);
        expect(SAMPLE_EARLIER.rooms.every((r) => r.photos.length === 0)).toBe(true);
    });
});
