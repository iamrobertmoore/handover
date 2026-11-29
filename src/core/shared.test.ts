import { describe, expect, it } from 'vitest';
import type { ClaimLine } from './review';
import { bothSigned, canSign, ledgerSummary, lineKey, newCode, sharedText, toShared, waitingFor } from './shared';

const line = (over: Partial<ClaimLine> = {}): ClaimLine => ({
  id: '7.1-0', roomRef: '7', room: 'Bedroom One (Front)', itemRef: '7.1', item: 'Ceiling', mark: 'crack', words: 'Crack to ceiling at corner above window.',
  note: 'n', photos: [{ id: 'p', ref: '7.1', page: 0, bytes: new Uint8Array([1]) }],
  earlier: [{ source: '2024 report, bedroom one, ceiling', text: 'Hairline crack to ceiling at corner above window.', photos: [] }],
  state: { kind: 'already', source: '2024 report, bedroom one, ceiling', quote: 'Hairline crack to ceiling at corner above window', by: 'on_device' }, ...over,
});

describe('toShared', () => {
  const doc = toShared([line(), line({ id: '2.1-1', state: { kind: 'checking' } })], { by: 'landlord', checkOutDate: '2026-09-18', checkedAgainst: ['the 2024 report'], stances: { '7.1-0': { landlord: 'agree' } }, checks: [], at: '2026-11-25T10:00:00Z' });
  it('shares only settled lines, with Firestore-safe keys and no photos', () => {
    expect(doc.lines).toHaveLength(1);
    expect(doc.lines[0].key).toBe('7_1-0');
    expect(JSON.stringify(doc)).not.toContain('photos');
    expect(JSON.stringify(doc)).not.toContain('bytes');
  });
  it('carries stances already taken, keyed the same way', () => {
    expect(doc.stances).toEqual({ '7_1-0': { landlord: 'agree' } });
  });
  it('records exactly how many characters it shares, and who agreed', () => {
    expect(doc.shared).toEqual({ chars: sharedText(doc).length, by: 'landlord', at: '2026-11-25T10:00:00Z' });
    expect(sharedText(doc)).toContain('found: "Hairline crack to ceiling at corner above window"');
  });
});

describe('signing', () => {
  const doc = toShared([line()], { by: 'tenant', checkOutDate: null, checkedAgainst: [], stances: {}, checks: [] });
  it('lets a party sign only once every line has their view', () => {
    expect(canSign(doc, 'tenant')).toBe(false);
    expect(canSign({ ...doc, stances: { [lineKey('7.1-0')]: { tenant: 'dispute' } } }, 'tenant')).toBe(true);
  });
  it('lists the lines still waiting for a view, in the order the rooms are shown', () => {
    const hall = line({ id: '2.1-0', room: 'Hall' });
    const bed2 = line({ id: '7.2-0', room: 'Bedroom One (Front)' });
    const three = toShared([line(), hall, bed2], { by: 'tenant', checkOutDate: null, checkedAgainst: [], stances: {}, checks: [] });
    expect(waitingFor(three, 'tenant').map((l) => l.key)).toEqual([lineKey('7.1-0'), lineKey('7.2-0'), lineKey('2.1-0')]);
    const one = { ...three, stances: { [lineKey('7.1-0')]: { tenant: 'agree' as const }, [lineKey('2.1-0')]: { landlord: 'agree' as const } } };
    expect(waitingFor(one, 'tenant').map((l) => l.key)).toEqual([lineKey('7.2-0'), lineKey('2.1-0')]);
    expect(waitingFor(one, 'landlord').map((l) => l.key)).toEqual([lineKey('7.1-0'), lineKey('7.2-0')]);
  });
  it('closes when both have signed', () => {
    expect(bothSigned({ ...doc, signatures: { tenant: { at: 'a', device: 'chrome' } } })).toBe(false);
    expect(bothSigned({ ...doc, signatures: { tenant: { at: 'a', device: 'chrome' }, landlord: { at: 'b', device: 'iphone' } } })).toBe(true);
  });
});

describe('newCode', () => {
  it('makes 12 characters with no look-alike letters', () => {
    const c = newCode();
    expect(c).toMatch(/^[a-hjkmnp-z2-9]{12}$/);
    expect(newCode(() => new Uint8Array(12).fill(0))).toBe('aaaaaaaaaaaa');
  });
});

describe('the ledger summary', () => {
  const doc = toShared([line()], { by: 'landlord', checkOutDate: null, checkedAgainst: [], stances: {}, checks: [] });
  const at = 'x';
  it("counts Gemini Nano, Apple's model and the cloud apart", () => {
    const r = {
      ...doc,
      run: 'recorded' as const,
      shared: { chars: 5699, by: 'landlord' as const, at },
      ledger: [
        { where: 'on_device' as const, step: 'read note' as const, ms: 1, sent: 0, outcome: '', at, device: 'chrome' as const },
        { where: 'on_device' as const, step: 'second opinion' as const, ms: 1, sent: 0, outcome: '', at, device: 'iphone' as const },
        { where: 'on_device' as const, step: 'second opinion' as const, ms: 1, sent: 0, outcome: '', at, device: 'iphone' as const },
      ],
    };
    expect(ledgerSummary(r)).toBe("1 Gemini Nano answers replayed in the first check (its recorded run), 2 from Apple's on-device model on the iPhone, 0 in the cloud; shared once: 5,699 characters by the landlord");
  });
});
