// Check-out is a code diff of structured fields, never the model comparing two photos.
// Each photo has been read on its own; this lines the two dates up item by item.
import { marksByItem } from './note';
import { kindOf } from './vocabulary';
const key = (room, item) => `${room.trim().toLowerCase()}\u0000${item}`;
function index(readings) {
    const out = new Map();
    for (const r of readings) {
        for (const [item, marks] of marksByItem(r.note)) {
            const k = key(r.room, item);
            const e = out.get(k) ?? { room: r.room.trim(), item, photos: new Set(), marks: new Map() };
            e.photos.add(r.photoId);
            for (const m of marks)
                e.marks.set(m, (e.marks.get(m) ?? new Set()).add(r.photoId));
            out.set(k, e);
        }
    }
    return out;
}
export function diffInspections(checkIn, checkOut) {
    const a = index(checkIn);
    const b = index(checkOut);
    const lines = [];
    for (const k of new Set([...a.keys(), ...b.keys()])) {
        const before = a.get(k);
        const after = b.get(k);
        const room = (after ?? before).room;
        const item = (after ?? before).item;
        const evidence = { checkIn: [...(before?.photos ?? [])].sort(), checkOut: [...(after?.photos ?? [])].sort() };
        const beforeMarks = new Set(before?.marks.keys() ?? []);
        const afterMarks = new Set(after?.marks.keys() ?? []);
        const added = [...afterMarks]
            .filter((m) => !beforeMarks.has(m))
            .sort()
            .map((mark) => ({ mark, kind: kindOf(mark), photos: [...after.marks.get(mark)].sort() }));
        const gone = [...beforeMarks].filter((m) => !afterMarks.has(m)).sort();
        const carried = [...afterMarks].filter((m) => beforeMarks.has(m)).sort();
        const status = !before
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
