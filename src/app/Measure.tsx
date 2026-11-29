// /measure: anyone can check the claims. The sample flat is made up, so its answer key is public (sample-key.ts).
// The page runs the review's own pipeline on the sample (read each note, check each mark, explain each match) on
// Gemini Nano in this browser, on Gemini in the cloud after consent, or on Nano's recorded answers, and scores each
// run against the key, line by line. Every run can be downloaded as JSON.
import { Fragment, useEffect, useRef, useState } from 'react';
import { paced } from '../ai/paced';
import { replay, type RecordedCall } from '../ai/recorded';
import { runSample, scoreRun, SAMPLE_KEY, type Outcome, type SampleRun, type Truth } from './sample-key';
import { SAMPLE_CHECK_OUT, SAMPLE_EARLIER, sampleText } from './sample';
import SAMPLE_RUN from './sample-run.json';
import SAMPLE_RUN_CLOUD from './sample-run-cloud.json';
import { Sticker } from './Sticker';
import { shownMatch } from '../ai/case';

type Kind = 'device' | 'cloud' | 'recorded' | 'cloud-recorded';
interface Done {
  kind: Kind;
  run: SampleRun;
  at: string;
}

const NAMES: Record<Kind, string> = { device: 'Gemini Nano, this browser', cloud: 'Gemini in the cloud, now', recorded: 'Gemini Nano, recorded run', 'cloud-recorded': 'Gemini in the cloud, recorded run' };
const TRUTH: Record<Truth, string> = { 'on record': 'Already on record', milder: 'On record, but milder', 'not on record': 'Not on record', maybe: 'A maybe' };
const EXPECT: Record<Truth, 'already' | 'worse' | 'new' | 'look'> = { 'on record': 'already', milder: 'worse', 'not on record': 'new', maybe: 'look' };
const GOT: Record<string, string> = { already: 'struck', worse: 'kept open, smaller', new: 'stands', look: 'to a person' };
const median = (xs: number[]) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] : 0);

export function Measure() {
  const [device, setDevice] = useState<'checking' | 'available' | 'other'>('checking');
  const [runs, setRuns] = useState<Done[]>([]);
  const [busy, setBusy] = useState<{ kind: Kind; phase: string; done: number; total: number } | null>(null);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    import('./firebase-app').then((fb) => fb.textDeviceStatus()).then((s) => setDevice(s === 'available' ? 'available' : 'other'), () => setDevice('other'));
  }, []);

  const start = async (kind: Kind) => {
    setError('');
    setBusy({ kind, phase: 'starting', done: 0, total: 0 });
    try {
      const fb = await import('./firebase-app');
      const model =
        kind === 'recorded' ? replay(SAMPLE_RUN as RecordedCall[], Infinity).model : kind === 'cloud-recorded' ? replay(SAMPLE_RUN_CLOUD as RecordedCall[], Infinity).model : kind === 'cloud' ? paced(fb.inCloud, 1_200) : fb.onDevice;
      const run = await runSample(model, kind === 'cloud' || kind === 'cloud-recorded' ? 'cloud' : 'on_device', (done, total, phase) => setBusy({ kind, phase, done, total }), kind === 'cloud' ? 'you' : undefined);
      setRuns((rs) => [...rs.filter((r) => r.kind !== kind), { kind, run, at: new Date().toISOString() }]);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const scored = runs.map((r) => ({ ...r, s: scoreRun(r.run.lines) }));

  return (
    <div className="measure">
      <h1>Measure it yourself</h1>
      <p className="lede">
        The sample flat is made up, so its answer key can be public. Run the same steps the review runs, on the same reports, and see how each model
        scores against the key, line by line.
      </p>

      <section className="measure-run" aria-label="Run the sample">
        <div className="row">
          <button className="ask-device" disabled={Boolean(busy) || device !== 'available'} onClick={() => start('device')}>
            Run on Gemini Nano, on this device
          </button>
          <button className="ask-cloud" disabled={Boolean(busy)} onClick={() => setAsking(true)}>
            Run on Gemini in the cloud
          </button>
          <button className="link" disabled={Boolean(busy)} onClick={() => (start('recorded').then(() => start('cloud-recorded')))}>
            Compare the recorded runs: Nano and the cloud
          </button>
        </div>
        <small>
          {device === 'available'
            ? 'Gemini Nano is ready in this browser. A run takes about two minutes; nothing leaves this computer.'
            : device === 'checking'
              ? 'Checking whether this browser can run Gemini Nano…'
              : 'This browser can’t run Gemini Nano yet (desktop Chrome on a supported computer can). The cloud run and the recorded run work anywhere.'}
        </small>
        {busy ? (
          <p className="status">
            <span>
              {NAMES[busy.kind]}: {busy.phase}
            </span>
            <span className="count">{busy.total ? `${busy.done + 1} of ${busy.total}` : ''}</span>
          </p>
        ) : null}
        {error ? <p className="error">{error}</p> : null}
      </section>

      {scored.length ? (
        <section aria-label="Scores">
          <h2>Scores</h2>
          <table className="measure-sum">
            <thead>
              <tr>
                <th />
                {scored.map((r) => (
                  <th key={r.kind}>{NAMES[r.kind]}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(['right', 'safe', 'missed', 'wrong strike', 'not read'] as Outcome[]).map((o) => (
                <tr key={o}>
                  <th>{OUTCOME_WORDS[o]}</th>
                  {scored.map((r) => (
                    <td key={r.kind} className="figure">
                      {r.s.counts[o]} of 13
                    </td>
                  ))}
                </tr>
              ))}
              <tr>
                <th>Marks read that the clerk didn’t call new</th>
                {scored.map((r) => (
                  <td key={r.kind} className="figure">{r.s.extra.length}</td>
                ))}
              </tr>
              <tr>
                <th>“Why is this the same mark?” sentence passed code’s check</th>
                {scored.map((r) => (
                  <td key={r.kind} className="figure">
                    {r.run.explained.filter((e) => e.match).length} of {r.run.explained.length}
                  </td>
                ))}
              </tr>
              <tr>
                <th>Median time per mark checked</th>
                {scored.map((r) => (
                  <td key={r.kind} className="figure">
                    {r.kind === 'recorded' || r.kind === 'cloud-recorded'
                      ? 'replayed, not timed'
                      : `${(median(r.run.checks.filter((c) => c.step === 'check earlier records').map((c) => c.ms)) / 1000).toFixed(1)} s`}
                  </td>
                ))}
              </tr>
              <tr>
                <th>Characters sent to the cloud</th>
                {scored.map((r) => (
                  <td key={r.kind} className="figure">{r.run.checks.reduce((n, c) => n + c.sent, 0).toLocaleString('en-GB')}</td>
                ))}
              </tr>
            </tbody>
          </table>
          <p className="row">
            {scored.map((r) => (
              <button key={r.kind} className="link" onClick={() => download(r)}>
                Download as JSON: {NAMES[r.kind]}
              </button>
            ))}
          </p>
        </section>
      ) : null}

      <section aria-label="Answer key">
        <h2>The answer key, and each run line by line</h2>
        <table className="measure-key">
          <thead>
            <tr>
              <th>Check-out calls new</th>
              <th>Earlier record</th>
              <th>Key</th>
              {scored.map((r) => (
                <th key={r.kind}>{NAMES[r.kind]}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {SAMPLE_KEY.map((k, i) => (
              <tr key={i}>
                <td>
                  {roomOf(k.itemRef)}
                  <br />“{k.checkOut}”
                </td>
                <td>{k.earlier ? `“${k.earlier}”` : <span className="muted">nothing</span>}</td>
                <td>
                  <span className="key-verdict">
                    <Sticker kind={EXPECT[k.truth]} small /> {TRUTH[k.truth]}
                  </span>
                  <small>{k.why}</small>
                </td>
                {scored.map((r) => {
                  const row = r.s.rows[i];
                  const st = row.line?.state;
                  const found = row.line ? r.run.explained.find((e) => e.id === row.line!.id)?.match ?? undefined : undefined;
                  const sentence = st && (st.kind === 'already' || st.kind === 'worse') ? shownMatch(found, row.line!.words, st.quote)?.sentence : undefined;
                  return (
                    <td key={r.kind} className={`got ${row.outcome.replace(' ', '-')}`}>
                      {row.line ? (
                        <>
                          <span className="key-verdict">
                            <Sticker kind={row.line.state.kind === 'checking' ? 'look' : row.line.state.kind} small /> {GOT[row.line.state.kind] ?? row.line.state.kind}
                          </span>
                          <b className="outcome">{OUTCOME_WORDS[row.outcome]}</b>
                          {sentence ? <small><mark className="model-words">{sentence}</mark></small> : null}
                        </>
                      ) : (
                        <b className="outcome">{OUTCOME_WORDS['not read']}</b>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="small muted">
          Right is the key’s answer. Safe is a different answer that costs nobody anything: a mark kept open or sent to a person. Missed is a mark the
          earlier report has that still stands as charged. A wrong strike drops a charge the earlier records don’t support. The key and the scoring are
          in <code>src/app/sample-key.ts</code>; the measurements on real reports are in <code>docs/MEASUREMENTS.md</code> in the source.
        </p>
      </section>

      <details className="ledger">
        <summary>The sample’s report text, as every run reads it</summary>
        <pre>{sampleText([SAMPLE_CHECK_OUT, SAMPLE_EARLIER])}</pre>
      </details>

      {asking ? <CloudConsent onCancel={() => setAsking(false)} onSend={() => (setAsking(false), start('cloud'))} /> : null}
    </div>
  );
}

const OUTCOME_WORDS: Record<Outcome, string> = { right: 'Right', safe: 'Safe', missed: 'Missed', 'wrong strike': 'Wrong strike', 'not read': 'Not read' };

const roomOf = (itemRef: string) => {
  const room = SAMPLE_CHECK_OUT.rooms.find((r) => r.items.some((i) => i.ref === itemRef));
  const item = room?.items.find((i) => i.ref === itemRef);
  return (
    <Fragment>
      <b>{room?.name}</b>, {item?.name.toLowerCase()}
    </Fragment>
  );
};

function download(r: Done & { s: ReturnType<typeof scoreRun> }) {
  const body = {
    model: NAMES[r.kind],
    at: r.at,
    userAgent: navigator.userAgent,
    scores: r.s.counts,
    lines: r.s.rows.map((row) => ({ checkOut: row.key.checkOut, key: row.key.truth, got: row.line?.state ?? null, outcome: row.outcome })),
    extra: r.s.extra.map((l) => ({ item: l.item, words: l.words, state: l.state })),
    explained: r.run.explained,
    calls: r.run.checks,
  };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(body, null, 1)], { type: 'application/json' }));
  a.download = `handover-sample-${r.kind}-${r.at.slice(0, 19).replace(/[:T]/g, '-')}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

function CloudConsent({ onCancel, onSend }: { onCancel: () => void; onSend: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const text = sampleText([SAMPLE_CHECK_OUT, SAMPLE_EARLIER]);
  return (
    <dialog ref={ref} className="consent" onCancel={onCancel}>
      <h3>Run the sample on Gemini in the cloud?</h3>
      <p>
        The made-up sample’s report text below is sent through Firebase to Gemini in the cloud, one clerk note or one mark at a time, through the same
        code checks. No photos. Every call and its characters are counted in the score.
      </p>
      <pre>{text}</pre>
      <div className="row">
        <button onClick={onCancel}>Cancel</button>
        <button className="primary" onClick={onSend}>
          Send the sample to the cloud
        </button>
      </div>
    </dialog>
  );
}
