import { describe, expect, it } from 'vitest';
import { depositSplit, type SharedReview } from './shared';

const line = (key: string, kind: 'already' | 'new', amount: number) =>
  ({ key, room: 'r', item: 'i', mark: 'scuff', words: 'w', earlier: [], amount, state: kind === 'already' ? { kind, source: 's', quote: 'q', by: 'on_device' } : { kind, reason: 'r', by: 'code' } }) as SharedReview['lines'][number];

describe('where the deposit goes', () => {
  it('pays the landlord what both agreed, holds what is disputed, and returns the rest to the tenant', () => {
    const doc = {
      deposit: 1200,
      lines: [line('a', 'new', 100), line('b', 'already', 45), line('c', 'new', 90), line('d', 'new', 30)],
      stances: { a: { tenant: 'agree', landlord: 'agree' }, b: { tenant: 'agree', landlord: 'agree' }, c: { tenant: 'dispute', landlord: 'agree' }, d: { landlord: 'agree' } },
    } as Pick<SharedReview, 'lines' | 'stances' | 'deposit'>;
    expect(depositSplit(doc)).toEqual({ deposit: 1200, toLandlord: 100, held: 120, disputed: 90, open: 30, toTenant: 980 });
  });
  it('is absent when no deposit was given', () => {
    expect(depositSplit({ lines: [], stances: {} })).toBeNull();
  });
});
