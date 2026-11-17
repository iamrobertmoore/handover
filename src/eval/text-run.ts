// Dev-only: runs the two text steps over a private, locked key and saves the raw answers for scoring.
import type { FirebaseApp } from 'firebase/app';
import { InferenceMode, textModel } from '../ai/firebase';
import { checkClaim, earlierPrompt, notePrompt, readNote } from '../ai/text';
import { earlierRecordsFor } from '../core/match';
import type { ImportedReport } from '../import/types';

interface KeyNote { id: string; item: string; column: 'atCheckIn' | 'atCheckOut'; text: string }
interface KeyClaim { id: string; ref: string; item: string; claim: string }

const get = async <T,>(p: string): Promise<T> => (await fetch(`/eval-data/${p}`)).json();
const asReport = (n: { rooms: ImportedReport['rooms']; checkInDate: string | null; checkOutDate: string | null }): ImportedReport => ({
  format: 'inventorybase', kind: 'check_out', title: '', checkInDate: n.checkInDate, checkOutDate: n.checkOutDate,
  rooms: n.rooms.map((r) => ({ ...r, photos: [] })), unplaced: [], warnings: [],
});

export async function runText(app: FirebaseApp, mode: 'device' | 'cloud', progress: (s: string) => void) {
  const model = textModel(app, mode === 'device' ? InferenceMode.ONLY_ON_DEVICE : InferenceMode.ONLY_IN_CLOUD);
  const notes = await get<KeyNote[]>('text/key-notes.json');
  const claims = await get<KeyClaim[]>('text/key-claims.json');
  const [r26, r24, r23] = await Promise.all(['2026', '2024', '2023'].map((y) => get<Parameters<typeof asReport>[0]>(`text/notes-${y}.json`).then(asReport)));
  const noteResults = [];
  for (const [i, n] of notes.entries()) {
    progress(`${mode} notes ${i + 1}/${notes.length}`);
    noteResults.push({ id: n.id, ...(await readNote(model, n.item, n.column === 'atCheckIn' ? 'check-in' : 'check-out', n.text)) });
  }
  const claimResults = [];
  for (const [i, c] of claims.entries()) {
    progress(`${mode} claims ${i + 1}/${claims.length}`);
    const roomRef = c.ref.split('.')[0];
    const earlier = earlierRecordsFor(r26, roomRef, c.ref, [r24, r23]);
    claimResults.push({ id: c.id, records: earlier.length, ...(await checkClaim(model, c.claim, c.item, earlier)) });
  }
  const promptSig = notePrompt('ITEM', 'check-out', 'TEXT') + earlierPrompt('CLAIM', 'ITEM', []);
  return { mode, at: new Date().toISOString(), ua: navigator.userAgent, promptSig, notes: noteResults, claims: claimResults };
}
