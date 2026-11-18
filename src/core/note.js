// A condition note: what the model says about one photo, constrained to the closed vocabulary.
import { CONDITIONS, ITEMS, MARKS, ROOMS, isItem, isMark, isRoom } from './vocabulary';
export const MAX_ITEMS = 6;
export const MAX_MARKS = 4;
/** JSON Schema handed to the model (Chrome's responseConstraint, and the cloud model's responseSchema). */
export function noteSchema() {
    return {
        type: 'object',
        properties: {
            room: { type: 'string', enum: [...ROOMS] },
            items: {
                type: 'array',
                minItems: 1,
                maxItems: MAX_ITEMS,
                items: {
                    type: 'object',
                    properties: {
                        item: { type: 'string', enum: [...ITEMS] },
                        condition: { type: 'string', enum: [...CONDITIONS] },
                        marks: { type: 'array', maxItems: MAX_MARKS, items: { type: 'string', enum: [...MARKS] } },
                    },
                    required: ['item', 'condition', 'marks'],
                },
            },
        },
        required: ['room', 'items'],
    };
}
/**
 * Parse the model's raw text into a note. Anything outside the vocabulary is a failure, not a guess:
 * a schema failure is one of the escalation rules, so it must be detected here, never repaired silently.
 */
export function parseNote(raw) {
    let data;
    try {
        data = JSON.parse(raw);
    }
    catch {
        return { ok: false, errors: ['not valid JSON'] };
    }
    const errors = [];
    if (!data || typeof data !== 'object')
        return { ok: false, errors: ['not an object'] };
    const o = data;
    if (!isRoom(o.room))
        errors.push(`unknown room: ${String(o.room)}`);
    if (!Array.isArray(o.items) || o.items.length === 0)
        errors.push('no items');
    else if (o.items.length > MAX_ITEMS)
        errors.push(`too many items: ${o.items.length}`);
    const items = [];
    for (const [i, it] of (Array.isArray(o.items) ? o.items : []).entries()) {
        const x = (it ?? {});
        if (!isItem(x.item))
            errors.push(`item ${i}: unknown item ${String(x.item)}`);
        if (!CONDITIONS.includes(x.condition))
            errors.push(`item ${i}: unknown condition`);
        if (!Array.isArray(x.marks))
            errors.push(`item ${i}: marks missing`);
        else {
            const bad = x.marks.filter((m) => !isMark(m));
            if (bad.length)
                errors.push(`item ${i}: unknown marks ${bad.join(', ')}`);
            if (x.marks.length > MAX_MARKS)
                errors.push(`item ${i}: too many marks`);
        }
        if (errors.length === 0) {
            items.push({ item: x.item, condition: x.condition, marks: [...new Set(x.marks)] });
        }
    }
    if (errors.length)
        return { ok: false, errors };
    return { ok: true, note: { room: o.room, items } };
}
/** All marks in a note, keyed by item. Duplicated items (two "walls" entries) are merged. */
export function marksByItem(note) {
    const out = new Map();
    for (const it of note.items) {
        const s = out.get(it.item) ?? new Set();
        it.marks.forEach((m) => s.add(m));
        out.set(it.item, s);
    }
    return out;
}
