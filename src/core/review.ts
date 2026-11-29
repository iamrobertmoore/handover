// The review: every defect a check-out report lists as new becomes a line, and each line is checked against the
// earlier records of the same item. The model reads and compares text; code decides what a line shows.
import type { ImportedReport, ReportPhoto } from '../import/types';
import { checkClaim, earlierPrompt, notePrompt, quoteMentions, readNote, type EarlierRecord, type TextModel } from '../ai/text';
import type { Mark } from './vocabulary';
import { earlierRecordsFor } from './match';
import type { PhotoCheck } from '../ai/photo-check';

export type Where = 'on_device' | 'cloud';

/** One model call, as both parties see it in the ledger. */
export interface Check {
  where: Where;
  step: 'read note' | 'check earlier records' | 'second opinion' | 'photo check' | 'explain match' | 'write case';
  ms: number;
  /** Characters of report text that left this device: 0 for every on-device call. */
  sent: number;
  outcome: string;
  consentBy?: string;
  at: string;
}

export type LineState =
  | { kind: 'checking' }
  | { kind: 'already'; source: string; quote: string; by: Where; src?: string }
  /** An earlier record has the mark, but smaller, lighter or fewer: never struck, since it may have got worse. */
  | { kind: 'worse'; source: string; quote: string; by: Where; why: string; src?: string }
  | { kind: 'new'; reason: string; by: Where | 'code'; src?: string }
  | { kind: 'look'; reason: string; by?: Where; src?: string };
// `src` is where Firebase AI Logic says the answer came from (the response's inferenceSource), kept beside the line.

export interface ClaimLine {
  /** "Why is this the same mark?": the model's one sentence, checked by code, on a struck or kept-open line. */
  match?: { sentence: string; src: string; ms: number };
  /** The photo check, when the check-out and an earlier report both have a photo of the item. A second signal only. */
  photo?: PhotoCheck;
  id: string;
  roomRef: string;
  room: string;
  itemRef: string;
  item: string;
  /** Null only for a note the device could not read: the whole note then stands as one line for a person. */
  mark: Mark | null;
  /** The clerk's words for this defect, from the check-out note. */
  words: string;
  note: string;
  photos: ReportPhoto[];
  earlier: EarlierRecord[];
  state: LineState;
}

const NOTHING_NEW = /^\s*(as check ?in|as before|as per check ?in)\s*\.?\s*$/i;
/** Sections that record readings, keys, tests or summaries rather than the condition of an item. */
const NOT_CONDITION_ROOM = /\b(meters?|keys|alarms?|weather|cleaning summary|remarks|overview|photo album|all items have been checked|declaration|signatures?)\b/i;
const NOT_CONDITION_ITEM = /\b(alarms?|detectors?|meters?|keys?|fobs?|readings?|additional items|notes:)/i;
const REFER = /^\s*please refer to supporting documents\s*\.?\s*$/i;

/** Check-out notes that could list something new. "As Check In" on its own, or an empty cell, cannot. */
export function notesToRead(report: ImportedReport) {
  const out: { roomRef: string; room: string; itemRef: string; item: string; note: string; photos: ReportPhoto[] }[] = [];
  for (const room of report.rooms) {
    if (NOT_CONDITION_ROOM.test(room.name)) continue;
    for (const item of room.items) {
      if (NOT_CONDITION_ITEM.test(item.name)) continue;
      const note = item.atCheckOut.trim();
      if (!note || NOTHING_NEW.test(note) || REFER.test(note)) continue;
      const photos = room.photos.filter((p) => p.ref === item.ref);
      out.push({ roomRef: room.ref, room: room.name, itemRef: item.ref, item: item.name, note, photos });
    }
  }
  return out;
}

const now = () => new Date().toISOString();

/** Reads one check-out note on the device and returns a line for every defect it calls new. */
export async function linesForNote(
  model: TextModel,
  n: ReturnType<typeof notesToRead>[number],
  report: ImportedReport,
  earlierReports: ImportedReport[],
  log: (c: Check) => void,
  where: Where = 'on_device',
  consentBy?: string,
): Promise<ClaimLine[]> {
  const sent = where === 'cloud' ? notePrompt(n.item.toLowerCase(), 'check-out', n.note).length : 0;
  const read = async () => {
    const r = await readNote(model, n.item.toLowerCase(), 'check-out', n.note);
    log({ where, step: 'read note', ms: r.ms, sent, outcome: r.ok ? `${r.marks.length} marks` : r.error, consentBy, at: now() });
    return r;
  };
  // The first call after the model loads can be slow: one retry before a note is given up on.
  let r = await read();
  if (!r.ok) r = await read();
  const earlier = earlierRecordsFor(report, n.roomRef, n.itemRef, earlierReports);
  const base = { roomRef: n.roomRef, room: n.room, itemRef: n.itemRef, item: n.item, note: n.note, photos: n.photos, earlier };
  // A note the device could not read never disappears: it stays as one line for a person to read.
  if (!r.ok) return [{ ...base, id: `${n.itemRef}-unread`, mark: null, words: n.note, state: { kind: 'look', reason: UNREAD } }];
  // One line per kind of mark on an item: "Grease to the oven floor. Requires cleaning." is one dirt claim.
  // The same words given two kinds ("screw holes" as hole and as fixing hole) are one defect: keep the kind whose
  // usual words appear in the text, else the first.
  const byWords = new Map<string, Mark>();
  // A mark stands only if the clerk's words name that kind of defect: "Reading: 9704.80" is not dirt.
  const named = r.marks.filter((x) => x.status === 'new' && quoteMentions(x.mark, x.words));
  for (const m of named) {
    const key = m.words.trim().toLowerCase();
    const had = byWords.get(key);
    if (!had || (!quoteMentions(had, key) && quoteMentions(m.mark, key))) byWords.set(key, m.mark);
  }
  const byMark = new Map<Mark, string[]>();
  for (const m of named) {
    if (byWords.get(m.words.trim().toLowerCase()) !== m.mark) continue;
    byMark.set(m.mark, [...(byMark.get(m.mark) ?? []), m.words]);
  }
  return [...byMark.entries()]
    .map(([mark, words], i) => ({ m: { mark, words: words.join(' ') }, i }))
    .map(({ m, i }) => ({ ...base, id: `${n.itemRef}-${i}`, mark: m.mark, words: m.words, state: { kind: 'checking' } as const }));
}

/** Turns a checked answer into what the line shows. Anything the code could not confirm asks for a person. */
export function stateFrom(
  v: Awaited<ReturnType<typeof checkClaim>>,
  asked: Where,
): LineState {
  // Where the answer really came from, as the SDK reports it, wins over where it was sent.
  const said = 'answeredBy' in v && typeof v.answeredBy === 'string' ? v.answeredBy : undefined;
  const by: Where = said?.startsWith('in_cloud') ? 'cloud' : said?.startsWith('on_device') ? 'on_device' : asked;
  const src = said ? { src: said } : {};
  return withSrc(stateOf(v, by), src);
}

const withSrc = (s: LineState, src: { src?: string }): LineState => (s.kind === 'checking' ? s : { ...s, ...src });

/** A quote from a record that was read from a photo says so in its source, wherever the strike is shown or shared. */
export function withVia(s: LineState, earlier: { source: string; via?: string }[]): LineState {
  if (s.kind !== 'already' && s.kind !== 'worse') return s;
  const via = earlier.find((r) => r.source === s.source)?.via;
  return via ? { ...s, source: `${s.source} (${via})` } : s;
}

function stateOf(v: Awaited<ReturnType<typeof checkClaim>>, by: Where): LineState {
  if (v.verdict === 'already recorded')
    return v.worse ? { kind: 'worse', source: v.source, quote: v.quote, by, why: v.worse } : { kind: 'already', source: v.source, quote: v.quote, by };
  if (v.verdict === 'not recorded') return { kind: 'new', reason: v.reason ?? 'not in any earlier record', by: v.reason ? 'code' : by };
  if (v.verdict === 'unclear') return { kind: 'look', reason: v.reason ?? 'an earlier record may cover it' };
  return { kind: 'look', reason: `no usable answer (${v.error})` };
}

/** The exact prompt a check sends: what the consent dialog shows before anything leaves the device. */
export const claimText = (line: ClaimLine) => earlierPrompt(line.words, line.item.toLowerCase(), line.earlier);

export const UNREAD = 'the on-device model could not read this note';

/** Code decides before any model is asked: a line stands when no earlier record for the item uses a word for that
 *  kind of defect. A quote is the only way a line is struck, and there can be no quote here. */
export const noEarlierMention = (line: ClaimLine) =>
  line.mark !== null && line.earlier.length > 0 && !line.earlier.some((r) => quoteMentions(line.mark!, r.text));

export async function checkLine(model: TextModel, line: ClaimLine, where: Where, log: (c: Check) => void, consentBy?: string): Promise<LineState> {
  if (line.mark === null) return { kind: 'look', reason: UNREAD };
  if (noEarlierMention(line)) return { kind: 'new', reason: `no earlier record mentions a ${line.mark}`, by: 'code' };
  const v = await checkClaim(model, line.words, line.item.toLowerCase(), line.earlier, where === 'cloud' ? 30_000 : 20_000, line.mark);
  const said = 'answeredBy' in v ? String(v.answeredBy) : '';
  const ran: Where = said.startsWith('in_cloud') ? 'cloud' : said.startsWith('on_device') ? 'on_device' : where;
  const sent = ran === 'cloud' && line.earlier.length ? claimText(line).length : 0;
  const outcome = 'worse' in v && v.worse ? 'recorded before, may be worse' : v.verdict;
  if (line.earlier.length) log({ where: ran, step: 'check earlier records', ms: v.ms, sent, outcome, consentBy: ran === 'cloud' ? consentBy : undefined, at: now() });
  const state = withVia(stateFrom(v, where), line.earlier);
  // Say when the cloud was asked too, so a line it could not settle does not look untouched.
  return state.kind === 'look' && where === 'cloud' ? { ...state, by: 'cloud' } : state;
}

export interface Tally {
  listed: number;
  already: number;
  worse: number;
  stands: number;
  look: number;
  checking: number;
}

export function tally(lines: ClaimLine[]): Tally {
  const t: Tally = { listed: lines.length, already: 0, worse: 0, stands: 0, look: 0, checking: 0 };
  for (const l of lines) {
    if (l.state.kind === 'already') t.already++;
    else if (l.state.kind === 'worse') t.worse++;
    else if (l.state.kind === 'new') t.stands++;
    else if (l.state.kind === 'look') t.look++;
    else t.checking++;
  }
  return t;
}

/** The check-out photo and an earlier photo of the same item, when both exist. The earlier record the text check
 *  quoted comes first; otherwise the latest earlier record that has a photo. */
export function photoPair(line: ClaimLine): { now: ReportPhoto; then: ReportPhoto; thenSource: string } | null {
  const now = line.photos.find((p) => p.bytes);
  if (!now || line.mark === null) return null;
  const quoted = line.state.kind === 'already' || line.state.kind === 'worse' ? line.state.source : null;
  const records = [...line.earlier].sort((a, b) => Number(b.source === quoted) - Number(a.source === quoted));
  for (const r of records) {
    const then = r.photos?.find((p) => p.bytes);
    if (then) return { now, then, thenSource: r.source };
  }
  return null;
}
