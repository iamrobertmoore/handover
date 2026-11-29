// Turning dropped PDFs into one report under review plus the earlier ones. Everything happens in the browser.
import type { ImportedReport } from '../import/types';

export interface Loaded {
  name: string;
  report: ImportedReport;
  /** A report read from photos of its pages: always an earlier record, never the one under review. */
  earlierOnly?: boolean;
}

const dateOf = (r: ImportedReport) => r.checkOutDate ?? r.checkInDate ?? '';

/** The newest report is the one under review; every older one is an earlier record. */
export function arrange(loaded: Loaded[]): { target: Loaded; earlier: Loaded[] } | null {
  const usable = loaded.filter((l) => l.report.rooms.some((r) => r.items.length));
  const candidates = usable.filter((l) => !l.earlierOnly);
  if (!candidates.length) return null;
  const sorted = [...candidates].sort((a, b) => dateOf(b.report).localeCompare(dateOf(a.report)));
  return { target: sorted[0], earlier: [...sorted.slice(1), ...usable.filter((l) => l.earlierOnly)] };
}

export const year = (r: ImportedReport) => dateOf(r).slice(0, 4) || 'undated';

export function describe(r: ImportedReport) {
  const items = r.rooms.reduce((n, room) => n + room.items.length, 0);
  const photos = r.rooms.reduce((n, room) => n + room.photos.length, 0);
  return `${r.rooms.length} rooms, ${items} items${photos ? `, ${photos} photos` : ''}`;
}

export function formatDate(iso: string | null) {
  if (!iso) return 'no date';
  const d = new Date(`${iso}T12:00:00Z`);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}
