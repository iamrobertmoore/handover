// The fixed vocabulary the on-device model must answer in. A closed list is what makes check-in and
// check-out comparable by code: the diff compares words from this list, never free text.
export const ROOMS = [
    'entrance hall', 'hallway', 'living room', 'kitchen', 'bedroom', 'bathroom', 'toilet',
    'stairs and landing', 'balcony', 'garden', 'garage', 'other',
];
export const ITEMS = [
    'walls', 'ceiling', 'floor', 'carpet', 'door', 'door frame', 'window', 'window sill', 'skirting',
    'radiator', 'worktop', 'cupboards', 'sink', 'bath', 'shower', 'toilet', 'tiles', 'oven or hob',
    'fridge or freezer', 'washing machine', 'dishwasher', 'light fitting', 'socket or switch',
    'curtains or blinds', 'mattress', 'bed', 'sofa', 'table', 'chair', 'wardrobe', 'drawers', 'mirror',
    'other',
];
export const MARK_KINDS = {
    'crack': 'damage',
    'hole': 'damage',
    'chip': 'damage',
    'dent': 'damage',
    'broken glass': 'damage',
    'burn': 'damage',
    'tear': 'damage',
    'missing part': 'damage',
    'water damage': 'damage',
    'mould': 'damage',
    'damp': 'damage',
    'peeling paint': 'damage',
    'rust': 'damage',
    'stain': 'cleaning',
    'dirt': 'cleaning',
    'adhesive residue': 'cleaning',
    'scuff': 'wear',
    'scratch': 'wear',
    'wear': 'wear',
    'fixing hole': 'fixing',
    'fixing left on wall': 'fixing',
};
export const MARKS = Object.keys(MARK_KINDS);
export const CONDITIONS = ['good', 'fair', 'poor', 'damaged'];
export const isMark = (s) => typeof s === 'string' && s in MARK_KINDS;
export const isItem = (s) => typeof s === 'string' && ITEMS.includes(s);
export const isRoom = (s) => typeof s === 'string' && ROOMS.includes(s);
export const kindOf = (m) => MARK_KINDS[m];
/** Marks whose presence or absence is a real disagreement between two passes (not soft wear or dirt). */
export const isFirmMark = (m) => kindOf(m) === 'damage' || kindOf(m) === 'fixing';
