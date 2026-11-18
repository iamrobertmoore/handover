import { describe as group, expect, it } from 'vitest';
import { arrange, describe, formatDate } from './load';
import { SAMPLE_CHECK_OUT, SAMPLE_EARLIER } from './sample';
group('arrange', () => {
    it('puts the newest report under review and the rest as earlier records', () => {
        const a = arrange([{ name: 'old.pdf', report: SAMPLE_EARLIER }, { name: 'new.pdf', report: SAMPLE_CHECK_OUT }]);
        expect(a?.target.name).toBe('new.pdf');
        expect(a?.earlier.map((l) => l.name)).toEqual(['old.pdf']);
    });
    it('ignores a file with no rooms', () => {
        expect(arrange([{ name: 'x.pdf', report: { ...SAMPLE_EARLIER, rooms: [] } }])).toBeNull();
    });
});
group('describe and formatDate', () => {
    it('summarises a report', () => {
        expect(describe(SAMPLE_CHECK_OUT)).toBe('6 rooms, 12 items');
    });
    it('writes dates the British way', () => {
        expect(formatDate('2026-09-18')).toBe('18 Sept 2026');
        expect(formatDate(null)).toBe('no date');
    });
});
