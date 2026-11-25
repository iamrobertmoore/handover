import { useEffect, useMemo, useRef, useState } from 'react';
import type { ImportedReport, ReportPhoto } from '../import/types';
import { claimText, tally, type Check, type ClaimLine } from '../core/review';
import { sharedText, toShared, type SharedReview } from '../core/shared';
import { CLOUD_MODEL, inCloud, onDevice } from './firebase-app';
import { recording, replay, type RecordedCall } from '../ai/recorded';
import SAMPLE_RUN from './sample-run.json';
import type { TextModel } from '../ai/text';

/** The model this review reads with: live Gemini Nano, or the recorded sample run for a browser that cannot run it.
 *  In development, ?record saves every live answer so a new sample run can be kept. */
function deviceModel(recorded: boolean): TextModel {
  if (recorded) return replay(SAMPLE_RUN as RecordedCall[]);
  if (import.meta.env.DEV && location.search.includes('record')) {
    const r = recording(onDevice);
    // Dev only: the private evaluation folder keeps the run (EVAL_DIR), to be copied into sample-run.json.
    const save = () => fetch('/eval-data/sample-run.json', { method: 'POST', body: JSON.stringify(r.calls, null, 1) });
    return { generate: (p, s, sig) => r.model.generate(p, s, sig).finally(save) };
  }
  return onDevice;
}
import { formatDate, year } from './load';
import { useReview, type Party, type Stance, type Stances } from './useReview';

interface Props {
  target: ImportedReport;
  earlier: ImportedReport[];
  party: Party;
  onBack: () => void;
  onShared: (code: string) => void;
  /** True when replaying the recorded sample run instead of running Gemini Nano live. */
  recorded?: boolean;
}

export function Review({ target, earlier, party, onBack, onShared, recorded = false }: Props) {
  const [model] = useState(() => deviceModel(recorded));
  const { lines, checks, progress, stances, askCloud, take } = useReview(target, earlier, model, inCloud, true);
  const [asking, setAsking] = useState<ClaimLine | null>(null);
  const [sharing, setSharing] = useState<SharedReview | null>(null);
  const checkedAgainst = [...earlier.map((r) => `the ${year(r)} report`), 'the check-in column'];
  const t = tally(lines);
  const rooms = useMemo(() => {
    const m = new Map<string, ClaimLine[]>();
    for (const l of lines) m.set(l.room, [...(m.get(l.room) ?? []), l]);
    return [...m.entries()];
  }, [lines]);
  const left = t.stands + t.look + t.checking;

  return (
    <div className="review">
      <button className="link" onClick={onBack}>← other reports</button>
      <header className="review-head">
        <div>
          <p className="eyebrow">Check-out of {formatDate(target.checkOutDate)}</p>
          <h1>
            <span className="num">{progress.phase === 'reading' ? '…' : left}</span> of {t.listed || '…'} new marks
            {progress.phase === 'reading' ? ' found so far' : ' still to discuss'}
          </h1>
          <p className="sub">
            {t.already > 0 ? (
              <>
                <b>{t.already}</b> {t.already === 1 ? 'was' : 'were'} already written down before this tenancy began, in the check-in or an earlier report.{' '}
              </>
            ) : null}
            Checked against {earlier.length ? earlier.map((r) => `the ${year(r)} report`).join(', ') + ' and ' : ''}the check-in column.
          </p>
          {recorded ? (
            <p className="sub recorded-note">
              This browser can’t run Gemini Nano, so these are Gemini Nano’s own answers on this sample, recorded in Chrome on 25 Nov 2026 and put
              through the same checks at their real speed.
            </p>
          ) : null}
        </div>
        <Status progress={progress} recorded={recorded} />
      </header>

      {rooms.map(([room, ls]) => (
        <section key={room} className="room">
          <h2>{title(room)}</h2>
          <ul>
            {ls.map((l) => (
              <Line key={l.id} line={l} party={party} stances={stances} recorded={recorded} onTake={take} onAsk={() => setAsking(l)} />
            ))}
          </ul>
        </section>
      ))}
      {progress.phase === 'done' && !lines.length ? <p className="sub">The check-out lists nothing new.</p> : null}

      {progress.phase === 'done' && lines.length && !t.checking ? (
        <section className="sign">
          <div>
            <p className="verdict">Ready for the other party</p>
            <p className="source">Share the lines so the {party === 'tenant' ? 'landlord' : 'tenant'} can check them on their own device, agree or dispute each one, and sign.</p>
          </div>
          <button
            className="primary"
            onClick={() => setSharing(toShared(lines, { by: party, checkOutDate: target.checkOutDate, checkedAgainst, stances, checks }))}
          >
            Share with the other party
          </button>
        </section>
      ) : null}

      <Ledger checks={checks} recorded={recorded} />
      {sharing ? (
        <ShareConsent
          review={sharing}
          party={party}
          onCancel={() => setSharing(null)}
          onShared={(code) => {
            setSharing(null);
            onShared(code);
          }}
        />
      ) : null}
      {asking ? (
        <Consent
          line={asking}
          party={party}
          onCancel={() => setAsking(null)}
          onSend={() => {
            askCloud(asking, party);
            setAsking(null);
          }}
        />
      ) : null}
    </div>
  );
}

const title = (s: string) => s.toLowerCase().replace(/(^|[\s(/-])([a-z])/g, (_, a, b) => a + b.toUpperCase());

function Status({ progress, recorded }: { progress: ReturnType<typeof useReview>['progress']; recorded: boolean }) {
  if (recorded) {
    const where = progress.phase === 'done' ? 'Recorded run replayed' : `Replaying a recorded run · ${progress.done} of ${progress.total || '…'}`;
    return (
      <p className="status recorded">
        {progress.phase === 'done' ? null : <span className="pulse" />} {where}
      </p>
    );
  }
  if (progress.phase === 'done') return <p className="status done">All checked on this device</p>;
  const what = progress.phase === 'reading' ? 'Reading the clerk’s notes' : 'Looking for each mark in earlier records';
  return (
    <p className="status">
      <span className="pulse" /> {what} on this device · {progress.done} of {progress.total || '…'}
    </p>
  );
}

function Line({ line, party, stances, recorded, onTake, onAsk }: { line: ClaimLine; party: Party; stances: Stances; recorded: boolean; onTake: (id: string, p: Party, s: Stance) => void; onAsk: () => void }) {
  const s = line.state;
  const mine = stances[line.id]?.[party];
  const other: Party = party === 'tenant' ? 'landlord' : 'tenant';
  const theirs = stances[line.id]?.[other];
  const earlierPhotos = s.kind === 'already' ? line.earlier.find((r) => r.source === s.source)?.photos ?? [] : [];
  return (
    <li className={`line ${s.kind}`}>
      <div className="claim">
        <div className="meta">
          {line.mark ? <span className="mark">{line.mark}</span> : null}
          <span className="item">{line.item}</span>
        </div>
        <p className="words">
          <span className="what">{line.words}</span>
        </p>
        <Photos photos={line.photos} label="at check-out" />
      </div>
      <div className="evidence">
        {s.kind === 'checking' ? <p className="pending">Checking earlier records…</p> : null}
        {s.kind === 'already' ? (
          <>
            <p className="verdict">Already recorded</p>
            <blockquote>“{s.quote}”</blockquote>
            <p className="source">
              {s.source}
              <By where={s.by} recorded={recorded} />
            </p>
            <Photos photos={earlierPhotos} label="earlier" />
          </>
        ) : null}
        {s.kind === 'new' ? (
          <>
            <p className="verdict">Not in any earlier record</p>
            <p className="source">
              {s.reason === 'no earlier record for this item'
                ? 'No earlier report covers this item.'
                : s.reason.startsWith('no earlier record mentions')
                  ? `None of the ${line.earlier.length} earlier records for this room mentions a ${line.mark}.`
                  : `Checked ${line.earlier.length} earlier records.`}
              {s.by !== 'code' ? <By where={s.by} recorded={recorded} /> : null}
            </p>
          </>
        ) : null}
        {s.kind === 'look' ? (
          <>
            <p className="verdict">Needs a person to look</p>
            <p className="source">{plain(s.reason)}</p>
            {line.mark ? (
              <button className="ask-cloud" onClick={onAsk}>
                Ask Gemini in the cloud
              </button>
            ) : null}
          </>
        ) : null}
      </div>
      <div className="stance">
        <div className="seg" role="group" aria-label={`Your view as ${party}`}>
          {(['agree', 'dispute'] as const).map((k) => (
            <button key={k} aria-pressed={mine === k} onClick={() => onTake(line.id, party, k)}>
              {k === 'agree' ? 'Agree' : 'Dispute'}
            </button>
          ))}
        </div>
        <small>{theirs ? `${other} ${theirs === 'agree' ? 'agrees' : 'disputes'}` : `waiting for ${other}`}</small>
      </div>
    </li>
  );
}

/** The code's reasons, in words a tenant or landlord would use. */
function plain(reason: string) {
  if (reason === 'an earlier record may cover it') return 'An earlier record may cover it, but not clearly.';
  const kind = reason.match(/^the quote does not mention an? (.+)$/)?.[1];
  if (kind) return `The model pointed to an earlier record that does not mention ${kind}, so its answer was set aside.`;
  if (reason.startsWith('the quoted words are not in')) return 'The model quoted words that are not in any earlier record, so its answer was set aside.';
  if (reason === 'the on-device model could not read this note') return 'The on-device model could not read this note in time. Read the clerk’s words above.';
  if (reason.startsWith('no usable answer')) return 'The on-device model gave no usable answer in time.';
  return reason;
}

function By({ where, recorded }: { where: 'on_device' | 'cloud'; recorded: boolean }) {
  const label = where === 'cloud' ? 'checked in the cloud, with consent' : recorded ? 'recorded Gemini Nano answer' : 'checked on this device';
  return <span className={`by ${where}`}>{label}</span>;
}

const urls = new Map<string, string>();
function photoUrl(p: ReportPhoto): string | null {
  if (p.bytes) {
    let u = urls.get(p.id);
    if (!u) {
      u = URL.createObjectURL(new Blob([p.bytes as BlobPart], { type: p.mimeType ?? 'image/jpeg' }));
      urls.set(p.id, u);
    }
    return u;
  }
  return null;
}

function Photos({ photos, label }: { photos: ReportPhoto[]; label: string }) {
  const shown = photos.map((p) => [p, photoUrl(p)] as const).filter(([, u]) => u).slice(0, 3);
  if (!shown.length) return null;
  return (
    <div className="photos" aria-label={`Photos ${label}`}>
      {shown.map(([p, u]) => (
        <a key={p.id} href={p.url ?? u!} target="_blank" rel="noreferrer">
          <img src={u!} alt={`Clerk photo ${p.ref ?? ''}, ${label}`} loading="lazy" />
        </a>
      ))}
    </div>
  );
}

function Consent({ line, party, onCancel, onSend }: { line: ClaimLine; party: Party; onCancel: () => void; onSend: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const text = claimText(line);
  return (
    <dialog ref={ref} className="consent" onCancel={onCancel}>
      <h3>Send this text to the cloud?</h3>
      <p>
        The on-device model could not settle this line. Gemini in the cloud reads text more reliably. Exactly the text below leaves this device, sent through Firebase to{' '}
        <code>{CLOUD_MODEL}</code>: the clerk’s words for this item and the earlier records of the same room. No photos, names or address.
      </p>
      <pre>{text}</pre>
      <p className="small">
        {text.length} characters · recorded in the ledger as sent by the {party}
      </p>
      <div className="row">
        <button onClick={onCancel}>Keep it on this device</button>
        <button className="primary" onClick={onSend}>
          Send these words
        </button>
      </div>
    </dialog>
  );
}

function ShareConsent({ review, party, onCancel, onShared }: { review: SharedReview; party: Party; onCancel: () => void; onShared: (code: string) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const text = sharedText(review);
  async function send() {
    setBusy(true);
    try {
      const { publish } = await import('./share');
      onShared(await publish(review));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }
  return (
    <dialog ref={ref} className="consent" onCancel={onCancel}>
      <h3>Share this review?</h3>
      <p>
        To let the other party review and sign on their own phone or computer, exactly the text below is stored in Firebase under a private link: each
        line, the earlier records it was checked against, and what was found. No photos, no PDF, no names or address.
      </p>
      <pre>{text}</pre>
      <p className="small">
        {text.length} characters · {review.lines.length} lines · recorded as shared by the {party}
      </p>
      {error ? <p className="error">{error}</p> : null}
      <div className="row">
        <button onClick={onCancel}>Keep it on this device</button>
        <button className="primary" disabled={busy} onClick={send}>
          {busy ? 'Sharing…' : 'Share these lines'}
        </button>
      </div>
    </dialog>
  );
}

function Ledger({ checks, recorded }: { checks: Check[]; recorded: boolean }) {
  const device = checks.filter((c) => c.where === 'on_device');
  const cloud = checks.filter((c) => c.where === 'cloud');
  const sent = cloud.reduce((n, c) => n + c.sent, 0);
  return (
    <details className="ledger">
      <summary>
        Ledger: {device.length} {recorded ? 'recorded on-device answers replayed' : 'model calls on this device'}, {cloud.length} in the cloud · {sent} characters sent
      </summary>
      <table>
        <thead>
          <tr>
            <th>Where</th>
            <th>Step</th>
            <th>Answer</th>
            <th>Time</th>
            <th>Sent</th>
          </tr>
        </thead>
        <tbody>
          {checks.map((c, i) => (
            <tr key={i} className={c.where}>
              <td>{c.where === 'cloud' ? `cloud, consent: ${c.consentBy}` : 'this device'}</td>
              <td>{c.step}</td>
              <td>{c.outcome}</td>
              <td>{(c.ms / 1000).toFixed(1)} s</td>
              <td>{c.sent}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
