// Runs the review in the browser: read each check-out note on the device, then check each new line against the
// earlier records, one call at a time (the on-device model takes one prompt at a time).
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ImportedReport } from '../import/types';
import type { TextModel } from '../ai/text';
import { checkLine, linesForNote, notesToRead, type Check, type ClaimLine, type LineState, type Where } from '../core/review';

export type Party = 'tenant' | 'landlord';
export type Stance = 'agree' | 'dispute';
export type Stances = Record<string, Partial<Record<Party, Stance>>>;

export interface Progress {
  phase: 'reading' | 'checking' | 'done' | 'stopped';
  done: number;
  total: number;
}

/** `where` is where the first pass runs: on the device, or (for the sample, after one consent) in the cloud. */
export function useReview(target: ImportedReport, earlier: ImportedReport[], device: TextModel, cloud: TextModel, run: boolean, where: Where = 'on_device', consentBy?: Party) {
  const [lines, setLines] = useState<ClaimLine[]>([]);
  const [checks, setChecks] = useState<Check[]>([]);
  const [progress, setProgress] = useState<Progress>({ phase: 'reading', done: 0, total: 0 });
  const [stances, setStances] = useState<Stances>({});
  const started = useRef(false);
  const log = useCallback((c: Check) => setChecks((xs) => [...xs, c]), []);
  const setState = useCallback((id: string, state: LineState) => setLines((ls) => ls.map((l) => (l.id === id ? { ...l, state } : l))), []);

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
      for (const [i, line] of all.entries()) {
        if (line.state.kind !== 'checking') continue;
        setState(line.id, await checkLine(device, line, where, log, consentBy));
        setProgress({ phase: 'checking', done: i + 1, total: all.length });
      }
      setProgress((p) => ({ ...p, phase: 'done' }));
    })();
  }, [run, target, earlier, device, log, setState, where, consentBy]);

  /** Only ever called after the party has seen the exact text and agreed to send it. */
  const askCloud = useCallback(
    async (line: ClaimLine, by: Party) => {
      setState(line.id, { kind: 'checking' });
      setState(line.id, await checkLine(cloud, line, 'cloud', log, by));
    },
    [cloud, log, setState],
  );

  const take = useCallback((id: string, party: Party, stance: Stance) => setStances((s) => ({ ...s, [id]: { ...s[id], [party]: stance } })), []);

  return { lines, checks, progress, stances, askCloud, take };
}
