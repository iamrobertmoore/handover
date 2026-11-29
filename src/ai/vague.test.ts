import { describe, expect, it } from 'vitest';
import { checkEarlier, vagueRecord } from './text';

const ans = (quote: string) => JSON.stringify({ verdict: 'already recorded', source: 'earlier', quote });

describe('a vague earlier record goes to a person, not struck', () => {
  it('spots vague wording in the earlier record only', () => {
    expect(vagueRecord('Scratch to left cupboard door', 'Usual scratches to cupboard fronts')).toMatch(/usual/);
    expect(vagueRecord('3x screw holes to wall by door', 'Various fixing holes to walls')).toMatch(/various/);
    expect(vagueRecord('Chip to worktop edge by sink', 'Edges chipped in places')).toMatch(/in places/);
    expect(vagueRecord('scuffing to wall by socket', 'Rub marks to paintwork beside power point')).toBeNull();
    expect(vagueRecord('Marks throughout', 'Some marking throughout')).toBeNull();
  });
  it('keeps the line open instead of striking it', () => {
    const earlier = [{ source: 'earlier', text: 'Doors and drawers. Usual scratches to cupboard fronts.' }];
    expect(checkEarlier(ans('Usual scratches to cupboard fronts'), earlier, 'scratch', 'Scratch to left cupboard door').verdict).toBe('unclear');
    const hall = [{ source: 'earlier', text: 'Painted white. Good condition. | Rub marks to paintwork beside power point.' }];
    expect(checkEarlier(ans('Rub marks to paintwork beside power point'), hall, 'scuff', 'scuffing to wall by socket').verdict).toBe('already recorded');
  });
});
