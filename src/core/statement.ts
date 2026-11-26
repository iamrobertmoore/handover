// What a party signs: the exact lines of the shared review and their own view of each, as plain text that the web
// app and the iPhone app build byte for byte the same way. The signature is ECDSA P-256 with SHA-256 over that
// text (Web Crypto in Chrome, the Secure Enclave on an iPhone), so anyone can check it later without trusting us.
import type { Party, SharedReview } from './shared';

export const STATEMENT_VERSION = 'handover-statement-v1';

/** A field as it appears in the statement: tabs and line breaks would break the layout, so they become spaces. */
const field = (s: string | number | undefined | null) => String(s ?? '').replace(/[\t\r\n]+/g, ' ').trim();

/**
 * The statement text. One header block, then one line per review line in the review's own order:
 * key, room, item, the clerk's words, the verdict, the earlier quote, the proposed deduction, this party's view.
 */
export function statementText(review: Pick<SharedReview, 'lines' | 'stances' | 'deposit' | 'cases'>, code: string, party: Party, signedAt: string): string {
  const head = [STATEMENT_VERSION, `review ${field(code)}`, `party ${party}`, `signed ${field(signedAt)}`];
  // The deposit is signed too when one was given; a review without one keeps the original four header lines.
  if (review.deposit) head.push(`deposit ${field(review.deposit)}`);
  const rows = review.lines.map((l) => {
    const quote = l.state.kind === 'already' || l.state.kind === 'worse' ? l.state.quote : '';
    return [l.key, l.room, l.item, l.words, l.state.kind, quote, l.amount ?? '', review.stances[l.key]?.[party] ?? ''].map(field).join('\t');
  });
  // Then this party's own statements for the deposit scheme, if any, in line order: "case", the line key, the words.
  const mine = review.cases?.[party] ?? {};
  const cases = review.lines.filter((l) => mine[l.key]?.text).map((l) => ['case', l.key, mine[l.key].text].map(field).join('\t'));
  return [...head, ...rows, ...cases].join('\n') + '\n';
}

const bytes = (s: string) => new TextEncoder().encode(s);
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');

export const b64url = (b: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(b instanceof Uint8Array ? b : new Uint8Array(b)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const fromB64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

/** SHA-256 of the statement, in hex: the short form printed in the evidence pack. */
export async function statementDigest(text: string): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-256', bytes(text)));
}

/** A readable fingerprint of a public key: the first 8 bytes of its SHA-256, in four groups. */
export async function keyFingerprint(publicKeyB64: string): Promise<string> {
  const h = hex(await crypto.subtle.digest('SHA-256', fromB64url(publicKeyB64)));
  return h.slice(0, 16).toUpperCase().match(/.{4}/g)!.join(' ');
}

/** A signature as stored on the review. publicKey is the raw uncompressed P-256 point; sig is raw r||s. */
export interface SignedStatement {
  at: string;
  device: 'chrome' | 'iphone';
  publicKey?: string;
  sig?: string;
  digest?: string;
  /** Where the key lives: 'browser' (Web Crypto, kept in this browser) or 'secure-enclave' or 'keychain'. */
  keyStore?: string;
}

export type Verdict = { ok: true; digest: string; fingerprint: string } | { ok: false; reason: string; why: 'unsigned' | 'no key' | 'changed' | 'unreadable' };

/** Checks one party's signature against the review as it stands now. */
export async function verifySignature(review: Pick<SharedReview, 'lines' | 'stances' | 'deposit' | 'cases'>, code: string, party: Party, s: SignedStatement | undefined): Promise<Verdict> {
  if (!s) return { ok: false, reason: 'not signed yet', why: 'unsigned' };
  if (!s.publicKey || !s.sig) return { ok: false, reason: 'signed before signatures were added, so there is nothing to check', why: 'no key' };
  const text = statementText(review, code, party, s.at);
  try {
    const key = await crypto.subtle.importKey('raw', fromB64url(s.publicKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, fromB64url(s.sig), bytes(text));
    if (!ok) return { ok: false, reason: 'the signature does not match the review as it stands now', why: 'changed' };
    return { ok: true, digest: await statementDigest(text), fingerprint: await keyFingerprint(s.publicKey) };
  } catch (e) {
    return { ok: false, reason: `the signature could not be read (${e instanceof Error ? e.message : String(e)})`, why: 'unreadable' };
  }
}

/** Signs a statement with a P-256 key pair: returns the fields to store. */
export async function signStatement(keys: CryptoKeyPair, text: string): Promise<{ publicKey: string; sig: string; digest: string }> {
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, keys.privateKey, bytes(text));
  const pub = await crypto.subtle.exportKey('raw', keys.publicKey);
  return { publicKey: b64url(pub), sig: b64url(sig), digest: await statementDigest(text) };
}

/** The signature as DER, the form openssl reads: SEQUENCE { INTEGER r, INTEGER s }. */
export function derSignature(rawSigB64: string): Uint8Array {
  const raw = fromB64url(rawSigB64);
  const int = (b: Uint8Array) => {
    let i = 0;
    while (i < b.length - 1 && b[i] === 0) i++;
    const v = b.slice(i);
    const body = v[0] & 0x80 ? Uint8Array.of(0, ...v) : v;
    return Uint8Array.of(0x02, body.length, ...body);
  };
  const r = int(raw.slice(0, 32));
  const s = int(raw.slice(32, 64));
  return Uint8Array.of(0x30, r.length + s.length, ...r, ...s);
}

/** The public key as a PEM file, the form openssl reads. */
export async function publicKeyPem(publicKeyB64: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', fromB64url(publicKeyB64), { name: 'ECDSA', namedCurve: 'P-256' }, true, ['verify']);
  const spki = new Uint8Array(await crypto.subtle.exportKey('spki', key));
  const b64 = btoa(String.fromCharCode(...spki)).match(/.{1,64}/g)!.join('\n');
  return `-----BEGIN PUBLIC KEY-----\n${b64}\n-----END PUBLIC KEY-----\n`;
}

/** Where a signing key lives, in plain words. */
export function keyPlace(s: Pick<SignedStatement, 'device' | 'keyStore'>): string {
  if (s.keyStore === 'secure-enclave') return 'iPhone, key held in the Secure Enclave';
  if (s.keyStore === 'keychain') return 'iPhone, key held in the Keychain on that phone only';
  if (s.keyStore === 'browser') return 'Web browser, key kept in that browser';
  return s.device === 'iphone' ? 'iPhone' : 'Web browser';
}
