import { describe, expect, it } from 'vitest';
import { normalizeDropPosition } from './dragDropPosition';

describe('normalizeDropPosition', () => {
  it('keeps logical coordinates on macOS and Linux', () => {
    const position = { x: 420, y: 260 };
    expect(normalizeDropPosition(position, 2, 'Mozilla/5.0 (Macintosh; Intel Mac OS X)')).toEqual(
      position,
    );
    expect(normalizeDropPosition(position, 2, 'Mozilla/5.0 (X11; Linux x86_64)')).toEqual(
      position,
    );
  });

  it('converts Windows physical pixels to CSS pixels', () => {
    expect(
      normalizeDropPosition(
        { x: 840, y: 520 },
        2,
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      ),
    ).toEqual({ x: 420, y: 260 });
  });
});
