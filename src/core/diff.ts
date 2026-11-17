// Check-out is a code diff of structured fields, never the model comparing two photos.
// Each photo has been read on its own; this lines the two dates up item by item.
import { marksByItem, type ConditionNote } from './note';
import { kindOf, type Item, type Mark, type MarkKind } from './vocabulary';

export interface PhotoReading {
  photoId: string;
  /** The room as the report or the person names it ("Front bedroom"), not the model's guess. */
  room: string;
  note: ConditionNote;
}

export interface Evidence {
  checkIn: string[];
  checkOut: string[];
}

export interface DiffLine {
  room: string;
  item: Item;
  status: 'changed' | 'unchanged' | 'no_baseline' | 'not_rechecked';
  /** Marks at check-out that were not recorded for this item at check-in. */
  added: { mark: Mark; kind: MarkKind; photos: string[] }[];
  /** Marks recorded at check-in that no check-out photo shows. */
  gone: Mark[];
  /** Marks present on both dates: already there, so not the tenant's. */
  carried: Mark[];
  evidence: Evidence;
}

type Index = Map<string, { room: string; item: Item; photos: Set<string>; marks: Map<Mark, Set<string>> }>;

const key = (room: string, item: Item) => `${room.trim().toLowerCase()}\u0000${item}`;

function index(readings: PhotoReading[]): Index {
  const out: Index = new Map();
  for (const r of readings) {
    for (const [item, marks] of marksByItem(r.note)) {
      const k = key(r.room, item);
      const e = out.get(k) ?? { room: r.room.trim(), item, photos: new Set(), marks: new Map() };
      e.photos.add(r.photoId);
      for (const m of marks) e.marks.set(m, (e.marks.get(m) ?? new Set()).add(r.photoId));
      out.set(k, e);
    }
  }
  return out;
}

export function diffInspections(checkIn: PhotoReading[], checkOut: PhotoReading[]): DiffLine[] {
  const a = index(checkIn);
  const b = index(checkOut);
  const lines: DiffLine[] = [];
  for (const k of new Set([...a.keys(), ...b.keys()])) {
    const before = a.get(k);
    const after = b.get(k);
    const room = (after ?? before)!.room;
    const item = (after ?? before)!.item;
    const evidence = { checkIn: [...(before?.photos ?? [])].sort(), checkOut: [...(after?.photos ?? [])].sort() };
    const beforeMarks = new Set(before?.marks.keys() ?? []);
    const afterMarks = new Set(after?.marks.keys() ?? []);
    const added = [...afterMarks]
      .filter((m) => !beforeMarks.has(m))
      .sort()
      .map((mark) => ({ mark, kind: kindOf(mark), photos: [...after!.marks.get(mark)!].sort() }));
    const gone = [...beforeMarks].filter((m) => !afterMarks.has(m)).sort();
    const carried = [...afterMarks].filter((m) => beforeMarks.has(m)).sort();
    const status: DiffLine['status'] = !before
      ? 'no_baseline'
      : !after
        ? 'not_rechecked'
        : added.length > 0
          ? 'changed'
          : 'unchanged';
    lines.push({ room, item, status, added, gone, carried, evidence });
  }
  const order = { changed: 0, no_baseline: 1, not_rechecked: 2, unchanged: 3 };
  return lines.sort((x, y) => order[x.status] - order[y.status] || x.room.localeCompare(y.room) || x.item.localeCompare(y.item));
}
