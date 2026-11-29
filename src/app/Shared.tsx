import { useEffect, useMemo, useState } from 'react';
import { bothSigned, canSign, depositSplit, money, stanceChoices, stanceWords, theirView, waitingFor, type Party, type SharedLine, type SharedReview } from '../core/shared';
import { formatDate } from './load';
import { Cluster, Sticker } from './Sticker';
import { photoNote, type PhotoCheck } from '../ai/photo-check';
import { useVerdicts, VerdictLine } from './Proof';
import { keyFingerprint } from '../core/statement';
import { CaseBox } from './CaseBox';
import { shownMatch } from '../ai/case';

type Store = typeof import('./share');

/** A review both parties can open: by link in a browser, or by code in the iPhone app. Lives in Firestore. */
export function Shared({ code, party }: { code: string; party: Party }) {
  const [store, setStore] = useState<Store | null>(null);
  const [review, setReview] = useState<SharedReview | null | undefined>(undefined);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const verdicts = useVerdicts(review, code);
  const [myKey, setMyKey] = useState('');
  useEffect(() => {
    store?.myPublicKey().then(keyFingerprint).then(setMyKey).catch(() => {});
  }, [store]);

  useEffect(() => {
    let stop = () => {};
    import('./share').then((s) => {
      setStore(s);
      stop = s.watch(code, setReview, (e) => setError(e.message));
    });
    return () => stop();
  }, [code]);

  const rooms = useMemo(() => {
    const m = new Map<string, SharedLine[]>();
    for (const l of review?.lines ?? []) m.set(l.room, [...(m.get(l.room) ?? []), l]);
    return [...m.entries()];
  }, [review]);

  if (error) return <p className="error">Could not open this review: {error}</p>;
  if (review === undefined) return <p className="status">Opening the shared review…</p>;
  if (review === null) return <p className="error">No review has the code {code}. Check the link.</p>;

  const other: Party = party === 'tenant' ? 'landlord' : 'tenant';
  const stands = review.lines.filter((l) => l.state.kind !== 'already').length;
  const m = money(review);
  const disputed = review.lines.filter((l) => Object.values(review.stances[l.key] ?? {}).includes('dispute')).length;
  const closed = bothSigned(review);
  const link = store?.linkFor(code) ?? '';
  const act = (f: () => Promise<void>) => f().catch((e: Error) => setError(e.message));

  return (
    <div className="review shared">
      <header className="review-head">
        <div>
          <h1>
            <span className="num">{stands}</span> of {review.lines.length} new marks still to discuss
          </h1>
          <p className="sub">
            Shared review of the check-out of {formatDate(review.checkOutDate)}. Checked against {review.checkedAgainst.join(' and ')}. Shared by the {review.sharedBy}. Text only, no photos.{review.run === 'recorded' ? ' Made from the recorded run of the sample: Gemini Nano’s answers recorded in Chrome, replayed through the same checks.' : ''}
          </p>
        </div>
        <div className="sharebox">
          <p className="label">Code for the iPhone app</p>
          <p className="code">{code}</p>
          <button
            className="link"
            onClick={() => navigator.clipboard?.writeText(`${link}?as=${other}`).then(() => setCopied(true))}
          >
            {copied ? 'Link copied' : 'Copy link for the other party'}
          </button>
        </div>
      </header>
      <section className="tally" aria-label="Where the deposit stands">
        <div>
          {m.proposed > 0 ? (
            <>
              <p className="money-sum">
                Still claimed <b>{pounds(m.proposed - m.alreadyRecorded)}</b> of {pounds(m.proposed)} proposed
              </p>
              {m.alreadyRecorded > 0 ? (
                <p className="money-note">
                  <b>{pounds(m.alreadyRecorded)}</b> of it is for marks an earlier record already has
                </p>
              ) : null}
            </>
          ) : null}
          <ul className="sheet" aria-label="Lines by verdict">
            <li>
              <Sticker kind="new" small /> <b>{review.lines.filter((l) => l.state.kind === 'new').length}</b> still charged
            </li>
            <li>
              <Sticker kind="already" small /> <b>{review.lines.filter((l) => l.state.kind === 'already').length}</b> already recorded
            </li>
            <li>
              <Sticker kind="worse" small /> <b>{review.lines.filter((l) => l.state.kind === 'worse').length}</b> recorded smaller
            </li>
            <li>
              <Sticker kind="look" small /> <b>{review.lines.filter((l) => l.state.kind === 'look').length}</b> to look at
            </li>
          </ul>
        </div>
      </section>

      <Signatures review={review} code={code} party={party} other={other} disputed={disputed} m={m} verdicts={verdicts} myKey={myKey} onSign={() => store && act(() => store.sign(code, party, review))} />

      {rooms.map(([room, ls]) => (
        <section key={room} className="room">
          <h2>
            {room}
            <Cluster kinds={ls.map((l) => l.state.kind)} />
          </h2>
          <ul>
            {ls.map((l) => (
              <SharedLineRow key={l.key} line={withShownMatch(l)} review={review} party={party} other={other} closed={closed}
                onTake={(s) => store && act(() => store.setStance(code, l.key, party, s))}>
                <CaseBox line={withShownMatch(l)} review={review} party={party} other={other} code={code} store={store} onError={(e) => setError(e.message)} />
              </SharedLineRow>
            ))}
          </ul>
        </section>
      ))}

      <SignEnd review={review} party={party} onSign={() => store && act(() => store.sign(code, party, review))} />

      <details className="ledger">
        <summary>
          Ledger: {review.ledger.filter((c) => c.where === 'on_device').length} {review.run === 'recorded' ? 'recorded Gemini Nano answers replayed' : 'model calls on a device'} ({review.ledger.filter((c) => c.device === 'iphone').length} on the iPhone),{' '}
          {review.ledger.filter((c) => c.where === 'cloud').length} in the cloud; shared once: {review.shared.chars} characters by the {review.shared.by}
        </summary>
        <table>
          <thead>
            <tr><th>Device</th><th>Where</th><th>Step</th><th>Answer</th><th>Time</th><th>Sent</th></tr>
          </thead>
          <tbody>
            {review.ledger.map((c, i) => (
              <tr key={i} className={c.where}>
                <td>{c.device === 'iphone' ? 'iPhone' : 'Chrome'}</td>
                <td>{c.where === 'cloud' ? `cloud, consent: ${c.consentBy}` : 'on the device'}</td>
                <td>{c.step}</td>
                <td>{c.outcome}</td>
                <td>{(c.ms / 1000).toFixed(1)} s</td>
                <td>{c.sent}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

const pounds = (n: number) => `£${n.toLocaleString('en-GB')}`;

/** The line with its stored "same mark" sentence only if code still shows it: a sentence that only says a word is
 *  itself (shared before that check existed) is left out, on the review and in the case. */
function withShownMatch(l: SharedLine): SharedLine {
  const s = l.state;
  const match = s.kind === 'already' || s.kind === 'worse' ? shownMatch(l.match, l.words, s.quote) : null;
  if (match === (l.match ?? null)) return l;
  const { match: _hidden, ...rest } = l;
  return match ? { ...rest, match } : rest;
}

/** Moves the page to an element and hands it the keyboard, without the smooth scroll when motion is reduced. */
function goTo(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Clear of the sticky bar, whatever height it has at this width.
  const bar = document.querySelector('nav.top')?.getBoundingClientRect().height ?? 0;
  window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - bar - 16, behavior: still ? 'auto' : 'smooth' });
  el.focus({ preventScroll: true });
}

/** The end of the list: after the last line, the party can sign without scrolling back up, or go to a line still
 * waiting for their view. The signing box at the top stays the one that shows the result. */
function SignEnd({ review, party, onSign }: { review: SharedReview; party: Party; onSign: () => void }) {
  if (review.signatures[party]) return null;
  const waiting = waitingFor(review, party);
  return (
    <section className="sign sign-end" aria-label="Signing">
      {waiting.length ? (
        <>
          <p className="verdict">{waiting.length} line{waiting.length === 1 ? '' : 's'} still need{waiting.length === 1 ? 's' : ''} your view</p>
          <button className="primary" onClick={() => goTo(`line-${waiting[0].key}`)}>
            {waiting.length === 1 ? 'Go to it' : 'Go to the first one'}
          </button>
          <small>Agree or dispute each one, then sign here.</small>
        </>
      ) : (
        <>
          <p className="verdict">Every line has your view</p>
          <button className="primary" onClick={() => { onSign(); goTo('sign'); }}>
            Sign as {party}
          </button>
        </>
      )}
    </section>
  );
}

function Signatures({ review, code, party, other, disputed, m, verdicts, myKey, onSign }: { review: SharedReview; code: string; party: Party; other: Party; disputed: number; m: ReturnType<typeof money>; verdicts: ReturnType<typeof useVerdicts>; myKey: string; onSign: () => void }) {
  const mine = review.signatures[party];
  const theirs = review.signatures[other];
  const ready = canSign(review, party);
  return (
    <section id="sign" tabIndex={-1} className={`sign ${bothSigned(review) ? 'closed' : ''}`}>
      <div>
        <p className="verdict">{bothSigned(review) ? 'Signed by both parties' : 'Sign when every line has your view'}</p>
        {m.proposed > 0 ? (
          <p className="money-result">
            <span className="lead">
              {bothSigned(review) ? 'Deduction agreed' : 'Agreed so far'}: <b>{pounds(m.agreed)}</b> of {pounds(m.proposed)} proposed
            </span>
            {m.dropped ? <span>{pounds(m.dropped)} dropped as already recorded</span> : null}
            {m.disputed ? <span>{pounds(m.disputed)} disputed, for the deposit scheme to decide</span> : null}
          </p>
        ) : null}
        <DepositLine review={review} />
        <p className="sigs">
          {disputed ? <span>{`${disputed} line${disputed === 1 ? '' : 's'} disputed.`}</span> : null}
          {(['tenant', 'landlord'] as const).map((p) => {
            const s = review.signatures[p];
            return (
              <span key={p} className="sig">
                {p === 'tenant' ? 'Tenant' : 'Landlord'}: {s ? `signed on ${s.device === 'iphone' ? 'iPhone' : 'the web'}, ${new Date(s.at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}` : 'not signed'}
                {s ? <VerdictLine verdict={verdicts[p]} /> : null}
              </span>
            );
          })}
        </p>
      </div>
      {mine ? null : (
        <button className="primary" disabled={!ready} onClick={onSign}>
          Sign as {party}
        </button>
      )}
      {!mine && !ready ? <small>Agree or dispute every line first.</small> : null}
      {!mine && myKey ? <small>You sign with a key kept in this browser: {myKey}. Read it out to the {other} if they want to be sure the signature is yours.</small> : null}
      {mine && !theirs ? <small>Waiting for the {other} to sign.</small> : null}
      <p className="sign-links">
        <a href={`/verify/${code}`}>Check both signatures</a>
        <a href={`/pack/${code}`}>Evidence pack for the deposit scheme</a>
      </p>
    </section>
  );
}

/** Where the deposit goes, once both have signed; before that, where it would go on the views so far. */
export function DepositLine({ review }: { review: SharedReview }) {
  const d = depositSplit(review);
  if (!d) return null;
  return (
    <p className="deposit-split">
      Deposit {pounds(d.deposit)}: <b>{pounds(d.toTenant)}</b> {bothSigned(review) ? 'back' : 'would go back'} to the tenant, {pounds(d.toLandlord)} to the landlord
      {d.disputed ? `, ${pounds(d.disputed)} disputed, for the deposit scheme` : ''}
      {d.open ? `, ${pounds(d.open)} not yet agreed` : ''}.
    </p>
  );
}

function SharedLineRow({ line, review, party, other, closed, onTake, children }: { line: SharedLine; review: SharedReview; party: Party; other: Party; closed: boolean; onTake: (s: 'agree' | 'dispute') => void; children?: React.ReactNode }) {
  const s = line.state;
  const mine = review.stances[line.key]?.[party];
  const theirs = review.stances[line.key]?.[other];
  const second = review.secondOpinions[line.key];
  return (
    <li id={`line-${line.key}`} tabIndex={-1} className={`line ${s.kind}`}>
      <Sticker kind={s.kind} />
      <div className="claim">
        <div className="meta">
          {line.mark ? <span className="mark">{line.mark}</span> : null}
          <span className="item">{line.item}</span>
        </div>
        <p className="words"><span className="what">{line.words}</span></p>
        {line.amount ? <p className={`money ${s.kind === 'already' ? 'off' : ''}`}>Proposed deduction £{line.amount}</p> : null}
      </div>
      <div className="evidence">
        {s.kind === 'already' ? (
          <>
            <p className="verdict">Already recorded</p>
            <blockquote>“{s.quote}”</blockquote>
            <p className="source">{s.source}<span className={`by ${s.by}`}>{s.by === 'cloud' ? 'Gemini in the cloud, with consent' : review.run === 'recorded' ? 'Gemini Nano, recorded answer replayed' : 'Gemini Nano, on the device'}</span></p>
          </>
        ) : s.kind === 'worse' ? (
          <>
            <p className="verdict">Recorded before, but smaller</p>
            <blockquote>“{s.quote}”</blockquote>
            <p className="source">{s.source}<span className={`by ${s.by}`}>{s.by === 'cloud' ? 'Gemini in the cloud, with consent' : review.run === 'recorded' ? 'Gemini Nano, recorded answer replayed' : 'Gemini Nano, on the device'}</span></p>
            <p className="why">Code kept this line open: {s.why}, so the mark may have got worse.</p>
          </>
        ) : s.kind === 'new' ? (
          <p className="verdict">Not in any earlier record</p>
        ) : (
          <p className="verdict">Needs a person to look</p>
        )}
        {line.match ? (
          <p className="match">
            <b>Why it’s the same mark</b> <mark className="model-words">{line.match.sentence}</mark>
            <span className={`by ${line.match.src.includes('in_cloud') ? 'cloud' : 'on_device'}`}>{line.match.src.includes('in_cloud') ? 'Gemini in the cloud, with consent' : review.run === 'recorded' ? 'Gemini Nano, recorded answer replayed' : `Gemini Nano, on the ${review.sharedBy}’s device`}</span>
          </p>
        ) : null}
        {line.photo ? (
          <p className={`photo-check ${photoNote(line.photo as Pick<PhotoCheck, 'verdict'>, s.kind).tone}`}>
            <b>Photo check</b> {photoNote(line.photo as Pick<PhotoCheck, 'verdict'>, s.kind).text}
            <span className={`by ${line.photo.src.includes('in_cloud') ? 'cloud' : 'on_device'}`}>{line.photo.src.includes('in_cloud') ? 'Gemini in the cloud, with consent' : 'Gemini Nano, on the device'}</span>
          </p>
        ) : null}
        {second ? (
          <p className="second">
            <span className={`by ${second.where === 'cloud' ? 'cloud' : 'on_device'}`}>{second.where === 'cloud' ? 'iPhone, via Gemini in the cloud with consent:' : 'iPhone, on the device:'}</span> {second.verdict}
            {second.quote ? <>, quoting “{second.quote}”</> : null}
          </p>
        ) : null}
      </div>
      <div className="stance">
        <div className="seg" role="group" aria-label={`Your view as ${party}`}>
          {stanceChoices(line.state.kind, party).map((k) => (
            <button key={k} aria-pressed={mine === k} disabled={closed || Boolean(review.signatures[party])} onClick={() => onTake(k)}>
              {stanceWords(line.state.kind, k)}
            </button>
          ))}
        </div>
        <small>{theirView(line.state.kind, other, theirs)}</small>
      </div>
      {children}
    </li>
  );
}
