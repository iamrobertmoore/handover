import { useEffect, useState } from 'react';
import type { DeviceStatus } from '../ai/firebase';
import { app, prepareTextDevice, textDeviceAnswers, textDeviceStatus } from './firebase-app';

/** The model's status, with "available" only once Gemini Nano has really answered a question here. */
async function verifiedStatus(): Promise<DeviceStatus> {
  const s = await textDeviceStatus();
  return s === 'available' && !(await textDeviceAnswers()) ? 'unavailable' : s;
}
import { arrange, describe, formatDate, year, type Loaded } from './load';
import { Review, type Mode } from './Review';
import { CLOUD_MODEL } from './firebase-app';
import { Shared } from './Shared';
import { Pack, Verify } from './Proof';
import { Measure } from './Measure';
import { Sticker } from './Sticker';
import { Logo } from './Logo';
import { Demo } from './Demo';
import { loadSample, SAMPLE_CHECK_OUT, SAMPLE_DEDUCTIONS, SAMPLE_DEPOSIT, SAMPLE_EARLIER, sampleText } from './sample';
import { useRef } from 'react';
import type { Party } from './useReview';
import { hasRecordedReading, PhotoRead, type PhotoMode } from './PhotoRead';
import type { PageImage } from '../import/photo-report';
import { imageDeviceStatus } from './firebase-app';
import type { ImportedReport } from '../import/types';

/** The made-up sample's 2024 report, printed and photographed (public/sample/report-2024.html; the fourth page is its
 *  terms and conditions, which the page check should drop). */
export const SAMPLE_REPORT_PHOTOS = [1, 2, 3, 4].map((n) => `/sample/report-2024-p${n}.jpg`);
const SAMPLE_PHOTOS_ABOUT = 'These pages are the made-up sample’s 2024 report, rendered and made to look like phone photos. The fourth is its terms and conditions, not an inventory table.';

type Stage =
  | { at: 'start' }
  | { at: 'review'; target: Loaded; earlier: Loaded[]; mode: Mode; deductions?: Record<string, number>; deposit?: number }
  | { at: 'shared' | 'verify' | 'pack'; code: string }
  | { at: 'measure' }
  | { at: 'photos'; pages: PageImage[]; about: string; mode: PhotoMode; sample: boolean };

const PAGES = { r: 'shared', verify: 'verify', pack: 'pack' } as const;
/** The page a path names: /r/{code} is the review, /verify/{code} the signature check, /pack/{code} the evidence pack. */
const stageFromPath = (): Stage => {
  if (/^\/measure\/?$/.test(location.pathname)) return { at: 'measure' };
  const m = location.pathname.match(/^\/(r|verify|pack)\/([a-z0-9]{12})\/?$/);
  return m ? { at: PAGES[m[1] as keyof typeof PAGES], code: m[2] } : { at: 'start' };
};

export function App() {
  const [stage, setStage] = useState<Stage>(stageFromPath);

  useEffect(() => {
    const back = () => setStage(stageFromPath());
    addEventListener('popstate', back);
    return () => removeEventListener('popstate', back);
  }, []);
  // Whoever holds the reports, usually the landlord or agent, runs the check; a shared link names the other party.
  const [party, setParty] = useState<Party>(() => (new URLSearchParams(location.search).get('as') === 'tenant' ? 'tenant' : 'landlord'));
  const [device, setDevice] = useState<DeviceStatus | 'checking' | 'preparing'>('checking');
  const [progress, setProgress] = useState(0);

  // Gemini Nano downloading in the background while the sample's recorded run plays.
  const [downloading, setDownloading] = useState(false);
  const [askingCloud, setAskingCloud] = useState(false);
  /** Reports read from photographed pages, waiting on the start page as earlier records. */
  const [photographed, setPhotographed] = useState<Loaded[]>([]);

  /** The sample's 2024 report as page photos: read live where Gemini Nano can see images, else its recorded reading. */
  async function samplePhotos() {
    const { samplePages } = await import('../import/pages');
    const pages = await samplePages(SAMPLE_REPORT_PHOTOS);
    const live = device === 'available' && (await imageDeviceStatus()) === 'available' && new URLSearchParams(location.search).get('nano') !== 'unavailable';
    setStage({ at: 'photos', pages, about: SAMPLE_PHOTOS_ABOUT, mode: live ? 'live' : 'recorded', sample: true });
  }

  async function usePhotographed(report: ImportedReport, s: Extract<Stage, { at: 'photos' }>) {
    if (!s.sample) {
      setPhotographed((p) => [...p, { name: 'Photographed report', report, earlierOnly: true }]);
      return setStage({ at: 'start' });
    }
    const { target } = await loadSample();
    const mode: Mode = s.mode === 'live' ? 'live' : 'recorded';
    setStage({ at: 'review', target: { name: 'Sample check-out', report: target }, earlier: [{ name: 'Photographed 2024 report', report, earlierOnly: true }], mode, deductions: SAMPLE_DEDUCTIONS, deposit: SAMPLE_DEPOSIT });
  }

  useEffect(() => {
    // For testing what a visitor without Gemini Nano sees: ?nano=unavailable (or downloadable).
    const forced = new URLSearchParams(location.search).get('nano');
    if (forced === 'unavailable' || forced === 'downloadable') return setDevice(forced);
    // Show the reported status at once, then confirm Gemini Nano really answers before offering a live run on it.
    textDeviceStatus().then((s) => {
      setDevice(s);
      if (s === 'available') textDeviceAnswers().then((ok) => ok || setDevice('unavailable'));
    });
  }, []);

  /** Chrome only fetches the model after a click, so the first review also prepares it. For the sample, nobody waits
   *  for the download: Gemini Nano's recorded run plays while it downloads, and a live run is one click once it's in. */
  async function begin(target: Loaded, earlier: Loaded[], mode: Mode = 'live', deductions?: Record<string, number>, deposit?: number, sample = false) {
    if (mode === 'live' && (device === 'downloadable' || device === 'downloading')) {
      if (sample) {
        setDownloading(true);
        prepareTextDevice(app, setProgress)
          .then(verifiedStatus)
          .then(setDevice)
          .catch(() => setDevice('unavailable'))
          .finally(() => setDownloading(false));
        setStage({ at: 'review', target, earlier, mode: 'recorded', deductions, deposit });
        return;
      }
      setDevice('preparing');
      await prepareTextDevice(app, setProgress);
      setDevice(await verifiedStatus());
    }
    setStage({ at: 'review', target, earlier, mode, deductions, deposit });
  }

  /** The sample run live on Gemini in the cloud, after the consent dialog: from the start page or from a replay. */
  async function runInCloud() {
    setAskingCloud(false);
    if (stage.at === 'review') return setStage({ ...stage, mode: 'cloud' });
    const { target, earlier } = await loadSample();
    setStage({ at: 'review', target: { name: 'Sample check-out', report: target }, earlier: [{ name: 'Sample earlier report', report: earlier }], mode: 'cloud', deductions: SAMPLE_DEDUCTIONS, deposit: SAMPLE_DEPOSIT });
  }
  const nanoFor = (mode: Mode) =>
    mode === 'recorded' && (downloading || device === 'available') && device !== 'unavailable'
      ? { downloading, progress, ready: !downloading && device === 'available', onLive: () => stage.at === 'review' && setStage({ ...stage, mode: 'live' }) }
      : undefined;

  return (
    <div className="page">
      <nav className="top">
        <a
          className="brand"
          href="/"
          onClick={(e) => {
            e.preventDefault();
            if (location.pathname !== '/') history.pushState(null, '', '/');
            setStage({ at: 'start' });
            scrollTo({ top: 0 });
          }}
        >
          <Logo />
          Handover
        </a>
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
        <Start
          device={device}
          progress={progress}
          onBegin={begin}
          onCloud={() => setAskingCloud(true)}
          photographed={photographed}
          onSamplePhotos={samplePhotos}
          onPhotos={(pages, about) => setStage({ at: 'photos', pages, about, mode: 'live', sample: false })}
        />
      ) : stage.at === 'photos' ? (
        <PhotoRead pages={stage.pages} about={stage.about} mode={stage.mode} onUse={(r) => usePhotographed(r, stage)} onBack={() => setStage({ at: 'start' })} />
      ) : stage.at === 'review' ? (
        <Review
          target={stage.target.report}
          earlier={stage.earlier.map((l) => l.report)}
          party={party}
          key={stage.mode}
          mode={stage.mode}
          deductions={stage.deductions}
          deposit={stage.deposit}
          onRecorded={() => setStage({ ...stage, mode: 'recorded' })}
          onCloud={stage.mode === 'recorded' && stage.deposit === SAMPLE_DEPOSIT ? () => setAskingCloud(true) : undefined}
          nano={nanoFor(stage.mode)}
          onBack={() => setStage({ at: 'start' })}
          onShared={(code) => {
            history.pushState(null, '', `/r/${code}`);
            setStage({ at: 'shared', code });
          }}
        />
      ) : stage.at === 'measure' ? (
        <Measure />
      ) : stage.at === 'verify' ? (
        <Verify code={stage.code} />
      ) : stage.at === 'pack' ? (
        <Pack code={stage.code} />
      ) : (
        <Shared code={stage.code} party={party} />
      )}
      {askingCloud ? <SampleConsent onCancel={() => setAskingCloud(false)} onSend={runInCloud} /> : null}
      <footer className="foot">
        Open source under the Apache 2.0 licence. Built with Firebase AI Logic: Gemini Nano on this device, Gemini in the cloud only with consent.
      </footer>
    </div>
  );
}

function Start({ device, progress, onBegin, onCloud, photographed, onSamplePhotos, onPhotos }: { device: DeviceStatus | 'checking' | 'preparing'; progress: number; onBegin: (t: Loaded, e: Loaded[], mode?: Mode, deductions?: Record<string, number>, deposit?: number, sample?: boolean) => void; onCloud: () => void; photographed: Loaded[]; onSamplePhotos: () => void; onPhotos: (pages: PageImage[], about: string) => void }) {
  const [own, setLoaded] = useState<Loaded[]>([]);
  const loaded = [...own, ...photographed];
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const arranged = arrange(loaded);
  const cannot = device === 'unavailable';
  const [codeError, setCodeError] = useState('');

  async function sample(mode: Mode) {
    const { target, earlier } = await loadSample();
    onBegin({ name: 'Sample check-out', report: target }, [{ name: 'Sample earlier report', report: earlier }], mode, SAMPLE_DEDUCTIONS, SAMPLE_DEPOSIT, true);
  }

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    setError('');
    const { importPdf } = await import('../import/browser');
    const { imagePage, pdfPages, pdfTextChars } = await import('../import/pages');
    const out: Loaded[] = [...own];
    // Photos and scans of an earlier report's pages: read by Gemini Nano on the device, page by page, then ticked.
    const pages: PageImage[] = [];
    for (const f of Array.from(files).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))) {
      setBusy(`Opening ${f.name} on this device…`);
      try {
        if (f.type.startsWith('image/') || /\.(jpe?g|png|heic|heif|webp)$/i.test(f.name)) {
          pages.push(await imagePage(f, pages.length + 1));
          continue;
        }
        const report = await importPdf(f);
        // A scan has rooms the parser can't find and next to no text: read its pages as photos instead.
        if (!report.rooms.some((r) => r.items.length) && (await pdfTextChars(new Uint8Array(await f.arrayBuffer()))) < 200) {
          pages.push(...(await pdfPages(f, pages.length + 1)));
          continue;
        }
        out.push({ name: f.name, report });
      } catch (e) {
        setError(`${f.name}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    setBusy('');
    setLoaded(out);
    if (pages.length) {
      if ((await imageDeviceStatus()) !== 'available') {
        setError('Reading photographed or scanned pages needs Gemini Nano with image input, in desktop Chrome on a computer that can run it. Nothing was sent anywhere.');
        return;
      }
      onPhotos(pages, `${pages.length} photographed or scanned page${pages.length === 1 ? '' : 's'}, read on this device: ${pages.map((p) => p.name).join(', ')}.`);
    }
  }

  return (
    <main className="start">
      <section className="hero">
        <div className="hero-copy">
          <h1>Was that mark already there?</h1>
          <p className="lede">See which “new” damage on a check-out report was already there before the tenancy began.</p>
          <p className="gloss">For US readers: the check-out report is the move-out walkthrough report, and the money at stake is the security deposit.</p>
          <p className="who">Whoever holds the reports runs the check on their own computer, usually the landlord or letting agent. The other side gets a code; on an iPhone, Apple's model on their own phone checks every line again. Both sign.</p>
          <div className="actions">
            <button className="primary big" disabled={device === 'preparing' || device === 'checking'} onClick={() => sample(cannot ? 'recorded' : 'live')}>
              Try a sample flat
            </button>
            {cannot ? (
              <button className="link" onClick={onCloud}>
                Or run it live on Gemini in the cloud
              </button>
            ) : device !== 'checking' && device !== 'preparing' ? (
              <button className="link" onClick={() => sample('recorded')}>
                Or watch a recorded run
              </button>
            ) : null}
            <a className="link" href="/measure">
              Measure it yourself
            </a>
            {!cannot || hasRecordedReading ? (
              <button className="link" onClick={onSamplePhotos}>
                Try it with the earlier report as photos
              </button>
            ) : null}
          </div>
          <ul className="legend" aria-label="What the stickers mean">
            <li>
              <Sticker kind="new" small />
              Still charged
            </li>
            <li>
              <Sticker kind="already" small />
              Already recorded
            </li>
            <li>
              <Sticker kind="worse" small />
              Recorded smaller
            </li>
            <li>
              <Sticker kind="look" small />
              For a person to look at
            </li>
          </ul>
        </div>
        <Demo />
      </section>
      {device === 'preparing' ? (
        <p className="status">
          <span>Getting the on-device model ready</span>
          <span className="count">{Math.round(progress * 100)}%</span>
        </p>
      ) : null}
      {cannot ? (
        <div className="sub">
          <p>
            This browser can’t run Gemini Nano, so the sample plays Gemini Nano’s own run, recorded in Chrome and put through the same checks, in
            about 12 seconds. To see it live here,{' '}
            <button className="link inline" onClick={onCloud}>
              run it on Gemini in the cloud
            </button>{' '}
            after you see exactly what is sent. To read your own reports, use desktop Chrome on a computer that can run Gemini Nano.
          </p>
        </div>
      ) : null}

      <section className="how" aria-labelledby="how-title">
        <h2 id="how-title">From PDF to a signed list</h2>
        <ol>
          <li>
            <div className="how-pic pic-reports" aria-hidden="true">
              <span>
                <img src="/sample/bed1-ceiling-2024.jpg" alt="" />
                2024
              </span>
              <span>
                <img src="/sample/bed1-ceiling-2026.jpg" alt="" />
                2026
              </span>
            </div>
            <h3>Add your reports</h3>
            <p>The check-out and any earlier ones for the same home. They stay on your computer.</p>
          </li>
          <li>
            <div className="how-pic pic-photos" aria-hidden="true">
              <img src="/sample/hall-walls-2024.jpg" alt="" />
              <span className="with">
                <img src="/sample/hall-walls-2026.jpg" alt="" />
                <Sticker kind="already" small />
              </span>
            </div>
            <h3>It finds what was already there</h3>
            <p>Gemini Nano, on your own computer, reads the report’s words for each “new” mark and quotes the earlier report that already has it.</p>
          </li>
          <li>
            <div className="how-pic pic-sign" aria-hidden="true">
              <span>
                <Sticker kind="already" small /> Tenant signed on iPhone
              </span>
              <span>
                <Sticker kind="already" small /> Landlord signed on a laptop
              </span>
            </div>
            <h3>Both sides sign</h3>
            <p>You and your landlord or tenant agree or dispute each mark on your own phone or computer, then sign with a key that stays on it. Anyone can check the signatures.</p>
          </li>
        </ol>
      </section>

      <section className="band">
        <div>
          <b>46,950</b>
          <p>deposit disputes went to adjudication in England and Wales in the year to March 2025.</p>
          <small>TDS Statistical Briefing 2024/25</small>
        </div>
        <div>
          <b>Nothing</b>
          <p>leaves your computer from your own reports, unless you choose to share a review or send one line, or its photos, to the cloud.</p>
          <small>Every check is listed, so you can see where it ran</small>
        </div>
      </section>

      <section className="got-code" aria-labelledby="code-title">
        <h2 id="code-title">Got a code?</h2>
        <p>Your landlord or tenant shared a review with you. Enter its code to agree, dispute and sign.</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const raw = String(new FormData(e.currentTarget).get('code') ?? '');
            const code = (raw.match(/\/r\/([a-z0-9]{12})/i)?.[1] ?? raw).replace(/[\s-]/g, '').toLowerCase();
            if (/^[a-z0-9]{12}$/.test(code)) location.assign(`/r/${code}`);
            else setCodeError('A code is 12 letters and numbers, like k7m2q9xr4tpa.');
          }}
        >
          <input name="code" aria-label="Review code" placeholder="e.g. k7m2q9xr4tpa" autoComplete="off" spellCheck={false} onInput={() => setCodeError('')} />
          <button className="primary" type="submit">
            Open the review
          </button>
        </form>
        {codeError ? <p className="error">{codeError}</p> : null}
      </section>

      <section className="own" aria-labelledby="own-title">
        <h2 id="own-title">Check your own reports</h2>
        <label className={`drop ${cannot ? 'off' : ''}`}>
          <input type="file" accept="application/pdf,image/*" multiple disabled={cannot} onChange={(e) => onFiles(e.target.files)} />
          <b>Add your own reports</b>
          <span>The check-out PDF and any earlier check-in or check-out reports for the same home: PDFs, or scans and phone photos of the pages</span>
        </label>
        {busy ? <p className="status">{busy}</p> : null}
        {error ? <p className="error">{error}</p> : null}
      </section>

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
        or one mark at a time, and every answer goes through the same checks. For the photo check, the sample’s photos are sent too, one at a
        time; they are photos of ordinary wear taken for this demo. The flat is made up. With your own reports, Handover only ever asks the cloud
        about one line, and only after you agree; your own photos only go to the cloud one line at a time, after you see them.
      </p>
      <pre>{text}</pre>
      <p className="small">
        <span>Report text, {text.length.toLocaleString('en-GB')} characters, from which each prompt is built</span>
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
