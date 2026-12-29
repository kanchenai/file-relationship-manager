import type { XYPosition } from '@xyflow/react';

/** Lay out newly added nodes in a small grid starting at `anchor`. */
export function gridPositions(
  anchor: XYPosition,
  count: number,
  columns = 3,
  cellWidth = 280,
  cellHeight = 240,
): XYPosition[] {
  return Array.from({ length: count }, (_, index) => ({
    x: anchor.x + (index % columns) * cellWidth,
    y: anchor.y + Math.floor(index / columns) * cellHeight,
  }));
}
