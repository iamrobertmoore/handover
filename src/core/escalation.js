// When a photo leaves the device. The small model gives no confidence score, so "unsure" is a rule,
// written down here and shown to both parties. Nothing is sent without consent; this only decides what
// to ask about.
import { marksByItem } from './note';
import { isFirmMark } from './vocabulary';
export function decide(passes, flags = []) {
    const reasons = [];
    const ok = passes.filter((p) => p.kind === 'ok');
    for (const p of passes) {
        if (p.kind === 'schema')
            reasons.push({ rule: 'schema_failure', detail: p.errors.join('; ') });
        if (p.kind === 'timeout')
            reasons.push({ rule: 'schema_failure', detail: `no answer within ${p.ms} ms` });
        if (p.kind === 'error')
            reasons.push({ rule: 'schema_failure', detail: p.message });
    }
    const perPass = ok.map((p) => marksByItem(p.note));
    const items = new Set(perPass.flatMap((m) => [...m.keys()]));
    const merged = new Map();
    for (const item of items) {
        const counts = new Map();
        for (const m of perPass)
            for (const mark of m.get(item) ?? [])
                counts.set(mark, (counts.get(mark) ?? 0) + 1);
        merged.set(item, [...counts].map(([mark, seen]) => ({ mark, seen, of: ok.length })).sort((a, b) => b.seen - a.seen || a.mark.localeCompare(b.mark)));
        if (ok.length > 1) {
            // Only firm marks (damage, fixings) count as a disagreement; passes routinely differ on dirt and wear.
            const split = [...counts].filter(([mark, seen]) => isFirmMark(mark) && seen < ok.length).map(([mark]) => mark);
            if (split.length)
                reasons.push({ rule: 'passes_disagree', item, marks: split.sort() });
        }
    }
    for (const f of flags) {
        const seen = merged.get(f.item) ?? [];
        if (ok.length > 0 && seen.length === 0)
            reasons.push({ rule: 'flagged_without_marks', item: f.item, flag: f.text });
    }
    return { escalate: reasons.length > 0, reasons, merged };
}
/** Plain words for the ledger and the consent prompt. */
export function explain(r) {
    switch (r.rule) {
        case 'schema_failure':
            return `The on-device model did not give a usable answer (${r.detail}).`;
        case 'passes_disagree':
            return `Two on-device reads disagree about ${r.marks.join(', ')} on the ${r.item}.`;
        case 'flagged_without_marks':
            return `The report says "${r.flag}" about the ${r.item}, but the on-device model saw nothing there.`;
    }
}
