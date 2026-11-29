import { describe, expect, it } from 'vitest';
import { promptKey, recording, refreshing, replay, speedFor } from './recorded';
import SAMPLE_RUN from '../app/sample-run.json';
import type { TextModel } from './text';

const live: TextModel = { generate: async (p) => ({ text: `answer to ${p}`, source: 'on_device' }) };
const signal = () => new AbortController().signal;

describe('recorded runs', () => {
  it('picks a speed that plays the whole run in about the target time, never slower than recorded', () => {
    const calls = [{ key: 'a', text: '', ms: 30_000 }, { key: 'b', text: '', ms: 30_000 }];
    expect(speedFor(calls, 12_000)).toBe(5);
    expect(speedFor([{ key: 'a', text: '', ms: 3_000 }], 12_000)).toBe(1);
    expect(speedFor([], 12_000)).toBe(1);
  });
  it('plays the sample run in about 12 seconds', () => {
    const calls = SAMPLE_RUN as { key: string; text: string; ms: number }[];
    const ms = calls.reduce((n, c) => n + c.ms, 0) / speedFor(calls, 12_000);
    expect(Math.round(ms)).toBeLessThanOrEqual(12_000);
  });
  it('keeps every live answer against a hash of its exact prompt', async () => {
    const r = recording(live);
    await r.model.generate('read note A', {}, signal());
    expect(r.calls).toMatchObject([{ key: promptKey('read note A'), text: 'answer to read note A' }]);
  });
  it('replays the answer only for the prompt it was given', async () => {
    const m = replay([{ key: promptKey('read note A'), text: 'A', ms: 1 }]).model;
    expect(await m.generate('read note A', {}, signal())).toEqual({ text: 'A', source: 'on_device (recorded)' });
    await expect(m.generate('read note B', {}, signal())).rejects.toThrow('no recorded answer');
  });
  it('plays repeated prompts back in the order they were answered', async () => {
    const k = promptKey('same');
    const m = replay([{ key: k, text: 'first', ms: 1 }, { key: k, text: 'second', ms: 1 }]).model;
    expect((await m.generate('same', {}, signal())).text).toBe('first');
    expect((await m.generate('same', {}, signal())).text).toBe('second');
  });
  it('skips to the result: a waiting answer arrives at once, and so does every one after it', async () => {
    const r = replay([{ key: promptKey('slow'), text: 'S', ms: 60_000 }, { key: promptKey('next'), text: 'N', ms: 60_000 }]);
    const started = Date.now();
    const pending = r.model.generate('slow', {}, signal());
    r.skip();
    expect((await pending).text).toBe('S');
    expect((await r.model.generate('next', {}, signal())).text).toBe('N');
    expect(Date.now() - started).toBeLessThan(1000);
  });
  it('tells similar prompts apart', () => {
    expect(promptKey('crack above window')).not.toBe(promptKey('crack above windows'));
  });
});

describe('re-recording only what changed', () => {
  it('replays answers to unchanged prompts and asks the live model only the new ones', async () => {
    const earlier = [{ key: promptKey('old'), text: 'kept', ms: 900 }];
    const asked: string[] = [];
    const live = { generate: async (p: string) => (asked.push(p), { text: 'fresh', source: 'on_device' }) };
    const r = refreshing(earlier, live);
    const sig = new AbortController().signal;
    expect((await r.model.generate('old', {}, sig)).text).toBe('kept');
    expect((await r.model.generate('new', {}, sig)).text).toBe('fresh');
    expect(asked).toEqual(['new']);
    expect(r.calls.map((c) => c.text)).toEqual(['kept', 'fresh']);
    expect(r.calls[0].ms).toBe(900);
    expect(r.counts()).toEqual({ kept: 1, asked: 1 });
  });
});
