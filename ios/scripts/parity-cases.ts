// Runs the web app's own code on a fixed set of cases and prints the answers as JSON. The iPhone's tests read that
// file (HandoverTests/Parity.json) and must give the same answers, so the Swift port cannot drift from text.ts.
import { checkEarlier, differentPlace, earlierPrompt, MARK_WORDS, quoteMentions, sentenceWith, worseThan } from '../../src/ai/text';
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
const ceiling = [{ source: '2024 check-out, Bedroom One, Ceiling', text: 'Good. | Hairline crack to ceiling at corner above window.' }];
const raws: { raw: string; earlier: typeof walls; mark?: Mark; claim?: string }[] = [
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
  // With the claim: an earlier sentence that says the mark was smaller keeps the line open.
  { raw: j({ verdict: 'already recorded', source: '', quote: 'crack to ceiling at corner above window' }), earlier: ceiling, mark: 'crack', claim: 'Crack to ceiling at corner above window' },
  { raw: j({ verdict: 'already recorded', source: '', quote: 'crack to ceiling at corner above window' }), earlier: ceiling, mark: 'crack', claim: 'Hairline crack to ceiling' },
  { raw: j({ verdict: 'already recorded', source: '', quote: 'Small dent behind door' }), earlier: walls, mark: 'dent', claim: 'Large dent behind door' },
  { raw: j({ verdict: 'already recorded', source: '', quote: 'Small dent behind door' }), earlier: walls, mark: 'dent', claim: 'small indent behind door' },
  { raw: j({ verdict: 'already recorded', source: '', quote: '2x plug holes at high level' }), earlier: sample, mark: 'hole', claim: '3x screw holes above skirting' },
  { raw: j({ verdict: 'already recorded', source: '', quote: 'Scuffing to wall by socket' }), earlier: sample, mark: 'scuff', claim: 'Heavy scuffing to wall by socket' },
  { raw: j({ verdict: 'already recorded', source: '', quote: 'Scuffing to wall by socket' }), earlier: sample, mark: 'scuff', claim: 'scuffing to wall by socket' },
  { raw: j({ verdict: 'already recorded', source: '', quote: 'Scuffing to wall by socket' }), earlier: sample, mark: 'scuff', claim: '' },
  { raw: j({ verdict: 'not recorded', source: '', quote: '' }), earlier: ceiling, mark: 'crack', claim: 'Crack to ceiling' },
  // With the claim: an earlier sentence that names another place sends the line to a person, before the size check.
  { raw: j({ verdict: 'already recorded', source: 's', quote: '2x plug holes at high level' }), earlier: [{ source: 's', text: 'Rub marks to paintwork. 2x plug holes at high level.' }], mark: 'fixing hole', claim: '3x screw holes above skirting.' },
  { raw: j({ verdict: 'already recorded', source: '', quote: 'Scuffing to wall by socket' }), earlier: sample, mark: 'scuff', claim: 'Heavy scuffing to wall by the door' },
  { raw: j({ verdict: 'already recorded', source: '', quote: 'Scuffing to wall by socket' }), earlier: sample, mark: 'scuff', claim: 'Heavy scuffing beside power point' },
];
const checks = raws.map((c) => ({ ...c, mark: c.mark ?? null, claim: c.claim ?? null, result: checkEarlier(c.raw, c.earlier, c.mark, c.claim) }));

// worseThan(claim, earlier sentence): the size words, the light-switch exception and counts.
const pairs: [string, string][] = [
  ['Crack to ceiling at corner above window', 'Hairline crack to ceiling at corner above window'],
  ['Grease to inner door glass', 'Light grease to inner door glass'],
  ['mould to sealant by bath', 'Slight mould spotting to corner by bath'],
  ['light scratches by window', 'Light scratches by window'],
  ['scuffing to wall by socket', 'Rub marks to paintwork beside power point'],
  ['dirt marks to wall below switch', 'Dirt marks to wall below light switch'],
  ['marks to light fitting', 'Marks to light fitting'],
  ['marks around light bulb holder', 'Marks around light bulb holder'],
  ['cord frayed', 'Light pull cord slightly frayed'],
  ['stain to lampshade', 'Light shade stained'],
  ['dust to fixture', 'Light fixture dusty'],
  ['marks to wall', 'Light  switch, marks to wall'],
  ['marks to wall', 'Lightly marked wall'],
  ['marks to wall', 'Lighting marks to wall'],
  ['Heavy staining to carpet', 'Staining to carpet'],
  ['Heavily stained carpet', 'Heavy staining to carpet'],
  ['deep scratch to worktop', 'Minor scratch to worktop'],
  ['badly chipped bath', 'Chipped bath'],
  ['significant mould to ceiling', 'Mould to ceiling'],
  ['3x screw holes above skirting', '2x plug holes at high level'],
  ['3 x screw holes above skirting', '2 x plug holes at high level'],
  ['2x screw holes', '3x screw holes'],
  ['2x screw holes', '2x screw holes'],
  ['10x pin holes', '9x pin holes'],
  ['3x holes', 'holes at high level'],
  ['screw holes', '2x screw holes'],
  ['small dent behind door', 'Small dent behind door to high level'],
  ['Faint marks to wall', 'Faint marks to wall'],
  ['superficial scratches', 'Superficial scratches'],
  ['scratches', 'Minimal scratches'],
  ['scratches', 'Smaller scratches'],
  ['Burn mark to worktop right of hob', 'Burn mark to worktop right of hob'],
  ['', ''],
];
const worse = pairs.map(([claim, earlier]) => ({ claim, earlier, result: worseThan(claim, earlier) }));

// sentenceWith(text, quote): the earlier sentence that holds the quote, else the quote itself.
const sentencePairs: [string, string][] = [
  ['Good. | Hairline crack to ceiling at corner above window.', 'crack to ceiling at corner above window'],
  ['Light scuffs. Small dent behind door to high level.', 'dent behind door'],
  ['Light scuffs. Small dent behind door to high level.', 'Light scuffs'],
  ['Light scuffs. Small dent behind door to high level.', 'scuffs. Small dent'],
  ['Light scuffs. Small dent behind door to high level.', ''],
  ['Light scuffs. Small dent behind door to high level.', '...'],
  ['Scuffing to wall by socket. 2x plug holes at high level.', '2x plug holes'],
  ['A | B. C', 'b'],
];
// differentPlace(claim, earlier sentence): the places a clerk names, and when two of them differ.
const placePairs: [string, string][] = [
  ['3x screw holes above skirting.', '2x plug holes at high level'],
  ['scuffing to wall by socket', 'Rub marks to paintwork beside power point'],
  ['dirt marks to wall below switch', 'Grime to wall beneath switch'],
  ['Crack to ceiling at corner above window', 'Hairline crack to ceiling at corner above window'],
  ['scuffing', 'Rubbing to paintwork above bed head'],
  ['chip by the door', 'chip to plaster'],
  ['mark by window and radiator', 'mark beside the radiator'],
  ['scuff by the door', 'scuff by the window sill'],
  ['marks above headboard', 'marks above bedhead'],
  ['mould by bath', 'mould to bathroom ceiling'],
  ['marks at low level', 'marks at high level'],
  ['marks by sockets', 'marks by plug socket'],
  ['marks by outlets', 'marks by switches'],
  ['marks by the doorway', 'marks by the door'],
  ['SCUFF BY RADIATORS', 'scuff by windows'],
  ['marks to skirtings', 'marks to skirting board'],
  ['', ''],
];
const places = placePairs.map(([claim, earlier]) => ({ claim, earlier, result: differentPlace(claim, earlier) }));

const sentences = sentencePairs.map(([text, quote]) => ({ text, quote, result: sentenceWith(text, quote) }));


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

console.log(JSON.stringify({ prompts, checks, mentions, noMention, worse, sentences, places }, null, 1));
