// Runs the review in the browser: read each check-out note on the device, then check each new line against the
// earlier records, one call at a time (the on-device model takes one prompt at a time).
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ImportedReport } from '../import/types';
import type { TextModel } from '../ai/text';
import { checkLine, linesForNote, notesToRead, photoPair, type Check, type ClaimLine, type LineState, type Where } from '../core/review';
import { checkPhotos, checkPhotosScreened, photoPrompt, toBase64, type ImageModel } from '../ai/photo-check';
import { explainMatch, nothingToExplain, sameMarkPrompt } from '../ai/case';

export type Party = 'tenant' | 'landlord';
export type Stance = 'agree' | 'dispute';
export type Stances = Record<string, Partial<Record<Party, Stance>>>;

export interface Progress {
  phase: 'reading' | 'checking' | 'explaining' | 'photos' | 'done' | 'stopped';
  done: number;
  total: number;
}

/** `where` is where the first pass runs: on the device, or (for the sample, after one consent) in the cloud. */
export function useReview(target: ImportedReport, earlier: ImportedReport[], device: TextModel, cloud: TextModel, run: boolean, where: Where = 'on_device', consentBy?: Party, images?: ImageModel, cloudImages?: ImageModel, deviceImages?: ImageModel) {
  const [lines, setLines] = useState<ClaimLine[]>([]);
  const [checks, setChecks] = useState<Check[]>([]);
  const [progress, setProgress] = useState<Progress>({ phase: 'reading', done: 0, total: 0 });
  const [stances, setStances] = useState<Stances>({});
  const started = useRef(false);
  const log = useCallback((c: Check) => setChecks((xs) => [...xs, c]), []);
  const setState = useCallback((id: string, state: LineState) => setLines((ls) => ls.map((l) => (l.id === id ? { ...l, state } : l))), []);

  /** The photo check for one line. Only ever reaches the cloud after the party has seen the two photos and agreed. */
  const photosFor = useCallback(
    async (model: ImageModel, line: ClaimLine, by?: Party, screen?: ImageModel) => {
      const pair = photoPair(line);
      if (!pair || line.mark === null) return;
      const img = (p: typeof pair.now) => ({ base64: toBase64(p.bytes!), mimeType: p.mimeType ?? 'image/jpeg' });
      const c = screen ? await checkPhotosScreened(screen, model, img(pair.now), img(pair.then), line.mark, line.words, line.item) : await checkPhotos(model, img(pair.now), img(pair.then), line.mark, line.words, line.item);
      setLines((ls) => ls.map((l) => (l.id === line.id ? { ...l, photo: c } : l)));
      const ran: Where = c.src.includes('in_cloud') ? 'cloud' : 'on_device';
      const photos = c.sent ?? (c.now.shows === 'yes' ? 2 : 1);
      const sent = ran === 'cloud' ? photos * photoPrompt(line.mark, line.words, line.item).length : 0;
      log({ where: ran, step: 'photo check', ms: c.ms, sent, outcome: ran === 'cloud' ? `${c.verdict} (${photos} photo${photos === 1 ? '' : 's'} sent${c.kept ? `, ${c.kept} kept on the device by Gemini Nano` : ''})` : `${c.verdict}${c.kept ? ' (Gemini Nano kept the photos on the device)' : ''}`, consentBy: ran === 'cloud' ? by : undefined, at: new Date().toISOString() });
    },
    [log],
  );
  /** "Why is this the same mark?" for one struck or kept-open line, from the first-pass model. */
  const explainLine = useCallback(
    async (line: ClaimLine) => {
      const s = line.state;
      if (s.kind !== 'already' && s.kind !== 'worse') return null;
      // Same words in both reports: nothing for a model to explain, so none is asked and nothing is logged.
      if (nothingToExplain(line.words, s.quote)) return null;
      const m = { room: line.room, item: line.item, words: line.words, source: s.source, quote: s.quote };
      const r = await explainMatch(device, m);
      if (r.match) setLines((ls) => ls.map((l) => (l.id === line.id ? { ...l, match: r.match! } : l)));
      const ran: Where = r.match?.src.includes('in_cloud') || where === 'cloud' ? 'cloud' : 'on_device';
      log({ where: ran, step: 'explain match', ms: r.ms, sent: ran === 'cloud' ? sameMarkPrompt(m).length * r.tries.length : 0, outcome: r.match ? 'sentence passed the check' : `no sentence passed (${r.tries.flat()[0] ?? 'no answer'})`, consentBy: ran === 'cloud' ? consentBy : undefined, at: new Date().toISOString() });
      return r.match;
    },
    [device, log, where, consentBy],
  );

  useEffect(() => {
    if (!run || started.current) return;
    started.current = true;
    (async () => {
      const notes = notesToRead(target);
      setProgress({ phase: 'reading', done: 0, total: notes.length });
      const all: ClaimLine[] = [];
      for (const [i, n] of notes.entries()) {
        const found = await linesForNote(device, n, target, earlier, log, where, consentBy);
        all.push(...found);
        setLines((ls) => [...ls, ...found]);
        setProgress({ phase: 'reading', done: i + 1, total: notes.length });
      }
      setProgress({ phase: 'checking', done: 0, total: all.length });
      const checked: ClaimLine[] = [];
      for (const [i, line] of all.entries()) {
        const state = line.state.kind === 'checking' ? await checkLine(device, line, where, log, consentBy) : line.state;
        setState(line.id, state);
        checked.push({ ...line, state });
        setProgress({ phase: 'checking', done: i + 1, total: all.length });
      }
      // Gemini Nano says, in one checked sentence, why each match is the same mark.
      // Lines with the same words in both reports have nothing to explain, so they don't count in the progress.
      const matched = checked.filter((l) => (l.state.kind === 'already' || l.state.kind === 'worse') && !nothingToExplain(l.words, l.state.quote));
      for (const [i, line] of matched.entries()) {
        setProgress({ phase: 'explaining', done: i, total: matched.length });
        await explainLine(line);
      }
      // The photo check: a second signal for every line with a check-out photo and an earlier photo of the item.
      const pairs = images ? checked.map((l) => [l, photoPair(l)] as const).filter(([, p]) => p) : [];
      for (const [i, [line]] of pairs.entries()) {
        setProgress({ phase: 'photos', done: i, total: pairs.length });
        await photosFor(images!, line, consentBy);
      }
      setProgress((p) => ({ ...p, phase: 'done' }));
    })();
  }, [run, target, earlier, device, log, setState, where, consentBy, images, photosFor, explainLine]);

  const askPhotos = useCallback(async (line: ClaimLine, by: Party) => cloudImages && photosFor(cloudImages, line, by, deviceImages), [cloudImages, deviceImages, photosFor]);

  /** Only ever called after the party has seen the exact text and agreed to send it. */
  const askCloud = useCallback(
    async (line: ClaimLine, by: Party) => {
      setState(line.id, { kind: 'checking' });
      setState(line.id, await checkLine(cloud, line, 'cloud', log, by));
    },
    [cloud, log, setState],
  );

  const explain = explainLine;

  const take = useCallback((id: string, party: Party, stance: Stance) => setStances((s) => ({ ...s, [id]: { ...s[id], [party]: stance } })), []);

  return { lines, checks, progress, stances, askCloud, askPhotos, explain, take };
}
