// A condition note: what the model says about one photo, constrained to the closed vocabulary.
import { CONDITIONS, ITEMS, MARKS, ROOMS, isItem, isMark, isRoom, type Condition, type Item, type Mark, type Room } from './vocabulary';

export interface NoteItem {
  item: Item;
  condition: Condition;
  marks: Mark[];
}

export interface ConditionNote {
  room: Room;
  items: NoteItem[];
}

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
  } as const;
}

export type ParseResult = { ok: true; note: ConditionNote } | { ok: false; errors: string[] };

/**
 * Parse the model's raw text into a note. Anything outside the vocabulary is a failure, not a guess:
 * a schema failure is one of the escalation rules, so it must be detected here, never repaired silently.
 */
export function parseNote(raw: string): ParseResult {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, errors: ['not valid JSON'] };
  }
  const errors: string[] = [];
  if (!data || typeof data !== 'object') return { ok: false, errors: ['not an object'] };
  const o = data as { room?: unknown; items?: unknown };
  if (!isRoom(o.room)) errors.push(`unknown room: ${String(o.room)}`);
  if (!Array.isArray(o.items) || o.items.length === 0) errors.push('no items');
  else if (o.items.length > MAX_ITEMS) errors.push(`too many items: ${o.items.length}`);
  const items: NoteItem[] = [];
  for (const [i, it] of (Array.isArray(o.items) ? o.items : []).entries()) {
    const x = (it ?? {}) as { item?: unknown; condition?: unknown; marks?: unknown };
    if (!isItem(x.item)) errors.push(`item ${i}: unknown item ${String(x.item)}`);
    if (!(CONDITIONS as readonly unknown[]).includes(x.condition)) errors.push(`item ${i}: unknown condition`);
    if (!Array.isArray(x.marks)) errors.push(`item ${i}: marks missing`);
    else {
      const bad = x.marks.filter((m) => !isMark(m));
      if (bad.length) errors.push(`item ${i}: unknown marks ${bad.join(', ')}`);
      if (x.marks.length > MAX_MARKS) errors.push(`item ${i}: too many marks`);
    }
    if (errors.length === 0) {
      items.push({ item: x.item as Item, condition: x.condition as Condition, marks: [...new Set(x.marks as Mark[])] });
    }
  }
  if (errors.length) return { ok: false, errors };
  return { ok: true, note: { room: o.room as Room, items } };
}

/** All marks in a note, keyed by item. Duplicated items (two "walls" entries) are merged. */
export function marksByItem(note: ConditionNote): Map<Item, Set<Mark>> {
  const out = new Map<Item, Set<Mark>>();
  for (const it of note.items) {
    const s = out.get(it.item) ?? new Set<Mark>();
    it.marks.forEach((m) => s.add(m));
    out.set(it.item, s);
  }
  return out;
}
