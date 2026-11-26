// Firestore for shared reviews. Loaded only when a party shares or opens a review, so a review that stays on one
// device never loads it.
import { arrayUnion, deleteField, doc, getFirestore, onSnapshot, setDoc, updateDoc } from 'firebase/firestore';
import { app } from './firebase-app';
import { newCode, type Party, type PartyCase, type SharedCheck, type SharedReview, type Stance } from '../core/shared';
import { signStatement, statementText } from '../core/statement';
import { deviceKeys } from './keystore';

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

/**
 * Signs this party's view of the review with this browser's own key: the exact lines, the proposed amounts and this
 * party's agree or dispute on each, as the statement text in core/statement.ts. Anyone can check it later.
 */
export async function sign(code: string, party: Party, review: SharedReview) {
  const at = new Date().toISOString();
  const signed = await signStatement(await deviceKeys(), statementText(review, code, party, at));
  await updateDoc(ref(code), { [`signatures.${party}`]: { at, device: 'chrome', ...signed, keyStore: 'browser' } });
}

/** This browser's key, as stored on a signature, so a party can read out its fingerprint before signing. */
export async function myPublicKey(): Promise<string> {
  const { b64url } = await import('../core/statement');
  return b64url(await crypto.subtle.exportKey('raw', (await deviceKeys()).publicKey));
}

/** Saves or removes this party's statement for one line. Refused by the rules once that party has signed. */
export const setCase = (code: string, party: Party, key: string, c: PartyCase | null) =>
  updateDoc(ref(code), { [`cases.${party}.${key}`]: c ? JSON.parse(JSON.stringify(c)) : deleteField() });

export const addChecks = (code: string, checks: SharedCheck[]) => updateDoc(ref(code), { ledger: arrayUnion(...JSON.parse(JSON.stringify(checks))) });

export const linkFor = (code: string, page: 'r' | 'verify' | 'pack' = 'r') => `${location.origin}/${page}/${code}`;
