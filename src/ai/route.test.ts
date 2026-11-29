import { describe, expect, it } from 'vitest';
import { checkedSource, RouteError } from './route';

describe('the answer must come from the route the call allowed', () => {
  it('accepts the pinned route, reported or not', () => {
    expect(checkedSource('on_device', 'on_device')).toBe('on_device');
    expect(checkedSource('in_cloud', 'in_cloud')).toBe('in_cloud');
    expect(checkedSource('on_device', undefined)).toBe('on_device');
  });
  it('refuses an answer from the other route', () => {
    expect(() => checkedSource('on_device', 'in_cloud')).toThrow(RouteError);
    expect(() => checkedSource('in_cloud', 'on_device')).toThrow(/allowed only in_cloud/);
  });
});
