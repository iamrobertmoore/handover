// The shared review: what one party sends so the other can review, dispute and sign on another device.
// Stored in Firestore as reviews/{code}. Only text leaves the device that made the review, and only after the party
// sees what will be sent: the clerk's words for each line, the earlier records it was checked against, and the
// outcome. No photos, no PDF, no names or address. The iPhone app reads the same document (see ios/README.md).
import type { Check, ClaimLine, LineState } from './review';
import type { SignedStatement } from './statement';

export type Party = 'tenant' | 'landlord';
export type Stance = 'agree' | 'dispute';
export type Device = 'chrome' | 'iphone';

export interface SharedLine {
  /** Firestore-safe key: the line id with dots replaced, since dots split field paths. */
  key: string;
  room: string;
  item: string;
  mark: string | null;
  words: string;
  earlier: { source: string; text: string }[];
  state: Exclude<LineState, { kind: 'checking' }>;
  /** The deduction proposed for this mark, in pounds. Absent when none was given. */
  amount?: number;
  /** The photo check's verdict and where it ran (text only: the photos themselves are never shared). */
  photo?: { verdict: string; src: string };
  /** Why the two records describe the same mark, in the model's one sentence, checked by code. */
  match?: { sentence: string; src: string };
}

/** A second reading of a line by another device's own on-device model (the iPhone's). */
export interface SecondOpinion {
  device: Device;
  verdict: 'already recorded' | 'not recorded' | 'unclear' | 'invalid';
  source?: string;
  quote?: string;
  reason?: string;
  ms: number;
  at: string;
  /** Where the second reading ran: on the iPhone (absent on older reviews), or in the cloud with that party's consent. */
  where?: 'on_device' | 'cloud';
}

/** A party's statement for the deposit scheme about one line: drafted on their device, checked by code, then theirs. */
export interface PartyCase {
  text: string;
  /** Who drafted the words that were saved: the model on the device, the model in the cloud with consent, or code. */
  src: 'on_device' | 'in_cloud' | 'code';
  device: Device;
  /** True when the party changed the draft before saving it. */
  edited: boolean;
  at: string;
  /** The sentences the model wrote, so a page can show which words are the model's. Not part of the signature. */
  modelSentences?: string[];
}

export interface SharedCheck extends Check {
  device: Device;
}

export interface SharedReview {
  v: 1;
  createdAt: string;
  sharedBy: Party;
  checkOutDate: string | null;
  /** Plain words for what each line was checked against, e.g. ["the 2024 report", "the check-in column"]. */
  checkedAgainst: string[];
  lines: SharedLine[];
  stances: Record<string, Partial<Record<Party, Stance>>>;
  secondOpinions: Record<string, SecondOpinion>;
  signatures: Partial<Record<Party, SignedStatement>>;
  ledger: SharedCheck[];
  /** The one upload that made this document: how many characters of report text, and who agreed to send them. */
  shared: { chars: number; by: Party; at: string };
  /** How the first check ran: Gemini Nano on the sharer's device, Gemini Nano's recorded answers replayed (the
   *  sample only), or Gemini in the cloud with the sharer's consent. Absent on reviews shared before it was kept. */
  run?: 'live' | 'recorded' | 'cloud';
  /** The deposit held, in pounds, when the party who shared gave it. */
  deposit?: number;
  /** Each party's own statements for the deposit scheme, by line key. Signed with that party's statement. */
  cases?: Partial<Record<Party, Record<string, PartyCase>>>;
}

export const lineKey = (id: string) => id.replace(/[.\s/]/g, '_');

/** Builds the document a party shares. Lines still being checked are not shareable yet. */
export function toShared(
  lines: ClaimLine[],
  opts: { by: Party; checkOutDate: string | null; checkedAgainst: string[]; stances: Record<string, Partial<Record<Party, Stance>>>; checks: Check[]; amounts?: Record<string, number>; at?: string; run?: SharedReview['run']; deposit?: number },
): SharedReview {
  const at = opts.at ?? new Date().toISOString();
  const shared = lines
    .filter((l): l is ClaimLine & { state: SharedLine['state'] } => l.state.kind !== 'checking')
    .map((l) => ({ key: lineKey(l.id), room: l.room, item: l.item, mark: l.mark, words: l.words, earlier: l.earlier.map(({ source, text, via }) => ({ source: via ? `${source} (${via})` : source, text })), state: l.state, ...(opts.amounts?.[l.id] ? { amount: opts.amounts[l.id] } : {}), ...(l.photo ? { photo: { verdict: l.photo.verdict, src: l.photo.src } } : {}), ...(l.match ? { match: { sentence: l.match.sentence, src: l.match.src } } : {}) }));
  const stances: SharedReview['stances'] = {};
  for (const [id, s] of Object.entries(opts.stances)) stances[lineKey(id)] = s;
  const doc: SharedReview = {
    v: 1,
    createdAt: at,
    sharedBy: opts.by,
    checkOutDate: opts.checkOutDate,
    checkedAgainst: opts.checkedAgainst,
    lines: shared,
    stances,
    secondOpinions: {},
    signatures: {},
    ledger: opts.checks.map((c) => ({ ...c, device: 'chrome' as const })),
    shared: { chars: 0, by: opts.by, at },
    ...(opts.run ? { run: opts.run } : {}),
    ...(opts.deposit ? { deposit: opts.deposit } : {}),
  };
  doc.shared.chars = sharedText(doc).length;
  return doc;
}

/** Exactly the report text that leaves this device when a review is shared: what the consent dialog shows. */
export function sharedText(doc: Pick<SharedReview, 'lines'>): string {
  return doc.lines
    .map((l) =>
      [
        `${l.room}, ${l.item}: ${l.words}${l.amount ? ` (proposed deduction £${l.amount})` : ''}`,
        ...l.earlier.map((r) => `  ${r.source}: ${r.text}`),
        l.state.kind === 'already' || l.state.kind === 'worse' ? `  found: "${l.state.quote}" (${l.state.source})${l.state.kind === 'worse' ? `, but ${l.state.why}` : ''}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    )
    .join('\n');
}

/** A party may sign once they have taken a view on every line. */
export const canSign = (doc: SharedReview, party: Party) => doc.lines.length > 0 && doc.lines.every((l) => doc.stances[l.key]?.[party]);

/** The ledger in one line, counted by the model that answered: Gemini Nano in Chrome for the first check (or its
 *  recorded answers, replayed), Apple's on-device model on the iPhone, and the cloud. */
export function ledgerSummary(doc: SharedReview): string {
  const nano = doc.ledger.filter((c) => c.where === 'on_device' && c.device !== 'iphone').length;
  const apple = doc.ledger.filter((c) => c.where === 'on_device' && c.device === 'iphone').length;
  const cloud = doc.ledger.filter((c) => c.where === 'cloud').length;
  const first = doc.run === 'recorded' ? `${nano} Gemini Nano answers replayed in the first check (its recorded run)` : `${nano} Gemini Nano calls in Chrome`;
  const phone = apple ? `, ${apple} from Apple's on-device model on the iPhone` : '';
  return `${first}${phone}, ${cloud} in the cloud; shared once: ${doc.shared.chars.toLocaleString('en-GB')} characters by the ${doc.shared.by}`;
}

/** The lines a party has not yet given a view on, room by room in the order the review shows them. */
export function waitingFor(doc: SharedReview, party: Party): SharedLine[] {
  const rooms: string[] = [];
  for (const l of doc.lines) if (!rooms.includes(l.room)) rooms.push(l.room);
  return rooms.flatMap((r) => doc.lines.filter((l) => l.room === r && !doc.stances[l.key]?.[party]));
}

export const bothSigned = (doc: SharedReview) => Boolean(doc.signatures.tenant && doc.signatures.landlord);

/** The money, from the stances: a deduction stands where both agree with a line that still counts; it falls where
 *  both agree a mark was already recorded; anything either party disputes is left for the deposit scheme. */
/** A line goes to the deposit scheme when money is proposed for it and either party disputes it. */
export const needsCase = (doc: Pick<SharedReview, 'stances'>, line: Pick<SharedLine, 'key' | 'amount' | 'state'>) => {
  const s = doc.stances[line.key] ?? {};
  // On a struck line the charge is already dropped: only the landlord disputing that (wanting to charge) is in dispute.
  if (line.state.kind === 'already') return Boolean(line.amount) && s.landlord === 'dispute';
  return Boolean(line.amount) && Object.values(s).includes('dispute');
};

export function money(doc: Pick<SharedReview, 'lines' | 'stances'>) {
  const m = { proposed: 0, alreadyRecorded: 0, agreed: 0, dropped: 0, disputed: 0, open: 0 };
  for (const l of doc.lines) {
    const a = l.amount ?? 0;
    m.proposed += a;
    if (l.state.kind === 'already') m.alreadyRecorded += a;
    const s = Object.values(doc.stances[l.key] ?? {});
    if (s.includes('dispute')) m.disputed += a;
    else if (s.length === 2) l.state.kind === 'already' ? (m.dropped += a) : (m.agreed += a);
    else m.open += a;
  }
  return m;
}

/**
 * Where the deposit goes once both have signed: the landlord gets what both agreed, the scheme holds what either
 * disputed (and anything without both views), and the rest goes back to the tenant. Null when no deposit was given.
 */
export function depositSplit(doc: Pick<SharedReview, 'lines' | 'stances' | 'deposit'>) {
  if (!doc.deposit) return null;
  const m = money(doc);
  const held = m.disputed + m.open;
  return { deposit: doc.deposit, toLandlord: m.agreed, held, disputed: m.disputed, open: m.open, toTenant: Math.max(0, doc.deposit - m.agreed - held) };
}

/** An unguessable code for the review link: 12 characters from a 31-letter alphabet with no look-alikes. */
export function newCode(random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
  return [...random(12)].map((b) => abc[b % abc.length]).join('');
}

/** The words on the two stance buttons. On a struck line, agreeing drops the charge, so the buttons say so. */
/** The views a party can take on a line. On a struck line the tenant can only agree that the charge is dropped:
 *  disputing a dropped charge would be asking to pay it. */
export const stanceChoices = (kind: string, party: Party): Stance[] => (kind === 'already' && party === 'tenant' ? ['agree'] : ['agree', 'dispute']);

export function stanceWords(kind: string, stance: Stance): string {
  if (kind === 'already') return stance === 'agree' ? 'Agree: drop' : 'Dispute: charge';
  return stance === 'agree' ? 'Agree: charge' : 'Dispute';
}

/** How the other party's view reads under a line. */
export function theirView(kind: string, who: Party, stance: Stance | undefined): string {
  if (!stance) return `waiting for ${who}`;
  if (stance === 'dispute') return `${who} disputes`;
  return `${who} says ${kind === 'already' ? 'drop' : 'charge'}`;
}
