// An earlier report that is only on paper, or only a scan or a phone photo: Gemini Nano reads each page image on the
// device into the same rooms and items a text PDF gives. Three safeguards, because on a page that is not an inventory
// table Nano confidently invents entries (measured: 44 invented on one page of terms and conditions):
// 1. a page check: one narrow question first (is this an inventory table?), and code drops the pages that are not;
// 2. two independent reads of each kept page, and only entries both reads agree on, word for word, are kept;
// 3. a person ticks what Nano read, with the page beside it; nothing unticked becomes part of the earlier record.
// The quote check downstream then runs unchanged on the ticked words, labelled as read from a photo of the page.
import type { ImageModel } from '../ai/photo-check';
import type { ImportedReport, ReportRoom } from './types';

export interface PageImage {
  /** 1-based, in the order the pages were added. */
  page: number;
  name: string;
  mimeType: string;
  base64: string;
}

export interface Entry {
  room: string;
  item: string;
  atCheckIn: string;
  atCheckOut: string;
}

export interface PageCheck {
  inventory: boolean;
  rooms: string[];
  checkIn: string;
  checkOut: string;
}

export interface PageReading {
  page: number;
  name: string;
  check: PageCheck | null;
  /** True when the page check says it is an inventory table and the reads ran. */
  kept: boolean;
  /** The entries both reads agree on. */
  entries: Entry[];
  /** Entries only one of the two reads gave, left out. */
  dropped: number;
  ms: number;
  error?: string;
}

export const GATE_PROMPT = `This image is one page from a document about a rented home. Answer one question: is this page an
inventory or condition table, with rows that each name an item (such as walls, ceiling, floor, oven) and describe its
condition? A page of terms and conditions, a cover page, a contents page, signatures or photos only is not. If it is,
list the room headings that appear on it, in order, exactly as printed. Also give the check-in and check-out dates
printed on the page, as YYYY-MM-DD, or an empty string if none is printed.`;

export const gateSchema = () => ({
  type: 'object',
  properties: {
    inventory: { type: 'boolean' },
    rooms: { type: 'array', items: { type: 'string' } },
    checkIn: { type: 'string' },
    checkOut: { type: 'string' },
  },
  required: ['inventory', 'rooms', 'checkIn', 'checkOut'],
});

export const READ_PROMPT = `This image is one page of a property inventory or check-out report, printed as a table. Each room
has a heading row. Each item row has the item name and its condition notes: one column for the condition at check-in
and one for the condition at check-out (if the table has only one condition column, give it as atCheckOut and leave
atCheckIn empty). Transcribe every item row on the page. For each, give the room heading it sits under, the item name,
and the condition notes copied exactly as printed, word for word, with their punctuation. Do not summarise, correct or
leave out words. Do not include reference numbers, page headers or footers.`;

export const readSchema = () => ({
  type: 'object',
  properties: {
    entries: {
      type: 'array',
      items: {
        type: 'object',
        properties: { room: { type: 'string' }, item: { type: 'string' }, atCheckIn: { type: 'string' }, atCheckOut: { type: 'string' } },
        required: ['room', 'item', 'atCheckIn', 'atCheckOut'],
      },
    },
  },
  required: ['entries'],
});

/** Lower case, punctuation and runs of space folded: how two reads, or a read and a page, are compared. */
export const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
/** A room or item name without the clerk's reference number in front ("5 Kitchen", "3.1 Walls"): one read sometimes
 *  copies the number from its column, the other doesn't, and it is not part of the name. */
const name = (v: unknown) => str(v).replace(/^\d+(\.\d+)*[.)]?\s+/, '');
const date = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(str(v)) ? str(v) : '');

export function parseCheck(text: string): PageCheck | null {
  try {
    const o = JSON.parse(text) as Record<string, unknown>;
    if (typeof o.inventory !== 'boolean') return null;
    const rooms = Array.isArray(o.rooms) ? o.rooms.map(str).filter(Boolean) : [];
    return { inventory: o.inventory, rooms, checkIn: date(o.checkIn), checkOut: date(o.checkOut) };
  } catch {
    return null;
  }
}

export function parseEntries(text: string): Entry[] {
  try {
    const o = JSON.parse(text) as { entries?: unknown };
    if (!Array.isArray(o.entries)) return [];
    return o.entries
      .map((e) => e as Record<string, unknown>)
      .map((e) => ({ room: name(e.room), item: name(e.item), atCheckIn: str(e.atCheckIn), atCheckOut: str(e.atCheckOut) }))
      .filter((e) => e.item && (e.atCheckIn || e.atCheckOut));
  } catch {
    return [];
  }
}

const sameKey = (e: Entry) => [e.room, e.item, e.atCheckIn, e.atCheckOut].map(squash).join('\u0000');

/** The entries two independent reads agree on, each field the same after squash; in the first read's order. An entry
 *  either read gave without a partner in the other is dropped and counted. */
export function agree(a: Entry[], b: Entry[]): { kept: Entry[]; dropped: number } {
  const pool = new Map<string, number>();
  for (const e of b) pool.set(sameKey(e), (pool.get(sameKey(e)) ?? 0) + 1);
  const kept: Entry[] = [];
  for (const e of a) {
    const n = pool.get(sameKey(e)) ?? 0;
    if (n > 0) {
      kept.push(e);
      pool.set(sameKey(e), n - 1);
    }
  }
  return { kept, dropped: a.length - kept.length + (b.length - kept.length) };
}

/** One page: the page check, then two reads if it is an inventory table. A page the check cannot answer is dropped:
 *  better a page a person can add by hand than invented entries. */
export async function readPage(gate: ImageModel, read: ImageModel, page: PageImage, signal: AbortSignal): Promise<PageReading> {
  const t = performance.now();
  const image = { mimeType: page.mimeType, base64: page.base64 };
  const base = { page: page.page, name: page.name };
  try {
    const check = parseCheck((await gate.generate(GATE_PROMPT, image, signal)).text);
    if (!check?.inventory) return { ...base, check, kept: false, entries: [], dropped: 0, ms: Math.round(performance.now() - t) };
    const first = parseEntries((await read.generate(READ_PROMPT, image, signal)).text);
    const second = parseEntries((await read.generate(READ_PROMPT, image, signal)).text);
    const { kept, dropped } = agree(first, second);
    return { ...base, check, kept: true, entries: kept, dropped, ms: Math.round(performance.now() - t) };
  } catch (e) {
    return { ...base, check: null, kept: false, entries: [], dropped: 0, ms: Math.round(performance.now() - t), error: e instanceof Error ? e.message : String(e) };
  }
}

export const entryId = (page: number, i: number) => `${page}.${i}`;

/** The dates the pages print, the earliest check-in and latest check-out the page check found. */
export function datesOf(readings: PageReading[]): { checkIn: string; checkOut: string } {
  const ins = readings.map((r) => r.check?.checkIn ?? '').filter(Boolean).sort();
  const outs = readings.map((r) => r.check?.checkOut ?? '').filter(Boolean).sort();
  return { checkIn: ins[0] ?? '', checkOut: outs[outs.length - 1] ?? '' };
}

/**
 * The earlier report, made only of the entries a person ticked. Rooms keep the order they first appear in; a room
 * heading that runs on to the next page is one room. Each item remembers the page it was read from, so a strike that
 * quotes it says so.
 */
export function toReport(readings: PageReading[], ticked: ReadonlySet<string>, dates: { checkIn: string; checkOut: string }, title = 'Photographed report'): ImportedReport {
  const rooms: ReportRoom[] = [];
  for (const r of readings) {
    r.entries.forEach((e, i) => {
      if (!ticked.has(entryId(r.page, i))) return;
      const name = e.room || 'Unnamed room';
      let room = rooms.find((x) => squash(x.name) === squash(name));
      if (!room) {
        room = { ref: `p${rooms.length + 1}`, name, items: [], photos: [] };
        rooms.push(room);
      }
      room.items.push({ ref: `${room.ref}.${room.items.length + 1}`, name: e.item, atCheckIn: e.atCheckIn, atCheckOut: e.atCheckOut, readFrom: { page: r.page } });
    });
  }
  return {
    format: 'photo',
    kind: 'check_out',
    title,
    checkInDate: dates.checkIn || null,
    checkOutDate: dates.checkOut || null,
    rooms,
    unplaced: [],
    warnings: [],
  };
}

/** How a strike says where its quote came from when the earlier record was read from a photo. */
export const readFromLabel = (page: number) => `read by Gemini Nano from a photo of page ${page}`;
