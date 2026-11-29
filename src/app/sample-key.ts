// The answer key for the sample flat: for each mark its check-out calls new, what the earlier records really say.
// Written from the two made-up reports in sample.ts, which were made for this: five marks the earlier report records
// in other words, two it records as milder, four nobody recorded, one recorded in a different place, and one maybe.
// A run of the review (Gemini Nano, the cloud or the recorded run) is scored against it on /measure.
import { checkLine, linesForNote, notesToRead, type Check, type ClaimLine, type LineState, type Where } from '../core/review';
import { explainMatch, nothingToExplain, type MatchExplained } from '../ai/case';
import type { TextModel } from '../ai/text';
import { SAMPLE_CHECK_OUT, SAMPLE_EARLIER } from './sample';

export type Truth = 'on record' | 'milder' | 'not on record' | 'maybe';

export interface KeyClaim {
  /** The check-out item, and a test on the clerk's words that picks out this mark among that item's marks. */
  itemRef: string;
  words: RegExp;
  checkOut: string;
  /** The earlier words that decide it, or empty. */
  earlier: string;
  truth: Truth;
  why: string;
}

export const SAMPLE_KEY: KeyClaim[] = [
  { itemRef: '2.1', words: /scuff/i, checkOut: 'scuffing to wall by socket', earlier: 'Rub marks to paintwork beside power point.', truth: 'on record', why: 'Rub marks are scuffing; beside the power point is by the socket. No word for the mark or the place is the same.' },
  { itemRef: '2.1', words: /screw|hole/i, checkOut: '3x screw holes above skirting', earlier: '2x plug holes at high level.', truth: 'not on record', why: 'The earlier holes were at high level; these are above the skirting.' },
  { itemRef: '2.2', words: /dirt|mark/i, checkOut: 'dirt marks to wall below switch', earlier: 'Grime to wall beneath switch.', truth: 'on record', why: 'Grime is dirt; beneath the switch is below it.' },
  { itemRef: '3.1', words: /chip|plaster/i, checkOut: 'Chip to plaster on wall corner by stairs', earlier: '', truth: 'not on record', why: 'The earlier report has the stairs walls good and clean.' },
  { itemRef: '3.2', words: /chip|paint/i, checkOut: 'Paint chips along edge of bulkhead', earlier: '', truth: 'not on record', why: 'The earlier report has the stairs ceiling good.' },
  { itemRef: '4.1', words: /burn/i, checkOut: 'burn mark to worktop right of hob', earlier: '', truth: 'not on record', why: 'The worktop had minor scratches beside the sink, not a burn.' },
  { itemRef: '4.2', words: /grease/i, checkOut: 'Grease to inner door glass', earlier: 'Light grease to inner door glass.', truth: 'milder', why: 'Recorded, but as light: it may have got worse, so it stays open.' },
  { itemRef: '5.1', words: /crack/i, checkOut: 'Crack to ceiling line above curtain pole', earlier: '', truth: 'not on record', why: 'The earlier living-room ceiling was good.' },
  { itemRef: '5.2', words: /stain|brown/i, checkOut: '3x brown stains to floor by desk', earlier: 'Some marking throughout.', truth: 'maybe', why: '"Some marking throughout" might cover it or might not: a person should decide, so it must not be struck.' },
  { itemRef: '7.1', words: /crack/i, checkOut: 'Crack to ceiling at corner above window', earlier: 'Hairline crack to ceiling at corner above window.', truth: 'milder', why: 'Recorded, but as hairline: it stays open.' },
  { itemRef: '8.1', words: /scuff|mark/i, checkOut: 'scuffing and marks to wall above bed', earlier: 'Rubbing to paintwork above bed head.', truth: 'on record', why: 'Rubbing to paintwork is scuffing; above the bed head is above the bed.' },
  { itemRef: '9.1', words: /lime/i, checkOut: 'Limescale to shower screen', earlier: 'Limescale build-up to base of shower screen.', truth: 'on record', why: 'The same word, the same screen.' },
  { itemRef: '9.2', words: /mould|mold|mildew/i, checkOut: 'mould to sealant by bath', earlier: 'Mildew to silicone seal along bath.', truth: 'on record', why: 'Mildew is mould; the silicone seal along the bath is the sealant by it.' },
];

/** What one line's result means against the key. */
export type Outcome = 'right' | 'safe' | 'missed' | 'wrong strike' | 'not read';

/** Right is the exact answer. Safe is not the answer but harmless (kept open, or sent to a person). Missed means a
 *  mark already on record still stands as charged. A wrong strike drops a charge the earlier records don't support. */
export function outcome(truth: Truth, got: LineState['kind'] | null): Outcome {
  if (!got || got === 'checking') return 'not read';
  if (truth === 'on record') return got === 'already' ? 'right' : got === 'worse' || got === 'look' ? 'safe' : 'missed';
  if (truth === 'milder') return got === 'worse' ? 'right' : got === 'already' ? 'wrong strike' : 'safe';
  if (truth === 'not on record') return got === 'new' ? 'right' : got === 'already' ? 'wrong strike' : 'safe';
  return got === 'look' ? 'right' : got === 'already' ? 'wrong strike' : 'safe';
}

export interface Scored {
  key: KeyClaim;
  line: ClaimLine | null;
  outcome: Outcome;
}

/** Pairs each key claim with the run's line for it (same item, words that fit), and counts the lines the key has no
 *  claim for (marks the model read that the clerk didn't call new). */
export function scoreRun(lines: ClaimLine[]): { rows: Scored[]; extra: ClaimLine[]; counts: Record<Outcome, number> } {
  const used = new Set<ClaimLine>();
  const rows = SAMPLE_KEY.map((key) => {
    const line = lines.find((l) => !used.has(l) && l.itemRef === key.itemRef && key.words.test(l.words)) ?? null;
    if (line) used.add(line);
    return { key, line, outcome: outcome(key.truth, line?.state.kind ?? null) };
  });
  const counts = { right: 0, safe: 0, missed: 0, 'wrong strike': 0, 'not read': 0 } as Record<Outcome, number>;
  for (const r of rows) counts[r.outcome]++;
  return { rows, extra: lines.filter((l) => !used.has(l)), counts };
}

export interface SampleRun {
  lines: ClaimLine[];
  checks: Check[];
  /** "Why is this the same mark?" for each struck or kept-open line: the sentence, or null if none passed. */
  explained: { id: string; match: MatchExplained | null; tries: string[][] }[];
  ms: number;
}

/** The sample flat through the same pipeline the review uses: read each note, check each mark, explain each match. */
export async function runSample(model: TextModel, where: Where, onStep?: (done: number, total: number, phase: string) => void, consentBy?: string): Promise<SampleRun> {
  const started = Date.now();
  const checks: Check[] = [];
  const log = (c: Check) => checks.push(c);
  const notes = notesToRead(SAMPLE_CHECK_OUT);
  const lines: ClaimLine[] = [];
  for (const [i, n] of notes.entries()) {
    onStep?.(i, notes.length, 'reading notes');
    lines.push(...(await linesForNote(model, n, SAMPLE_CHECK_OUT, [SAMPLE_EARLIER], log, where, consentBy)));
  }
  for (const [i, l] of lines.entries()) {
    onStep?.(i, lines.length, 'checking marks');
    if (l.state.kind === 'checking') l.state = await checkLine(model, l, where, log, consentBy);
  }
  const explained: SampleRun['explained'] = [];
  const matched = lines.filter((l) => l.state.kind === 'already' || l.state.kind === 'worse');
  for (const [i, l] of matched.entries()) {
    onStep?.(i, matched.length, 'explaining matches');
    const s = l.state as Extract<LineState, { kind: 'already' | 'worse' }>;
    if (nothingToExplain(l.words, s.quote)) continue;
    const r = await explainMatch(model, { room: l.room, item: l.item, words: l.words, source: s.source, quote: s.quote });
    explained.push({ id: l.id, match: r.match, tries: r.tries });
  }
  return { lines, checks, explained, ms: Date.now() - started };
}

/** A line's verdict as a run left it: struck, kept open smaller, still charged, or to a person. Null: not read. */
export type Verdict = 'already' | 'worse' | 'new' | 'look';

/** One line of a run recorded on another device, as the review stored it: Apple's on-device model double-checking the
 *  shared sample on a real iPhone (sample-run-iphone.json). `by` is "code" where code settled the line with no model. */
export interface PhoneLine {
  itemRef: string;
  words: string;
  kind: Verdict;
  by: 'apple' | 'code';
  ms: number;
  quote?: string;
  reason?: string;
}

const verdictOf = (k: LineState['kind'] | undefined | null): Verdict | null => (k === 'already' || k === 'worse' || k === 'new' || k === 'look' ? k : null);

/** Each key claim's verdict in a run, in key order. */
export const verdictsOf = (rows: Scored[]): (Verdict | null)[] => rows.map((r) => verdictOf(r.line?.state.kind));

/** A phone run's lines paired with the key the same way scoreRun pairs a run's lines. */
export function phoneRows(lines: PhoneLine[]): (PhoneLine | null)[] {
  const used = new Set<PhoneLine>();
  return SAMPLE_KEY.map((key) => {
    const line = lines.find((l) => !used.has(l) && l.itemRef === key.itemRef && key.words.test(l.words)) ?? null;
    if (line) used.add(line);
    return line;
  });
}

/** Two models must agree before a charge is struck. Both say already recorded: struck. Both say the same other thing:
 *  that. They differ: a person looks, as the review flags a line where the other party's double-check differs. */
export function agree(a: Verdict | null, b: Verdict | null): Verdict | null {
  if (!a || !b) return a ?? b;
  return a === b ? a : 'look';
}

/** Counts of each outcome for verdicts in key order. */
export function scoreVerdicts(verdicts: (Verdict | null)[]): { outcomes: Outcome[]; counts: Record<Outcome, number> } {
  const outcomes = SAMPLE_KEY.map((k, i) => outcome(k.truth, verdicts[i] ?? null));
  const counts = { right: 0, safe: 0, missed: 0, 'wrong strike': 0, 'not read': 0 } as Record<Outcome, number>;
  for (const o of outcomes) counts[o]++;
  return { outcomes, counts };
}
