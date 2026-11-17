// Scores a run against an answer key written before the run. Self-contained (type-only imports) so
// Node can run it directly with type stripping.
import type { Mark, MarkKind } from '../core/vocabulary';

export interface KeyEntry {
  photo: string;
  subject: 'room surface' | 'not a room surface';
  items: { item: string; marks: string[]; certainty: 'clear' | 'faint' }[];
  clean: boolean;
}

export interface RunEntry {
  photo: string;
  passes: { kind: string; ms: number }[];
  escalate: boolean;
  merged: Record<string, { mark: string; seen: number; of: number }[]>;
}

/** Kept in step with vocabulary.ts by a test. */
export const KIND: Record<string, MarkKind> = {
  crack: 'damage', hole: 'damage', chip: 'damage', dent: 'damage', 'broken glass': 'damage', burn: 'damage', tear: 'damage',
  'missing part': 'damage', 'water damage': 'damage', mould: 'damage', damp: 'damage', 'peeling paint': 'damage', rust: 'damage',
  stain: 'cleaning', dirt: 'cleaning', 'adhesive residue': 'cleaning', scuff: 'wear', scratch: 'wear', wear: 'wear',
  'fixing hole': 'fixing', 'fixing left on wall': 'fixing',
};
const firm = (m: string) => KIND[m] === 'damage' || KIND[m] === 'fixing';

export interface PhotoScore {
  photo: string;
  keyMarks: string[];
  modelMarks: string[];
  /** Same mark word anywhere in the photo. */
  hitStrict: boolean;
  /** Same kind of mark (damage, fixing, wear, cleaning) anywhere in the photo. */
  hitKind: boolean;
  falseAlarm: boolean;
  escalated: boolean;
}

export interface Score {
  photos: number;
  calls: number;
  schemaValid: number;
  medianMs: number | null;
  withClearMarks: number;
  hitStrict: number;
  hitKind: number;
  markRecallStrict: { found: number; of: number };
  clean: number;
  falseAlarms: number;
  escalated: number;
  missesEscalated: { caught: number; of: number };
  perPhoto: PhotoScore[];
}

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : Math.round((s[s.length / 2 - 1] + s[s.length / 2]) / 2);
};

export function score(key: KeyEntry[], run: RunEntry[]): Score {
  const byPhoto = new Map(run.map((r) => [r.photo, r]));
  const perPhoto: PhotoScore[] = [];
  let found = 0;
  let of = 0;
  for (const k of key) {
    const r = byPhoto.get(k.photo);
    if (!r) throw new Error(`no result for ${k.photo}`);
    const clear = k.items.flatMap((i) => (i.certainty === 'clear' ? i.marks.map((m) => ({ item: i.item, mark: m })) : []));
    const model = Object.entries(r.merged).flatMap(([item, ms]) => ms.map((m) => ({ item, mark: m.mark })));
    const modelMarks = new Set(model.map((m) => m.mark));
    const modelKinds = new Set(model.map((m) => KIND[m.mark]));
    for (const c of clear) {
      of++;
      if (model.some((m) => m.item === c.item && m.mark === c.mark)) found++;
    }
    perPhoto.push({
      photo: k.photo,
      keyMarks: [...new Set(k.items.flatMap((i) => i.marks.map((m) => (i.certainty === 'faint' ? `(${m})` : m))))].sort(),
      modelMarks: [...modelMarks].sort(),
      hitStrict: clear.some((c) => modelMarks.has(c.mark as Mark)),
      hitKind: clear.some((c) => modelKinds.has(KIND[c.mark])),
      falseAlarm: k.clean && model.some((m) => firm(m.mark)),
      escalated: r.escalate,
    });
  }
  const marked = perPhoto.filter((_, i) => key[i].items.some((it) => it.certainty === 'clear' && it.marks.length));
  const misses = marked.filter((p) => !p.hitKind);
  const calls = run.flatMap((r) => r.passes);
  return {
    photos: key.length,
    calls: calls.length,
    schemaValid: calls.filter((c) => c.kind === 'ok').length,
    medianMs: median(calls.filter((c) => c.kind === 'ok').map((c) => c.ms)),
    withClearMarks: marked.length,
    hitStrict: marked.filter((p) => p.hitStrict).length,
    hitKind: marked.filter((p) => p.hitKind).length,
    markRecallStrict: { found, of },
    clean: key.filter((k) => k.clean).length,
    falseAlarms: perPhoto.filter((p) => p.falseAlarm).length,
    escalated: perPhoto.filter((p) => p.escalated).length,
    missesEscalated: { caught: misses.filter((p) => p.escalated).length, of: misses.length },
    perPhoto,
  };
}
