// Runs the web app's own code on a fixed set of cases and prints the answers as JSON. The iPhone's tests read that
// file (HandoverTests/Parity.json) and must give the same answers, so the Swift port cannot drift from text.ts.
import { checkEarlier, earlierPrompt, MARK_WORDS, quoteMentions } from '../../src/ai/text';
import { noEarlierMention } from '../../src/core/review';
import type { Mark } from '../../src/core/vocabulary';

const walls = [{ source: '2024 check-out, Bedroom One, Walls', text: 'Light scuffs. Small dent behind door to high level.' }];
const hall = [{ source: '2023 report, hall, walls', text: 'A few very minor rubs and transit marks. Hinges are secure.' }];
const sample = [
  { source: '2024 check-in, front door and entrance hall, walls', text: 'Light marks throughout.' },
  { source: '2024 report, entrance hall, walls', text: 'Scuffing to wall by socket. 2x plug holes at high level.' },
];
const two = [
  { source: 'Record A', text: 'Good | Small dent behind door to high level' },
  { source: 'Record B', text: '“Mould spotting” to corner by bath; light limescale.' },
];

const prompts = [
  { claim: 'small indent behind door', item: 'walls', earlier: walls },
  { claim: 'scuffing to wall by socket', item: 'walls', earlier: sample },
  { claim: 'burn mark to worktop right of hob', item: 'worktops', earlier: [] },
  { claim: 'Quote "marks" and ‘curly’ text', item: 'shower screen', earlier: two },
].map((c) => ({ ...c, prompt: earlierPrompt(c.claim, c.item, c.earlier) }));

const j = (o: unknown) => JSON.stringify(o);
const raws: { raw: string; earlier: typeof walls; mark?: Mark }[] = [
  { raw: j({ verdict: 'already recorded', source: 'x', quote: 'Small dent behind door to high level' }), earlier: walls },
  { raw: j({ verdict: 'already recorded', source: 'x', quote: '"Small dent behind door."' }), earlier: walls },
  { raw: j({ verdict: 'already recorded', source: 'x', quote: '  “Small dent behind door”  ' }), earlier: walls, mark: 'dent' },
  { raw: j({ verdict: 'already recorded', source: 'x', quote: 'dent noted by the door frame' }), earlier: walls },
  { raw: j({ verdict: 'not recorded', source: '', quote: '' }), earlier: walls },
  { raw: j({ verdict: 'unclear', source: '', quote: '' }), earlier: walls },
  { raw: '{"verdict":"maybe"}', earlier: walls },
  { raw: 'nope', earlier: walls },
  { raw: '"just a string"', earlier: walls },
  { raw: j({ verdict: 'already recorded', source: '', quote: 'Hinges are secure' }), earlier: hall, mark: 'wear' },
  { raw: j({ verdict: 'already recorded', source: '', quote: 'A few very minor rubs and transit marks' }), earlier: hall, mark: 'fixing hole' },
  { raw: j({ verdict: 'already recorded', source: '', quote: 'minor rubs and transit marks' }), earlier: hall, mark: 'scuff' },
  { raw: j({ verdict: 'already recorded', source: '', quote: 'dent' }), earlier: walls, mark: 'dent' },
  { raw: j({ verdict: 'already recorded', source: '', quote: 'SMALL   dent, behind-door' }), earlier: walls, mark: 'dent' },
  { raw: j({ verdict: 'already recorded', source: '', quote: '2x plug holes at high level' }), earlier: sample, mark: 'hole' },
  { raw: j({ verdict: 'already recorded', source: '', quote: 'mould spotting' }), earlier: two, mark: 'mould' },
  { raw: j({ verdict: 'already recorded', source: '' }), earlier: walls },
  { raw: j({ verdict: 'already recorded', source: '', quote: 42 }), earlier: walls },
];
const checks = raws.map((c) => ({ ...c, mark: c.mark ?? null, result: checkEarlier(c.raw, c.earlier, c.mark) }));

const phrases = [
  'Small dent behind door', '1x painted over rawl plug high level', 'Light limescale to base of screen', '4 x white hooks to the left hand side',
  'Hairline crack to ceiling', 'Paint chips along edge', '3x screw holes above skirting', 'broken pane of glass', 'cracked window pane',
  'Burn mark right of hob', 'scorching to worktop', 'Torn and frayed edge', 'Handle missing', 'not seen at check-out', 'water staining to ceiling',
  'Mildew on sealant', 'damp patch', 'peeling paint, flaking', 'rust to hinges', 'brown stains to floor', 'discoloration to grout',
  'dust and cobwebs', 'grease to inner door glass', 'blu-tack marks', 'blutac residue', 'tape marks', 'scuffing and marks to wall', 'rubs',
  'scratches beside sink', 'general wear, worn and loose', 'balding carpet', 'nail hole', 'fitting hole', 'bracket left on wall', 'Good, clean.',
  'Indentation', 'holes', 'markings', 'MARKS THROUGHOUT', 'Hinges are secure',
];
const mentions = (Object.keys(MARK_WORDS) as Mark[]).flatMap((mark) => phrases.map((quote) => ({ mark, quote, result: quoteMentions(mark, quote) })));

const line = (mark: Mark | null, earlier: { source: string; text: string }[]) => ({ mark, earlier }) as Parameters<typeof noEarlierMention>[0];
const noMention = [
  { mark: 'burn' as Mark | null, earlier: [{ source: 's', text: 'Good | Small dent behind door to high level' }] },
  { mark: 'dent' as Mark | null, earlier: [{ source: 's', text: 'Good | Small dent behind door to high level' }] },
  { mark: 'hole' as Mark | null, earlier: [{ source: 's', text: '2x plug holes at high level' }] },
  { mark: 'dent' as Mark | null, earlier: [] },
  { mark: null, earlier: [{ source: 's', text: 'dent' }] },
  { mark: 'scuff' as Mark | null, earlier: sample },
].map((c) => ({ ...c, result: noEarlierMention(line(c.mark, c.earlier)) }));

console.log(JSON.stringify({ prompts, checks, mentions, noMention }, null, 1));
