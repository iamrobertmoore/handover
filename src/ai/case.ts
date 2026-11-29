// "Write my case": a short statement for the deposit scheme about one line. Code writes the statement: the clerk's
// words, the earlier record, the party's position and the amount. The on-device model writes the one sentence code
// can't: why two clerks' different words describe the same mark, and, when
// the party gives a reason of their own, that reason as one clear sentence. Code checks each sentence before it is
// used: its quotes must be in the reports, its numbers in the facts, it must use words from both descriptions, and it
// must not take a side or mention money. A sentence that fails twice is left out, and the statement still stands.
import type { Party, SharedLine, Stance } from '../core/shared';
import type { TextModel } from './text';
import { withTimeout } from './text';

export interface CaseFacts {
  party: Party;
  stance: Stance;
  room: string;
  item: string;
  /** The check-out report's words for the mark. */
  words: string;
  kind: SharedLine['state']['kind'];
  /** The earlier record that has the mark, when one does. */
  earlier?: { source: string; quote: string };
  amount?: number;
  /** On a line kept open because the earlier record was milder: code's own words for the difference. */
  why?: string;
  /** The party's own reason, typed by them. */
  note?: string;
}

export function caseFacts(line: SharedLine, party: Party, stance: Stance, note?: string): CaseFacts {
  const s = line.state;
  const earlier = s.kind === 'already' || s.kind === 'worse' ? { source: s.source, quote: s.quote } : undefined;
  return { party, stance, room: line.room, item: line.item, words: line.words, kind: s.kind, ...(earlier ? { earlier } : {}), ...(s.kind === 'worse' ? { why: s.why } : {}), ...(line.amount ? { amount: line.amount } : {}), ...(note?.trim() ? { note: note.trim().slice(0, 300) } : {}) };
}

/** What the party is arguing. Code decides this from their view; the model never does. */
export function position(f: CaseFacts): 'dispute' | 'accept' | 'drop' | 'claim' {
  if (f.party === 'tenant') return f.stance === 'dispute' ? 'dispute' : 'accept';
  // The landlord's "agree" on a line struck as already recorded means dropping it; otherwise it means keeping it.
  if (f.kind === 'already') return f.stance === 'agree' ? 'drop' : 'claim';
  return f.stance === 'agree' ? 'claim' : 'drop';
}

/** Where an earlier record comes from, in words that make clear who wrote it and when. */
export function sourceWords(source: string): string {
  const own = /^this tenancy's check-in(?: \((\d{4})\))?/i.exec(source);
  if (own) return `the clerk's check-in report at the start of this tenancy${own[1] ? ` (${own[1]})` : ''}`;
  const before = /^earlier tenancy \(([^)]+)\)/i.exec(source);
  if (before) return `the clerk's report from an earlier tenancy (${before[1]})`;
  return source;
}
const fromThisTenancy = (source: string) => /^this tenancy's check-in/i.test(source);

export type SentenceKind = 'same mark' | 'own reason';

/** The sentences the model is asked for on this line, in the order they appear in the statement. */
export function sentencesFor(f: CaseFacts): SentenceKind[] {
  const out: SentenceKind[] = [];
  // What changed on a line kept open is code's own finding (the earlier record was milder), so no model is asked.
  if (f.earlier && !(f.kind === 'worse' && position(f) === 'claim') && !nothingToExplain(f.words, f.earlier.quote)) out.push('same mark');
  if (f.note) out.push('own reason');
  return out;
}

export const sentenceSchema = () => ({
  type: 'object',
  properties: { sentence: { type: 'string' } },
  required: ['sentence'],
});

/** The neutral question: why do two clerks' different words describe the same mark? It names no party. */
export function sameMarkPrompt(m: { room: string; item: string; words: string; quote: string }): string {
  return `Two inventory reports describe the ${m.item.toLowerCase()} in the ${m.room.toLowerCase()}, years apart.
Check-out report: "${m.words}".
Earlier report: "${m.quote}".
In one plain sentence, say which words in the earlier report mean the same as which words in the check-out report: first for the kind of mark, then for the place. Quote words from both reports, in this form: "Blu-tack marks" is the "adhesive residue", and "left door" is the "left-hand door". Do not compare how big or bad the mark is, do not take a side, and do not mention money, dates or people. Pair only words that differ: never say a word is the same as itself.`;
}

export function sentencePrompt(f: CaseFacts, kind: SentenceKind): string {
  if (kind === 'own reason')
    return `A ${f.party} is writing to a tenancy deposit scheme about the ${f.item.toLowerCase()} in the ${f.room.toLowerCase()}. Their reason, in their own words: "${f.note}".
Rewrite it as one clear sentence in the first person, keeping exactly its meaning. Do not add any fact, date, number or amount. Do not mention money.`;
  return sameMarkPrompt({ room: f.room, item: f.item, words: f.words, quote: f.earlier!.quote });
}

const norm = (s: string) => s.toLowerCase().replace(/[‘’]/g, "'").replace(/[^a-z0-9£'. ]+/g, ' ').replace(/\s+/g, ' ').trim();
const STOP = new Set('the a an to of on in at by and or with for is was are were this that these those its it from as be has have had some'.split(' '));
const contentWords = (s: string) => norm(s).split(/[ .]+/).map((w) => w.replace(/^'+|'+$/g, '')).filter((w) => w.length > 2 && !STOP.has(w));
/** Words for comparing quotes: normalised, "a", "an" and "the" dropped, one space at each end so matches are whole words. */
const bare = (x: string) => ` ${norm(x).replace(/[.,]/g, ' ').replace(/\b(a|an|the)\b/g, ' ').replace(/\s+/g, ' ').trim()} `;
/** What a sentence quotes, in double or single quotes, in the order the sentence says them. */
const quotesIn = (t: string) =>
  [...t.matchAll(/["“]([^"”]{2,}?)["”]/g), ...t.matchAll(/(?:^|[\s(])['‘]([^'‘’]{2,}?)['’](?=[\s.,;:)!?]|$)/g)]
    .map((m) => ({ q: m[1], at: (m.index ?? 0) + m[0].indexOf(m[1]) }))
    .sort((a, b) => a.at - b.at)
    .map((x) => x.q);

/** A sentence that quotes the same words twice is setting a word against itself ("wall" is the same as "wall"),
 *  which explains nothing, even when its other words differ. */
export function pairProblems(sentence: string): string[] {
  const seen = new Set<string>(), twice: string[] = [];
  for (const q of quotesIn(sentence)) {
    const b = bare(q);
    if (!b.trim()) continue;
    if (seen.has(b) && !twice.includes(q)) twice.push(q);
    seen.add(b);
  }
  return twice.map((q) => `says a word is itself: "${q}"`);
}

/** The describing words of one report all appear in the other's ("Crack to ceiling at corner above window" and
 *  "Hairline crack to ceiling at corner above window"). Then there is no pair of different words for a model to
 *  explain, and any sentence could only say a word is itself, so code doesn't ask. */
export function nothingToExplain(words: string, quote: string): boolean {
  const a = new Set(contentWords(words)), b = new Set(contentWords(quote));
  if (!a.size || !b.size) return false;
  return [...a].every((w) => b.has(w)) || [...b].every((w) => a.has(w));
}

/** A "same mark" sentence to show, or null: a stored sentence that only matches words to themselves is not shown. */
export function shownMatch<M extends { sentence: string }>(match: M | undefined, words: string, quote: string): M | null {
  if (!match || nothingToExplain(words, quote)) return null;
  return onlyMatchesItself(match.sentence, words, quote) || pairProblems(match.sentence).length ? null : match;
}

/** Every phrase the sentence quotes is in both reports: it says "crack" is "crack" and names no different words. */
function onlyMatchesItself(sentence: string, words: string, quote: string): boolean {
  const inWords = bare(words), inEarlier = bare(quote);
  const quoted = quotesIn(sentence).map((q) => bare(q)).filter((q) => q.trim());
  return quoted.length > 0 && quoted.every((q) => inWords.includes(q) && inEarlier.includes(q));
}

/** Every number the facts contain: amounts, years in report names, counts in the clerk's words. */
function allowedNumbers(f: CaseFacts): Set<string> {
  const text = [f.room, f.item, f.words, f.earlier?.source, f.earlier?.quote, f.amount, f.note].join(' ');
  return new Set((text.match(/\d+(?:\.\d+)?/g) ?? []).map((n) => String(Number(n))));
}

/** Things a sentence may only say if the facts do: law, papers, people, money and sides. */
const INVENTED =
  /\b(regulations?|legislation|the law|legally|tenancy agreement|contract|invoices?|receipts?|photos?|photographs?|wear and tear|adjudicat\w*|inspect\w*|my records)\b|\[[^\]]*\]/i;
// "Deposit" alone is allowed: limescale is a mineral deposit. The tenancy deposit is not.
// A "same mark" sentence says nothing about size or change: that is code's finding, and it can cut against a party.
const COMPARES = /\b(sever\w*|differ\w*|worse|worsen\w*|bigger|larger|smaller|milder|grown|grew|escalat\w*|spread|deteriorat\w*)\b/i;
const SIDES = /\b(dispute\w*|disagree\w*|agree\w*|deduct\w*|charg\w*|unfair|unjust\w*|justif\w*|(?:tenancy|the|your|my|their) deposit|pay|owe)\b|£/i;

export interface CaseCheck {
  ok: boolean;
  problems: string[];
}

/** Code's check of one model sentence. */
export function checkSentence(sentence: string, f: CaseFacts, kind: SentenceKind): CaseCheck {
  const problems: string[] = [];
  const t = sentence.trim();
  if (t.length < 25) problems.push('too short');
  if (t.length > 360) problems.push('too long');
  if (!/[.!]["”']?$/.test(t)) problems.push('ends mid-sentence');
  // A quote counts if it is in the reports word for word, ignoring "a", "an" and "the"; "x/y" is two quotes.
  const sources = bare([f.words, f.earlier?.quote ?? '', f.note ?? ''].join(' | '));
  const quotes = quotesIn(t);
  for (const q of quotes) {
    const parts = q.split('/').map(bare).filter((x) => x.trim());
    if (parts.some((p) => !sources.includes(p))) problems.push(`quote not in the reports: "${q}"`);
  }
  const allowed = allowedNumbers(f);
  for (const n of t.match(/\d+(?:,\d{3})*(?:\.\d+)?/g) ?? []) if (!allowed.has(String(Number(n.replace(/,/g, ''))))) problems.push(`number not in the facts: ${n}`);
  const facts = [f.words, f.earlier?.quote, f.note].join(' ');
  const invented = INVENTED.exec(t);
  if (invented && !facts.toLowerCase().includes(invented[0].toLowerCase())) problems.push(`adds something not in the facts: "${invented[0]}"`);
  if (/\b(as an ai|language model|gemini|nano|handover)\b/i.test(t)) problems.push('mentions the tool');
  if (kind === 'own reason') {
    const mine = new Set(contentWords(f.note ?? ''));
    if (!contentWords(t).some((w) => mine.has(w))) problems.push("doesn't keep the party's words");
    if (/£/.test(t)) problems.push('mentions money');
  } else {
    const side = SIDES.exec(t);
    if (side) problems.push(`takes a side: "${side[0]}"`);
    const compares = COMPARES.exec(t);
    if (compares) problems.push(`compares the marks: "${compares[0]}"`);
    // Grounded in both descriptions: it must quote words from each, and name at least one pair that differs.
    const quoted = quotes.map(bare);
    const inWords = bare(f.words), inEarlier = bare(f.earlier?.quote ?? '');
    if (!quoted.some((q) => q.trim() && inWords.includes(q))) problems.push("doesn't quote the check-out's words");
    if (!quoted.some((q) => q.trim() && inEarlier.includes(q))) problems.push("doesn't quote the earlier words");
    if (onlyMatchesItself(t, f.words, f.earlier?.quote ?? '')) problems.push('only matches words to themselves');
    else problems.push(...pairProblems(t));
  }
  return { ok: problems.length === 0, problems };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const stop = (s: string) => (/[.!?]["”']?$/.test(s.trim()) ? s.trim() : `${s.trim()}.`);

/** The statement, written by code around the model's sentences (if any passed). */
export function assembleCase(f: CaseFacts, sentences: Partial<Record<SentenceKind, string>> = {}): string {
  const money = f.amount ? `the £${f.amount} deduction` : 'this charge';
  const parts = [`The check-out report records "${stop(f.words).replace(/\.$/, '')}" for ${f.room}, ${f.item.toLowerCase()}.`];
  if (f.earlier) parts.push(`${cap(sourceWords(f.earlier.source))} recorded "${stop(f.earlier.quote).replace(/\.$/, '')}".`);
  else parts.push('No earlier report records this mark.');
  if (sentences['same mark']) parts.push(stop(sentences['same mark']));
  const kept = f.kind === 'worse' && f.why && position(f) === 'claim';
  if (sentences['own reason']) parts.push(stop(sentences['own reason']));
  const p = position(f);
  if (p === 'dispute')
    parts.push(f.earlier && f.kind === 'already' ? `So the mark was there ${fromThisTenancy(f.earlier.source) ? 'when this tenancy began' : 'before this tenancy began'}, and I dispute ${money}.` : `I dispute ${money}.`);
  else if (p === 'accept') parts.push(`I accept ${money}.`);
  else if (p === 'drop') parts.push(f.kind === 'already' ? `As it was already recorded, I have dropped ${money}.` : `I have dropped ${money}.`);
  else parts.push(kept ? `${cap(f.why!)}, and the check-out doesn't, so I am claiming ${money}.` : `I am claiming ${money}.`);
  return parts.join(' ');
}

/** The statement code writes with no model sentence at all. */
export const plainCase = (f: CaseFacts) => assembleCase(f);

export type CaseSource = 'on_device' | 'in_cloud' | 'code';

export interface DraftedCase {
  text: string;
  /** Where the words came from: 'code' when no model sentence passed (or none was needed). */
  src: CaseSource;
  /** The model's sentences that passed, so the page can show which words the model wrote. */
  sentences: Partial<Record<SentenceKind, string>>;
  /** Each model try, and what code found wrong with it. */
  tries: { kind: SentenceKind; problems: string[]; ms: number }[];
  ms: number;
}

/** Asks the model for each sentence this line needs (two tries each), keeps those that pass, and lets code write the
 *  rest. A "same mark" sentence already written for the line (the review's "Why is this the same mark?") is reused
 *  if it still passes the check, with no new model call. */
export async function draftCase(model: TextModel, f: CaseFacts, timeoutMs = 30_000, known?: { sentence: string; src: string }): Promise<DraftedCase> {
  const started = Date.now();
  const tries: DraftedCase['tries'] = [];
  const sentences: DraftedCase['sentences'] = {};
  let src: CaseSource = 'code';
  for (const kind of sentencesFor(f)) {
    if (kind === 'same mark' && known && checkSentence(known.sentence, f, kind).ok) {
      sentences[kind] = known.sentence;
      src = known.src.includes('in_cloud') ? 'in_cloud' : 'on_device';
      continue;
    }
    for (let i = 0; i < 2; i++) {
      const t0 = Date.now();
      try {
        const r = await withTimeout(timeoutMs, (signal) => model.generate(sentencePrompt(f, kind), sentenceSchema(), signal));
        // Markdown emphasis is formatting, not words: code removes it before checking.
        const s = String((JSON.parse(r.text) as { sentence?: unknown }).sentence ?? '').replace(/\*\*|__|`/g, '').replace(/\s+/g, ' ').trim();
        const c = checkSentence(s, f, kind);
        tries.push({ kind, problems: c.problems, ms: Date.now() - t0 });
        if (c.ok) {
          sentences[kind] = s;
          src = r.source === 'in_cloud' ? 'in_cloud' : 'on_device';
          break;
        }
      } catch {
        tries.push({ kind, problems: ['no answer'], ms: Date.now() - t0 });
      }
    }
  }
  return { text: assembleCase(f, sentences), src, sentences, tries, ms: Date.now() - started };
}

export interface MatchExplained {
  sentence: string;
  /** Where the answer came from, as Firebase AI Logic reported it. */
  src: string;
  ms: number;
}

/** "Why is this the same mark?" for a struck or kept-open line: one model sentence, checked by code, or null. */
export async function explainMatch(model: TextModel, m: { room: string; item: string; words: string; source: string; quote: string }, timeoutMs = 30_000): Promise<{ match: MatchExplained | null; tries: string[][]; ms: number }> {
  const f: CaseFacts = { party: 'tenant', stance: 'dispute', room: m.room, item: m.item, words: m.words, kind: 'already', earlier: { source: m.source, quote: m.quote } };
  const started = Date.now();
  const tries: string[][] = [];
  if (nothingToExplain(m.words, m.quote)) return { match: null, tries, ms: 0 };
  for (let i = 0; i < 2; i++) {
    try {
      const r = await withTimeout(timeoutMs, (signal) => model.generate(sameMarkPrompt(m), sentenceSchema(), signal));
      const s = String((JSON.parse(r.text) as { sentence?: unknown }).sentence ?? '').replace(/\*\*|__|`/g, '').replace(/\s+/g, ' ').trim();
      const c = checkSentence(s, f, 'same mark');
      tries.push(c.problems);
      if (c.ok) return { match: { sentence: s, src: r.source, ms: Date.now() - started }, tries, ms: Date.now() - started };
    } catch {
      tries.push(['no answer']);
    }
  }
  return { match: null, tries, ms: Date.now() - started };
}
