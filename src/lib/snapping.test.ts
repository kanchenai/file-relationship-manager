import { describe, expect, it } from 'vitest';
import { getSnapResult, type SnapRect } from './snapping';

function rect(x: number, y: number, width = 100, height = 50): SnapRect {
  return { x, y, width, height };
}

describe('getSnapResult', () => {
  it('snaps matching edges and reports the guide position', () => {
    const result = getSnapResult(rect(100, 100), [rect(104, 300)], 8);
    expect(result.offsetX).toBe(4);
    expect(result.offsetY).toBe(0);
    expect(result.guides.vertical).toBe(104);
    expect(result.guides.horizontal).toBeUndefined();
  });

  it('does not snap when the nearest anchor is outside the threshold', () => {
    const result = getSnapResult(rect(100, 100), [rect(104, 300)], 3);
    expect(result.offsetX).toBe(0);
    expect(result.guides).toEqual({});
  });

  it('picks the nearest of several candidates', () => {
    const result = getSnapResult(rect(100, 0), [rect(108, 300), rect(102, 600)], 10);
    expect(result.offsetX).toBe(2);
    expect(result.guides.vertical).toBe(102);
  });

  it('aligns centers when widths differ', () => {
    const result = getSnapResult(rect(100, 100), [rect(140, 100, 20, 50)], 8);
    expect(result.offsetX).toBe(0);
    expect(result.guides.vertical).toBe(150);
  });

  it('snaps vertically to the top edge', () => {
    const result = getSnapResult(rect(0, 100), [rect(300, 104)], 8);
    expect(result.offsetY).toBe(4);
    expect(result.guides.horizontal).toBe(104);
  });
});
