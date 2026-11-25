// Dev-only: runs the two text steps over a private, locked key and saves the raw answers for scoring.
import type { FirebaseApp } from 'firebase/app';
import { CLOUD_MODEL, InferenceMode, textModel } from '../ai/firebase';
import { checkClaim, earlierPrompt, notePrompt, quoteMentions, readNote, type TextModel } from '../ai/text';
import { earlierRecordsFor } from '../core/match';
import type { ImportedReport } from '../import/types';
import type { Mark } from '../core/vocabulary';

interface KeyNote { id: string; item: string; column: 'atCheckIn' | 'atCheckOut'; text: string }
interface KeyClaim { id: string; ref: string; item: string; claim: string; mark: Mark }

const get = async <T,>(p: string): Promise<T> => (await fetch(`/eval-data/${p}`)).json();
const asReport = (n: { rooms: ImportedReport['rooms']; checkInDate: string | null; checkOutDate: string | null }): ImportedReport => ({
  format: 'inventorybase', kind: 'check_out', title: '', checkInDate: n.checkInDate, checkOutDate: n.checkOutDate,
  rooms: n.rooms.map((r) => ({ ...r, photos: [] })), unplaced: [], warnings: [],
});

/**
 * The free Gemini tier allows a limited number of requests a minute. Spacing cloud calls keeps every answer a
 * real answer instead of a quota error; the wait sits outside the timed call, so latency is unaffected.
 */
export const CLOUD_GAP_MS = 1_200;
export const pace = (mode: 'device' | 'cloud') => (mode === 'cloud' ? new Promise((r) => setTimeout(r, CLOUD_GAP_MS)) : Promise.resolve());

export async function runText(app: FirebaseApp, mode: 'device' | 'cloud', progress: (s: string) => void, set = 'text') {
  const base = textModel(app, mode === 'device' ? InferenceMode.ONLY_ON_DEVICE : InferenceMode.ONLY_IN_CLOUD);
  // Keeps each raw answer beside its scored result, so a later code check can be re-scored on the same answers.
  let raw: string | null = null;
  const model: TextModel = { generate: (p, sc, sig) => base.generate(p, sc, sig).then((r) => ((raw = r.text), r)) };
  const cfg = await fetch(`/eval-data/${set}/config.json`).then((r) => (r.ok ? r.json() : { target: '2026', earlier: ['2024', '2023'] }));
  const notes = await get<KeyNote[]>(`${set}/key-notes.json`).catch(() => [] as KeyNote[]);
  const claims = await get<KeyClaim[]>(`${set}/key-claims.json`);
  const load = (y: string) => get<Parameters<typeof asReport>[0]>(`text/notes-${y}.json`).then(asReport);
  const target = await load(cfg.target);
  const earlierReports = await Promise.all((cfg.earlier as string[]).map(load));
  const noteResults = [];
  for (const [i, n] of notes.entries()) {
    await pace(mode);
    progress(`${mode} notes ${i + 1}/${notes.length}`);
    noteResults.push({ id: n.id, ...(await readNote(model, n.item, n.column === 'atCheckIn' ? 'check-in' : 'check-out', n.text)) });
  }
  const claimResults = [];
  for (const [i, c] of claims.entries()) {
    await pace(mode);
    progress(`${mode} claims ${i + 1}/${claims.length}`);
    const roomRef = c.ref.split('.')[0];
    const earlier = earlierRecordsFor(target, roomRef, c.ref, earlierReports);
    // As the product does (checkLine in core/review.ts): a line stands by code, with no model call, when no
    // earlier record uses a word for that kind of mark.
    if (earlier.length && !earlier.some((r) => quoteMentions(c.mark, r.text))) {
      claimResults.push({ id: c.id, records: earlier.length, verdict: 'not recorded' as const, by: 'code', ms: 0 });
      continue;
    }
    raw = null;
    const v = await checkClaim(model, c.claim, c.item, earlier, 20_000, c.mark);
    claimResults.push({ id: c.id, records: earlier.length, by: 'model', ...v, raw });
  }
  const promptSig = notePrompt('ITEM', 'check-out', 'TEXT') + earlierPrompt('CLAIM', 'ITEM', []);
  return { set, config: cfg, mode, cloudModel: mode === 'cloud' ? CLOUD_MODEL : null, at: new Date().toISOString(), ua: navigator.userAgent, promptSig, notes: noteResults, claims: claimResults };
}
