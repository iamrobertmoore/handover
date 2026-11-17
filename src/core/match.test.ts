import { describe, expect, it } from 'vitest';
import type { ImportedReport, ReportRoom } from '../import/types';
import { earlierRecordsFor, matchRoom } from './match';

const room = (ref: string, name: string, items: [string, string, string, string][]): ReportRoom => ({
  ref,
  name,
  photos: [],
  items: items.map(([r, n, i, o]) => ({ ref: r, name: n, atCheckIn: i, atCheckOut: o })),
});
const report = (date: string, rooms: ReportRoom[]): ImportedReport => ({
  format: 'inventorybase', kind: 'check_out', title: 't', checkInDate: null, checkOutDate: date, rooms, unplaced: [], warnings: [],
});

const now = report('2026-09-22', [
  room('14', 'BEDROOM ONE (FRONT)', [['14.1', 'Walls', 'Chips by door frame', 'As Check In + 1x small indent behind door']]),
  room('15', 'WC', [['15.1', 'Door', 'Please refer to supporting documents', 'Scuffs']]),
]);
const before = report('2024-09-17', [
  room('12', 'BEDROOM ONE', [['12.2', 'Walls', 'Good', 'Small dent behind door to high level'], ['12.3', 'Blind', '', 'Finger marks']]),
  room('15', 'BEDROOM TWO', [['15.1', 'Walls', 'Good', 'Hooks']]),
]);

describe('matchRoom', () => {
  it('matches names that differ only by a bracketed note', () => {
    expect(matchRoom('BEDROOM ONE (FRONT)', before.rooms)?.ref).toBe('12');
  });
  it('does not confuse bedroom one with bedroom two', () => {
    expect(matchRoom('Bedroom two (rear)', before.rooms)?.ref).toBe('15');
  });
  it('returns null when no room shares the whole name', () => {
    expect(matchRoom('Kitchen', before.rooms)).toBeNull();
  });
});

describe('earlierRecordsFor', () => {
  it('lists the same report check-in column, then every item note in the matching earlier room', () => {
    const r = earlierRecordsFor(now, '14', '14.1', [before]);
    expect(r.map((x) => x.source)).toEqual(['2026 check-in, bedroom one (front), walls', '2024 report, bedroom one, walls', '2024 report, bedroom one, blind']);
    expect(r[1].text).toBe('Good | Small dent behind door to high level');
  });
  it('skips "please refer to supporting documents" and rooms with no match', () => {
    expect(earlierRecordsFor(now, '15', '15.1', [before])).toEqual([]);
  });
});
