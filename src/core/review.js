import { checkClaim, earlierPrompt, quoteMentions, readNote } from '../ai/text';
import { earlierRecordsFor } from './match';
const NOTHING_NEW = /^\s*(as check ?in|as before|as per check ?in)\s*\.?\s*$/i;
/** Sections that record readings, keys, tests or summaries rather than the condition of an item. */
const NOT_CONDITION_ROOM = /\b(meters?|keys|alarms?|weather|cleaning summary|remarks|overview|photo album|all items have been checked|declaration|signatures?)\b/i;
const NOT_CONDITION_ITEM = /\b(alarms?|detectors?|meters?|keys?|fobs?|readings?|additional items|notes:)/i;
const REFER = /^\s*please refer to supporting documents\s*\.?\s*$/i;
/** Check-out notes that could list something new. "As Check In" on its own, or an empty cell, cannot. */
export function notesToRead(report) {
    const out = [];
    for (const room of report.rooms) {
        if (NOT_CONDITION_ROOM.test(room.name))
            continue;
        for (const item of room.items) {
            if (NOT_CONDITION_ITEM.test(item.name))
                continue;
            const note = item.atCheckOut.trim();
            if (!note || NOTHING_NEW.test(note) || REFER.test(note))
                continue;
            const photos = room.photos.filter((p) => p.ref === item.ref);
            out.push({ roomRef: room.ref, room: room.name, itemRef: item.ref, item: item.name, note, photos });
        }
    }
    return out;
}
const now = () => new Date().toISOString();
/** Reads one check-out note on the device and returns a line for every defect it calls new. */
export async function linesForNote(model, n, report, earlierReports, log) {
    const r = await readNote(model, n.item.toLowerCase(), 'check-out', n.note);
    log({ where: 'on_device', step: 'read note', ms: r.ms, sent: 0, outcome: r.ok ? `${r.marks.length} marks` : r.error, at: now() });
    if (!r.ok)
        return [];
    const earlier = earlierRecordsFor(report, n.roomRef, n.itemRef, earlierReports);
    // One line per kind of mark on an item: "Grease to the oven floor. Requires cleaning." is one dirt claim.
    // The same words given two kinds ("screw holes" as hole and as fixing hole) are one defect: keep the kind whose
    // usual words appear in the text, else the first.
    const byWords = new Map();
    // A mark stands only if the clerk's words name that kind of defect: "Reading: 9704.80" is not dirt.
    const named = r.marks.filter((x) => x.status === 'new' && quoteMentions(x.mark, x.words));
    for (const m of named) {
        const key = m.words.trim().toLowerCase();
        const had = byWords.get(key);
        if (!had || (!quoteMentions(had, key) && quoteMentions(m.mark, key)))
            byWords.set(key, m.mark);
    }
    const byMark = new Map();
    for (const m of named) {
        if (byWords.get(m.words.trim().toLowerCase()) !== m.mark)
            continue;
        byMark.set(m.mark, [...(byMark.get(m.mark) ?? []), m.words]);
    }
    return [...byMark.entries()]
        .map(([mark, words], i) => ({ m: { mark, words: words.join(' ') }, i }))
        .map(({ m, i }) => ({
        id: `${n.itemRef}-${i}`,
        roomRef: n.roomRef,
        room: n.room,
        itemRef: n.itemRef,
        item: n.item,
        mark: m.mark,
        words: m.words,
        note: n.note,
        photos: n.photos,
        earlier,
        state: { kind: 'checking' },
    }));
}
/** Turns a checked answer into what the line shows. Anything the code could not confirm asks for a person. */
export function stateFrom(v, by) {
    if (v.verdict === 'already recorded')
        return { kind: 'already', source: v.source, quote: v.quote, by };
    if (v.verdict === 'not recorded')
        return { kind: 'new', reason: v.reason ?? 'not in any earlier record', by: v.reason ? 'code' : by };
    if (v.verdict === 'unclear')
        return { kind: 'look', reason: v.reason ?? 'an earlier record may cover it' };
    return { kind: 'look', reason: `no usable answer (${v.error})` };
}
/** The exact prompt a check sends: what the consent dialog shows before anything leaves the device. */
export const claimText = (line) => earlierPrompt(line.words, line.item.toLowerCase(), line.earlier);
export async function checkLine(model, line, where, log, consentBy) {
    const v = await checkClaim(model, line.words, line.item.toLowerCase(), line.earlier, where === 'cloud' ? 30_000 : 20_000, line.mark);
    const sent = where === 'cloud' && line.earlier.length ? claimText(line).length : 0;
    if (line.earlier.length)
        log({ where, step: 'check earlier records', ms: v.ms, sent, outcome: v.verdict, consentBy, at: now() });
    return stateFrom(v, where);
}
export function tally(lines) {
    const t = { listed: lines.length, already: 0, stands: 0, look: 0, checking: 0 };
    for (const l of lines) {
        if (l.state.kind === 'already')
            t.already++;
        else if (l.state.kind === 'new')
            t.stands++;
        else if (l.state.kind === 'look')
            t.look++;
        else
            t.checking++;
    }
    return t;
}
