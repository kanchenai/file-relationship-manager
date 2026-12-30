import { describe, expect, it } from 'vitest';
import {
  gridPositions,
  handleAlignedPosition,
  targetHandleForSource,
} from './placement';

describe('placement', () => {
  it('maps the source handle to the opposite target handle', () => {
    expect(targetHandleForSource('left')).toBe('right');
    expect(targetHandleForSource('right')).toBe('left');
    expect(targetHandleForSource(null)).toBe('left');
  });

  it('places the target handle at the release point', () => {
    expect(
      handleAlignedPosition({ x: 100, y: 200 }, 'left', 220, 40),
    ).toEqual({ x: 100, y: 180 });
    expect(
      handleAlignedPosition({ x: 100, y: 200 }, 'right', 220, 40),
    ).toEqual({ x: -120, y: 180 });
  });

  it('lays out nodes in a grid', () => {
    expect(gridPositions({ x: 10, y: 20 }, 4, 2, 100, 80)).toEqual([
      { x: 10, y: 20 },
      { x: 110, y: 20 },
      { x: 10, y: 100 },
      { x: 110, y: 100 },
    ]);
  });
});
