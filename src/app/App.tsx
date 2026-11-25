import { useEffect, useState } from 'react';
import type { DeviceStatus } from '../ai/firebase';
import { app, prepareTextDevice, textDeviceStatus } from './firebase-app';
import { arrange, describe, formatDate, year, type Loaded } from './load';
import { Review, type Mode } from './Review';
import { CLOUD_MODEL } from './firebase-app';
import { Shared } from './Shared';
import { Sticker } from './Sticker';
import { loadSample, SAMPLE_CHECK_OUT, SAMPLE_DEDUCTIONS, SAMPLE_EARLIER } from './sample';
import { useRef } from 'react';
import type { ImportedReport } from '../import/types';
import type { Party } from './useReview';

type Stage = { at: 'start' } | { at: 'review'; target: Loaded; earlier: Loaded[]; mode: Mode; deductions?: Record<string, number> } | { at: 'shared'; code: string };

const codeInPath = () => location.pathname.match(/^\/r\/([a-z0-9]{12})\/?$/)?.[1] ?? null;

export function App() {
  const [stage, setStage] = useState<Stage>(() => {
    const code = codeInPath();
    return code ? { at: 'shared', code } : { at: 'start' };
  });

  useEffect(() => {
    const back = () => {
      const code = codeInPath();
      setStage(code ? { at: 'shared', code } : { at: 'start' });
    };
    addEventListener('popstate', back);
    return () => removeEventListener('popstate', back);
  }, []);
  const [party, setParty] = useState<Party>('tenant');
  const [device, setDevice] = useState<DeviceStatus | 'checking' | 'preparing'>('checking');
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    textDeviceStatus().then(setDevice);
  }, []);

  /** Chrome only fetches the model after a click, so the first review also prepares it. */
  async function begin(target: Loaded, earlier: Loaded[], mode: Mode = 'live', deductions?: Record<string, number>) {
    if (mode === 'live' && (device === 'downloadable' || device === 'downloading')) {
      setDevice('preparing');
      await prepareTextDevice(app, setProgress);
      setDevice(await textDeviceStatus());
    }
    setStage({ at: 'review', target, earlier, mode, deductions });
  }

  return (
    <div className="page">
      <nav className="top">
        <span className="brand">Handover</span>
        <span className="seg-label">I am the</span>
        <div className="seg" role="group" aria-label="I am the">
          {(['tenant', 'landlord'] as const).map((p) => (
            <button key={p} aria-pressed={party === p} onClick={() => setParty(p)}>
              {p === 'tenant' ? 'Tenant' : 'Landlord'}
            </button>
          ))}
        </div>
      </nav>
      {stage.at === 'start' ? (
        <Start device={device} progress={progress} onBegin={begin} />
      ) : stage.at === 'review' ? (
        <Review
          target={stage.target.report}
          earlier={stage.earlier.map((l) => l.report)}
          party={party}
          key={stage.mode}
          mode={stage.mode}
          deductions={stage.deductions}
          onRecorded={() => setStage({ ...stage, mode: 'recorded' })}
          onBack={() => setStage({ at: 'start' })}
          onShared={(code) => {
            history.pushState(null, '', `/r/${code}`);
            setStage({ at: 'shared', code });
          }}
        />
      ) : (
        <Shared code={stage.code} party={party} />
      )}
      <footer className="foot">
        Open source under the Apache 2.0 licence. Built with Firebase AI Logic: Gemini Nano on this device, Gemini in the cloud only with consent.
      </footer>
    </div>
  );
}

function Start({ device, progress, onBegin }: { device: DeviceStatus | 'checking' | 'preparing'; progress: number; onBegin: (t: Loaded, e: Loaded[], mode?: Mode, deductions?: Record<string, number>) => void }) {
  const [loaded, setLoaded] = useState<Loaded[]>([]);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const arranged = arrange(loaded);
  const cannot = device === 'unavailable';
  const [asking, setAsking] = useState(false);

  async function sample(mode: Mode) {
    const { target, earlier } = await loadSample();
    onBegin({ name: 'Sample check-out', report: target }, [{ name: 'Sample earlier report', report: earlier }], mode, SAMPLE_DEDUCTIONS);
  }

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    setError('');
    const { importPdf } = await import('../import/browser');
    const out: Loaded[] = [...loaded];
    for (const f of Array.from(files)) {
      setBusy(`Opening ${f.name} on this device…`);
      try {
        out.push({ name: f.name, report: await importPdf(f) });
      } catch (e) {
        setError(`${f.name}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    setBusy('');
    setLoaded(out);
  }

  return (
    <main className="start">
      <div className="intro">
        <div>
          <h1>Was that mark already there?</h1>
          <p className="lede">
            When a tenant moves out, the check-out report lists damage as new, and new damage comes out of the deposit. Handover reads the earlier reports
            for the same home and finds the marks that were already written down. Gemini Nano does the reading on this device: your reports are not uploaded
            unless you choose to share a review or ask the cloud about one line.
          </p>
        </div>
        <ul className="legend" aria-label="What the stickers mean">
          <li>
            <Sticker kind="new" />
            Still charged
          </li>
          <li>
            <Sticker kind="already" />
            Already recorded
          </li>
          <li>
            <Sticker kind="worse" />
            Recorded smaller
          </li>
        </ul>
      </div>

      <div className="choices">
        <div className="actions">
          <button className="primary big" disabled={device === 'preparing' || device === 'checking'} onClick={() => (cannot ? setAsking(true) : sample('live'))}>
            {cannot ? 'Try the sample flat with Gemini in the cloud' : 'Try a sample flat'}
          </button>
          {!cannot && device !== 'checking' && device !== 'preparing' ? (
            <button className="link" onClick={() => sample('recorded')}>
              Or watch a recorded run, without the on-device model
            </button>
          ) : null}
        </div>
        <label className={`drop ${cannot ? 'off' : ''}`}>
          <input type="file" accept="application/pdf" multiple disabled={cannot} onChange={(e) => onFiles(e.target.files)} />
          <b>Add your own reports</b>
          <span>The check-out PDF and any earlier check-in or check-out reports for the same home</span>
        </label>
      </div>
      {busy ? <p className="status">{busy}</p> : null}
      {error ? <p className="error">{error}</p> : null}
      {device === 'preparing' ? (
        <p className="status">
          <span>Getting the on-device model ready</span>
          <span className="count">{Math.round(progress * 100)}%</span>
        </p>
      ) : null}
      {cannot ? (
        <div className="sub">
          <p>
            This browser can’t run Gemini Nano, so the sample can run on Gemini in the cloud instead, after you see what is sent. Or{' '}
            <button className="link inline" onClick={() => sample('recorded')}>
              watch a recorded run
            </button>
            : Gemini Nano’s own answers from Chrome, put through the same checks. To read your own reports, use desktop Chrome on a computer that can
            run Gemini Nano.
          </p>
        </div>
      ) : null}
      {asking ? <SampleConsent onCancel={() => setAsking(false)} onSend={() => (setAsking(false), sample('cloud'))} /> : null}

      {arranged ? (
        <section className="reports">
          <ul>
            <li className="target">
              <b>{formatDate(arranged.target.report.checkOutDate)}</b> {arranged.target.name}, {describe(arranged.target.report)} <em>under review</em>
            </li>
            {arranged.earlier.map((l) => (
              <li key={l.name}>
                <b>{year(l.report)}</b> {l.name}, {describe(l.report)} <em>earlier record</em>
              </li>
            ))}
          </ul>
          <button className="primary" disabled={cannot} onClick={() => onBegin(arranged.target, arranged.earlier)}>
            Check it on this device
          </button>
        </section>
      ) : null}
    </main>
  );
}

/** The sample's report text, exactly as the cloud will read it: what the consent dialog shows. */
function sampleText(reports: ImportedReport[]) {
  return reports
    .map((r) => [r.title + ` (${r.checkInDate ?? '?'} to ${r.checkOutDate ?? '?'})`, ...r.rooms.flatMap((room) => room.items.map((i) => `  ${room.name}, ${i.name}: ${[i.atCheckIn, i.atCheckOut].filter(Boolean).join(' | ')}`))].join('\n'))
    .join('\n');
}

function SampleConsent({ onCancel, onSend }: { onCancel: () => void; onSend: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const text = sampleText([SAMPLE_CHECK_OUT, SAMPLE_EARLIER]);
  return (
    <dialog ref={ref} className="consent" onCancel={onCancel}>
      <h3>Check the sample flat in the cloud?</h3>
      <p>
        This browser can’t run Gemini Nano. Instead, the sample’s report text below is sent through Firebase to <code>{CLOUD_MODEL}</code>, one clerk note
        or one mark at a time, and every answer goes through the same checks. The flat is made up. Photos are never sent. With your own reports,
        Handover only ever asks the cloud about one line, and only after you agree.
      </p>
      <pre>{text}</pre>
      <p className="small">
        <span>Report text from which each prompt is built</span>
        <span>Every call and its characters recorded in the ledger</span>
      </p>
      <div className="row">
        <button onClick={onCancel}>Cancel</button>
        <button className="primary" onClick={onSend}>
          Send the sample to the cloud
        </button>
      </div>
    </dialog>
  );
}
