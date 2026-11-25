// The verdict as a vinyl dot sticker, as a snagging inspector slaps one on each mark. Colour carries the verdict;
// the drawn mark inside says the same thing for anyone who cannot tell the colours apart.
type Kind = 'checking' | 'already' | 'worse' | 'new' | 'look';

const LABEL: Record<Kind, string> = {
  checking: 'Being checked',
  already: 'Already recorded',
  worse: 'Recorded before, but smaller',
  new: 'Not in any earlier record',
  look: 'Needs a person to look',
};

export function Sticker({ kind, small = false, tiny = false }: { kind: Kind; small?: boolean; tiny?: boolean }) {
  return (
    <span className={`sticker ${kind}${small ? ' sm' : ''}${tiny ? ' xs' : ''}`} role={tiny ? undefined : 'img'} aria-label={tiny ? undefined : LABEL[kind]} aria-hidden={tiny || undefined}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {kind === 'already' ? <path d="M5 12.5l4.5 4.5L19 7.5" /> : null}
        {kind === 'new' ? <path d="M12 5.5v13M5.5 12h13" /> : null}
        {kind === 'worse' ? <path d="M12 19V6M6.5 11.5L12 6l5.5 5.5" /> : null}
        {kind === 'look' ? <path d="M12 6.5v7M12 17.6v.1" /> : null}
      </svg>
    </span>
  );
}

const COUNTED: [Kind, string][] = [
  ['new', 'still charged'],
  ['already', 'already recorded'],
  ['worse', 'recorded smaller'],
  ['look', 'to look at'],
];

/** A room's stickers in row order, small enough to sit beside its name; read aloud as counts. */
export function Cluster({ kinds }: { kinds: Kind[] }) {
  const label = COUNTED.map(([k, words]) => [kinds.filter((x) => x === k).length, words] as const)
    .filter(([n]) => n > 0)
    .map(([n, words]) => `${n} ${words}`)
    .join(', ');
  return (
    <span className="cluster" role="img" aria-label={label}>
      {kinds.map((k, i) => (
        <Sticker key={i} kind={k} tiny />
      ))}
    </span>
  );
}
