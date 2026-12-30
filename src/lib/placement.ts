import type { XYPosition } from '@xyflow/react';

export type ConnectionHandleSide = 'left' | 'right';

/** The new node's facing handle is opposite the source handle. */
export function targetHandleForSource(
  sourceHandleId: string | null,
): ConnectionHandleSide {
  return sourceHandleId === 'left' ? 'right' : 'left';
}

/** Position a node so its target handle anchor lands on `anchor`. */
export function handleAlignedPosition(
  anchor: XYPosition,
  targetHandle: ConnectionHandleSide,
  width: number,
  height: number,
): XYPosition {
  return {
    x: targetHandle === 'left' ? anchor.x : anchor.x - width,
    y: anchor.y - height / 2,
  };
}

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
