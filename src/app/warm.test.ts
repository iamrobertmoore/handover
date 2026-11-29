import { afterEach, describe, expect, it, vi } from 'vitest';
import { heldFetch, hold } from './warm';

describe('the sample files held for offline use', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('answers from what was held, every time, with no network', async () => {
    hold(['/a.jpg'], async () => new Response(new Uint8Array([1, 2, 3])));
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('offline')));
    for (const _ of [1, 2]) expect([...new Uint8Array(await (await heldFetch('/a.jpg')).arrayBuffer())]).toEqual([1, 2, 3]);
  });

  it('goes to the network for a file not held or one that failed', async () => {
    hold(['/b.jpg'], async () => new Response('', { status: 404 }));
    const net = vi.fn(async () => new Response('net'));
    vi.stubGlobal('fetch', net);
    expect(await (await heldFetch('/b.jpg')).text()).toBe('net');
    expect(await (await heldFetch('/c.jpg')).text()).toBe('net');
    expect(net).toHaveBeenCalledTimes(2);
  });
});
