// The sample's files, fetched once while the start page is open, so the sample still runs after the network goes
// away (on-device runs need no network, and the site's files are served with no offline reuse). A file that isn't
// held yet, or failed, is fetched as usual.
const held = new Map<string, Promise<ArrayBuffer>>();

/** Starts fetching each URL not already held. */
export function hold(urls: string[], get: (u: string) => Promise<Response> = fetch) {
  for (const u of urls) {
    if (held.has(u)) continue;
    const p = get(u).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`${u}: ${r.status}`))));
    p.catch(() => held.delete(u));
    held.set(u, p);
  }
}

/** A fetch that answers from what `hold` fetched, and otherwise goes to the network. */
export async function heldFetch(u: string): Promise<Response> {
  const p = held.get(u);
  if (p) {
    try {
      return new Response((await p).slice(0));
    } catch {
      // Not held after all: fall through to the network.
    }
  }
  return fetch(u);
}
