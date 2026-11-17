// When a photo leaves the device. The small model gives no confidence score, so "unsure" is a rule,
// written down here and shown to both parties. Nothing is sent without consent; this only decides what
// to ask about.
import { marksByItem, type ConditionNote } from './note';
import { isFirmMark, type Item, type Mark } from './vocabulary';

export type PassOutcome =
  | { kind: 'ok'; note: ConditionNote; ms: number }
  | { kind: 'schema'; errors: string[]; ms: number }
  | { kind: 'timeout'; ms: number }
  | { kind: 'error'; message: string; ms: number };

/** Something a person (the clerk's report, or whoever took the photo) says is wrong with an item. */
export interface Flag {
  item: Item;
  text: string;
}

export type Reason =
  | { rule: 'schema_failure'; detail: string }
  | { rule: 'passes_disagree'; item: Item; marks: Mark[] }
  | { rule: 'flagged_without_marks'; item: Item; flag: string };

export interface MergedMark {
  mark: Mark;
  /** How many of the successful passes saw it. */
  seen: number;
  of: number;
}

export interface Decision {
  escalate: boolean;
  reasons: Reason[];
  /** Per item, every mark any successful pass saw, with how many passes saw it. */
  merged: Map<Item, MergedMark[]>;
}

export function decide(passes: PassOutcome[], flags: Flag[] = []): Decision {
  const reasons: Reason[] = [];
  const ok = passes.filter((p): p is Extract<PassOutcome, { kind: 'ok' }> => p.kind === 'ok');

  for (const p of passes) {
    if (p.kind === 'schema') reasons.push({ rule: 'schema_failure', detail: p.errors.join('; ') });
    if (p.kind === 'timeout') reasons.push({ rule: 'schema_failure', detail: `no answer within ${p.ms} ms` });
    if (p.kind === 'error') reasons.push({ rule: 'schema_failure', detail: p.message });
  }

  const perPass = ok.map((p) => marksByItem(p.note));
  const items = new Set<Item>(perPass.flatMap((m) => [...m.keys()]));
  const merged = new Map<Item, MergedMark[]>();
  for (const item of items) {
    const counts = new Map<Mark, number>();
    for (const m of perPass) for (const mark of m.get(item) ?? []) counts.set(mark, (counts.get(mark) ?? 0) + 1);
    merged.set(
      item,
      [...counts].map(([mark, seen]) => ({ mark, seen, of: ok.length })).sort((a, b) => b.seen - a.seen || a.mark.localeCompare(b.mark)),
    );
    if (ok.length > 1) {
      // Only firm marks (damage, fixings) count as a disagreement; passes routinely differ on dirt and wear.
      const split = [...counts].filter(([mark, seen]) => isFirmMark(mark) && seen < ok.length).map(([mark]) => mark);
      if (split.length) reasons.push({ rule: 'passes_disagree', item, marks: split.sort() });
    }
  }

  for (const f of flags) {
    const seen = merged.get(f.item) ?? [];
    if (ok.length > 0 && seen.length === 0) reasons.push({ rule: 'flagged_without_marks', item: f.item, flag: f.text });
  }

  return { escalate: reasons.length > 0, reasons, merged };
}

/** Plain words for the ledger and the consent prompt. */
export function explain(r: Reason): string {
  switch (r.rule) {
    case 'schema_failure':
      return `The on-device model did not give a usable answer (${r.detail}).`;
    case 'passes_disagree':
      return `Two on-device reads disagree about ${r.marks.join(', ')} on the ${r.item}.`;
    case 'flagged_without_marks':
      return `The report says "${r.flag}" about the ${r.item}, but the on-device model saw nothing there.`;
  }
}
