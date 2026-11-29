import { useEffect, useMemo, useRef, useState } from 'react';
import type React from 'react';
import type { ImportedReport, ReportPhoto } from '../import/types';
import { claimText, photoPair, tally, type Check, type ClaimLine } from '../core/review';
import { sharedText, stanceChoices, stanceWords, theirView, toShared, type SharedReview } from '../core/shared';
import { CLOUD_MODEL, inCloud, inCloudImages, onDevice, onDeviceImages } from './firebase-app';
import { photoNote, photoPrompt, type ImageModel } from '../ai/photo-check';
import { recording, refreshing, replay, speedFor, type RecordedCall } from '../ai/recorded';
import { paced } from '../ai/paced';
import SAMPLE_RUN from './sample-run.json';
import type { TextModel } from '../ai/text';

/** live: Gemini Nano on this device. recorded: Gemini Nano's answers on the sample, replayed. cloud: the sample run
 *  through Gemini in the cloud, after one consent, for a browser that cannot run Gemini Nano. */
export type Mode = 'live' | 'recorded' | 'cloud';

/** How much faster than recorded the replay plays: the whole run in about 12 seconds. */
export const REPLAY_SPEED = speedFor(SAMPLE_RUN as RecordedCall[], 12_000);

/** The model this review reads with. In development, ?record saves every live answer so a new sample run can be kept. */
/** `images` is set only for the cloud sample, where one consent covered the made-up flat's photos too. Anywhere
 *  else, the photo check runs one line at a time after its own consent: the on-device model can't do it (see README). */
function firstPass(mode: Mode): { model: TextModel; images?: ImageModel; replayed?: ReturnType<typeof replay> } {
  if (mode === 'recorded') {
    // A replay is shown to someone whose browser has no Gemini Nano: the whole run plays in about 12 seconds.
    const r = replay(SAMPLE_RUN as RecordedCall[], REPLAY_SPEED);
    return { model: r.model, replayed: r };
  }
  // The free tier allows about 15 calls a minute: space the sample's calls out.
  if (mode === 'cloud') return { model: paced(inCloud, 1_200), images: inCloudImages };
  if (import.meta.env.DEV && location.search.includes('record')) {
    // ?record&refresh keeps the recorded run's answers for prompts that haven't changed and asks Nano only the new ones.
    const r = location.search.includes('refresh') ? refreshing(SAMPLE_RUN as RecordedCall[], onDevice) : recording(onDevice);
    // Dev only: the private evaluation folder keeps the run (EVAL_DIR), to be copied into sample-run.json.
    const save = () => fetch('/eval-data/sample-run.json', { method: 'POST', body: JSON.stringify(r.calls, null, 1) });
    return { model: { generate: (p, s, sig) => r.model.generate(p, s, sig).finally(save) } };
  }
  return { model: onDevice };
}
import { formatDate } from './load';
import { Cluster, Sticker } from './Sticker';
import { span } from '../core/match';
import { nothingToExplain } from '../ai/case';
import { useReview, type Party, type Stance, type Stances } from './useReview';

interface Props {
  target: ImportedReport;
  earlier: ImportedReport[];
  party: Party;
  onBack: () => void;
  onShared: (code: string) => void;
  mode?: Mode;
  /** Proposed deductions from the landlord or agent, by "itemRef:mark" or "itemRef:*". */
  deductions?: Record<string, number>;
  /** Switches the sample to the recorded run, offered when the cloud keeps refusing. */
  onRecorded?: () => void;
  /** The deposit held, when known (the sample has one). */
  deposit?: number;
  /** Opens the consent to run the sample live on Gemini in the cloud, offered with a replay. */
  onCloud?: () => void;
  /** Gemini Nano downloading in this browser while the replay plays, and the switch to a live run once it's ready. */
  nano?: { downloading: boolean; progress: number; ready: boolean; onLive: () => void };
}

/** Outcomes a model call gives when it answered; anything else in the ledger is a failure. */
const ANSWERED = /marks$|recorded|unclear|worse/;

const pounds = (n: number) => `£${n.toLocaleString('en-GB')}`;

export function Review({ target, earlier, party, onBack, onShared, mode = 'live', deductions = {}, onRecorded, deposit: givenDeposit, onCloud, nano }: Props) {
  const recorded = mode === 'recorded';
  const [pass] = useState(() => firstPass(mode));
  const { lines, checks, progress, stances, askCloud, askPhotos, explain, take } = useReview(target, earlier, pass.model, inCloud, true, mode === 'cloud' ? 'cloud' : 'on_device', mode === 'cloud' ? party : undefined, pass.images, inCloudImages, mode === 'live' ? onDeviceImages : undefined);
  const [edits, setEdits] = useState<Record<string, number>>({});
  const [deposit, setDeposit] = useState(givenDeposit ?? 0);
  const amount = (l: ClaimLine) => edits[l.id] ?? deductions[`${l.itemRef}:${l.mark}`] ?? deductions[`${l.itemRef}:*`] ?? 0;
  const amounts = Object.fromEntries(lines.map((l) => [l.id, amount(l)]));
  const proposed = lines.reduce((n, l) => n + amount(l), 0);
  const struck = lines.filter((l) => l.state.kind === 'already').reduce((n, l) => n + amount(l), 0);
  const [asking, setAsking] = useState<ClaimLine | null>(null);
  const [askingPhotos, setAskingPhotos] = useState<ClaimLine | null>(null);
  const [photoBusy, setPhotoBusy] = useState<string | null>(null);
  const [sharing, setSharing] = useState<SharedReview | null>(null);
  const checkedAgainst = ["this tenancy's check-in", ...earlier.map((r) => `the earlier tenancy's report (${span(r)})`)];
  const t = tally(lines);
  const rooms = useMemo(() => {
    const m = new Map<string, ClaimLine[]>();
    for (const l of lines) m.set(l.room, [...(m.get(l.room) ?? []), l]);
    return [...m.entries()];
  }, [lines]);
  const left = t.stands + t.worse + t.look + t.checking;

  return (
    <div className="review">
      <button className="link" onClick={onBack}>← other reports</button>
      <header className="review-head">
        <div>
          <h1>
            {progress.phase === 'reading' ? (
              <>
                <span className="num">{t.listed}</span> {t.listed === 1 ? 'mark' : 'marks'} the check-out calls new, so far
              </>
            ) : proposed > 0 && struck > 0 && progress.phase === 'done' ? (
              <>
                <span className="num ok">{pounds(struck)}</span> of the {pounds(proposed)} claimed is for marks already on record
              </>
            ) : (
              <>
                <span className="num">{left}</span> of {t.listed} new marks still to discuss
              </>
            )}
          </h1>
          <p className="sub">
            Check-out of {formatDate(target.checkOutDate)}.{' '}
            {t.already > 0 ? (
              <>
                <b>{t.already}</b> {t.already === 1 ? 'was' : 'were'} already written down before this tenancy began.{' '}
              </>
            ) : null}
            {t.worse > 0 ? (
              <>
                <b>{t.worse}</b> {t.worse === 1 ? 'was' : 'were'} recorded before but smaller, so {t.worse === 1 ? 'it stays' : 'they stay'} open.{' '}
              </>
            ) : null}
            Checked against {checkedAgainst.join(' and ')}.
          </p>
          {recorded ? <ReplayBanner onCloud={onCloud} nano={nano} /> : null}
          {mode === 'cloud' && onRecorded && checks.filter((c) => c.where === 'cloud' && !ANSWERED.test(c.outcome)).length >= 3 ? (
            <p className="busy-note">
              Gemini in the cloud is refusing calls right now, probably because many people are trying the sample at once.{' '}
              <button className="link inline" onClick={onRecorded}>
                Watch the recorded run instead
              </button>
            </p>
          ) : null}
          {mode === 'cloud' ? (
            <p className="sub recorded-note">
              This browser can’t run Gemini Nano, so with your consent this sample is being checked by Gemini in the cloud, through the same checks. Every
              call is in the ledger below.
            </p>
          ) : null}
        </div>
        <Status progress={progress} mode={mode} replayed={pass.replayed} />
      </header>
      {proposed > 0 || (progress.phase !== 'reading' && t.listed) ? (
        <section className="tally" aria-label="Where the deposit stands">
          <div>
          {proposed > 0 ? (
              <>
                <p className="money-sum">
                  Still claimed <b>{pounds(proposed - struck)}</b> of {pounds(proposed)} proposed
                </p>
                {struck > 0 ? (
                  <p className="money-note">
                    <b>{pounds(struck)}</b> of it is for marks an earlier record already has
                  </p>
                ) : null}
                <label className="money deposit">
                  Deposit held £
                  <input type="number" min={0} step={50} value={deposit || ''} placeholder="0" onChange={(e) => setDeposit(Math.max(0, Number(e.target.value) || 0))} />
                </label>
              </>
            ) : null}
            {progress.phase !== 'reading' && t.listed ? (
              <ul className="sheet" aria-label="Lines by verdict">
                <li>
                  <Sticker kind="new" small /> <b>{t.stands}</b> still charged
                </li>
                <li>
                  <Sticker kind="already" small /> <b>{t.already}</b> already recorded
                </li>
                <li>
                  <Sticker kind="worse" small /> <b>{t.worse}</b> recorded smaller
                </li>
                <li>
                  <Sticker kind="look" small /> <b>{t.look}</b> to look at
                </li>
              </ul>
            ) : null}
          </div>
        </section>
      ) : null}

      {rooms.map(([room, ls]) => (
        <section key={room} className="room">
          <h2>
            {title(room)}
            <Cluster kinds={ls.map((l) => l.state.kind)} />
          </h2>
          <ul>
            {ls.map((l) => (
              <Line key={l.id} line={l} party={party} stances={stances} recorded={recorded} amount={amount(l)} onAmount={(n) => setEdits((e) => ({ ...e, [l.id]: n }))} onTake={take} onAsk={() => setAsking(l)} onAskPhotos={progress.phase === 'done' && !photoBusy ? () => setAskingPhotos(l) : undefined} photoBusy={photoBusy === l.id} onExplain={() => explain(l)} cloudRun={mode === 'cloud'} />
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
            onClick={() => setSharing(toShared(lines, { by: party, checkOutDate: target.checkOutDate, checkedAgainst, stances, checks, amounts, run: mode, deposit }))}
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
      {askingPhotos ? (
        <PhotoConsent
          line={askingPhotos}
          party={party}
          screened={mode === 'live'}
          onCancel={() => setAskingPhotos(null)}
          onSend={() => {
            const l = askingPhotos;
            setAskingPhotos(null);
            setPhotoBusy(l.id);
            askPhotos(l, party).finally(() => setPhotoBusy(null));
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

const SMALL = new Set(['and', 'of', 'the', 'to', 'by', 'on', 'in']);
/** Room names as a clerk would write them: capitals on the words, not on "and" or "of". */
const title = (s: string) =>
  s
    .toLowerCase()
    .replace(/(^|[\s(/-])([a-z]+)/g, (_, a: string, w: string) => a + (a && SMALL.has(w) ? w : w[0].toUpperCase() + w.slice(1)));

/** What a replay is, said once at the top: whose answers these are, and the two ways to see a live run instead. */
function ReplayBanner({ onCloud, nano }: { onCloud?: () => void; nano?: Props['nano'] }) {
  const speed = Math.round(REPLAY_SPEED);
  return (
    <section className="replay-banner" aria-label="About this run">
      <p>
        <b>This is Gemini Nano’s own run of the sample, replayed.</b>{' '}
        {nano?.downloading
          ? 'Gemini Nano is downloading in this browser; meanwhile these are its answers, recorded in Chrome on a laptop,'
          : nano?.ready
            ? 'These are its answers, recorded in Chrome on a laptop,'
            : 'Your browser can’t run Gemini Nano, so these are its answers, recorded in Chrome on a laptop,'}{' '}
        put through the same checks here{speed > 1 ? `, ${speed} times faster than they came` : ''}.
      </p>
      <div className="replay-actions">
        {nano?.ready ? (
          <button className="primary" onClick={nano.onLive}>
            Run it live on Gemini Nano
          </button>
        ) : nano?.downloading ? (
          <span className="replay-download" role="status">
            Downloading Gemini Nano <span className="count">{Math.round(nano.progress * 100)}%</span>
          </span>
        ) : null}
        {onCloud ? (
          <button className={nano?.ready ? 'ask-cloud quiet' : 'ask-cloud'} onClick={onCloud}>
            {nano?.ready ? 'Or on Gemini in the cloud' : 'Run it live on Gemini in the cloud'}
          </button>
        ) : null}
        {!nano ? (
          <a className="link" href="https://developer.chrome.com/docs/ai/get-started" target="_blank" rel="noreferrer">
            How to get Gemini Nano in Chrome
          </a>
        ) : null}
      </div>
    </section>
  );
}

function Status({ progress, mode, replayed }: { progress: ReturnType<typeof useReview>['progress']; mode: Mode; replayed?: ReturnType<typeof replay> }) {
  const [pace, setPace] = useState<'playing' | 'skip'>('playing');
  const step = progress.phase === 'reading' ? 'note' : progress.phase === 'photos' ? 'photo pair' : progress.phase === 'explaining' ? 'match' : 'mark';
  const count = `${step} ${progress.done} of ${progress.total || '…'}`;
  if (mode === 'recorded') {
    if (progress.phase === 'done') return <p className="status recorded">Gemini Nano’s run, replayed</p>;
    return (
      <div className="status-box">
        <p className="status recorded">
          <span>Replaying Gemini Nano’s run</span>
          <span className="count">{count}</span>
          <Bar progress={progress} />
        </p>
        {pace === 'skip' ? null : (
          <p className="pace">
            <button className="link" onClick={() => (replayed?.skip(), setPace('skip'))}>
              Skip to the result
            </button>
          </p>
        )}
      </div>
    );
  }
  const where = mode === 'cloud' ? 'in the cloud' : 'on this device';
  if (progress.phase === 'done') return <p className={`status done ${mode === 'cloud' ? 'cloud' : ''}`}>All checked {where}</p>;
  const what = progress.phase === 'reading' ? 'Reading the clerk’s notes' : progress.phase === 'photos' ? 'Comparing each mark’s photos with the earlier report’s' : progress.phase === 'explaining' ? 'Explaining each match' : 'Looking for each mark in earlier records';
  return (
    <p className={`status ${mode === 'cloud' ? 'cloud' : ''}`}>
      <span>
        {what} {where}
      </span>
      <span className="count">{count}</span>
      <Bar progress={progress} />
    </p>
  );
}

/** How far through the notes or marks the run is: a line that fills, not a pulsing dot. */
function Bar({ progress }: { progress: ReturnType<typeof useReview>['progress'] }) {
  const p = progress.total ? progress.done / progress.total : 0;
  return <span className="bar" style={{ '--p': p } as React.CSSProperties} aria-hidden="true" />;
}

function Line({ line, party, stances, recorded, amount, onAmount, onTake, onAsk, onAskPhotos, photoBusy, onExplain, cloudRun }: { line: ClaimLine; party: Party; stances: Stances; recorded: boolean; amount: number; onAmount: (n: number) => void; onTake: (id: string, p: Party, s: Stance) => void; onAsk: () => void; onAskPhotos?: () => void; photoBusy: boolean; onExplain: () => Promise<unknown>; cloudRun?: boolean }) {
  const s = line.state;
  const mine = stances[line.id]?.[party];
  const other: Party = party === 'tenant' ? 'landlord' : 'tenant';
  const theirs = stances[line.id]?.[other];
  const earlierPhotos = s.kind === 'already' || s.kind === 'worse' ? line.earlier.find((r) => r.source === s.source)?.photos ?? [] : [];
  return (
    <li className={`line ${s.kind}`}>
      <Sticker kind={s.kind} />
      <div className="claim">
        <div className="meta">
          {line.mark ? <span className="mark">{line.mark}</span> : null}
          <span className="item">{line.item}</span>
        </div>
        <p className="words">
          <span className="what">{line.words}</span>
        </p>
        <Photos photos={line.photos} label="at check-out" />
        <label className={`money ${s.kind === 'already' ? 'off' : ''}`}>
          Proposed deduction £
          <input type="number" min={0} step={5} value={amount || ''} placeholder="0" onChange={(e) => onAmount(Math.max(0, Number(e.target.value) || 0))} />
        </label>
      </div>
      <div className="evidence">
        {s.kind === 'checking' ? <p className="pending">Checking earlier records…</p> : null}
        {s.kind === 'already' ? (
          <>
            <p className="verdict">Already recorded</p>
            <blockquote>“{s.quote}”</blockquote>
            <p className="source">
              {s.source}
              <By where={s.by} recorded={recorded} src={s.src} />
            </p>
            <Match line={line} recorded={recorded} onExplain={onExplain} cloudRun={cloudRun} />
            <Photos photos={earlierPhotos} label="earlier" />
          </>
        ) : null}
        {s.kind === 'worse' ? (
          <>
            <p className="verdict">Recorded before, but smaller</p>
            <blockquote>“{s.quote}”</blockquote>
            <p className="source">
              {s.source}
              <By where={s.by} recorded={recorded} src={s.src} />
            </p>
            <p className="why">Code kept this line open: {s.why}, so the mark may have got worse.</p>
            <Match line={line} recorded={recorded} onExplain={onExplain} cloudRun={cloudRun} />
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
                  ? `None of the ${line.earlier.length} earlier entries for this room, across the earlier reports, mentions a ${line.mark}.`
                  : `Checked ${line.earlier.length} earlier records.`}
              {s.by !== 'code' ? <By where={s.by} recorded={recorded} src={s.src} /> : null}
            </p>
            {s.by === 'on_device' && line.mark ? (
              <button className="ask-cloud quiet" onClick={onAsk}>
                Check again with Gemini in the cloud
              </button>
            ) : null}
          </>
        ) : null}
        {s.kind === 'look' ? (
          <>
            <p className="verdict">Needs a person to look</p>
            <p className="source">
              {s.by === 'cloud' ? 'Gemini in the cloud read it too and could not settle it either, so this one is for the two of you to decide.' : plain(s.reason)}
              {s.by === 'cloud' ? <By where="cloud" recorded={recorded} src={s.src} /> : null}
            </p>
            {line.mark && s.by !== 'cloud' ? (
              <button className="ask-cloud" onClick={onAsk}>
                Ask Gemini in the cloud
              </button>
            ) : null}
          </>
        ) : null}
        {line.photo ? (
          <PhotoLine line={line} recorded={recorded} />
        ) : photoPair(line) && line.state.kind !== 'checking' ? (
          <div className="photo-check">
            <button className="ask-cloud quiet" disabled={!onAskPhotos || photoBusy} onClick={onAskPhotos}>
              {photoBusy ? 'Comparing the photos…' : !recorded && !cloudRun ? 'Compare the photos: Gemini Nano first, then the cloud' : 'Compare the photos with Gemini in the cloud'}
            </button>
          </div>
        ) : null}
      </div>
      <div className="stance">
        <div className="seg" role="group" aria-label={`Your view as ${party}`}>
          {stanceChoices(line.state.kind, party).map((k) => (
            <button key={k} aria-pressed={mine === k} onClick={() => onTake(line.id, party, k)}>
              {stanceWords(line.state.kind, k)}
            </button>
          ))}
        </div>
        <small>{theirView(line.state.kind, other, theirs)}</small>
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
  if (reason.startsWith('no usable answer')) return 'The model gave no usable answer in time.';
  const place = reason.match(/^a different place: (.+)$/)?.[1];
  if (place) return `An earlier record has this kind of mark, but somewhere else: ${place}. A person should look.`;
  return reason;
}

/** The photo check's result: a second signal beside the text check, never a verdict of its own. */
function PhotoLine({ line }: { line: ClaimLine; recorded?: boolean }) {
  const c = line.photo!;
  const note = photoNote(c, line.state.kind);
  const where: 'on_device' | 'cloud' = c.src.includes('in_cloud') ? 'cloud' : 'on_device';
  const shown = line.state.kind === 'already' || line.state.kind === 'worse';
  const then = shown ? null : photoPair(line)?.then;
  return (
    <div className={`photo-check ${note.tone}`}>
      <p>
        <b>Photo check</b> {note.text}
        <By where={where} recorded={false} src={c.src.split(', ')[0]} />
      </p>
      {then ? <Photos photos={[then]} label="earlier" /> : null}
    </div>
  );
}

/** Where an answer came from. `src` is what Firebase AI Logic reported for that answer (inferenceSource). */
/** "Why is this the same mark?": the model's one sentence, highlighted as the model's, after code has checked it. */
function Match({ line, recorded, onExplain, cloudRun }: { line: ClaimLine; recorded: boolean; onExplain: () => Promise<unknown>; cloudRun?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const s = line.state;
  if ((s.kind === 'already' || s.kind === 'worse') && nothingToExplain(line.words, s.quote))
    return (
      <p className="match">
        <small>Both reports use the same words for this mark, so code asks no model why it is the same one.</small>
      </p>
    );
  if (line.match)
    return (
      <p className="match">
        <b>Why it’s the same mark</b> <mark className="model-words">{line.match.sentence}</mark>
        <By where={line.match.src.includes('in_cloud') ? 'cloud' : 'on_device'} recorded={recorded} src={line.match.src} />
      </p>
    );
  return (
    <p className="match">
      <button
        className={cloudRun ? 'ask-cloud quiet' : 'ask-device'}
        disabled={busy}
        onClick={() => {
          setBusy(true);
          setFailed(false);
          onExplain()
            .then((m) => setFailed(!m))
            .finally(() => setBusy(false));
        }}
      >
        {busy ? (recorded ? 'Replaying Gemini Nano’s answer…' : cloudRun ? 'Gemini in the cloud is explaining…' : 'Gemini Nano is explaining…') : 'Why is this the same mark?'}
      </button>
      {failed ? <small> The model’s sentence didn’t pass code’s check, so none is shown. The quote above is the evidence.</small> : null}
    </p>
  );
}

function By({ where, recorded, src }: { where: 'on_device' | 'cloud'; recorded: boolean; src?: string }) {
  // In a replay the banner at the top already says every on-device answer is Gemini Nano's, recorded; saying it again
  // on each line only adds noise. A cloud answer asked for during the replay still says so on its line.
  if (recorded && where !== 'cloud') return null;
  const label = where === 'cloud' ? `Gemini in the cloud (${CLOUD_MODEL}), with consent` : 'Gemini Nano on this device';
  return (
    <span className={`by ${where}`}>
      {label}
      {src && !recorded ? <code className="src" title="inferenceSource reported by Firebase AI Logic for this answer">{src}</code> : null}
    </span>
  );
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

/** Before the photo check: the two photos and the question, exactly as they would be sent. */
function PhotoConsent({ line, party, screened, onCancel, onSend }: { line: ClaimLine; party: Party; screened?: boolean; onCancel: () => void; onSend: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const pair = photoPair(line)!;
  const text = photoPrompt(line.mark!, line.words, line.item);
  return (
    <dialog ref={ref} className="consent" onCancel={onCancel}>
      <h3>{screened ? 'Compare these two photos?' : 'Send these two photos to the cloud?'}</h3>
      <p>
        {screened ? (
          <>
            Gemini Nano looks at each photo on this device first, with the question below. If it doesn’t see the mark, that photo never leaves this
            device. If it does, Gemini in the cloud (<code>{CLOUD_MODEL}</code>) is asked the same question to confirm. The check-out photo goes first,
            then the earlier photo ({pair.thenSource}).
          </>
        ) : (
          <>
            Gemini in the cloud (<code>{CLOUD_MODEL}</code>) is asked the question below about the check-out photo, then, if it sees the mark, about the
            earlier photo ({pair.thenSource}).
          </>
        )}{' '}
        Code compares the two answers. The result is a note on this line; it never changes the line or the amount.
      </p>
      <div className="consent-photos">
        <Photos photos={[pair.now]} label="at check-out" />
        <Photos photos={[pair.then]} label="earlier" />
      </div>
      <pre>{text}</pre>
      <p className="small">
        <span>{screened ? 'At most' : 'Up to'} 2 photos and {text.length} characters a photo</span>
        <span>Recorded in the ledger as sent by the {party}</span>
      </p>
      <div className="row">
        <button onClick={onCancel}>Keep them on this device</button>
        <button className="primary" onClick={onSend}>
          {screened ? 'Compare the photos' : 'Send the photos'}
        </button>
      </div>
    </dialog>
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
        <span>{text.length} characters</span>
        <span>Recorded in the ledger as sent by the {party}</span>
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
        <span>
          {text.length} characters, {review.lines.length} lines
        </span>
        <span>Recorded as shared by the {party}</span>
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
        Ledger: {device.length} {recorded ? 'recorded Gemini Nano answers replayed' : 'Gemini Nano calls on this device'}, {cloud.length} in the cloud, {sent} characters sent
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
