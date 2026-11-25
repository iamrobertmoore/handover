import { describe, expect, it } from 'vitest';
import { checkPhotos, comparePhotos, parseLook, photoNote, type ImageModel } from './photo-check';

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
