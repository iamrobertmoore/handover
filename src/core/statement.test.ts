import { describe, expect, it } from 'vitest';
import { signStatement, statementText, verifySignature } from './statement';
import type { SharedReview } from './shared';

const review: Pick<SharedReview, 'lines' | 'stances'> = {
  lines: [
    { key: '2_1-0', room: 'Front Door and Entrance Hall', item: 'Walls', mark: 'scuff', words: 'scuffing to wall by socket', earlier: [], state: { kind: 'already', source: 'earlier tenancy (2022 to 2024), entrance hall, walls', quote: 'Rub marks to paintwork beside power point.', by: 'on_device' }, amount: 45 },
    { key: '7_1-0', room: 'Bedroom One (Front)', item: 'Ceiling', mark: 'crack', words: 'Crack to ceiling\tat corner above window', earlier: [], state: { kind: 'worse', source: 's', quote: 'Hairline crack to ceiling at corner above window', by: 'on_device', why: 'w' }, amount: 90 },
    { key: '3_1-0', room: 'Stairs and Landing', item: 'Walls', mark: 'chip', words: 'Chip to plaster', earlier: [], state: { kind: 'new', reason: 'r', by: 'code' } },
  ],
  stances: { '2_1-0': { tenant: 'agree', landlord: 'agree' }, '7_1-0': { tenant: 'dispute' } },
};

export const EXPECTED_TENANT = [
  'handover-statement-v1',
  'review y3majqk4t6hv',
  'party tenant',
  'signed 2026-11-26T10:00:00.000Z',
  '2_1-0\tFront Door and Entrance Hall\tWalls\tscuffing to wall by socket\talready\tRub marks to paintwork beside power point.\t45\tagree',
  '7_1-0\tBedroom One (Front)\tCeiling\tCrack to ceiling at corner above window\tworse\tHairline crack to ceiling at corner above window\t90\tdispute',
  '3_1-0\tStairs and Landing\tWalls\tChip to plaster\tnew\t\t\t',
].join('\n') + '\n';

describe('the signed statement', () => {
  it('is the same text every time, with tabs inside fields turned into spaces', () => {
    expect(statementText(review, 'y3majqk4t6hv', 'tenant', '2026-11-26T10:00:00.000Z')).toBe(EXPECTED_TENANT);
  });
  it('verifies when signed, and fails when a view or a line changes afterwards', async () => {
    const keys = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
    const at = '2026-11-26T10:00:00.000Z';
    const s = await signStatement(keys, statementText(review, 'y3majqk4t6hv', 'tenant', at));
    const signed = { at, device: 'chrome' as const, ...s };
    expect(await verifySignature(review, 'y3majqk4t6hv', 'tenant', signed)).toMatchObject({ ok: true, digest: s.digest });
    const changedView = { ...review, stances: { ...review.stances, '7_1-0': { tenant: 'agree' as const } } };
    expect(await verifySignature(changedView, 'y3majqk4t6hv', 'tenant', signed)).toMatchObject({ ok: false, why: 'changed' });
    const changedAmount = { ...review, lines: review.lines.map((l, i) => (i === 0 ? { ...l, amount: 50 } : l)) };
    expect(await verifySignature(changedAmount, 'y3majqk4t6hv', 'tenant', signed)).toMatchObject({ ok: false });
    expect(await verifySignature(review, 'y3majqk4t6hv', 'landlord', signed)).toMatchObject({ ok: false });
  });
  it('says plainly when there is nothing to check', async () => {
    expect(await verifySignature(review, 'c', 'tenant', undefined)).toEqual({ ok: false, reason: 'not signed yet', why: 'unsigned' });
    expect(await verifySignature(review, 'c', 'tenant', { at: 'x', device: 'iphone' })).toMatchObject({ ok: false });
  });
});

import vectors from '../../fixtures/statement-vectors.json';
import { derSignature, publicKeyPem } from './statement';

describe('the shared test vector (the iPhone app checks the same file)', () => {
  for (const c of [...vectors.cases, ...vectors.iphoneCases.map((c) => ({ ...c, party: `${c.party} (signed on the iPhone)` as string, real: c.party }))]) {
    it(`builds the ${c.party} text byte for byte and verifies its signature`, async () => {
      const review = vectors.review as unknown as SharedReview;
      const party = ('real' in c ? c.real : c.party) as 'tenant';
      expect(statementText(review, vectors.code, party, c.signedAt)).toBe(c.text);
      const v = await verifySignature(review, vectors.code, party, { at: c.signedAt, device: 'chrome', publicKey: c.publicKey, sig: c.sig });
      expect(v).toMatchObject({ ok: true, digest: c.digest });
    });
  }
  for (const c of vectors.withCases.cases) {
    it(`builds the ${c.party} text with their case row and verifies it`, async () => {
      const review = vectors.withCases.review as unknown as SharedReview;
      expect(statementText(review, vectors.code, c.party as 'tenant', c.signedAt)).toBe(c.text);
      expect(c.text).toMatch(/\ncase\t/);
      expect(await verifySignature(review, vectors.code, c.party as 'tenant', { at: c.signedAt, device: 'chrome', publicKey: c.publicKey, sig: c.sig })).toMatchObject({ ok: true, digest: c.digest });
    });
  }
  it('turns a signature into DER and a key into PEM for openssl', async () => {
    const der = derSignature(vectors.cases[0].sig);
    expect(der[0]).toBe(0x30);
    expect(der[1]).toBe(der.length - 2);
    expect(await publicKeyPem(vectors.cases[0].publicKey)).toMatch(/^-----BEGIN PUBLIC KEY-----\nMFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE/);
  });
});

describe('a deposit', () => {
  it('is signed as a fifth header line when given, and changing it breaks the signature', async () => {
    const withDeposit = { ...review, deposit: 1200 };
    const text = statementText(withDeposit, 'c0de', 'tenant', 't');
    expect(text.split('\n')[4]).toBe('deposit 1200');
    expect(statementText(review, 'c0de', 'tenant', 't').split('\n')[4]).toMatch(/^2_1-0\t/);
    const keys = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
    const signed = { at: 't', device: 'chrome' as const, ...(await signStatement(keys, text)) };
    expect(await verifySignature(withDeposit, 'c0de', 'tenant', signed)).toMatchObject({ ok: true });
    expect(await verifySignature({ ...review, deposit: 1500 }, 'c0de', 'tenant', signed)).toMatchObject({ ok: false, why: 'changed' });
  });
});

describe("a party's statement for the deposit scheme", () => {
  const withCase = {
    ...review,
    cases: {
      tenant: { '7_1-0': { text: 'The earlier report recorded "Hairline crack to ceiling at corner above window".\tI dispute the £90.', src: 'on_device' as const, device: 'chrome' as const, edited: false, at: 't' } },
      landlord: { '7_1-0': { text: 'I keep the £90.', src: 'code' as const, device: 'chrome' as const, edited: false, at: 't' } },
    },
  };

  it("is signed after the lines as a case row, only in that party's own statement", () => {
    const text = statementText(withCase, 'c0de', 'tenant', 't');
    expect(text.endsWith('case\t7_1-0\tThe earlier report recorded "Hairline crack to ceiling at corner above window". I dispute the £90.\n')).toBe(true);
    expect(text).not.toContain('I keep the £90');
    expect(statementText(review, 'c0de', 'tenant', 't')).toBe(statementText({ ...review, cases: {} }, 'c0de', 'tenant', 't'));
  });

  it('breaks the signature when the statement is changed after signing', async () => {
    const keys = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
    const signed = { at: 't', device: 'chrome' as const, ...(await signStatement(keys, statementText(withCase, 'c0de', 'tenant', 't'))) };
    expect(await verifySignature(withCase, 'c0de', 'tenant', signed)).toMatchObject({ ok: true });
    const changed = { ...withCase, cases: { ...withCase.cases, tenant: { '7_1-0': { ...withCase.cases.tenant['7_1-0'], text: 'I dispute the £90.' } } } };
    expect(await verifySignature(changed, 'c0de', 'tenant', signed)).toMatchObject({ ok: false, why: 'changed' });
    // The other party's statement is not in this party's signature.
    expect(await verifySignature({ ...withCase, cases: { tenant: withCase.cases.tenant } }, 'c0de', 'tenant', signed)).toMatchObject({ ok: true });
  });
});
