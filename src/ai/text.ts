// The text side: reading a clerk's note into structured marks, and checking whether a mark the check-out calls
// new is already in an earlier record. Both run on the device (Gemini Nano in Chrome, Apple's model on iPhone),
// and every answer is checked by code before anyone sees it.
import { MARKS, isMark, type Mark } from '../core/vocabulary';
import type { ReportPhoto } from '../import/types';

export interface TextModel {
  generate(prompt: string, schema: object, signal: AbortSignal): Promise<{ text: string; source: string }>;
}

export class TimeoutError extends Error {}

export async function withTimeout<T>(ms: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const ctrl = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => (ctrl.abort(), reject(new TimeoutError(`no answer within ${ms} ms`))), ms);
  });
  try {
    return await Promise.race([run(ctrl.signal), limit]);
  } finally {
    clearTimeout(timer);
  }
}

// ---------- 1. Reading one clerk note ----------

export interface NoteMark {
  mark: Mark;
  status: 'new' | 'as before';
  /** The clerk's own words for this defect, which must appear in the note. */
  words: string;
}

export const noteMarksSchema = () => ({
  type: 'object',
  properties: {
    marks: {
      type: 'array',
      maxItems: 8,
      items: {
        type: 'object',
        properties: {
          mark: { type: 'string', enum: [...MARKS] },
          status: { type: 'string', enum: ['new', 'as before'] },
          words: { type: 'string' },
        },
        required: ['mark', 'status', 'words'],
      },
    },
  },
  required: ['marks'],
});

export function notePrompt(item: string, column: 'check-in' | 'check-out', text: string) {
  return `You are reading one entry from a property inventory clerk's report.
Item: ${item}. Column: condition at ${column}.
List every defect the entry describes. For each give the closest mark from the allowed list, whether it is new
or as before, and the clerk's exact words for it, copied from the entry.
Rules: "As Check In" on its own means nothing new. Text after "As Check In +" is new. In the check-in column
everything is "as before". Screw, nail, pin or plug holes are "fixing hole"; hooks or plugs still attached are
"fixing left on wall"; blu-tack, tape or glue marks are "adhesive residue"; rub or transit marks are "scuff";
dust, residue, grease or splatter are "dirt"; general wearing, balding, fraying or finger shading is "wear".
Ignore meter readings, keys, tests and lists of contents. If no defect is described, return an empty list.
Entry: """${text}"""`;
}

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Whether a defect is new or already there follows from the report's layout, so code decides it, not the model:
 * everything in the check-in column is "as before"; in the check-out column, words after "As Check In +" are new
 * and words before it are as before; otherwise check-out text is new.
 */
export function statusFromLayout(column: 'check-in' | 'check-out', text: string, words: string): 'new' | 'as before' {
  if (column === 'check-in') return 'as before';
  const t = squash(text);
  const w = squash(words);
  const at = t.search(/\bas check in\b/);
  if (at < 0) return 'new';
  const after = t.slice(at + 'as check in'.length);
  return after.includes(w) ? 'new' : 'as before';
}

/** Plain words a clerk uses for each mark. An earlier quote only counts if it uses words for the same mark. */
export const MARK_WORDS: Record<Mark, RegExp> = {
  'crack': /\bcrack/,
  'hole': /\bhole|\bholes\b/,
  'chip': /\bchip|\bnick|\bimpact damage/,
  'dent': /\bdent|\bindent|\bimpact damage/,
  'broken glass': /\bbroken\b.*\bglass|\bcracked\b.*\b(glass|pane)/,
  'burn': /\bburn|\bscorch/,
  'tear': /\btear|\btorn|\bfray|\bripped/,
  'missing part': /\bmissing|\bnot seen|\babsent/,
  'water damage': /\bwater damage|\bwater stain|\bwater mark/,
  'mould': /\bmould|\bmold|\bmildew|\bblack spot/,
  'damp': /\bdamp/,
  'peeling paint': /\bpeel|\bflak|\bshrinkage/,
  'rust': /\brust/,
  'stain': /\bstain|\bmarking|\bwater mark|\bdiscolou?r/,
  'dirt': /\bdust|\bdirt|\bresidue|\bgrease|\bgreasy|\bsplatter|\bsoil|\bgrime|\bcobweb|\bscale|limescale/,
  'adhesive residue': /\btape|\bblu.?tac|\badhesive|\bglue|\bsticker/,
  'scuff': /\bscuff|\brub|\btransit mark|\bmarks?\b|\babrasion|\bscrape/,
  'scratch': /\bscratch|\bscrape/,
  'wear': /\bwear|\bworn|\bshading|\bloose|\bperish|\bflatten|\busage|\bbald/,
  'fixing hole': /\bfit(ment|ting) hole|\bscrew hole|\bnail hole|\bpin hole|\brawl ?plug|\bplug|\bholes?\b|\bfixing/,
  'fixing left on wall': /\bhook|\bplug|\bbracket|\bfixture|\bfixing|\bnail/,
};

/** Code check that an earlier quote talks about the same kind of defect as the claim. */
export const quoteMentions = (mark: Mark, quote: string) => MARK_WORDS[mark].test(quote.toLowerCase());

/** Code check: drop anything outside the vocabulary or not actually written in the note. */
export function checkNoteMarks(
  raw: string,
  text: string,
  column?: 'check-in' | 'check-out',
): { ok: true; marks: NoteMark[]; dropped: number } | { ok: false; error: string } {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'not valid JSON' };
  }
  const list = (data as { marks?: unknown })?.marks;
  if (!Array.isArray(list)) return { ok: false, error: 'no marks list' };
  const source = squash(text);
  const marks: NoteMark[] = [];
  let dropped = 0;
  for (const m of list as { mark?: unknown; status?: unknown; words?: unknown }[]) {
    const words = typeof m.words === 'string' ? m.words : '';
    if (isMark(m.mark) && (m.status === 'new' || m.status === 'as before') && squash(words) && source.includes(squash(words))) {
      marks.push({ mark: m.mark, status: column ? statusFromLayout(column, text, words) : m.status, words });
    } else dropped++;
  }
  return { ok: true, marks, dropped };
}

export async function readNote(model: TextModel, item: string, column: 'check-in' | 'check-out', text: string, timeoutMs = 20_000) {
  const started = Date.now();
  try {
    const a = await withTimeout(timeoutMs, (s) => model.generate(notePrompt(item, column, text), noteMarksSchema(), s));
    return { ...checkNoteMarks(a.text, text, column), ms: Date.now() - started, source: a.source };
  } catch (e) {
    return { ok: false as const, error: e instanceof Error ? e.message : String(e), ms: Date.now() - started };
  }
}

// ---------- 2. Was this "new" mark already recorded? ----------

export interface EarlierRecord {
  /** Where it comes from, e.g. "2024 check-out, Bedroom One, Walls". */
  source: string;
  text: string;
  /** The clerk's photos of that item on that date, for showing beside the line. Never sent to a model. */
  photos?: ReportPhoto[];
  /** How the words were got, when not from a text PDF: "read by Gemini Nano from a photo of page 2". Not part of any
   *  prompt; added to a strike's source so everyone who sees the quote sees where it came from. */
  via?: string;
}

export const earlierSchema = () => ({
  type: 'object',
  properties: {
    verdict: { type: 'string', enum: ['already recorded', 'not recorded', 'unclear'] },
    source: { type: 'string' },
    quote: { type: 'string' },
  },
  required: ['verdict', 'source', 'quote'],
});

export function earlierPrompt(claim: string, item: string, earlier: EarlierRecord[]) {
  const records = earlier.map((r, i) => `Record ${i + 1} (${r.source}): """${r.text}"""`).join('\n');
  return `A check-out report says this defect on the ${item} is new: """${claim}""".
Do any of the earlier records below already describe the same defect on the same item, at a compatible place?
Answer "already recorded" only if one does, and copy the exact words from that record as the quote and its
source label as the source. Answer "unclear" if a record is vague enough that it might cover it (for example
"marks throughout"). Otherwise answer "not recorded" with an empty quote and source.
${records}`;
}

export type EarlierVerdict =
  | { verdict: 'already recorded'; source: string; quote: string; worse?: string }
  | { verdict: 'not recorded' | 'unclear'; reason?: string };

/** Words a clerk uses to say a mark was small. "Light" in "light switch" or "light fitting" is the item, not a size. */
const MILD = /\b(hairline|slight|slightly|minor|small|faint|minimal|superficial|lightly|light(?!\s+(?:switch|fitting|bulb|pull|shade|fixture)))\b/;
/** Words a clerk uses to say a mark is large. */
const STRONG = /\b(heavy|heavily|large|significant|extensive|severe|deep|major|badly)\b/;
const count = (s: string) => {
  const m = s.match(/\b(\d+)\s*x\b/);
  return m ? Number(m[1]) : null;
};

/** The sentence of an earlier record that holds the quote: a quote can leave out the word that says how big it was. */
export function sentenceWith(text: string, quote: string) {
  const q = squash(quote);
  return text.split(/[.|]/).map((x) => x.trim()).find((x) => q && squash(x).includes(q)) ?? quote;
}

/**
 * Code check: an earlier record that names the same mark but smaller, lighter or fewer does not settle a line.
 * Deterioration is what a deposit decision is about, so such a line is never struck. Returns why, or null.
 */
export function worseThan(claim: string, earlier: string): string | null {
  const c = claim.toLowerCase();
  const e = earlier.toLowerCase();
  const mild = e.match(MILD);
  if (mild && !MILD.test(c)) return `the earlier record says "${mild[1]}"`;
  const strong = c.match(STRONG);
  if (strong && !STRONG.test(e)) return `the check-out says "${strong[1]}"`;
  const nc = count(c);
  const ne = count(e);
  if (nc !== null && ne !== null && nc > ne) return `the earlier record counts ${ne}, the check-out ${nc}`;
  return null;
}

/** Places on an item a clerk names. Two words in one group are the same place ("socket" and "power point"). */
export const PLACES: [string, RegExp][] = [
  ['by a socket', /\b(socket|power point|plug socket|outlet)s?\b/],
  ['by a switch', /\bswitch(es)?\b/],
  ['above the skirting', /\bskirting/],
  ['at high level', /\bhigh level\b/],
  ['at low level', /\blow level\b/],
  ['by the window', /\bwindows?\b|\bsill\b/],
  ['by the door', /\bdoors?\b/],
  ['by the radiator', /\bradiators?\b/],
  ['above the bed', /\bbed ?head|\bheadboard|\babove (the )?bed\b/],
  ['by the bath', /\bbath\b/],
  ['by the basin', /\b(basin|sink|vanity unit)s?\b/],
  ['on the bath panel', /\bbath ?panel|\bside panel/],
  ['on the bath enamel', /\bbath enamel|\benamel\b/],
];

/** A place that is a part of a wider one: "bath panel" and "bath enamel" are both "by the bath", but not the same place. */
const PART_OF: Record<string, string> = { 'on the bath panel': 'by the bath', 'on the bath enamel': 'by the bath' };

const placesIn = (s: string) => {
  const found = PLACES.filter(([, re]) => re.test(s.toLowerCase())).map(([name]) => name);
  return found.filter((n) => !found.some((f) => PART_OF[f] === n));
};

/**
 * Code check: when the check-out and the earlier record both say where a mark is, and name different places, the
 * earlier record is about another mark ("screw holes above skirting" is not "plug holes at high level"). Such a
 * line goes to a person. Returns why, or null.
 */
export function differentPlace(claim: string, earlier: string): string | null {
  const c = placesIn(claim);
  const e = placesIn(earlier);
  if (!c.length || !e.length || c.some((x) => e.includes(x))) return null;
  return `the earlier record is ${e[0]}, the check-out ${c[0]}`;
}

/** Words that make an earlier record vague about how many marks or where ("marks throughout", "chipped in places"). */
const VAGUE = /\b(throughout|in (?:some )?(?:places|areas|parts)|various|variety of|general|generally|usual|typical|all over|overall|here and there|around the room)\b/;

/**
 * Code check: an earlier record that is vague about which marks or where ("Usual scratches to cupboard fronts",
 * "Various fixing holes to walls") might cover this mark or might not, so the line goes to a person rather than being
 * struck. A check-out that is just as vague is left to the other checks. Returns why, or null.
 */
export function vagueRecord(claim: string, earlier: string): string | null {
  const v = earlier.toLowerCase().match(VAGUE);
  if (!v || VAGUE.test(claim.toLowerCase())) return null;
  return `the earlier record is vague ("${v[1]}"), so it may or may not cover this mark`;
}

/** Code check: "already recorded" stands only if the quote really is in the named earlier record. */
export function checkEarlier(raw: string, earlier: EarlierRecord[], mark?: Mark, claim?: string): EarlierVerdict | { verdict: 'invalid'; error: string } {
  let d: { verdict?: unknown; source?: unknown; quote?: unknown };
  try {
    d = JSON.parse(raw);
  } catch {
    return { verdict: 'invalid', error: 'not valid JSON' };
  }
  if (d.verdict === 'not recorded') return { verdict: 'not recorded' };
  if (d.verdict === 'unclear') return { verdict: 'unclear' };
  if (d.verdict !== 'already recorded') return { verdict: 'invalid', error: 'unknown verdict' };
  const quote = (typeof d.quote === 'string' ? d.quote : '').trim().replace(/^["'\u201c\u201d]+|["'\u201c\u201d]+$/g, '').trim();
  const hit = earlier.find((r) => squash(quote).length >= 4 && squash(r.text).includes(squash(quote)));
  if (!hit) return { verdict: 'unclear', reason: 'the quoted words are not in any earlier record' };
  if (mark && !quoteMentions(mark, quote)) return { verdict: 'unclear', reason: `the quote does not mention a ${mark}` };
  const sentence = sentenceWith(hit.text, quote);
  const elsewhere = claim ? differentPlace(claim, sentence) : null;
  if (elsewhere) return { verdict: 'unclear', reason: `a different place: ${elsewhere}` };
  const vague = claim ? vagueRecord(claim, sentence) : null;
  if (vague) return { verdict: 'unclear', reason: vague };
  const worse = claim ? worseThan(claim, sentence) : null;
  return worse ? { verdict: 'already recorded', source: hit.source, quote, worse } : { verdict: 'already recorded', source: hit.source, quote };
}

export async function checkClaim(model: TextModel, claim: string, item: string, earlier: EarlierRecord[], timeoutMs = 20_000, mark?: Mark) {
  const started = Date.now();
  if (earlier.length === 0) return { verdict: 'not recorded' as const, reason: 'no earlier record for this item', ms: 0 };
  try {
    const a = await withTimeout(timeoutMs, (s) => model.generate(earlierPrompt(claim, item, earlier), earlierSchema(), s));
    return { ...checkEarlier(a.text, earlier, mark, claim), ms: Date.now() - started, answeredBy: a.source };
  } catch (e) {
    return { verdict: 'invalid' as const, error: e instanceof Error ? e.message : String(e), ms: Date.now() - started };
  }
}
