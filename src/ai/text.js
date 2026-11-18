// The text side: reading a clerk's note into structured marks, and checking whether a mark the check-out calls
// new is already in an earlier record. Both run on the device (Gemini Nano in Chrome, Apple's model on iPhone),
// and every answer is checked by code before anyone sees it.
import { MARKS, isMark } from '../core/vocabulary';
export class TimeoutError extends Error {
}
export async function withTimeout(ms, run) {
    const ctrl = new AbortController();
    let timer;
    const limit = new Promise((_, reject) => {
        timer = setTimeout(() => (ctrl.abort(), reject(new TimeoutError(`no answer within ${ms} ms`))), ms);
    });
    try {
        return await Promise.race([run(ctrl.signal), limit]);
    }
    finally {
        clearTimeout(timer);
    }
}
export const noteMarksSchema = () => ({
    type: 'object',
    properties: {
        marks: {
            type: 'array',
            maxItems: 8,
            items: {
                type: 'object',
                properties: {
                    mark: { type: 'string', enum: [...MARKS] },
                    status: { type: 'string', enum: ['new', 'as before'] },
                    words: { type: 'string' },
                },
                required: ['mark', 'status', 'words'],
            },
        },
    },
    required: ['marks'],
});
export function notePrompt(item, column, text) {
    return `You are reading one entry from a property inventory clerk's report.
Item: ${item}. Column: condition at ${column}.
List every defect the entry describes. For each give the closest mark from the allowed list, whether it is new
or as before, and the clerk's exact words for it, copied from the entry.
Rules: "As Check In" on its own means nothing new. Text after "As Check In +" is new. In the check-in column
everything is "as before". Screw, nail, pin or plug holes are "fixing hole"; hooks or plugs still attached are
"fixing left on wall"; blu-tack, tape or glue marks are "adhesive residue"; rub or transit marks are "scuff";
dust, residue, grease or splatter are "dirt"; general wearing, balding, fraying or finger shading is "wear".
Ignore meter readings, keys, tests and lists of contents. If no defect is described, return an empty list.
Entry: """${text}"""`;
}
const squash = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/**
 * Whether a defect is new or already there follows from the report's layout, so code decides it, not the model:
 * everything in the check-in column is "as before"; in the check-out column, words after "As Check In +" are new
 * and words before it are as before; otherwise check-out text is new.
 */
export function statusFromLayout(column, text, words) {
    if (column === 'check-in')
        return 'as before';
    const t = squash(text);
    const w = squash(words);
    const at = t.search(/\bas check in\b/);
    if (at < 0)
        return 'new';
    const after = t.slice(at + 'as check in'.length);
    return after.includes(w) ? 'new' : 'as before';
}
/** Plain words a clerk uses for each mark. An earlier quote only counts if it uses words for the same mark. */
export const MARK_WORDS = {
    'crack': /\bcrack/,
    'hole': /\bhole|\bholes\b/,
    'chip': /\bchip/,
    'dent': /\bdent|\bindent/,
    'broken glass': /\bbroken\b.*\bglass|\bcracked\b.*\b(glass|pane)/,
    'burn': /\bburn|\bscorch/,
    'tear': /\btear|\btorn|\bfray|\bripped/,
    'missing part': /\bmissing|\bnot seen|\babsent/,
    'water damage': /\bwater damage|\bwater stain|\bwater mark/,
    'mould': /\bmould|\bmold|\bmildew/,
    'damp': /\bdamp/,
    'peeling paint': /\bpeel|\bflak|\bshrinkage/,
    'rust': /\brust/,
    'stain': /\bstain|\bmarking|\bwater mark|\bdiscolou?r/,
    'dirt': /\bdust|\bdirt|\bresidue|\bgrease|\bgreasy|\bsplatter|\bsoil|\bgrime|\bcobweb|\bscale|limescale/,
    'adhesive residue': /\btape|\bblu.?tac|\badhesive|\bglue|\bsticker/,
    'scuff': /\bscuff|\brub|\btransit mark|\bmarks?\b/,
    'scratch': /\bscratch/,
    'wear': /\bwear|\bworn|\bshading|\bsoiling|\bloose|\bperish|\bflatten|\busage|\bbald/,
    'fixing hole': /\bfit(ment|ting) hole|\bscrew hole|\bnail hole|\bpin hole|\brawl ?plug|\bplug|\bholes?\b|\bfixing/,
    'fixing left on wall': /\bhook|\bplug|\bbracket|\bfixture|\bfixing|\bnail/,
};
/** Code check that an earlier quote talks about the same kind of defect as the claim. */
export const quoteMentions = (mark, quote) => MARK_WORDS[mark].test(quote.toLowerCase());
/** Code check: drop anything outside the vocabulary or not actually written in the note. */
export function checkNoteMarks(raw, text, column) {
    let data;
    try {
        data = JSON.parse(raw);
    }
    catch {
        return { ok: false, error: 'not valid JSON' };
    }
    const list = data?.marks;
    if (!Array.isArray(list))
        return { ok: false, error: 'no marks list' };
    const source = squash(text);
    const marks = [];
    let dropped = 0;
    for (const m of list) {
        const words = typeof m.words === 'string' ? m.words : '';
        if (isMark(m.mark) && (m.status === 'new' || m.status === 'as before') && squash(words) && source.includes(squash(words))) {
            marks.push({ mark: m.mark, status: column ? statusFromLayout(column, text, words) : m.status, words });
        }
        else
            dropped++;
    }
    return { ok: true, marks, dropped };
}
export async function readNote(model, item, column, text, timeoutMs = 20_000) {
    const started = Date.now();
    try {
        const a = await withTimeout(timeoutMs, (s) => model.generate(notePrompt(item, column, text), noteMarksSchema(), s));
        return { ...checkNoteMarks(a.text, text, column), ms: Date.now() - started, source: a.source };
    }
    catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : String(e), ms: Date.now() - started };
    }
}
export const earlierSchema = () => ({
    type: 'object',
    properties: {
        verdict: { type: 'string', enum: ['already recorded', 'not recorded', 'unclear'] },
        source: { type: 'string' },
        quote: { type: 'string' },
    },
    required: ['verdict', 'source', 'quote'],
});
export function earlierPrompt(claim, item, earlier) {
    const records = earlier.map((r, i) => `Record ${i + 1} (${r.source}): """${r.text}"""`).join('\n');
    return `A check-out report says this defect on the ${item} is new: """${claim}""".
Do any of the earlier records below already describe the same defect on the same item, at a compatible place?
Answer "already recorded" only if one does, and copy the exact words from that record as the quote and its
source label as the source. Answer "unclear" if a record is vague enough that it might cover it (for example
"marks throughout"). Otherwise answer "not recorded" with an empty quote and source.
${records}`;
}
/** Code check: "already recorded" stands only if the quote really is in the named earlier record. */
export function checkEarlier(raw, earlier, mark) {
    let d;
    try {
        d = JSON.parse(raw);
    }
    catch {
        return { verdict: 'invalid', error: 'not valid JSON' };
    }
    if (d.verdict === 'not recorded')
        return { verdict: 'not recorded' };
    if (d.verdict === 'unclear')
        return { verdict: 'unclear' };
    if (d.verdict !== 'already recorded')
        return { verdict: 'invalid', error: 'unknown verdict' };
    const quote = (typeof d.quote === 'string' ? d.quote : '').trim().replace(/^["'\u201c\u201d]+|["'\u201c\u201d]+$/g, '').trim();
    const hit = earlier.find((r) => squash(quote).length >= 4 && squash(r.text).includes(squash(quote)));
    if (!hit)
        return { verdict: 'unclear', reason: 'the quoted words are not in any earlier record' };
    if (mark && !quoteMentions(mark, quote))
        return { verdict: 'unclear', reason: `the quote does not mention a ${mark}` };
    return { verdict: 'already recorded', source: hit.source, quote };
}
export async function checkClaim(model, claim, item, earlier, timeoutMs = 20_000, mark) {
    const started = Date.now();
    if (earlier.length === 0)
        return { verdict: 'not recorded', reason: 'no earlier record for this item', ms: 0 };
    try {
        const a = await withTimeout(timeoutMs, (s) => model.generate(earlierPrompt(claim, item, earlier), earlierSchema(), s));
        return { ...checkEarlier(a.text, earlier, mark), ms: Date.now() - started, answeredBy: a.source };
    }
    catch (e) {
        return { verdict: 'invalid', error: e instanceof Error ? e.message : String(e), ms: Date.now() - started };
    }
}
