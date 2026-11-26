// The landing page's picture of the product, made from the sample flat's real photos: the earlier report's photo
// beside the check-out's photo of the same spot, and the sticker that lands on the check-out photo. It cycles
// through three cases. With reduced motion it shows the first case and stays still.
import { useEffect, useState } from 'react';
import { Sticker } from './Sticker';

const photo = (file: string) => `${import.meta.env.BASE_URL}sample/${file}`;

const CASES = [
  {
    kind: 'already' as const,
    room: 'Entrance hall, walls',
    now: { file: 'hall-walls-2026.jpg', words: 'scuffing to wall by socket' },
    then: { file: 'hall-walls-2024.jpg', words: 'Rub marks to paintwork beside power point.' },
    verdict: 'Already in the 2024 report',
    amount: 45,
    // Gemini Nano's own sentence from the sample's recorded run, word for word, after code checked it.
    why: { by: 'Gemini Nano, why it’s the same mark', text: "Both reports describe 'scuffing to wall' and 'rub marks to paintwork' as abrasion, and both refer to the area 'beside power point' and 'by socket' as the location where the abrasion occurred." },
  },
  {
    kind: 'worse' as const,
    room: 'Bedroom one, ceiling',
    now: { file: 'bed1-ceiling-2026.jpg', words: 'Crack to ceiling at corner above window' },
    then: { file: 'bed1-ceiling-2024.jpg', words: 'Hairline crack to ceiling at corner above window.' },
    verdict: 'Smaller in 2024, so it stays open',
    amount: 90,
    why: { by: 'Code, why it stays open', text: 'The 2024 report says hairline. The check-out doesn’t, so the crack may have grown.' },
  },
  {
    kind: 'new' as const,
    room: 'Stairs, walls',
    now: { file: 'stairs-walls-2026.jpg', words: 'Chip to plaster on wall corner' },
    then: null,
    verdict: 'No earlier report mentions a chip',
    amount: 85,
    why: { by: 'Code, why it stands', text: 'No earlier record of the stairs uses a word for a chip, so no model is asked.' },
  },
];

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export function Demo() {
  const [i, setI] = useState(0);
  // The first case starts landed, so the first thing anyone sees is a mark struck off with money coming off.
  const [landed, setLanded] = useState(true);
  useEffect(() => {
    if (reduced()) return;
    if (i === 0 && landed) {
      const next = setTimeout(() => setI(1), 3600);
      return () => clearTimeout(next);
    }
    setLanded(false);
    const land = setTimeout(() => setLanded(true), 1300);
    const next = setTimeout(() => setI((x) => (x + 1) % CASES.length), 4200);
    return () => (clearTimeout(land), clearTimeout(next));
  }, [i]);
  const c = CASES[i];

  return (
    <figure className="demo" aria-label="A check-out photo beside the earlier report's photo of the same spot, with the verdict">
      <div className="demo-head">
        <span>{c.room}</span>
        <span className="demo-claimed">
          <b>£755</b> proposed in all
        </span>
      </div>
      <div className={`demo-pair ${landed ? 'is-landed' : 'is-scanning'}`} key={i}>
        <div className="demo-shot">
          <span className="demo-label">Earlier report, 2024</span>
          {c.then ? (
            <img src={photo(c.then.file)} alt="" />
          ) : (
            <span className="demo-none">Not in any earlier report</span>
          )}
          {c.then ? <q>{c.then.words}</q> : null}
        </div>
        <div className="demo-shot now">
          <span className="demo-label">Check-out, 2026: “new”</span>
          <img src={photo(c.now.file)} alt="" />
          {landed ? (
            <span className="demo-stamp">
              <Sticker kind={c.kind} />
            </span>
          ) : null}
          <q>{c.now.words}</q>
        </div>
      </div>
      <div className={`demo-verdict is-${c.kind} ${landed ? 'on' : ''}`}>
        <span>{landed ? c.verdict : 'Reading the report’s words…'}</span>
        <b className={c.kind === 'already' && landed ? 'gone' : ''}>£{c.amount}</b>
      </div>
      <p className={`demo-why ${landed ? 'on' : ''}`}>
        <b>{c.why.by}:</b> {c.kind === 'already' ? <mark className="model-words">{c.why.text}</mark> : c.why.text}
      </p>
      <figcaption className="demo-cap">The sample flat: made-up reports, photos of real wear.</figcaption>
      <ol className="demo-pips" aria-hidden="true">
        {CASES.map((x, n) => (
          <li key={x.room} className={n === i ? 'on' : ''}>
            <Sticker kind={x.kind} tiny />
          </li>
        ))}
      </ol>
    </figure>
  );
}
