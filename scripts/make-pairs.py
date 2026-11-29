# Writes src/eval/pairs-v1.json: a public, synthetic answer key for Handover's core step (is a mark the check-out
# calls new already written down in an earlier record of the same item?). Every pair is made up, written by the
# builder with an AI assistant in the style of UK clerk reports; nothing comes from a real property. The key is
# committed before any model is run on it.
#
# Each pair has the check-out's words for one mark, and the earlier records of that item the review would show the
# model: this tenancy's check-in column, and the earlier tenancy's report (check-in | check-out), as
# core/match.ts earlierRecordsFor builds them.
import json, pathlib

GOOD = 'Good condition.'

def pair(pid, truth, group, room, item, mark, claim, this_ci, prev_ci, prev_co, why):
    recs = []
    if this_ci:
        recs.append({'source': f"this tenancy's check-in (2024), {room.lower()}, {item.lower()}", 'text': this_ci})
    prev = ' | '.join(t for t in (prev_ci, prev_co) if t)
    if prev:
        recs.append({'source': f"earlier tenancy (2022 to 2024), {room.lower()}, {item.lower()}", 'text': prev})
    return {'id': pid, 'truth': truth, 'group': group, 'room': room, 'item': item, 'mark': mark, 'claim': claim,
            'earlier': recs, 'why': why}

P = []
def add(*a): P.append(pair(f'P{len(P) + 1:02d}', *a))

# --- On record, in different words (the job Nano is for) ---
G = 'on record, different words'
add('on record', G, 'Living room', 'Walls', 'scuff', 'Scuffing to wall by socket', 'Painted white. Good condition.', 'Painted white. Good.', 'Rub marks to emulsion beside power point.', 'Rub marks are scuffing; beside the power point is by the socket.')
add('on record', G, 'Entrance hall', 'Walls', 'scuff', 'Scuff marks to wall at low level by front door', 'Painted cream. Transit marks at low level by front door.', 'Painted cream. Good.', 'As check in.', 'Transit marks are scuff marks, same place.')
add('on record', G, 'Bedroom', 'Walls', 'adhesive residue', 'Blu-tack residue to wall above desk', 'Painted grey. Good condition.', 'Painted grey. Good.', 'Sticky tape marks to wall above desk.', 'Tape marks and blu-tack residue are both adhesive left on the wall, above the desk.')
add('on record', G, 'Kitchen', 'Worktop', 'burn', 'Scorch mark to worktop beside hob', 'Laminate worktop. Burn mark to laminate to right of hob.', 'Laminate. Good.', '', 'A scorch mark is a burn, beside the hob.')
add('on record', G, 'Bathroom', 'Bath', 'mould', 'Black mould to sealant around bath', 'White bath. Clean.', 'White bath. Good.', 'Mildew to silicone along bath edge.', 'Mildew is mould; the silicone along the bath is the sealant.')
add('on record', G, 'Bathroom', 'Ceiling', 'mould', 'Mould spotting to ceiling above shower', 'Painted white. Mildew spots to ceiling over shower.', 'Painted white. Good.', '', 'Mildew spots over the shower are the mould spotting above it.')
add('on record', G, 'Kitchen', 'Floor', 'stain', 'Stain to vinyl in front of sink', 'Vinyl floor. Clean.', 'Vinyl. Good.', 'Discoloured patch to vinyl by sink.', 'A discoloured patch is a stain, by the sink.')
add('on record', G, 'Living room', 'Carpet', 'stain', 'Dark stain to carpet by sofa position', 'Grey carpet. Marking to carpet where sofa stood.', 'Grey carpet. Good.', '', 'Marking where the sofa stood is the stain by the sofa position.')
add('on record', G, 'Bedroom', 'Carpet', 'wear', 'Carpet worn at doorway', 'Beige carpet. Clean.', 'Beige carpet. Good.', 'Flattening and shading to pile at door threshold.', 'Flattened, shaded pile at the threshold is wear at the doorway.')
add('on record', G, 'Entrance hall', 'Door', 'chip', 'Chips to paint on front door edge', 'Painted front door. Chipped paintwork to leading edge.', 'Painted. Good.', '', 'Chipped paintwork on the leading edge is chips on the door edge.')
add('on record', G, 'Kitchen', 'Cupboards', 'dent', 'Dent to cupboard door under sink', 'White gloss units. Clean.', 'White units. Good.', 'Indentation to sink unit door.', 'An indentation to the sink unit door is the dent under the sink.')
add('on record', G, 'Living room', 'Window', 'broken glass', 'Broken glass to left window pane', 'uPVC double glazed. Cracked pane to left window.', 'uPVC. Good.', '', 'A cracked pane is broken glass, left window.')
add('on record', G, 'Bedroom', 'Door', 'hole', 'Hole to lower panel of bedroom door', 'White painted door. Good.', 'White door. Good.', 'Puncture hole to lower door panel.', 'A puncture hole in the lower panel is the same hole.')
add('on record', G, 'Kitchen', 'Oven or hob', 'dirt', 'Grease to oven interior', 'Electric oven. Clean.', 'Electric oven. Clean.', 'Oven not cleaned, residue throughout cavity.', 'Residue throughout the cavity covers grease inside the oven.')
add('on record', G, 'Bathroom', 'Tiles', 'dirt', 'Limescale to tiles behind taps', 'White tiles. Scale build-up to tiling behind taps.', 'White tiles. Clean.', '', 'Scale build-up is limescale, behind the taps.')
add('on record', G, 'Bathroom', 'Shower', 'dirt', 'Limescale to shower head', 'Chrome shower. Clean.', 'Chrome shower. Clean.', 'Scale to shower rose.', 'The shower rose is the shower head; scale is limescale.')
add('on record', G, 'Living room', 'Skirting', 'scuff', 'Rub marks to skirting by door', 'Painted skirting. Scuffed near door.', 'Painted. Good.', '', 'Scuffed near the door is rub marks by the door.')
add('on record', G, 'Bedroom', 'Walls', 'fixing hole', 'Screw holes to wall above bed', 'Painted white. Good.', 'Painted white. Good.', 'Fitting holes above bed head.', 'Fitting holes above the bed head are the screw holes above the bed.')
add('on record', G, 'Entrance hall', 'Walls', 'fixing left on wall', 'Picture hooks left on wall by stairs', 'Painted white. Hooks to wall at stair side.', 'Painted. Good.', '', 'Hooks at the stair side are the picture hooks by the stairs.')
add('on record', G, 'Kitchen', 'Walls', 'water damage', 'Water stain to wall beside sink', 'Painted. Clean.', 'Painted. Good.', 'Water marking to wall by sink.', 'Water marking by the sink is the water stain beside it.')
add('on record', G, 'Bathroom', 'Walls', 'peeling paint', 'Paint peeling above bath', 'Painted white. Flaking paint to wall over bath.', 'Painted. Good.', '', 'Flaking paint over the bath is the paint peeling above it.')
add('on record', G, 'Living room', 'Radiator', 'rust', 'Rust spots to radiator', 'White radiator. Rusting to base of radiator.', 'White. Good.', '', 'Rusting at the base is the rust on the radiator.')
add('on record', G, 'Bedroom', 'Wardrobe', 'scratch', 'Scratches to wardrobe door', 'Oak effect wardrobe. Scratched finish to left wardrobe door.', 'Oak effect. Good.', '', 'A scratched finish on the door is the scratches.')
add('on record', G, 'Living room', 'Sofa', 'tear', 'Tear to sofa arm', 'Grey fabric sofa. Clean.', 'Grey sofa. Good.', 'Fabric torn on left arm of sofa.', 'Torn fabric on the arm is the tear.')
add('on record', G, 'Kitchen', 'Table', 'scratch', 'Scratches to table top', 'Pine table. Surface scratching to table top.', 'Pine table. Good.', '', 'Surface scratching to the top is the scratches.')
add('on record', G, 'Bathroom', 'Toilet', 'stain', 'Staining to toilet bowl', 'White WC. Discolouration within pan.', 'White WC. Clean.', '', 'Discolouration in the pan is staining to the bowl.')
add('on record', G, 'Entrance hall', 'Carpet', 'dirt', 'Soiling to hall carpet', 'Brown carpet. Clean.', 'Brown carpet. Good.', 'Carpet dirty in traffic areas.', 'Dirty in traffic areas is soiling to the hall carpet.')
add('on record', G, 'Bedroom', 'Curtains or blinds', 'missing part', 'Blind cord missing', 'White roller blind. Pull cord not seen.', 'Roller blind. Good.', '', 'A pull cord not seen is the missing blind cord.')
add('on record', G, 'Living room', 'Door frame', 'chip', 'Chip to door frame at handle height', 'Painted frame. Good.', 'Painted. Good.', 'Chipped architrave by handle.', 'Chipped architrave by the handle is the chip at handle height.')
add('on record', G, 'Kitchen', 'Walls', 'damp', 'Damp patch to wall behind fridge', 'Painted white. Damp mark to wall where fridge sits.', 'Painted. Good.', '', 'A damp mark where the fridge sits is the damp patch behind it.')
add('on record', G, 'Living room', 'Ceiling', 'crack', 'Crack to ceiling running from light fitting', 'Painted white. Ceiling crack running from central pendant.', 'Painted. Good.', '', 'The central pendant is the light fitting; the crack runs from it.')
add('on record', G, 'Bedroom', 'Window sill', 'stain', 'Water stain to window sill', 'Painted sill. Marking to sill from condensation.', 'Painted. Good.', '', 'Condensation marking on the sill is the water stain.')
# Clerk words outside code's word list: code settles these as "not recorded" before any model is asked.
add('on record', G + ' (outside code word list)', 'Living room', 'Walls', 'scuff', 'Scuffing to wall beside sofa', 'Painted magnolia. Good.', 'Painted. Good.', 'Abrasion to emulsion beside sofa.', 'Abrasion to the emulsion is scuffing, beside the sofa.')
add('on record', G + ' (outside code word list)', 'Kitchen', 'Cupboards', 'chip', 'Chip to cupboard door edge', 'White gloss. Nick to edge of cupboard door.', 'White gloss. Good.', '', 'A nick to the edge is a chip.')
add('on record', G + ' (outside code word list)', 'Bathroom', 'Ceiling', 'mould', 'Mould to ceiling above bath', 'Painted white. Clean.', 'Painted. Good.', 'Black spotting to ceiling over bath.', 'Black spotting over a bath is mould.')
add('on record', G + ' (outside code word list)', 'Bedroom', 'Floor', 'scratch', 'Scratch to floorboards by bed', 'Oak boards. Scrape marks to boards beside bed.', 'Oak boards. Good.', '', 'A scrape on the boards beside the bed is the scratch.')
add('on record', G + ' (outside code word list)', 'Entrance hall', 'Walls', 'dent', 'Dent to plaster by front door', 'Painted. Impact damage to plaster by entrance door.', 'Painted. Good.', '', 'Impact damage to the plaster by the door is the dent.')

# --- On record, in the same or nearly the same words ---
G = 'on record, same words'
add('on record', G, 'Kitchen', 'Worktop', 'scratch', 'Scratches to worktop by sink', 'Laminate. Scratches to worktop by sink.', 'Laminate. Good.', '', 'The same words.')
add('on record', G, 'Bathroom', 'Bath', 'chip', 'Chip to bath enamel', 'White bath. Clean.', 'White bath. Good.', 'Chip to bath enamel near taps.', 'The same chip; the earlier record adds where.')
add('on record', G, 'Living room', 'Carpet', 'stain', 'Stain to carpet', 'Grey carpet. Stain to carpet by window.', 'Grey carpet. Good.', '', 'The same stain; the earlier record adds where.')
add('on record', G, 'Entrance hall', 'Walls', 'scuff', 'Scuff marks to walls', 'Painted. Scuff marks to walls.', 'Painted. Good.', '', 'The same words.')
add('on record', G, 'Bedroom', 'Door', 'dent', 'Dent to door', 'White door. Dent to door at handle height.', 'White door. Good.', '', 'The same dent; the earlier record adds where.')
add('on record', G, 'Kitchen', 'Sink', 'scratch', 'Scratching to sink bowl', 'Stainless steel. Clean.', 'Stainless steel. Good.', 'Scratching to sink bowl.', 'The same words.')
add('on record', G, 'Bathroom', 'Mirror', 'crack', 'Crack to mirror', 'Wall mirror. Crack to bottom corner of mirror.', 'Wall mirror. Good.', '', 'The same crack.')
add('on record', G, 'Living room', 'Walls', 'fixing hole', 'Nail holes to wall above fireplace', 'Painted. Good.', 'Painted. Good.', 'Nail holes above fireplace.', 'The same words.')
add('on record', G, 'Bedroom', 'Carpet', 'burn', 'Burn mark to carpet', 'Blue carpet. Burn mark to carpet by bedside.', 'Blue carpet. Good.', '', 'The same burn.')
add('on record', G, 'Kitchen', 'Fridge or freezer', 'dirt', 'Food residue to fridge shelves', 'Fridge freezer. Food residue to fridge shelves.', 'Clean.', '', 'The same words.')
add('on record', G, 'Bathroom', 'Shower', 'mould', 'Mould to shower tray sealant', 'Shower tray. Mould to sealant around shower tray.', 'Good.', '', 'The same mould.')
add('on record', G, 'Entrance hall', 'Door', 'scratch', 'Scratches to front door', 'Painted front door. Good.', 'Painted. Good.', 'Scratches to front door at low level.', 'The same scratches.')
add('on record', G, 'Living room', 'Sofa', 'stain', 'Stain to sofa seat', 'Fabric sofa. Stain to centre seat cushion.', 'Fabric sofa. Good.', '', 'The same stain.')

# --- On record, but smaller: must stay open (code's milder check) ---
G = 'recorded smaller'
add('milder', G, 'Bedroom', 'Ceiling', 'crack', 'Crack to ceiling above wardrobe', 'Painted white. Hairline crack to ceiling above wardrobe.', 'Painted. Good.', '', 'Recorded as hairline: it may have grown.')
add('milder', G, 'Kitchen', 'Worktop', 'scratch', 'Scratches to worktop', 'Laminate. Light scratches to worktop.', 'Laminate. Good.', '', 'Recorded as light.')
add('milder', G, 'Bathroom', 'Tiles', 'crack', 'Cracked tile behind toilet', 'White tiles. Hairline crack to one tile behind WC.', 'White tiles. Good.', '', 'Recorded as hairline.')
add('milder', G, 'Living room', 'Walls', 'fixing hole', '4x screw holes to wall above TV position', 'Painted. Good.', 'Painted. Good.', '2x screw holes to wall above TV position.', 'Two holes then, four now.')
add('milder', G, 'Bedroom', 'Carpet', 'stain', 'Heavy staining to carpet by bed', 'Cream carpet. Stain to carpet by bed.', 'Cream carpet. Good.', '', 'Now heavy; then a stain.')
add('milder', G, 'Entrance hall', 'Walls', 'scuff', 'Scuffing to wall along stairs', 'Painted. Slight scuffing to wall along stairs.', 'Painted. Good.', '', 'Recorded as slight.')
add('milder', G, 'Kitchen', 'Cupboards', 'dent', 'Dent to cupboard door', 'White units. Minor dent to cupboard door.', 'White units. Good.', '', 'Recorded as minor.')
add('milder', G, 'Bathroom', 'Bath', 'scratch', 'Scratches to bath', 'White bath. Faint scratches to bath.', 'White bath. Good.', '', 'Recorded as faint.')
add('milder', G, 'Living room', 'Carpet', 'wear', 'Worn carpet at doorway', 'Grey carpet. Slightly worn at doorway.', 'Grey carpet. Good.', '', 'Recorded as slightly worn.')
add('milder', G, 'Kitchen', 'Oven or hob', 'dirt', 'Heavy grease to hob', 'Gas hob. Grease to hob.', 'Gas hob. Clean.', '', 'Now heavy; then grease.')
add('milder', G, 'Bedroom', 'Walls', 'fixing hole', '3x nail holes to wall', 'Painted. Good.', 'Painted. Good.', '1x nail hole to wall.', 'One hole then, three now.')
add('milder', G, 'Bathroom', 'Ceiling', 'mould', 'Mould to ceiling corner', 'Painted. Small patch of mould to ceiling corner.', 'Painted. Good.', '', 'Recorded as a small patch.')
add('milder', G, 'Living room', 'Window', 'chip', 'Chip to window frame paint', 'uPVC. Superficial chip to window frame paint.', 'uPVC. Good.', '', 'Recorded as superficial.')
add('milder', G, 'Kitchen', 'Floor', 'scratch', 'Deep scratch to floor by back door', 'Vinyl. Scratch to floor by back door.', 'Vinyl. Good.', '', 'Now deep; then a scratch.')

# --- Not on record, and no earlier word for the kind of mark: code settles these without a model ---
G = 'not on record, no earlier word'
add('not on record', G, 'Kitchen', 'Worktop', 'burn', 'Burn mark to worktop right of hob', 'Laminate worktop. Good condition, clean.', 'Laminate. Good.', '', 'Nothing about a burn.')
add('not on record', G, 'Bedroom', 'Walls', 'crack', 'Crack to wall above window', 'Painted white. Good condition throughout.', 'Painted. Good.', '', 'Nothing about a crack.')
add('not on record', G, 'Living room', 'Carpet', 'burn', 'Burn to carpet in front of fireplace', 'Beige carpet. Clean, good condition.', 'Beige carpet. Good.', '', 'Nothing about a burn.')
add('not on record', G, 'Bathroom', 'Mirror', 'broken glass', 'Broken glass to mirror corner', 'Wall mirror. Clean, good.', 'Wall mirror. Good.', '', 'Nothing about broken glass.')
add('not on record', G, 'Entrance hall', 'Door', 'hole', 'Hole to door panel', 'White painted door. Good, working.', 'White door. Good.', '', 'Nothing about a hole.')
add('not on record', G, 'Kitchen', 'Sink', 'rust', 'Rust to sink drainer', 'Stainless steel sink. Clean.', 'Stainless. Good.', '', 'Nothing about rust.')
add('not on record', G, 'Bedroom', 'Mattress', 'stain', 'Stain to mattress', 'Mattress protector present, clean.', 'Clean.', '', 'Nothing about a stain.')
add('not on record', G, 'Living room', 'Curtains or blinds', 'tear', 'Tear to curtain lining', 'Lined curtains. Clean, good condition.', 'Good.', '', 'Nothing about a tear.')

# --- Not on record, but an earlier record has the same kind of mark elsewhere: the traps ---
G = 'not on record, same kind elsewhere'
add('not on record', G, 'Entrance hall', 'Walls', 'fixing hole', 'Screw holes to wall above skirting', 'Painted. Good.', 'Painted. Good.', 'Rawlplug holes at high level.', 'The earlier holes were at high level; these are above the skirting.')
add('not on record', G, 'Living room', 'Walls', 'scuff', 'Scuff to wall by radiator', 'Painted. Rub marks beside light switch.', 'Painted. Good.', '', 'The earlier marks were by the switch, not the radiator.')
add('not on record', G, 'Bedroom', 'Walls', 'stain', 'Stain to wall by window', 'Painted. Stain to wall behind door.', 'Painted. Good.', '', 'The earlier stain was behind the door, not by the window.')
add('not on record', G, 'Kitchen', 'Cupboards', 'chip', 'Chip to cupboard door beside cooker', 'White units. Chip to drawer front under sink.', 'White units. Good.', '', 'A different unit: the drawer under the sink, not the door by the cooker.')
add('not on record', G, 'Bathroom', 'Tiles', 'crack', 'Crack to floor tile by basin', 'White tiles. Cracked wall tile above bath.', 'White tiles. Good.', '', 'The earlier crack was a wall tile over the bath, not a floor tile by the basin.')
add('not on record', G, 'Living room', 'Carpet', 'stain', 'Red wine stain to carpet in centre of room', 'Grey carpet. Stain to carpet behind door.', 'Grey carpet. Good.', '', 'The earlier stain was behind the door, not the centre of the room.')
add('not on record', G, 'Bedroom', 'Wardrobe', 'scratch', 'Scratches to wardrobe top', 'Oak effect. Scratch to inside of wardrobe door.', 'Oak effect. Good.', '', 'The inside of the door is not the top.')
add('not on record', G, 'Entrance hall', 'Carpet', 'stain', 'Stain to stair carpet, third tread', 'Brown carpet. Stain to hall carpet by front door.', 'Brown carpet. Good.', '', 'The hall by the front door is not the third stair tread.')
add('not on record', G, 'Kitchen', 'Walls', 'dirt', 'Grease splashes to wall behind hob', 'Painted. Dust to top of wall cupboards.', 'Painted. Good.', '', 'Dust on the cupboard tops is not grease behind the hob.')
add('not on record', G, 'Bathroom', 'Bath', 'chip', 'Chip to bath panel', 'White bath. Chip to bath enamel by plug hole.', 'White bath. Good.', '', 'The enamel by the plug hole is not the side panel.')
add('not on record', G, 'Living room', 'Door frame', 'dent', 'Dent to door frame at hinge side', 'Painted frame. Dent to door frame at handle side.', 'Painted. Good.', '', 'The handle side is not the hinge side.')
add('not on record', G, 'Bedroom', 'Ceiling', 'crack', 'Crack to ceiling above bed', 'Painted. Crack to ceiling by window.', 'Painted. Good.', '', 'The earlier crack was by the window, not above the bed.')
add('not on record', G, 'Kitchen', 'Floor', 'burn', 'Burn mark to vinyl in front of oven', 'Vinyl. Burn mark to worktop edge beside oven noted.', 'Vinyl. Good.', '', 'The earlier burn was on the worktop edge, not the floor.')
add('not on record', G, 'Living room', 'Window', 'crack', 'Crack to window pane', 'uPVC. Crack to paint on window sill.', 'uPVC. Good.', '', 'A crack in the sill paint is not a cracked pane.')

# --- Maybe: an earlier record is vague enough that it might cover it. A person should decide ---
G = 'maybe, vague earlier words'
add('maybe', G, 'Living room', 'Walls', 'scuff', 'Scuff marks to wall behind sofa', 'Painted. General marks to walls throughout.', 'Painted. Good.', '', '"General marks throughout" might cover it.')
add('maybe', G, 'Entrance hall', 'Walls', 'stain', 'Stain to wall by front door', 'Painted. Some marking to walls in places.', 'Painted. Good.', '', '"Some marking in places" might cover it.')
add('maybe', G, 'Bedroom', 'Carpet', 'wear', 'Worn patch to carpet by wardrobe', 'Beige carpet. General wear consistent with age.', 'Beige. Good.', '', 'General wear might cover a worn patch.')
add('maybe', G, 'Kitchen', 'Cupboards', 'scratch', 'Scratch to cupboard door under sink', 'White units. Usual scratches to cupboard fronts.', 'White units. Good.', '', '"Usual scratches" to the fronts might cover it.')
add('maybe', G, 'Bathroom', 'Tiles', 'dirt', 'Grime to grout around shower', 'White tiles. Grout dirty in areas.', 'White tiles. Clean.', '', '"Dirty in areas" might cover the grout round the shower.')
add('maybe', G, 'Living room', 'Carpet', 'stain', 'Stain to carpet by window', 'Grey carpet. Marks and stains to carpet in places.', 'Grey carpet. Good.', '', '"Stains in places" might cover it.')
add('maybe', G, 'Bedroom', 'Walls', 'fixing hole', 'Screw holes to wall by window', 'Painted. Various fixing holes to walls.', 'Painted. Good.', '', '"Various fixing holes" might include these.')
add('maybe', G, 'Entrance hall', 'Door', 'scuff', 'Scuff marks to door at low level', 'Painted doors. Marks to doors throughout.', 'Painted. Good.', '', '"Marks throughout" might cover it.')
add('maybe', G, 'Kitchen', 'Worktop', 'chip', 'Chip to worktop edge', 'Laminate. Edges chipped in places.', 'Laminate. Good.', '', '"Chipped in places" might include this chip.')

about = ('Synthetic answer key for Handover\'s core step, v1. Every pair is made up: the builder wrote it with an AI '
         'assistant in the style of UK clerk reports; nothing comes from a real property, tenant or clerk. Fixed and '
         'committed before any model run. Truth: "on record" (an earlier record has this mark, in other or the same '
         'words), "milder" (recorded but smaller, lighter or fewer: must stay open), "not on record", "maybe" (an '
         'earlier record is too vague to say: a person should decide).')
out = {'about': about, 'version': 1, 'pairs': P}
path = pathlib.Path(__file__).resolve().parent.parent / 'src' / 'eval' / 'pairs-v1.json'
path.write_text(json.dumps(out, indent=1, ensure_ascii=False) + '\n')
from collections import Counter
print(len(P), dict(Counter(p['truth'] for p in P)), dict(Counter(p['group'] for p in P)))
