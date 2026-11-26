import { describe, expect, it } from 'vitest';
import { checkPhotos, checkPhotosScreened, comparePhotos, parseLook, photoNote, type ImageModel } from './photo-check';

const look = (shows: 'yes' | 'no' | 'unclear', size: 'small' | 'medium' | 'large' | 'unclear' = 'unclear') => ({ shows, size, where: '' });

describe('the photo check', () => {
  it('reads only a clear yes as a yes', () => {
    expect(parseLook('{"shows":"yes","size":"small","where":"lower left"}')).toEqual({ shows: 'yes', size: 'small', where: 'lower left' });
    expect(parseLook('{"shows":"maybe"}').shows).toBe('unclear');
    expect(parseLook('not json').shows).toBe('unclear');
    expect(parseLook('{"shows":"no","size":"large","where":"x"}')).toEqual({ shows: 'no', size: 'unclear', where: '' });
  });
  it('lets code decide what the two answers mean together', () => {
    expect(comparePhotos(look('yes', 'small'), look('yes', 'small'))).toBe('earlier photo shows it');
    expect(comparePhotos(look('yes', 'large'), look('yes', 'small'))).toBe('looks bigger now');
    expect(comparePhotos(look('yes', 'medium'), look('no'))).toBe('not in the earlier photo');
    expect(comparePhotos(look('no'), look('yes'))).toBe('not visible in the check-out photo');
    expect(comparePhotos(look('unclear'), look('yes'))).toBe('photos unclear');
    expect(comparePhotos(look('yes', 'large'), look('yes', 'unclear'))).toBe('earlier photo shows it');
  });
  it('only flags, never decides: a disagreement with the text check asks for a person', () => {
    expect(photoNote({ verdict: 'earlier photo shows it' }, 'already').tone).toBe('agrees');
    expect(photoNote({ verdict: 'earlier photo shows it' }, 'new').tone).toBe('look');
    expect(photoNote({ verdict: 'not in the earlier photo' }, 'already').tone).toBe('neutral');
    expect(photoNote({ verdict: 'not in the earlier photo' }, 'new').tone).toBe('neutral');
  });
  it('does not look at the earlier photo when the check-out photo does not show the mark', async () => {
    let calls = 0;
    const model: ImageModel = { generate: async () => (calls++, { text: '{"shows":"no","size":"unclear","where":""}', source: 'on_device' }) };
    const img = { base64: '', mimeType: 'image/jpeg' };
    const c = await checkPhotos(model, img, img, 'scuff', 'scuffing to wall', 'Walls');
    expect(calls).toBe(1);
    expect(c.verdict).toBe('not visible in the check-out photo');
    expect(c.src).toBe('on_device');
  });
});

describe('Gemini Nano screening the photos first', () => {
  const said = (shows: string, source: string) => ({ generate: async () => ({ text: JSON.stringify({ shows, size: 'small', where: 'left' }), source }) });
  const img = { base64: 'x', mimeType: 'image/jpeg' };

  it('keeps a photo on the device when Nano does not see the mark, and asks the cloud nothing', async () => {
    let asked = 0;
    const cloud = { generate: async () => (asked++, { text: '{"shows":"yes","size":"small","where":"x"}', source: 'in_cloud' }) };
    const c = await checkPhotosScreened(said('no', 'on_device'), cloud, img, img, 'scuff', 'scuffing', 'Walls');
    expect(c).toMatchObject({ verdict: 'not visible in the check-out photo', sent: 0, kept: 1, src: 'on_device' });
    expect(asked).toBe(0);
  });

  it('sends only the photos Nano sees the mark in, and the cloud has the last word', async () => {
    const c = await checkPhotosScreened(said('yes', 'on_device'), said('no', 'in_cloud'), img, img, 'scuff', 'scuffing', 'Walls');
    expect(c).toMatchObject({ verdict: 'not visible in the check-out photo', sent: 1, kept: 0, src: 'on_device, in_cloud' });
    const d = await checkPhotosScreened(said('yes', 'on_device'), said('yes', 'in_cloud'), img, img, 'scuff', 'scuffing', 'Walls');
    expect(d).toMatchObject({ verdict: 'earlier photo shows it', sent: 2, kept: 0 });
  });
});

describe('a Nano call that gives no answer', () => {
  it('is not a reading, so the photo goes to the cloud as the party agreed', async () => {
    const broken = { generate: () => Promise.reject(new Error('no model')) };
    const cloud = { generate: async () => ({ text: '{"shows":"no","size":"unclear","where":""}', source: 'in_cloud' }) };
    const img = { base64: 'x', mimeType: 'image/jpeg' };
    const c = await checkPhotosScreened(broken, cloud, img, img, 'scuff', 'scuffing', 'Walls');
    expect(c).toMatchObject({ sent: 1, kept: 0 });
  });
});
