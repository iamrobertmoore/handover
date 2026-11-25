import { describe, expect, it } from 'vitest';
import { promptKey, recording, replay } from './recorded';
import type { TextModel } from './text';

const live: TextModel = { generate: async (p) => ({ text: `answer to ${p}`, source: 'on_device' }) };
const signal = () => new AbortController().signal;

describe('recorded runs', () => {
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
