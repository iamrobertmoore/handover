// Lining up the same room across reports from different dates and clerks. Plain code: room names
// differ only by decoration ("BEDROOM ONE (FRONT)" against "Bedroom one"), so no model is needed here.
import type { ImportedReport, ReportItem, ReportRoom } from '../import/types';
import type { EarlierRecord } from '../ai/text';
import { readFromLabel } from '../import/photo-report';

const STOP = new Set(['and', 'the', 'of', 'to', 'room']);
export const roomTokens = (name: string) =>
  new Set(
    name
      .toLowerCase()
      .replace(/\(.*?\)/g, ' ')
      .split(/[^a-z0-9]+/)
      .filter((t) => t && !STOP.has(t)),
  );

function overlap(a: Set<string>, b: Set<string>) {
  const inter = [...a].filter((t) => b.has(t)).length;
  return inter / Math.max(1, Math.min(a.size, b.size));
}

/** What part of a home a room name refers to. Clerks name rooms their own way; a combined name gives several. */
const CONCEPTS: [string, RegExp][] = [
  ['bedroom 1', /\bbed ?room ?(one|1)\b/],
  ['bedroom 2', /\bbed ?room ?(two|2)\b/],
  ['bedroom 3', /\bbed ?room ?(three|3)\b/],
  ['living', /\b(lounge|reception|living|sitting)\b/],
  ['kitchen', /\bkitchen/],
  ['wc', /\b(wc|w\.c|toilet|cloakroom)\b/],
  ['bathroom', /\bbath ?room|\bshower ?room|\bensuite|\ben-suite/],
  ['balcony', /\b(balcony|terrace|patio)\b/],
  ['stairs', /\b(stair|staircase|stairs|landing)\b/],
  ['hall', /\b(hall|hallway|entrance|front door)\b/],
];
export const roomConcepts = (name: string) => new Set(CONCEPTS.filter(([, re]) => re.test(name.toLowerCase())).map(([c]) => c));

/** Every room in another report that is the same part of the home. Falls back to the whole name matching. */
export function matchRooms(name: string, rooms: ReportRoom[]): ReportRoom[] {
  const want = roomConcepts(name);
  if (want.size) return rooms.filter((r) => [...roomConcepts(r.name)].some((c) => want.has(c)));
  const tokens = roomTokens(name);
  return rooms.filter((r) => overlap(tokens, roomTokens(r.name)) >= 0.99);
}

export const matchRoom = (name: string, rooms: ReportRoom[]): ReportRoom | null => matchRooms(name, rooms)[0] ?? null;

const yearOf = (d: string | null | undefined) => d?.slice(0, 4) || null;

/** The years a report covers: "2022 to 2024" for a tenancy, or one year. */
export function span(report: ImportedReport) {
  const a = yearOf(report.checkInDate);
  const b = yearOf(report.checkOutDate);
  return a && b && a !== b ? `${a} to ${b}` : (b ?? a ?? 'undated');
}

/** Says which tenancy a record comes from, so nobody mistakes the check-in for the report before it. */
const label = (report: ImportedReport, room: ReportRoom, item: ReportItem, column: 'check-in' | 'report') => {
  const where = `${room.name.toLowerCase()}, ${item.name.toLowerCase()}`;
  if (column === 'check-in') return `this tenancy's check-in (${yearOf(report.checkInDate ?? report.checkOutDate) ?? 'undated'}), ${where}`;
  return `earlier tenancy (${span(report)}), ${where}`;
};

/**
 * Every earlier record that could mention a defect on this item: the same report's check-in column for the
 * item, then every item note in the matching room of each earlier report (the model decides which is the item).
 */
export function earlierRecordsFor(report: ImportedReport, roomRef: string, itemRef: string, earlier: ImportedReport[]): EarlierRecord[] {
  const room = report.rooms.find((r) => r.ref === roomRef);
  const item = room?.items.find((i) => i.ref === itemRef);
  if (!room || !item) return [];
  const out: EarlierRecord[] = [];
  const useful = (t: string) => t.trim() && !/^please refer to supporting documents$/i.test(t.trim());
  const photosOf = (r: ReportRoom, it: ReportItem) => r.photos.filter((p) => p.ref === it.ref);
  if (useful(item.atCheckIn)) out.push({ source: `${label(report, room, item, 'check-in')}`, text: item.atCheckIn });
  for (const rep of earlier) {
    for (const match of matchRooms(room.name, rep.rooms)) {
      for (const it of match.items) {
        const text = [it.atCheckIn, it.atCheckOut].filter(useful).join(' | ');
        if (text) out.push({ source: label(rep, match, it, 'report'), text, photos: photosOf(match, it), ...(it.readFrom ? { via: readFromLabel(it.readFrom.page) } : {}) });
      }
    }
  }
  return out;
}
