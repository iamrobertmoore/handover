import { Fragment, useEffect, useRef, useState } from 'react';
import { caseFacts, draftCase, sentencePrompt, sentencesFor, type DraftedCase } from '../ai/case';
import { needsCase, type Party, type PartyCase, type SharedLine, type SharedReview } from '../core/shared';

type Store = typeof import('./share');
type Device = 'available' | 'other' | 'unknown';

/** The statement with the model's own sentences marked, so anyone can see which words the model wrote. */
export function CaseText({ text, model }: { text: string; model?: string[] }) {
  const marks = (model ?? []).filter((s) => s && text.includes(s));
  if (!marks.length) return <>{text}</>;
  const parts: (string | { m: string })[] = [];
  let rest = text;
  for (const m of marks) {
    const i = rest.indexOf(m);
    if (i < 0) continue;
    parts.push(rest.slice(0, i), { m });
    rest = rest.slice(i + m.length);
  }
  parts.push(rest);
  return (
    <>
      {parts.map((p, i) => (typeof p === 'string' ? <Fragment key={i}>{p}</Fragment> : <mark key={i} className="model-words">{p.m}</mark>))}
    </>
  );
}

export const drafter = (c: Pick<PartyCase, 'src' | 'device'>) =>
  c.src === 'on_device'
    ? `Highlighted words by ${c.device === 'iphone' ? 'Apple’s on-device model, on the iPhone' : 'Gemini Nano, on the device'}, checked by code; the rest written by code from the reports`
    : c.src === 'in_cloud'
      ? 'Highlighted words by Gemini in the cloud, with consent; the rest by code from the reports'
      : 'Written by code from the reports';

/**
 * "Write my case": on a line going to the deposit scheme, each party can have a short statement written from the
 * facts of that line. Code writes the statement and the party's position; Gemini Nano, on this device, writes the
 * sentence that explains why two clerks' words describe the same mark, and code checks it. Saved, the statement is
 * part of what that party signs.
 */
export function CaseBox({ line, review, party, other, code, store, onError }: { line: SharedLine; review: SharedReview; party: Party; other: Party; code: string; store: Store | null; onError: (e: Error) => void }) {
  const mine = review.cases?.[party]?.[line.key];
  const theirs = review.cases?.[other]?.[line.key];
  const stance = review.stances[line.key]?.[party];
  const signed = Boolean(review.signatures[party]);
  const [note, setNote] = useState('');
  const [draft, setDraft] = useState<DraftedCase | null>(null);
  const [text, setText] = useState('');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [device, setDevice] = useState<Device>('unknown');
  const open = needsCase(review, line) && Boolean(stance);

  useEffect(() => {
    if (!open || mine || signed) return;
    import('./firebase-app').then((fb) => fb.textDeviceStatus()).then((s) => setDevice(s === 'available' ? 'available' : 'other')).catch(() => setDevice('other'));
  }, [open, mine, signed]);

  if (!open && !theirs) return null;
  const facts = stance ? caseFacts(line, party, stance, note) : null;
  const asks = facts ? sentencesFor(facts) : [];

  const write = async (where: 'on_device' | 'cloud') => {
    if (!facts) return;
    setBusy(true);
    try {
      const fb = await import('./firebase-app');
      const d = await draftCase(where === 'cloud' ? fb.inCloud : fb.onDevice, facts, 30_000, line.match);
      setDraft(d);
      setText(d.text);
      setEditing(false);
      if (d.tries.length) {
        const sent = where === 'cloud' ? d.tries.reduce((n, t) => n + sentencePrompt(facts, t.kind).length, 0) : 0;
        const kept = Object.keys(d.sentences).length;
        await store?.addChecks(code, [{ where: where === 'cloud' ? 'cloud' : 'on_device', step: 'write case', ms: d.ms, sent, outcome: kept ? `${kept} sentence${kept === 1 ? '' : 's'} passed the check` : 'no sentence passed the check; code wrote the statement', ...(where === 'cloud' ? { consentBy: party } : {}), at: new Date().toISOString(), device: 'chrome' }]);
      }
    } catch (e) {
      onError(e as Error);
    } finally {
      setBusy(false);
    }
  };

  const save = () => {
    if (!draft || !store) return;
    const t = text.replace(/\s+/g, ' ').trim();
    const c: PartyCase = { text: t, src: draft.src, device: 'chrome', edited: t !== draft.text, at: new Date().toISOString(), modelSentences: Object.values(draft.sentences).filter((s) => t.includes(s)) };
    store.setCase(code, party, line.key, c).then(() => setDraft(null), onError);
  };

  return (
    <div className="case">
      {theirs ? (
        <div className="case-text theirs">
          <p className="label">The {other}’s case</p>
          <p><CaseText text={theirs.text} model={theirs.modelSentences} /></p>
          <span className="by">{drafter(theirs)}{theirs.edited ? ', then edited by them' : ''}.</span>
        </div>
      ) : null}
      {!open ? null : mine ? (
        <div className="case-text">
          <p className="label">Your case for the deposit scheme</p>
          <p><CaseText text={mine.text} model={mine.modelSentences} /></p>
          <span className="by">
            {drafter(mine)}{mine.edited ? ', then edited by you' : ''}. {signed ? 'Signed with your view.' : 'It is signed with your view when you sign.'}
          </span>
          {signed ? null : (
            <button className="link" onClick={() => store?.setCase(code, party, line.key, null).catch(onError)}>
              Remove it
            </button>
          )}
        </div>
      ) : draft ? (
        <div className="case-draft">
          <p className="label">Your case for the deposit scheme</p>
          {editing ? (
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} aria-label="Your case" />
          ) : (
            <p className="case-preview"><CaseText text={text} model={Object.values(draft.sentences)} /></p>
          )}
          <p className="case-check">
            {Object.keys(draft.sentences).length ? (
              <>
                <span className={`by ${draft.src === 'in_cloud' ? 'cloud' : 'on_device'}`}>
                  {draft.src === 'in_cloud' ? 'Gemini in the cloud' : 'Gemini Nano, on this device'}, {(draft.ms / 1000).toFixed(1)} s
                </span>
                The highlighted sentence is the model’s. Code checked it: its quotes are in the reports, it uses words from both descriptions, and it adds no number, money or side. Code wrote the rest, including your position.
              </>
            ) : draft.tries.length ? (
              <>The model’s sentence didn’t pass code’s check ({draft.tries.flatMap((t) => t.problems).slice(0, 2).join('; ')}), so code wrote the statement from the reports alone.</>
            ) : (
              <>Code wrote this from the reports. Add your own reason above to have it put in words.</>
            )}
          </p>
          <div className="row">
            <button className="primary" onClick={save} disabled={!text.trim() || signed}>
              Save to the review
            </button>
            {editing ? null : (
              <button className="link" onClick={() => setEditing(true)}>
                Edit it
              </button>
            )}
            <button className="link" onClick={() => setDraft(null)}>
              Discard
            </button>
          </div>
        </div>
      ) : (
        <div className="case-ask">
          <label>
            <span className="label">
              {line.state.kind === 'new' && party === 'tenant' ? 'No earlier report has this mark. Why do you dispute it? A few words' : 'Anything to add, in a few words (optional)'}
            </span>
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder={party === 'tenant' ? 'e.g. it was there when I moved in' : 'e.g. the wall was repainted before this tenancy'} />
          </label>
          <div className="row">
            {asks.length === 0 || (line.match && !note.trim()) ? (
              <button className="primary" disabled={busy} onClick={() => write('on_device')}>
                Write my case
              </button>
            ) : device === 'available' ? (
              <button className="primary" disabled={busy} onClick={() => write('on_device')}>
                {busy ? 'Gemini Nano is writing…' : 'Write my case with Gemini Nano'}
              </button>
            ) : (
              <button className="ask-cloud" disabled={busy || device === 'unknown'} onClick={() => setAsking(true)}>
                {busy ? 'Writing…' : 'Write my case with Gemini in the cloud'}
              </button>
            )}
          </div>
          <small>
            {asks.length === 0
              ? 'Code writes it from the reports; no model is needed for this line.'
              : line.match && !note.trim()
                ? 'Code writes it from the reports and the explanation already on this line. No new model call.'
              : device === 'available'
                ? `Gemini Nano, in Chrome on this computer, explains ${asks.includes('own reason') && asks.length === 1 ? 'your reason in one sentence' : 'why the two clerks’ words describe the same mark'}. Code writes the rest. Nothing leaves this computer until you save it.`
                : 'This browser has no on-device model. Gemini in the cloud can write the one sentence after you see exactly what it is sent.'}
          </small>
        </div>
      )}
      {asking && facts ? (
        <CaseConsent prompt={asks.map((k) => sentencePrompt(facts, k)).join('\n\n')} party={party} onCancel={() => setAsking(false)} onSend={() => (setAsking(false), write('cloud'))} />
      ) : null}
    </div>
  );
}

function CaseConsent({ prompt, party, onCancel, onSend }: { prompt: string; party: Party; onCancel: () => void; onSend: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} className="consent" onCancel={onCancel}>
      <h3>Send this to the cloud to write your case?</h3>
      <p>Exactly the text below leaves this device, sent through Firebase to Gemini in the cloud. Code checks the answer before you see it, and nothing is saved until you choose to.</p>
      <pre>{prompt}</pre>
      <p className="small">
        <span>{prompt.length} characters</span>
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
