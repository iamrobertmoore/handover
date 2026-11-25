// Spaces calls to a model so a run of them stays inside a per-minute quota, and tries once more after a rate-limit
// answer. Used when the whole sample runs in the cloud: on the free tier, twenty calls at once are refused.
import type { TextModel } from './text';

const limited = (e: unknown) => /\b429\b|quota|resource.?exhausted|rate.?limit/i.test(e instanceof Error ? e.message : String(e));

export function paced(model: TextModel, gapMs: number, retryAfterMs = 8_000, wait = (ms: number) => new Promise((r) => setTimeout(r, ms))): TextModel {
  let next = 0;
  const slot = async () => {
    const at = Math.max(Date.now(), next);
    next = at + gapMs;
    if (at > Date.now()) await wait(at - Date.now());
  };
  return {
    async generate(prompt, schema, signal) {
      await slot();
      try {
        return await model.generate(prompt, schema, signal);
      } catch (e) {
        if (!limited(e) || signal.aborted) throw e;
        await wait(retryAfterMs);
        return model.generate(prompt, schema, signal);
      }
    },
  };
}
