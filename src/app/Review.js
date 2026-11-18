import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useMemo, useRef, useState } from 'react';
import { claimText, tally } from '../core/review';
import { CLOUD_MODEL, inCloud, onDevice } from './firebase-app';
import { formatDate, year } from './load';
import { useReview } from './useReview';
export function Review({ target, earlier, party, onBack }) {
    const { lines, checks, progress, stances, askCloud, take } = useReview(target, earlier, onDevice, inCloud, true);
    const [asking, setAsking] = useState(null);
    const t = tally(lines);
    const rooms = useMemo(() => {
        const m = new Map();
        for (const l of lines)
            m.set(l.room, [...(m.get(l.room) ?? []), l]);
        return [...m.entries()];
    }, [lines]);
    const left = t.stands + t.look + t.checking;
    return (_jsxs("div", { className: "review", children: [_jsx("button", { className: "link", onClick: onBack, children: "\u2190 other reports" }), _jsxs("header", { className: "review-head", children: [_jsxs("div", { children: [_jsxs("p", { className: "eyebrow", children: ["Check-out of ", formatDate(target.checkOutDate)] }), _jsxs("h1", { children: [_jsx("span", { className: "num", children: progress.phase === 'reading' ? '…' : left }), " of ", t.listed || '…', " new marks", progress.phase === 'reading' ? ' found so far' : ' still to discuss'] }), _jsxs("p", { className: "sub", children: [t.already > 0 ? (_jsxs(_Fragment, { children: [_jsx("b", { children: t.already }), " ", t.already === 1 ? 'was' : 'were', " already written down before this tenancy began, in the check-in or an earlier report.", ' '] })) : null, "Checked against ", earlier.length ? earlier.map((r) => `the ${year(r)} report`).join(', ') + ' and ' : '', "the check-in column."] })] }), _jsx(Status, { progress: progress })] }), rooms.map(([room, ls]) => (_jsxs("section", { className: "room", children: [_jsx("h2", { children: title(room) }), _jsx("ul", { children: ls.map((l) => (_jsx(Line, { line: l, party: party, stances: stances, onTake: take, onAsk: () => setAsking(l) }, l.id))) })] }, room))), progress.phase === 'done' && !lines.length ? _jsx("p", { className: "sub", children: "The check-out lists nothing new." }) : null, _jsx(Ledger, { checks: checks }), asking ? (_jsx(Consent, { line: asking, party: party, onCancel: () => setAsking(null), onSend: () => {
                    askCloud(asking, party);
                    setAsking(null);
                } })) : null] }));
}
const title = (s) => s.toLowerCase().replace(/(^|[\s(/-])([a-z])/g, (_, a, b) => a + b.toUpperCase());
function Status({ progress }) {
    if (progress.phase === 'done')
        return _jsx("p", { className: "status done", children: "All checked on this device" });
    const what = progress.phase === 'reading' ? 'Reading the clerk’s notes' : 'Looking for each mark in earlier records';
    return (_jsxs("p", { className: "status", children: [_jsx("span", { className: "pulse" }), " ", what, " on this device \u00B7 ", progress.done, " of ", progress.total || '…'] }));
}
function Line({ line, party, stances, onTake, onAsk }) {
    const s = line.state;
    const mine = stances[line.id]?.[party];
    const other = party === 'tenant' ? 'landlord' : 'tenant';
    const theirs = stances[line.id]?.[other];
    const earlierPhotos = s.kind === 'already' ? line.earlier.find((r) => r.source === s.source)?.photos ?? [] : [];
    return (_jsxs("li", { className: `line ${s.kind}`, children: [_jsxs("div", { className: "claim", children: [_jsxs("div", { className: "meta", children: [_jsx("span", { className: "mark", children: line.mark }), _jsx("span", { className: "item", children: line.item })] }), _jsx("p", { className: "words", children: _jsx("span", { className: "what", children: line.words }) }), _jsx(Photos, { photos: line.photos, label: "at check-out" })] }), _jsxs("div", { className: "evidence", children: [s.kind === 'checking' ? _jsx("p", { className: "pending", children: "Checking earlier records\u2026" }) : null, s.kind === 'already' ? (_jsxs(_Fragment, { children: [_jsx("p", { className: "verdict", children: "Already recorded" }), _jsxs("blockquote", { children: ["\u201C", s.quote, "\u201D"] }), _jsxs("p", { className: "source", children: [s.source, _jsx(By, { where: s.by })] }), _jsx(Photos, { photos: earlierPhotos, label: "earlier" })] })) : null, s.kind === 'new' ? (_jsxs(_Fragment, { children: [_jsx("p", { className: "verdict", children: "Not in any earlier record" }), _jsxs("p", { className: "source", children: [s.reason === 'no earlier record for this item' ? 'No earlier report covers this item.' : `Checked ${line.earlier.length} earlier records.`, s.by !== 'code' ? _jsx(By, { where: s.by }) : null] })] })) : null, s.kind === 'look' ? (_jsxs(_Fragment, { children: [_jsx("p", { className: "verdict", children: "Needs a person to look" }), _jsx("p", { className: "source", children: plain(s.reason) }), _jsx("button", { className: "ask-cloud", onClick: onAsk, children: "Ask Gemini in the cloud" })] })) : null] }), _jsxs("div", { className: "stance", children: [_jsx("div", { className: "seg", role: "group", "aria-label": `Your view as ${party}`, children: ['agree', 'dispute'].map((k) => (_jsx("button", { "aria-pressed": mine === k, onClick: () => onTake(line.id, party, k), children: k === 'agree' ? 'Agree' : 'Dispute' }, k))) }), _jsx("small", { children: theirs ? `${other} ${theirs === 'agree' ? 'agrees' : 'disputes'}` : `waiting for ${other}` })] })] }));
}
/** The code's reasons, in words a tenant or landlord would use. */
function plain(reason) {
    if (reason === 'an earlier record may cover it')
        return 'An earlier record may cover it, but not clearly.';
    const kind = reason.match(/^the quote does not mention an? (.+)$/)?.[1];
    if (kind)
        return `The model pointed to an earlier record that does not mention ${kind}, so its answer was set aside.`;
    if (reason.startsWith('the quoted words are not in'))
        return 'The model quoted words that are not in any earlier record, so its answer was set aside.';
    if (reason.startsWith('no usable answer'))
        return 'The on-device model gave no usable answer in time.';
    return reason;
}
function By({ where }) {
    return _jsx("span", { className: `by ${where}`, children: where === 'cloud' ? 'checked in the cloud, with consent' : 'checked on this device' });
}
const urls = new Map();
function photoUrl(p) {
    if (p.bytes) {
        let u = urls.get(p.id);
        if (!u) {
            u = URL.createObjectURL(new Blob([p.bytes], { type: p.mimeType ?? 'image/jpeg' }));
            urls.set(p.id, u);
        }
        return u;
    }
    return null;
}
function Photos({ photos, label }) {
    const shown = photos.map((p) => [p, photoUrl(p)]).filter(([, u]) => u).slice(0, 3);
    if (!shown.length)
        return null;
    return (_jsx("div", { className: "photos", "aria-label": `Photos ${label}`, children: shown.map(([p, u]) => (_jsx("a", { href: p.url ?? u, target: "_blank", rel: "noreferrer", children: _jsx("img", { src: u, alt: `Clerk photo ${p.ref ?? ''}, ${label}`, loading: "lazy" }) }, p.id))) }));
}
function Consent({ line, party, onCancel, onSend }) {
    const ref = useRef(null);
    useEffect(() => {
        ref.current?.showModal();
    }, []);
    const text = claimText(line);
    return (_jsxs("dialog", { ref: ref, className: "consent", onCancel: onCancel, children: [_jsx("h3", { children: "Send this text to the cloud?" }), _jsxs("p", { children: ["The on-device model could not settle this line. Gemini in the cloud reads text more reliably. Exactly the text below leaves this device, sent through Firebase to", ' ', _jsx("code", { children: CLOUD_MODEL }), ": the clerk\u2019s words for this item and the earlier records of the same room. No photos, names or address."] }), _jsx("pre", { children: text }), _jsxs("p", { className: "small", children: [text.length, " characters \u00B7 recorded in the ledger as sent by the ", party] }), _jsxs("div", { className: "row", children: [_jsx("button", { onClick: onCancel, children: "Keep it on this device" }), _jsx("button", { className: "primary", onClick: onSend, children: "Send these words" })] })] }));
}
function Ledger({ checks }) {
    const device = checks.filter((c) => c.where === 'on_device');
    const cloud = checks.filter((c) => c.where === 'cloud');
    const sent = cloud.reduce((n, c) => n + c.sent, 0);
    return (_jsxs("details", { className: "ledger", children: [_jsxs("summary", { children: ["Ledger: ", device.length, " model calls on this device, ", cloud.length, " in the cloud \u00B7 ", sent, " characters sent"] }), _jsxs("table", { children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { children: "Where" }), _jsx("th", { children: "Step" }), _jsx("th", { children: "Answer" }), _jsx("th", { children: "Time" }), _jsx("th", { children: "Sent" })] }) }), _jsx("tbody", { children: checks.map((c, i) => (_jsxs("tr", { className: c.where, children: [_jsx("td", { children: c.where === 'cloud' ? `cloud, consent: ${c.consentBy}` : 'this device' }), _jsx("td", { children: c.step }), _jsx("td", { children: c.outcome }), _jsxs("td", { children: [(c.ms / 1000).toFixed(1), " s"] }), _jsx("td", { children: c.sent })] }, i))) })] })] }));
}
