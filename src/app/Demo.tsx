// The landing page's picture of the product: three lines from the sample flat checked one after another, the way
// the review does it. A scan passes over a line, its sticker lands, the earlier record appears, the money moves.
// With reduced motion it shows the finished result and stays still.
import { useEffect, useState } from 'react';
import { Sticker } from './Sticker';

const ROWS = [
  {
    kind: 'already' as const,
    room: 'Entrance hall, walls',
    words: 'scuffing to wall by socket',
    found: 'Rub marks to paintwork beside power point.',
    note: 'Earlier tenancy, 2022 to 2024',
    amount: 45,
  },
  {
    kind: 'worse' as const,
    room: 'Bedroom one, ceiling',
    words: 'Crack to ceiling at corner above window',
    found: 'Hairline crack to ceiling at corner above window.',
    note: 'Smaller before, so it stays open',
    amount: 90,
  },
  {
    kind: 'new' as const,
    room: 'Stairs, walls',
    words: 'Chip to plaster on wall corner',
    found: null,
    note: 'No earlier record mentions a chip',
    amount: 85,
  },
];

const STEPS = ROWS.length * 2 + 4;
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export function Demo() {
  const [step, setStep] = useState(() => (reduced() ? STEPS - 1 : 0));
  useEffect(() => {
    if (reduced()) return;
    const t = setInterval(() => setStep((s) => (s + 1) % STEPS), 1100);
    return () => clearInterval(t);
  }, []);
  const done = (i: number) => step >= i * 2 + 2;
  const scanning = (i: number) => step === i * 2 + 1;
  const claimed = 755 - (done(0) ? 45 : 0);

  return (
    <figure className="demo" aria-label="A preview of a review: three lines from the sample flat being checked">
      <div className="demo-head">
        <span>Check-out of 18 Sept 2026</span>
        <span className="demo-claimed">
          Still claimed <b key={claimed}>£{claimed}</b>
        </span>
      </div>
      <ul>
        {ROWS.map((r, i) => (
          <li key={r.words} className={`demo-row ${done(i) ? `is-${r.kind}` : ''} ${scanning(i) ? 'is-scanning' : ''}`}>
            {done(i) ? <Sticker kind={r.kind} small /> : <span className="sticker sm checking" aria-hidden="true" />}
            <div>
              <span className="demo-room">{r.room}</span>
              <span className="demo-words">
                <span className="what">{r.words}</span>
                <b className="demo-amt">£{r.amount}</b>
              </span>
              <span className="demo-found">{done(i) ? (r.found ? <q>{r.found}</q> : null) : null}{done(i) ? <small>{r.note}</small> : null}</span>
            </div>
          </li>
        ))}
      </ul>
      <figcaption>Sample flat, checked on this device by Gemini Nano</figcaption>
    </figure>
  );
}
