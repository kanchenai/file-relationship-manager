import { describe, expect, it } from 'vitest';
import { canonicalPair, edgePairKey, isSelfLoop } from './edges';

describe('edges', () => {
  it('orders pairs the same way regardless of direction', () => {
    expect(canonicalPair(3, 1)).toEqual([1, 3]);
    expect(canonicalPair(1, 3)).toEqual([1, 3]);
    expect(edgePairKey(9, 2)).toBe('2:9');
    expect(edgePairKey(2, 9)).toBe('2:9');
  });

  it('detects self loops', () => {
    expect(isSelfLoop(4, 4)).toBe(true);
    expect(isSelfLoop(4, 5)).toBe(false);
  });
});
