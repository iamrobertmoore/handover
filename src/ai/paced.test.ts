import { describe, expect, it } from 'vitest';
import { paced } from './paced';
import type { TextModel } from './text';

const signal = () => new AbortController().signal;

describe('paced', () => {
  it('spaces calls by the gap', async () => {
    const waits: number[] = [];
    const m = paced({ generate: async () => ({ text: 'ok', source: 'cloud' }) }, 1000, 0, async (ms) => void waits.push(ms));
    await Promise.all([m.generate('a', {}, signal()), m.generate('b', {}, signal()), m.generate('c', {}, signal())]);
    expect(waits.length).toBe(2);
    expect(Math.max(...waits)).toBeGreaterThan(1500);
  });
  it('tries once more after a rate-limit answer, and gives up on anything else', async () => {
    let n = 0;
    const flaky: TextModel = { generate: async () => (n++ === 0 ? Promise.reject(new Error('[429] quota exceeded')) : { text: 'ok', source: 'cloud' }) };
    expect((await paced(flaky, 0, 0, async () => {}).generate('a', {}, signal())).text).toBe('ok');
    const broken: TextModel = { generate: async () => Promise.reject(new Error('bad schema')) };
    await expect(paced(broken, 0, 0, async () => {}).generate('a', {}, signal())).rejects.toThrow('bad schema');
  });
});
