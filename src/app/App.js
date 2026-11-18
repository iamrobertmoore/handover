import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useState } from 'react';
import { app, prepareTextDevice, textDeviceStatus } from './firebase-app';
import { arrange, describe, formatDate, year } from './load';
import { Review } from './Review';
import { loadSample } from './sample';
export function App() {
    const [stage, setStage] = useState({ at: 'start' });
    const [party, setParty] = useState('tenant');
    const [device, setDevice] = useState('checking');
    const [progress, setProgress] = useState(0);
    useEffect(() => {
        textDeviceStatus().then(setDevice);
    }, []);
    /** Chrome only fetches the model after a click, so the first review also prepares it. */
    async function begin(target, earlier) {
        if (device === 'downloadable' || device === 'downloading') {
            setDevice('preparing');
            await prepareTextDevice(app, setProgress);
            setDevice(await textDeviceStatus());
        }
        setStage({ at: 'review', target, earlier });
    }
    return (_jsxs("div", { className: "page", children: [_jsxs("nav", { className: "top", children: [_jsx("span", { className: "brand", children: "Handover" }), _jsx("div", { className: "seg", role: "group", "aria-label": "I am the", children: ['tenant', 'landlord'].map((p) => (_jsx("button", { "aria-pressed": party === p, onClick: () => setParty(p), children: p === 'tenant' ? 'Tenant' : 'Landlord' }, p))) })] }), stage.at === 'start' ? (_jsx(Start, { device: device, progress: progress, onBegin: begin })) : (_jsx(Review, { target: stage.target.report, earlier: stage.earlier.map((l) => l.report), party: party, onBack: () => setStage({ at: 'start' }) })), _jsx("footer", { className: "foot", children: "Open source under the Apache 2.0 licence. Built with Firebase AI Logic: Gemini Nano on this device, Gemini in the cloud only with consent." })] }));
}
function Start({ device, progress, onBegin }) {
    const [loaded, setLoaded] = useState([]);
    const [busy, setBusy] = useState('');
    const [error, setError] = useState('');
    const arranged = arrange(loaded);
    const cannot = device === 'unavailable';
    async function onFiles(files) {
        if (!files?.length)
            return;
        setError('');
        const { importPdf } = await import('../import/browser');
        const out = [...loaded];
        for (const f of Array.from(files)) {
            setBusy(`Opening ${f.name} on this device…`);
            try {
                out.push({ name: f.name, report: await importPdf(f) });
            }
            catch (e) {
                setError(`${f.name}: ${e instanceof Error ? e.message : String(e)}`);
            }
        }
        setBusy('');
        setLoaded(out);
    }
    return (_jsxs("main", { className: "start", children: [_jsx("h1", { children: "Only what changed counts." }), _jsx("p", { className: "lede", children: "A check-out report lists damage as new. Handover reads every earlier report you have and finds the marks that were already written down. Your reports are read by the model on this device and are not uploaded." }), _jsxs("div", { className: "choices", children: [_jsx("button", { className: "primary big", disabled: cannot || device === 'preparing', onClick: async () => {
                            const { target, earlier } = await loadSample();
                            onBegin({ name: 'Sample check-out', report: target }, [{ name: 'Sample 2024 report', report: earlier }]);
                        }, children: "Try a sample flat" }), _jsxs("label", { className: `drop ${cannot ? 'off' : ''}`, children: [_jsx("input", { type: "file", accept: "application/pdf", multiple: true, disabled: cannot, onChange: (e) => onFiles(e.target.files) }), _jsx("b", { children: "Add your own reports" }), _jsx("span", { children: "The check-out PDF and any earlier check-in or check-out reports for the same home" })] })] }), busy ? _jsxs("p", { className: "status", children: [_jsx("span", { className: "pulse" }), " ", busy] }) : null, error ? _jsx("p", { className: "error", children: error }) : null, device === 'preparing' ? _jsxs("p", { className: "status", children: [_jsx("span", { className: "pulse" }), " Getting the on-device model ready \u00B7 ", Math.round(progress * 100), "%"] }) : null, cannot ? (_jsx("p", { className: "error", children: "This browser can\u2019t run Gemini Nano on the device. Use desktop Chrome with on-device AI turned on." })) : null, arranged ? (_jsxs("section", { className: "reports", children: [_jsxs("ul", { children: [_jsxs("li", { className: "target", children: [_jsx("b", { children: formatDate(arranged.target.report.checkOutDate) }), " ", arranged.target.name, " \u00B7 ", describe(arranged.target.report), " ", _jsx("em", { children: "under review" })] }), arranged.earlier.map((l) => (_jsxs("li", { children: [_jsx("b", { children: year(l.report) }), " ", l.name, " \u00B7 ", describe(l.report), " ", _jsx("em", { children: "earlier record" })] }, l.name)))] }), _jsx("button", { className: "primary", disabled: cannot, onClick: () => onBegin(arranged.target, arranged.earlier), children: "Check it on this device" })] })) : null] }));
}
