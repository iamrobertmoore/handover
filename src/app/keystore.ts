// This browser's signing key. Made once with Web Crypto as a non-extractable P-256 key, so the private half can sign
// but can never be read out, not even by this page, and kept in IndexedDB so the same key signs every review here.
const DB = 'handover-keys';
const STORE = 'keys';
const ID = 'signing-v1';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function run<T>(db: IDBDatabase, mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const r = f(db.transaction(STORE, mode).objectStore(STORE));
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

const generate = () => crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']) as Promise<CryptoKeyPair>;

let cached: Promise<CryptoKeyPair> | null = null;

/** The key pair for this browser. If IndexedDB is unavailable (a private window), a key for this visit only. */
export function deviceKeys(): Promise<CryptoKeyPair> {
  cached ??= (async () => {
    try {
      const db = await open();
      const found = await run<CryptoKeyPair | undefined>(db, 'readonly', (s) => s.get(ID));
      if (found?.privateKey && found.publicKey) return found;
      const keys = await generate();
      await run(db, 'readwrite', (s) => s.put(keys, ID));
      return keys;
    } catch {
      return generate();
    }
  })();
  return cached;
}
