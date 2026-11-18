// Reading one photo: two independent on-device passes, each with a hard time limit, then the
// escalation rules. The model sits behind a small interface so this logic is testable without Chrome.
import { decide } from '../core/escalation';
import { parseNote } from '../core/note';
export const PROMPT = `You are an inventory clerk writing a check-in or check-out report for a rented home.
Look at this one photo. List the main items you can see (up to 6), using only the allowed item names.
For each item give its condition (good, fair, poor or damaged) and the visible marks, chosen only from the
allowed list. Use an empty marks list when you see no defect.
Look closely at walls for small screw or plug holes, blue tack or tape residue, and hooks or fixings left behind.
Only record a mark you can clearly see in the photo. Also name the room type.`;
class Timeout extends Error {
}
async function onePass(model, image, timeoutMs) {
    const started = Date.now();
    const ctrl = new AbortController();
    let timer;
    const limit = new Promise((_, reject) => {
        timer = setTimeout(() => {
            ctrl.abort();
            reject(new Timeout());
        }, timeoutMs);
    });
    try {
        const answer = await Promise.race([model.read(image, ctrl.signal), limit]);
        const ms = Date.now() - started;
        const parsed = parseNote(answer.text);
        return parsed.ok
            ? { kind: 'ok', note: parsed.note, ms, source: answer.source }
            : { kind: 'schema', errors: parsed.errors, ms, source: answer.source };
    }
    catch (e) {
        const ms = Date.now() - started;
        if (e instanceof Timeout)
            return { kind: 'timeout', ms };
        return { kind: 'error', message: e instanceof Error ? e.message : String(e), ms };
    }
    finally {
        clearTimeout(timer);
    }
}
/** Passes run one after another: the on-device model serves one prompt at a time anyway. */
export async function readPhoto(model, image, opts = {}) {
    const passes = [];
    for (let i = 0; i < (opts.passes ?? 2); i++)
        passes.push(await onePass(model, image, opts.timeoutMs ?? 20_000));
    return { passes, decision: decide(passes, opts.flags ?? []) };
}
