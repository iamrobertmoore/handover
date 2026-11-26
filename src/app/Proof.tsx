// The two read-only pages anyone with a review's code can open: /verify/{code} checks both parties' signatures in
// this browser, and /pack/{code} is the evidence pack for a deposit scheme, made to print. Neither can change the
// review.
import { useEffect, useState } from 'react';
import { bothSigned, money, type Party, type SharedReview } from '../core/shared';
import { derSignature, keyPlace, publicKeyPem, statementText, verifySignature, type Verdict } from '../core/statement';
import { formatDate } from './load';
import { DepositLine } from './Shared';
import { depositSplit } from '../core/shared';
import { Sticker } from './Sticker';
import { CaseText, drafter } from './CaseBox';

const PARTIES: Party[] = ['tenant', 'landlord'];
const title = (p: Party) => (p === 'tenant' ? 'Tenant' : 'Landlord');
const pounds = (n: number) => `£${n.toLocaleString('en-GB')}`;
const when = (at: string) => new Date(at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

/** The review behind a code, kept live. undefined while loading, null when no review has that code. */
export function useSharedReview(code: string) {
  const [review, setReview] = useState<SharedReview | null | undefined>(undefined);
  const [error, setError] = useState('');
  useEffect(() => {
    let stop = () => {};
    import('./share').then((s) => (stop = s.watch(code, setReview, (e) => setError(e.message))));
    return () => stop();
  }, [code]);
  return { review, error };
}

/** Each party's signature, checked against the review as it stands now. */
export function useVerdicts(review: SharedReview | null | undefined, code: string) {
  const [v, setV] = useState<Partial<Record<Party, Verdict>>>({});
  useEffect(() => {
    if (!review) return;
    let live = true;
    Promise.all(PARTIES.map((p) => verifySignature(review, code, p, review.signatures[p]))).then(([tenant, landlord]) => live && setV({ tenant, landlord }));
    return () => {
      live = false;
    };
  }, [review, code]);
  return v;
}

/** One line on a signature's check, for the review page and the pack. */
export function VerdictLine({ verdict, bare }: { verdict: Verdict | undefined; bare?: boolean }) {
  if (!verdict) return null;
  if (verdict.ok) {
    return (
      <span className="proof ok">
        Signature checked{bare ? null : <> · key <code>{verdict.fingerprint}</code></>}
      </span>
    );
  }
  if (verdict.why === 'unsigned') return <span className="proof">Not signed yet</span>;
  if (verdict.why === 'no key') return <span className="proof">Signed before signatures carried a key, so there is nothing to check</span>;
  return <span className="proof bad">Check failed: {verdict.reason}</span>;
}

function Opening({ review, error, code }: { review: SharedReview | null | undefined; error: string; code: string }) {
  if (error) return <p className="error">Could not open this review: {error}</p>;
  if (review === undefined) return <p className="status">Opening the review…</p>;
  if (review === null) return <p className="error">No review has the code {code}. Check the link.</p>;
  return null;
}

function download(name: string, data: string | Uint8Array, type = 'application/octet-stream') {
  const url = URL.createObjectURL(new Blob([data as BlobPart], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function Verify({ code }: { code: string }) {
  const { review, error } = useSharedReview(code);
  const verdicts = useVerdicts(review, code);
  if (!review) return <Opening review={review} error={error} code={code} />;
  const m = money(review);
  const signed = PARTIES.filter((p) => review.signatures[p]);
  const allOk = signed.length === 2 && PARTIES.every((p) => verdicts[p]?.ok);
  const failed = (p: Party) => { const v = verdicts[p]; return Boolean(v && !v.ok && (v.why === 'changed' || v.why === 'unreadable')); };
  const anyBad = PARTIES.some(failed);

  return (
    <div className="proofpage">
      <header>
        <p className="ref">Review {code}</p>
        <h1>{allOk ? 'Both signatures check out.' : anyBad ? 'A signature does not check out.' : signed.length ? 'One party has signed so far.' : 'Nobody has signed yet.'}</h1>
        <p className="lede">
          Each party signs the lines, the proposed amounts and their own view of each line, with a key that never leaves their device. This page rebuilds that
          text from the review as it stands now and checks each signature in your browser. If anything changed after signing, the check fails.
        </p>
      </header>

      {m.proposed > 0 ? (
        <p className="proof-money">
          <span className="lead">
            {bothSigned(review) ? 'Deduction agreed' : 'Agreed so far'}: <b>{pounds(m.agreed)}</b> of {pounds(m.proposed)} proposed
          </span>
          {m.dropped ? <span>{pounds(m.dropped)} dropped as already recorded</span> : null}
          {m.disputed ? <span>{pounds(m.disputed)} disputed, for the deposit scheme to decide</span> : null}
        </p>
      ) : null}
      <DepositLine review={review} />

      <div className="proof-cards">
        {PARTIES.map((p) => {
          const s = review.signatures[p];
          const v = verdicts[p];
          return (
            <section key={p} className={`proof-card ${v?.ok ? 'is-ok' : failed(p) ? 'is-bad' : ''}`}>
              <h2>
                {v?.ok ? <Sticker kind="already" small /> : failed(p) ? <Sticker kind="new" small /> : null}
                {title(p)}
              </h2>
              {s ? (
                <dl>
                  <dt>Signed</dt>
                  <dd>{when(s.at)}</dd>
                  <dt>Where</dt>
                  <dd>{keyPlace(s)}</dd>
                  <dt>Key</dt>
                  <dd>{v?.ok ? <code>{v.fingerprint}</code> : '…'}</dd>
                  <dt>Statement</dt>
                  <dd>{v?.ok ? <code title={v.digest}>SHA-256 {v.digest.slice(0, 16)}…</code> : '…'}</dd>
                  <dt>Result</dt>
                  <dd>
                    <VerdictLine verdict={v} bare />
                  </dd>
                </dl>
              ) : (
                <p className="proof bad">Not signed yet.</p>
              )}
              {s?.publicKey && s.sig ? <CheckYourself review={review} code={code} party={p} /> : null}
            </section>
          );
        })}
      </div>

      <p className="proof-note">
        Ask the other party to read out the key shown on their own screen when they sign. If it matches the key above, the signature was made with their key.
      </p>
      <p className="proof-links">
        <a href={`/r/${code}`}>Open the review</a>
        <a href={`/pack/${code}`}>Evidence pack</a>
      </p>
    </div>
  );
}

/** The three files and the one command that check a signature with openssl, without this site. */
function CheckYourself({ review, code, party }: { review: SharedReview; code: string; party: Party }) {
  const s = review.signatures[party]!;
  const files = async () => {
    download(`${party}-statement.txt`, statementText(review, code, party, s.at), 'text/plain');
    download(`${party}-key.pem`, await publicKeyPem(s.publicKey!), 'application/x-pem-file');
    download(`${party}.sig`, derSignature(s.sig!));
  };
  return (
    <details className="proof-diy">
      <summary>Check it without this site</summary>
      <p>Download the statement, the public key and the signature, then run:</p>
      <pre>
        openssl dgst -sha256 -verify {party}-key.pem -signature {party}.sig {party}-statement.txt
      </pre>
      <p>It prints “Verified OK”. Change one character of the statement and it fails.</p>
      <button className="link" onClick={files}>
        Download the three files
      </button>
    </details>
  );
}

const VERDICT_WORDS = { already: 'Already recorded', worse: 'Recorded before, but smaller', new: 'Not in any earlier record', look: 'Needs a person to look' } as const;

export function Pack({ code }: { code: string }) {
  const { review, error } = useSharedReview(code);
  const verdicts = useVerdicts(review, code);
  if (!review) return <Opening review={review} error={error} code={code} />;
  const m = money(review);
  const onDevice = review.ledger.filter((c) => c.where === 'on_device').length;
  const cloud = review.ledger.filter((c) => c.where === 'cloud').length;
  const verifyUrl = `${location.origin}/verify/${code}`;
  const view = (key: string, kind: string, p: Party) => {
    const v = review.stances[key]?.[p];
    return !v ? 'no view' : v === 'dispute' ? 'disputes' : kind === 'already' ? 'drop' : 'charge';
  };
  const both = (key: string) => Object.values(review.stances[key] ?? {}).filter((x) => x === 'agree').length === 2;
  const split = depositSplit(review);

  return (
    <div className="packpage">
      <div className="pack-actions">
        <button className="primary" onClick={() => print()}>
          Print or save as PDF
        </button>
        <a href={`/verify/${code}`}>Check the signatures</a>
      </div>
      <article className="pack">
        <header>
          <p className="ref">Handover evidence pack · review {code}</p>
          <h1>Check-out of {formatDate(review.checkOutDate)}</h1>
          <p>
            Each mark the check-out report calls new, checked against {review.checkedAgainst.join(' and ')}. Prepared {when(new Date().toISOString())} for the
            tenancy deposit scheme.
          </p>
        </header>

        <section>
          <h2>Summary</h2>
          <table className="pack-sum">
            <tbody>
              <tr><th>Deductions proposed</th><td>{pounds(m.proposed)}</td></tr>
              <tr><th>For marks an earlier report already records</th><td>{pounds(m.alreadyRecorded)}</td></tr>
              <tr><th>Agreed by both parties</th><td><b>{pounds(m.agreed)}</b></td></tr>
              <tr><th>Dropped by both as already recorded</th><td>{pounds(m.dropped)}</td></tr>
              <tr><th>Disputed, for the scheme to decide</th><td>{pounds(m.disputed)}</td></tr>
              {m.open ? <tr><th>No view yet from one or both</th><td>{pounds(m.open)}</td></tr> : null}
              {split ? (
                <>
                  <tr><th>Deposit held</th><td>{pounds(split.deposit)}</td></tr>
                  <tr><th>Back to the tenant</th><td><b>{pounds(split.toTenant)}</b></td></tr>
                  <tr><th>To the landlord</th><td>{pounds(split.toLandlord)}</td></tr>
                  {split.disputed ? <tr><th>Disputed, held for the scheme</th><td>{pounds(split.disputed)}</td></tr> : null}
                  {split.open ? <tr><th>Not yet agreed</th><td>{pounds(split.open)}</td></tr> : null}
                </>
              ) : null}
            </tbody>
          </table>
        </section>

        <section>
          <h2>Line by line</h2>
          <table className="pack-lines">
            <thead>
              <tr><th>Where</th><th>Check-out says</th><th>Earlier record</th><th>£</th><th>Tenant</th><th>Landlord</th></tr>
            </thead>
            <tbody>
              {review.lines.map((l) => {
                const s = l.state;
                const second = review.secondOpinions[l.key];
                return (
                  <tr key={l.key} className={s.kind}>
                    <td>{l.room}<br /><small>{l.item}</small></td>
                    <td>{l.words}</td>
                    <td>
                      <b>{VERDICT_WORDS[s.kind]}</b>
                      {s.kind === 'already' || s.kind === 'worse' ? (
                        <>
                          <br />“{s.quote}”<br /><small>{s.source}</small>
                        </>
                      ) : null}
                      {s.kind === 'worse' ? <><br /><small>Kept open: {s.why}.</small></> : null}
                      {l.photo ? <><br /><small>Photo check: {l.photo.verdict}</small></> : null}
                      {second ? <><br /><small>iPhone double-check{second.where === 'cloud' ? ' (in the cloud, with consent)' : ''}: {second.verdict}</small></> : null}
                    </td>
                    <td>{l.amount ? (s.kind === 'already' && both(l.key) ? <><s>{l.amount}</s> 0</> : l.amount) : ''}</td>
                    <td>{view(l.key, s.kind, 'tenant')}</td>
                    <td>{view(l.key, s.kind, 'landlord')}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        {review.lines.some((l) => review.cases?.tenant?.[l.key] || review.cases?.landlord?.[l.key]) ? (
          <section>
            <h2>Each party’s case, on the lines in dispute</h2>
            {review.lines
              .filter((l) => review.cases?.tenant?.[l.key] || review.cases?.landlord?.[l.key])
              .map((l) => (
                <div key={l.key} className="pack-case">
                  <h3>
                    {l.room}, {l.item.toLowerCase()}: “{l.words}”{l.amount ? `, £${l.amount}` : ''}
                  </h3>
                  {(['tenant', 'landlord'] as const).map((p) => {
                    const c = review.cases?.[p]?.[l.key];
                    return c ? (
                      <p key={p}>
                        <b>{p === 'tenant' ? 'Tenant' : 'Landlord'}:</b> <CaseText text={c.text} model={c.modelSentences} />
                        <br />
                        <small>
                          {drafter(c)}{c.edited ? ', then edited by the party' : ''}. Part of the {p}’s signed statement{review.signatures[p] ? '' : ' once they sign'}.
                        </small>
                      </p>
                    ) : null;
                  })}
                </div>
              ))}
          </section>
        ) : null}

        <section>
          <h2>Signatures</h2>
          <table className="pack-sum">
            <tbody>
              {PARTIES.map((p) => {
                const s = review.signatures[p];
                const v = verdicts[p];
                return (
                  <tr key={p}>
                    <th>{title(p)}</th>
                    <td>
                      {s ? (
                        <>
                          Signed {when(s.at)} · {keyPlace(s)}
                          <br />
                          {v?.ok ? (
                            <small>
                              Signature checked by this page on {when(new Date().toISOString())}. Key {v.fingerprint}. Statement SHA-256 <code>{v.digest}</code>
                            </small>
                          ) : (
                            <VerdictLine verdict={v} />
                          )}
                        </>
                      ) : (
                        'Not signed'
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="pack-small">
            Anyone can check both signatures at <b>{verifyUrl}</b>. Each party signed the lines, the amounts and their own view of each line, with a key held on
            their own device; the page fails the check if anything changed after signing.
          </p>
        </section>

        <section>
          <h2>How the lines were checked</h2>
          <p className="pack-small">
            {review.run === 'recorded'
              ? `This review was made from the recorded run of the sample flat: Gemini Nano's answers, recorded in Chrome, replayed through the same code checks (${onDevice} answers${cloud ? `, and ${cloud} cloud checks with consent` : ''}).`
              : `Each mark was looked up in the earlier reports by an AI model on the device of whoever shared the review (${onDevice} on-device checks${cloud ? `, and ${cloud} in the cloud with that party's consent` : ', none in the cloud'}).`} Code then confirmed every quote is really in the earlier
            report before a line could count as already recorded. Only the report text was shared, {review.shared.chars.toLocaleString('en-GB')} characters, by the{' '}
            {review.shared.by}. No photos.
          </p>
        </section>
      </article>
    </div>
  );
}
