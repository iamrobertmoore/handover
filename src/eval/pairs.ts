// The synthetic answer key (pairs-v1.json, written before any run) put through the review's own check, exactly as a
// line is checked in the app (checkLine in core/review.ts: code first, then the model, then code again), and scored
// with the same rules as the public sample on /measure (outcome in app/sample-key.ts).
import { checkLine, type Check, type ClaimLine, type LineState, type Where } from '../core/review';
import type { EarlierRecord, TextModel } from '../ai/text';
import { isMark, type Mark } from '../core/vocabulary';
import { outcome, type Outcome, type Truth } from '../app/sample-key';

export interface Pair {
  id: string;
  truth: Truth;
  group: string;
  room: string;
  item: string;
  mark: Mark;
  claim: string;
  earlier: EarlierRecord[];
  why: string;
}

export interface PairResult {
  id: string;
  truth: Truth;
  group: string;
  got: LineState['kind'];
  outcome: Outcome;
  /** "code" when code settled it before any model was asked. */
  by: string;
  ms: number;
  quote?: string;
  reason?: string;
}

/** One pair as the review would hold it: a line the check-out calls new, with the earlier records of that item. */
export function lineFor(p: Pair): ClaimLine {
  if (!isMark(p.mark)) throw new Error(`${p.id}: unknown mark ${p.mark}`);
  return {
    id: p.id, roomRef: p.room, room: p.room, itemRef: p.id, item: p.item, mark: p.mark, words: p.claim, note: p.claim,
    photos: [], earlier: p.earlier, state: { kind: 'checking' },
  };
}

export function resultFor(p: Pair, state: LineState, ms: number): PairResult {
  const got = state.kind;
  const by = 'by' in state && state.by ? String(state.by) : 'model';
  const quote = 'quote' in state ? state.quote : undefined;
  const reason = 'reason' in state ? state.reason : 'why' in state ? state.why : undefined;
  return { id: p.id, truth: p.truth, group: p.group, got, outcome: outcome(p.truth, got), by, ms, ...(quote ? { quote } : {}), ...(reason ? { reason } : {}) };
}

/** Runs every pair through the app's own check. `pace` spaces cloud calls for the quota; it sits outside the timing. */
export async function runPairs(
  pairs: Pair[], model: TextModel, where: Where, progress: (s: string) => void, pace: () => Promise<unknown> = async () => {},
  /** Results already saved by an earlier, interrupted run of the same key and mode; those pairs are not asked again. */
  done: PairResult[] = [], save: (r: PairResult[]) => void = () => {},
) {
  const results: PairResult[] = [...done];
  const calls: Check[] = [];
  for (const [i, p] of pairs.entries()) {
    if (results.some((r) => r.id === p.id)) continue;
    const line = lineFor(p);
    const before = calls.length;
    if (where === 'cloud') await pace();
    progress(`${where} ${i + 1}/${pairs.length} ${p.id}`);
    const state = await checkLine(model, line, where, (c) => calls.push(c));
    const ms = calls.slice(before).reduce((s, c) => s + c.ms, 0);
    results.push(resultFor(p, state, ms));
    save(results);
  }
  return { results, sent: calls.reduce((s, c) => s + c.sent, 0) };
}

export interface Summary {
  n: number;
  counts: Record<Outcome, number>;
  byTruth: Record<string, { n: number } & Partial<Record<Outcome, number>>>;
  byGroup: Record<string, { n: number } & Partial<Record<Outcome, number>>>;
  settledByCode: number;
  modelAsked: number;
  medianMs: number | null;
}

export function summarise(results: PairResult[]): Summary {
  const counts: Record<Outcome, number> = { right: 0, safe: 0, missed: 0, 'wrong strike': 0, 'not read': 0 };
  const byTruth: Summary['byTruth'] = {};
  const byGroup: Summary['byGroup'] = {};
  for (const r of results) {
    counts[r.outcome]++;
    for (const [bucket, key] of [[byTruth, r.truth], [byGroup, r.group]] as const) {
      const b = (bucket[key] ??= { n: 0 });
      b.n++;
      b[r.outcome] = (b[r.outcome] ?? 0) + 1;
    }
  }
  const asked = results.filter((r) => r.by !== 'code').map((r) => r.ms).sort((a, b) => a - b);
  const medianMs = asked.length ? asked[Math.floor((asked.length - 1) / 2)] : null;
  return { n: results.length, counts, byTruth, byGroup, settledByCode: results.length - asked.length, modelAsked: asked.length, medianMs };
}
