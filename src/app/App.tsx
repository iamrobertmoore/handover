import { useEffect, useState } from 'react';
import type { DeviceStatus } from '../ai/firebase';
import { app, prepareTextDevice, textDeviceStatus } from './firebase-app';
import { arrange, describe, formatDate, year, type Loaded } from './load';
import { Review } from './Review';
import { Shared } from './Shared';
import { loadSample } from './sample';
import type { Party } from './useReview';

type Stage = { at: 'start' } | { at: 'review'; target: Loaded; earlier: Loaded[]; recorded: boolean } | { at: 'shared'; code: string };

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
  async function begin(target: Loaded, earlier: Loaded[], recorded = false) {
    if (!recorded && (device === 'downloadable' || device === 'downloading')) {
      setDevice('preparing');
      await prepareTextDevice(app, setProgress);
      setDevice(await textDeviceStatus());
    }
    setStage({ at: 'review', target, earlier, recorded });
  }

  return (
    <div className="page">
      <nav className="top">
        <span className="brand">Handover</span>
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
          recorded={stage.recorded}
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

function Start({ device, progress, onBegin }: { device: DeviceStatus | 'checking' | 'preparing'; progress: number; onBegin: (t: Loaded, e: Loaded[], recorded?: boolean) => void }) {
  const [loaded, setLoaded] = useState<Loaded[]>([]);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const arranged = arrange(loaded);
  const cannot = device === 'unavailable';

  async function sample(recorded: boolean) {
    const { target, earlier } = await loadSample();
    onBegin({ name: 'Sample check-out', report: target }, [{ name: 'Sample 2024 report', report: earlier }], recorded);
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
      <h1>Only what changed counts.</h1>
      <p className="lede">
        A check-out report lists damage as new. Handover reads every earlier report you have and finds the marks that were already written down. Your
        reports are read by the model on this device and are not uploaded.
      </p>

      <div className="choices">
        <button className="primary big" disabled={device === 'preparing'} onClick={() => sample(cannot)}>
          {cannot ? 'Watch a recorded run' : 'Try a sample flat'}
        </button>
        <label className={`drop ${cannot ? 'off' : ''}`}>
          <input type="file" accept="application/pdf" multiple disabled={cannot} onChange={(e) => onFiles(e.target.files)} />
          <b>Add your own reports</b>
          <span>The check-out PDF and any earlier check-in or check-out reports for the same home</span>
        </label>
      </div>

      {busy ? <p className="status"><span className="pulse" /> {busy}</p> : null}
      {error ? <p className="error">{error}</p> : null}
      {device === 'preparing' ? <p className="status"><span className="pulse" /> Getting the on-device model ready · {Math.round(progress * 100)}%</p> : null}
      {cannot ? (
        <p className="sub">
          This browser can’t run Gemini Nano on the device, so the sample plays back a recorded run: Gemini Nano’s own answers from Chrome, put through
          the same checks. To read your own reports, use desktop Chrome on a computer that can run Gemini Nano.
        </p>
      ) : device !== 'checking' && device !== 'preparing' ? (
        <button className="link" onClick={() => sample(true)}>
          Or watch a recorded run, without the on-device model
        </button>
      ) : null}

      {arranged ? (
        <section className="reports">
          <ul>
            <li className="target">
              <b>{formatDate(arranged.target.report.checkOutDate)}</b> {arranged.target.name} · {describe(arranged.target.report)} <em>under review</em>
            </li>
            {arranged.earlier.map((l) => (
              <li key={l.name}>
                <b>{year(l.report)}</b> {l.name} · {describe(l.report)} <em>earlier record</em>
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
