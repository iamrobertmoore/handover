import { describe, expect, it } from 'vitest';
import { checkEarlier, differentPlace } from './text';

describe('the different-place check', () => {
  it('sends a mark to a person when the earlier record names another place', () => {
    expect(differentPlace('3x screw holes above skirting.', '2x plug holes at high level')).toBe('the earlier record is at high level, the check-out above the skirting');
    const v = checkEarlier(JSON.stringify({ verdict: 'already recorded', source: 's', quote: '2x plug holes at high level' }), [{ source: 's', text: 'Rub marks to paintwork. 2x plug holes at high level.' }], 'fixing hole', '3x screw holes above skirting.');
    expect(v).toEqual({ verdict: 'unclear', reason: 'a different place: the earlier record is at high level, the check-out above the skirting' });
  });
  it('lets the same place through under other words, or when either side names no place', () => {
    expect(differentPlace('scuffing to wall by socket', 'Rub marks to paintwork beside power point')).toBeNull();
    expect(differentPlace('dirt marks to wall below switch', 'Grime to wall beneath switch')).toBeNull();
    expect(differentPlace('Crack to ceiling at corner above window', 'Hairline crack to ceiling at corner above window')).toBeNull();
    expect(differentPlace('scuffing', 'Rubbing to paintwork above bed head')).toBeNull();
    expect(differentPlace('chip by the door', 'chip to plaster')).toBeNull();
  });
  it('accepts a match when any named place is shared', () => {
    expect(differentPlace('mark by window and radiator', 'mark beside the radiator')).toBeNull();
  });
});

describe('mark words', () => {
  it('counts soiling as dirt, not wear', async () => {
    const { quoteMentions } = await import('./text');
    expect(quoteMentions('wear', 'Some finger soiling seen to the left hand side edge.')).toBe(false);
    expect(quoteMentions('dirt', 'Some finger soiling seen to the left hand side edge.')).toBe(true);
  });
});
