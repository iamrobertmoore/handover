// The photo check: Gemini Nano looks at the check-out photo of an item, then at the earlier report's photo of the
// same item, and answers one narrow question about each: does it show the mark the report describes, and how big?
// Measured on real clerk photos, the on-device model is poor at finding marks unprompted, so it is never asked to.
// It is only asked to confirm a described mark, one photo per prompt (the on-device limit), and code compares the two
// answers. The result is a second signal beside the text check. It never strikes a line or changes an amount.
import type { Mark } from '../core/vocabulary';

export type Seen = 'yes' | 'no' | 'unclear';
export type Size = 'small' | 'medium' | 'large' | 'unclear';

export interface PhotoLook {
  shows: Seen;
  size: Size;
  /** Where in the photo, in the model's words: shown to a person, never used by code. */
  where: string;
}

export const photoSchema = () => ({
  type: 'object',
  properties: {
    shows: { type: 'string', enum: ['yes', 'no', 'unclear'] },
    size: { type: 'string', enum: ['small', 'medium', 'large', 'unclear'] },
    where: { type: 'string' },
  },
  required: ['shows', 'size', 'where'],
});

export function photoPrompt(mark: Mark, words: string, item: string) {
  return `This photo shows the ${item.toLowerCase()} in a rented home. A report describes this defect: """${words}""".
The kind of defect is: ${mark}.
Does this photo show that defect? Answer "yes" only if you can clearly see a ${mark} that fits the description.
Answer "no" if the area is visible and there is no such defect. Answer "unclear" if you cannot tell.
If you answer "yes", say how big it looks (small, medium or large) and where it is in the photo, in a few words.
Otherwise use "unclear" for the size and an empty place.`;
}

/** Code check of one answer: anything outside the schema is "unclear", never a yes. */
export function parseLook(raw: string): PhotoLook {
  try {
    const d = JSON.parse(raw) as Partial<PhotoLook>;
    const shows: Seen = d.shows === 'yes' || d.shows === 'no' ? d.shows : 'unclear';
    const size: Size = d.size === 'small' || d.size === 'medium' || d.size === 'large' ? d.size : 'unclear';
    return { shows, size: shows === 'yes' ? size : 'unclear', where: shows === 'yes' && typeof d.where === 'string' ? d.where.slice(0, 80) : '' };
  } catch {
    return { shows: 'unclear', size: 'unclear', where: '' };
  }
}

export type PhotoVerdict =
  /** Both photos show the described mark: the earlier photo backs an earlier record. */
  | 'earlier photo shows it'
  /** Both show it, and it looks bigger now. */
  | 'looks bigger now'
  /** The check-out photo shows it; the earlier photo, of the same item, shows no such mark. */
  | 'not in the earlier photo'
  /** The check-out photo does not show the described mark at all. */
  | 'not visible in the check-out photo'
  | 'photos unclear';

const RANK: Record<Size, number> = { small: 1, medium: 2, large: 3, unclear: 0 };

/** Code decides what the two answers mean together. */
export function comparePhotos(now: PhotoLook, then: PhotoLook): PhotoVerdict {
  if (now.shows === 'no') return 'not visible in the check-out photo';
  if (now.shows !== 'yes') return 'photos unclear';
  if (then.shows === 'no') return 'not in the earlier photo';
  if (then.shows !== 'yes') return 'photos unclear';
  return RANK[now.size] > RANK[then.size] && RANK[then.size] > 0 ? 'looks bigger now' : 'earlier photo shows it';
}

export interface PhotoCheck {
  verdict: PhotoVerdict;
  now: PhotoLook;
  then: PhotoLook;
  /** Where each answer came from, as Firebase AI Logic reported it. */
  src: string;
  ms: number;
  /** Photos that went to the cloud, and photos Gemini Nano kept on the device (it didn't see the mark). */
  sent?: number;
  kept?: number;
}

/** Whether the photo check agrees with the text check, in words for the line. */
export function photoNote(c: Pick<PhotoCheck, 'verdict'>, textKind: string): { text: string; tone: 'agrees' | 'look' | 'neutral' } {
  const struck = textKind === 'already';
  switch (c.verdict) {
    case 'earlier photo shows it':
      return struck ? { text: 'The earlier photo shows it too.', tone: 'agrees' } : { text: 'The earlier photo seems to show this mark already. Worth a look.', tone: 'look' };
    case 'looks bigger now':
      return { text: 'Both photos show it, and it looks bigger now. Worth a look.', tone: 'look' };
    case 'not in the earlier photo':
      // A "no" is weak evidence: in tests the cloud missed 20 of 45 marks that were there. So it never reads as a flag.
      return struck ? { text: 'The earlier photo doesn’t clearly show it. Small marks are often missed in photos, so the earlier words decide.', tone: 'neutral' } : { text: 'The earlier photo doesn’t clearly show it either.', tone: 'neutral' };
    case 'not visible in the check-out photo':
      return { text: 'The check-out photo doesn’t clearly show this mark.', tone: 'look' };
    default:
      return { text: 'The photos weren’t clear enough to say.', tone: 'neutral' };
  }
}

export interface ImageModel {
  /** One prompt with one image, answered against `photoSchema()`. */
  generate(prompt: string, image: { base64: string; mimeType: string }, signal: AbortSignal): Promise<{ text: string; source: string }>;
}

export const toBase64 = (bytes: Uint8Array) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

/** Asks about one photo, with a time limit. A failure is an "unclear", never a yes. */
export async function lookAt(model: ImageModel, image: { base64: string; mimeType: string }, mark: Mark, words: string, item: string, timeoutMs = 25_000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const started = Date.now();
  try {
    const r = await model.generate(photoPrompt(mark, words, item), image, ctrl.signal);
    return { look: parseLook(r.text), src: r.source, ms: Date.now() - started };
  } catch {
    return { look: parseLook(''), src: 'none', ms: Date.now() - started };
  } finally {
    clearTimeout(timer);
  }
}

/** The whole check for one line: the check-out photo first, then the earlier photo of the same item. */
export async function checkPhotos(
  model: ImageModel,
  now: { base64: string; mimeType: string },
  then: { base64: string; mimeType: string },
  mark: Mark,
  words: string,
  item: string,
): Promise<PhotoCheck> {
  const a = await lookAt(model, now, mark, words, item);
  const b = a.look.shows === 'yes' ? await lookAt(model, then, mark, words, item) : { look: parseLook(''), src: a.src, ms: 0 };
  return { verdict: comparePhotos(a.look, b.look), now: a.look, then: b.look, src: [a.src, b.src].filter((x, i, xs) => xs.indexOf(x) === i).join(', '), ms: a.ms + b.ms };
}

/**
 * The photo check with Gemini Nano screening on the device first. When Nano didn't say yes, it was right 8 times in 9
 * on the builder's photos; its "yes" was often wrong, and the cloud's "yes" was right about nine times in ten. So Nano
 * looks at each photo first: if it doesn't see the mark, the photo never leaves the device; if it does, Gemini in the
 * cloud confirms. On the 77 test questions this matched the cloud alone (24 of 45 against 25 of 45 found, 3 of 32
 * false yeses each) and kept 9 photos on the device.
 */
export async function checkPhotosScreened(
  screen: ImageModel,
  confirm: ImageModel,
  now: { base64: string; mimeType: string },
  then: { base64: string; mimeType: string },
  mark: Mark,
  words: string,
  item: string,
): Promise<PhotoCheck> {
  let sent = 0;
  let kept = 0;
  const srcs: string[] = [];
  const look = async (img: { base64: string; mimeType: string }) => {
    const a = await lookAt(screen, img, mark, words, item);
    srcs.push(a.src);
    // Nano's "no" or "unclear" keeps the photo here; a failed call (no answer) is not a reading, so the cloud is asked.
    if (a.look.shows !== 'yes' && a.src !== 'none') {
      kept++;
      return { look: a.look, ms: a.ms };
    }
    sent++;
    const c = await lookAt(confirm, img, mark, words, item);
    srcs.push(c.src);
    return { look: c.look, ms: a.ms + c.ms };
  };
  const a = await look(now);
  const b = a.look.shows === 'yes' ? await look(then) : { look: parseLook(''), ms: 0 };
  return { verdict: comparePhotos(a.look, b.look), now: a.look, then: b.look, src: srcs.filter((x, i, xs) => xs.indexOf(x) === i).join(', '), ms: a.ms + b.ms, sent, kept };
}

// ---------- The describe-then-check variant ----------
// Asked "does it show X?", the on-device model says yes to almost anything. Asked to describe what it sees, it
// commits to words before knowing what is being checked, and code then looks for the mark's words in them.

export const describeSchema = () => ({
  type: 'object',
  properties: { description: { type: 'string' }, clean: { type: 'boolean' } },
  required: ['description', 'clean'],
});

export function describePrompt(item: string) {
  return `This photo shows the ${item.toLowerCase()} in a rented home, taken for an inventory report.
In one or two plain sentences, describe any damage, marks, dirt, stains, holes, cracks, chips or wear you can see on it,
and where. Only describe what you can actually see. If it looks clean and undamaged, say so and set clean to true.`;
}

/** Code check of a description: the mark counts as seen only if the description uses a word for that kind of mark. */
export function lookFromDescription(raw: string, mentions: (text: string) => boolean): PhotoLook {
  try {
    const d = JSON.parse(raw) as { description?: unknown; clean?: unknown };
    const text = typeof d.description === 'string' ? d.description : '';
    if (!text.trim()) return { shows: 'unclear', size: 'unclear', where: '' };
    if (mentions(text)) return { shows: 'yes', size: /\b(large|big|extensive|heavy|deep|major)\b/i.test(text) ? 'large' : /\b(small|minor|slight|faint|tiny|light)\b/i.test(text) ? 'small' : 'medium', where: text.slice(0, 80) };
    return { shows: 'no', size: 'unclear', where: '' };
  } catch {
    return { shows: 'unclear', size: 'unclear', where: '' };
  }
}
