// Runs the review in the browser: read each check-out note on the device, then check each new line against the
// earlier records, one call at a time (the on-device model takes one prompt at a time).
import { useCallback, useEffect, useRef, useState } from 'react';
import { checkLine, linesForNote, notesToRead } from '../core/review';
export function useReview(target, earlier, device, cloud, run) {
    const [lines, setLines] = useState([]);
    const [checks, setChecks] = useState([]);
    const [progress, setProgress] = useState({ phase: 'reading', done: 0, total: 0 });
    const [stances, setStances] = useState({});
    const started = useRef(false);
    const log = useCallback((c) => setChecks((xs) => [...xs, c]), []);
    const setState = useCallback((id, state) => setLines((ls) => ls.map((l) => (l.id === id ? { ...l, state } : l))), []);
    useEffect(() => {
        if (!run || started.current)
            return;
        started.current = true;
        (async () => {
            const notes = notesToRead(target);
            setProgress({ phase: 'reading', done: 0, total: notes.length });
            const all = [];
            for (const [i, n] of notes.entries()) {
                const found = await linesForNote(device, n, target, earlier, log);
                all.push(...found);
                setLines((ls) => [...ls, ...found]);
                setProgress({ phase: 'reading', done: i + 1, total: notes.length });
            }
            setProgress({ phase: 'checking', done: 0, total: all.length });
            for (const [i, line] of all.entries()) {
                setState(line.id, await checkLine(device, line, 'on_device', log));
                setProgress({ phase: 'checking', done: i + 1, total: all.length });
            }
            setProgress((p) => ({ ...p, phase: 'done' }));
        })();
    }, [run, target, earlier, device, log, setState]);
    /** Only ever called after the party has seen the exact text and agreed to send it. */
    const askCloud = useCallback(async (line, by) => {
        setState(line.id, { kind: 'checking' });
        setState(line.id, await checkLine(cloud, line, 'cloud', log, by));
    }, [cloud, log, setState]);
    const take = useCallback((id, party, stance) => setStances((s) => ({ ...s, [id]: { ...s[id], [party]: stance } })), []);
    return { lines, checks, progress, stances, askCloud, take };
}
