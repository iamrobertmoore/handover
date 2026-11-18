const STOP = new Set(['and', 'the', 'of', 'to', 'room']);
export const roomTokens = (name) => new Set(name
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .split(/[^a-z0-9]+/)
    .filter((t) => t && !STOP.has(t)));
function overlap(a, b) {
    const inter = [...a].filter((t) => b.has(t)).length;
    return inter / Math.max(1, Math.min(a.size, b.size));
}
/** What part of a home a room name refers to. Clerks name rooms their own way; a combined name gives several. */
const CONCEPTS = [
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
export const roomConcepts = (name) => new Set(CONCEPTS.filter(([, re]) => re.test(name.toLowerCase())).map(([c]) => c));
/** Every room in another report that is the same part of the home. Falls back to the whole name matching. */
export function matchRooms(name, rooms) {
    const want = roomConcepts(name);
    if (want.size)
        return rooms.filter((r) => [...roomConcepts(r.name)].some((c) => want.has(c)));
    const tokens = roomTokens(name);
    return rooms.filter((r) => overlap(tokens, roomTokens(r.name)) >= 0.99);
}
export const matchRoom = (name, rooms) => matchRooms(name, rooms)[0] ?? null;
const label = (report, room, item, column) => `${report.checkOutDate?.slice(0, 4) ?? 'earlier'} ${column}, ${room.name.toLowerCase()}, ${item.name.toLowerCase()}`;
/**
 * Every earlier record that could mention a defect on this item: the same report's check-in column for the
 * item, then every item note in the matching room of each earlier report (the model decides which is the item).
 */
export function earlierRecordsFor(report, roomRef, itemRef, earlier) {
    const room = report.rooms.find((r) => r.ref === roomRef);
    const item = room?.items.find((i) => i.ref === itemRef);
    if (!room || !item)
        return [];
    const out = [];
    const useful = (t) => t.trim() && !/^please refer to supporting documents$/i.test(t.trim());
    const photosOf = (r, it) => r.photos.filter((p) => p.ref === it.ref);
    if (useful(item.atCheckIn))
        out.push({ source: `${label(report, room, item, 'check-in')}`, text: item.atCheckIn });
    for (const rep of earlier) {
        for (const match of matchRooms(room.name, rep.rooms)) {
            for (const it of match.items) {
                const text = [it.atCheckIn, it.atCheckOut].filter(useful).join(' | ');
                if (text)
                    out.push({ source: label(rep, match, it, 'report'), text, photos: photosOf(match, it) });
            }
        }
    }
    return out;
}
