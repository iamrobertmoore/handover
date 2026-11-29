// A recorded on-device run, for a browser that cannot run Gemini Nano. Every answer was produced by Gemini Nano in
// Chrome on the sample flat; replaying feeds the same answers, with their real timings, through the same code that
// decides each line. Nothing is invented: a prompt with no recorded answer gets no answer.
import type { TextModel } from './text';
import type { ImageModel } from './photo-check';

export interface RecordedCall {
  /** Hash of the exact prompt, so an answer is only replayed for the prompt it was given. */
  key: string;
  text: string;
  ms: number;
}

/** FNV-1a, 32-bit: enough to tell a few dozen prompts apart, and stable across browsers. */
export function promptKey(prompt: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < prompt.length; i++) {
    h ^= prompt.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Wraps a live model and keeps every answer it gives. */
export function recording(model: TextModel) {
  const calls: RecordedCall[] = [];
  const wrapped: TextModel = {
    async generate(prompt, schema, signal) {
      const t = performance.now();
      const r = await model.generate(prompt, schema, signal);
      calls.push({ key: promptKey(prompt), text: r.text, ms: Math.round(performance.now() - t) });
      return r;
    },
  };
  return { model: wrapped, calls };
}

/** Re-records only what changed: a prompt the earlier run answered gets that answer back (with its recorded time),
 *  and any other prompt goes to the live model. Used when one step's prompt changes, so the steps whose prompts did
 *  not change keep the answers Gemini Nano gave them, and the new prompts get Nano's own new answers. */
export function refreshing(earlier: RecordedCall[], live: TextModel) {
  const byKey = new Map<string, RecordedCall[]>();
  for (const c of earlier) byKey.set(c.key, [...(byKey.get(c.key) ?? []), c]);
  const calls: RecordedCall[] = [];
  let kept = 0, asked = 0;
  const model: TextModel = {
    async generate(prompt, schema, signal) {
      const key = promptKey(prompt);
      const queue = byKey.get(key);
      if (queue?.length) {
        const c = queue.shift()!;
        calls.push(c);
        kept++;
        return { text: c.text, source: 'on_device' };
      }
      const t = performance.now();
      const r = await live.generate(prompt, schema, signal);
      calls.push({ key, text: r.text, ms: Math.round(performance.now() - t) });
      asked++;
      return r;
    },
  };
  return { model, calls, counts: () => ({ kept, asked }) };
}

/** The speed that plays a whole recorded run back in about `targetMs`: never slower than it was recorded. The calls
 *  ran one after another, so their recorded times add up to the run's length. */
export function speedFor(calls: RecordedCall[], targetMs: number): number {
  const total = calls.reduce((n, c) => n + c.ms, 0);
  return Math.max(1, total / targetMs);
}

/** Plays a recorded run back at the recorded timings divided by `speed`. `faster` and `skip` change the pace of
 *  what is left, so a viewer need not sit through the whole run. */
export function replay(calls: RecordedCall[], speed = 1) {
  const byKey = new Map<string, RecordedCall[]>();
  for (const c of calls) byKey.set(c.key, [...(byKey.get(c.key) ?? []), c]);
  let pace = speed;
  const waiting = new Set<() => void>();
  const model: TextModel = {
    async generate(prompt, _schema, signal) {
      const queue = byKey.get(promptKey(prompt));
      const c = queue?.length ? (queue.length > 1 ? queue.shift()! : queue[0]) : null;
      if (!c) throw new Error('no recorded answer for this prompt');
      await new Promise<void>((done, fail) => {
        const finish = () => (clearTimeout(t), waiting.delete(finish), done());
        const t = setTimeout(finish, Number.isFinite(pace) ? c.ms / pace : 0);
        waiting.add(finish);
        signal.addEventListener('abort', () => (clearTimeout(t), waiting.delete(finish), fail(new Error('aborted'))));
      });
      return { text: c.text, source: 'on_device (recorded)' };
    },
  };
  return {
    model,
    faster: (by = 4) => (pace *= by),
    skip: () => {
      pace = Infinity;
      for (const f of [...waiting]) f();
    },
  };
}

/** A photo question is recorded under its prompt plus a hash of the photo, so the same question about two photos
 *  keeps two answers, and a replay of the sample answers photo questions from the same recorded run. */
export const imageKeyPrompt = (prompt: string, base64: string) => `${prompt}\n[photo ${promptKey(base64)}]`;

export const imagesFrom = (m: TextModel): ImageModel => ({ generate: (p, img, sig) => m.generate(imageKeyPrompt(p, img.base64), {}, sig) });

/** Wraps a live image model and keeps each answer in `calls`, beside the text answers of the same run. */
export function recordingImages(model: ImageModel, calls: RecordedCall[]): ImageModel {
  return {
    async generate(prompt, image, signal) {
      const t = performance.now();
      const r = await model.generate(prompt, image, signal);
      calls.push({ key: promptKey(imageKeyPrompt(prompt, image.base64)), text: r.text, ms: Math.round(performance.now() - t) });
      return r;
    },
  };
}
