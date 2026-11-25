// Firestore for shared reviews. Loaded only when a party shares or opens a review, so a review that stays on one
// device never loads it.
import { arrayUnion, doc, getFirestore, onSnapshot, setDoc, updateDoc } from 'firebase/firestore';
import { app } from './firebase-app';
import { newCode, type Party, type SharedCheck, type SharedReview, type Stance } from '../core/shared';

const db = getFirestore(app);
const ref = (code: string) => doc(db, 'reviews', code);

export async function publish(review: SharedReview): Promise<string> {
  const code = newCode();
  // Firestore refuses undefined fields (an on-device check has no consentBy): a JSON round trip drops them.
  await setDoc(ref(code), JSON.parse(JSON.stringify(review)));
  return code;
}

export function watch(code: string, onDoc: (r: SharedReview | null) => void, onError: (e: Error) => void) {
  return onSnapshot(ref(code), (s) => onDoc(s.exists() ? (s.data() as SharedReview) : null), onError);
}

export const setStance = (code: string, key: string, party: Party, stance: Stance) => updateDoc(ref(code), { [`stances.${key}.${party}`]: stance });

export const sign = (code: string, party: Party) => updateDoc(ref(code), { [`signatures.${party}`]: { at: new Date().toISOString(), device: 'chrome' } });

export const addChecks = (code: string, checks: SharedCheck[]) => updateDoc(ref(code), { ledger: arrayUnion(...JSON.parse(JSON.stringify(checks))) });

export const linkFor = (code: string) => `${location.origin}/r/${code}`;
