// Lining up the same room across reports from different dates and clerks. Plain code: room names
// differ only by decoration ("BEDROOM ONE (FRONT)" against "Bedroom one"), so no model is needed here.
import type { ImportedReport, ReportItem, ReportRoom } from '../import/types';
import type { EarlierRecord } from '../ai/text';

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

/** The best-matching room in another report, or null if nothing shares enough of the name. */
export function matchRoom(name: string, rooms: ReportRoom[]): ReportRoom | null {
  const want = roomTokens(name);
  let best: ReportRoom | null = null;
  let bestScore = 0;
  for (const r of rooms) {
    const s = overlap(want, roomTokens(r.name));
    if (s > bestScore) [best, bestScore] = [r, s];
  }
  return bestScore >= 0.99 ? best : null;
}

const label = (report: ImportedReport, room: ReportRoom, item: ReportItem, column: string) =>
  `${report.checkOutDate?.slice(0, 4) ?? 'earlier'} ${column}, ${room.name.toLowerCase()}, ${item.name.toLowerCase()}`;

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
  if (useful(item.atCheckIn)) out.push({ source: `${label(report, room, item, 'check-in')}`, text: item.atCheckIn });
  for (const rep of earlier) {
    const match = matchRoom(room.name, rep.rooms);
    if (!match) continue;
    for (const it of match.items) {
      const text = [it.atCheckIn, it.atCheckOut].filter(useful).join(' | ');
      if (text) out.push({ source: label(rep, match, it, 'report'), text });
    }
  }
  return out;
}
