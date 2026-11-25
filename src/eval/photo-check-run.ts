// Dev-only: measures the photo check's one question ("does this photo show the described mark?") on a private set
// whose key was written before any model run: yes on marks the key has, no on a mark it doesn't.
import type { FirebaseApp } from 'firebase/app';
import { imageModel, InferenceMode } from '../ai/firebase';
import { describeSchema, describePrompt, lookFromDescription } from '../ai/photo-check';
import { quoteMentions } from '../ai/text';
import { lookAt, toBase64 } from '../ai/photo-check';
import type { Mark } from '../core/vocabulary';

interface KeyEntry { photo: string; subject: string; items: { item: string; marks: Mark[]; certainty: string }[]; clean: boolean }
const CONTRAST: Mark[] = ['crack', 'fixing hole', 'scuff', 'stain', 'chip'];

export async function runPhotoCheck(app: FirebaseApp, mode: 'device' | 'cloud', progress: (s: string) => void, set = 'unseen', variant: 'ask' | 'describe' = 'ask') {
  const im = mode === 'device' ? InferenceMode.ONLY_ON_DEVICE : InferenceMode.ONLY_IN_CLOUD;
  const model = imageModel(app, im);
  const describer = imageModel(app, im, describeSchema);
  const described = new Map<string, { text: string; src: string; ms: number }>();
  const key: KeyEntry[] = await fetch(`/eval-data/${set}/key.json`).then((r) => r.json());
  const questions: { photo: string; item: string; mark: Mark; expect: 'yes' | 'no' }[] = [];
  for (const e of key) {
    if (e.subject !== 'room surface') continue;
    const present = new Set(e.items.flatMap((i) => i.marks));
    for (const i of e.items) if (i.certainty === 'clear') for (const m of i.marks) questions.push({ photo: e.photo, item: i.item, mark: m, expect: 'yes' });
    const absent = CONTRAST.find((m) => !present.has(m));
    if (absent) questions.push({ photo: e.photo, item: e.items[0]?.item ?? 'wall', mark: absent, expect: 'no' });
  }
  const results = [];
  for (const [n, q] of questions.entries()) {
    progress(`${mode} photo check ${n + 1}/${questions.length}`);
    const bytes = new Uint8Array(await (await fetch(`/eval-data/${set}/photos/${q.photo}`)).arrayBuffer());
    const image = { base64: toBase64(bytes), mimeType: 'image/jpeg' };
    if (variant === 'describe') {
      // One description per photo and item, made before the model knows which mark is being checked.
      const k = `${q.photo}|${q.item}`;
      if (!described.has(k)) {
        const t = performance.now();
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 25_000);
        const d = await describer.generate(describePrompt(q.item), image, ctrl.signal).catch(() => ({ text: '', source: 'none' }));
        clearTimeout(timer);
        described.set(k, { text: d.text, src: d.source, ms: Math.round(performance.now() - t) });
      }
      const d = described.get(k)!;
      const look = lookFromDescription(d.text, (text) => quoteMentions(q.mark, text));
      results.push({ ...q, ...look, raw: d.text, src: d.src, ms: d.ms });
    } else {
      const r = await lookAt(model, image, q.mark, `${q.mark} to ${q.item}`, q.item);
      results.push({ ...q, ...r.look, src: r.src, ms: r.ms });
    }
    if (mode === 'cloud') await new Promise((ok) => setTimeout(ok, 1200));
  }
  return { set, mode, variant, at: new Date().toISOString(), ua: navigator.userAgent, questions: questions.length, results };
}
