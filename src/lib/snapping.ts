export interface SnapRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SnapGuides {
  /** Flow-space x coordinate of a vertical alignment guide. */
  vertical?: number;
  /** Flow-space y coordinate of a horizontal alignment guide. */
  horizontal?: number;
}

export interface SnapResult {
  offsetX: number;
  offsetY: number;
  guides: SnapGuides;
}

/** Screen-pixel threshold; callers divide by zoom to get flow units. */
export const SNAP_THRESHOLD_PX = 6;

interface AxisMatch {
  offset: number;
  guide: number;
  distance: number;
}

function findAxisMatch(
  movingStart: number,
  movingSize: number,
  others: Array<{ start: number; size: number }>,
  threshold: number,
): AxisMatch | null {
  const movingAnchors = [movingStart, movingStart + movingSize / 2, movingStart + movingSize];
  let best: AxisMatch | null = null;
  for (const other of others) {
    const otherAnchors = [other.start, other.start + other.size / 2, other.start + other.size];
    for (const movingAnchor of movingAnchors) {
      for (const otherAnchor of otherAnchors) {
        const offset = otherAnchor - movingAnchor;
        const distance = Math.abs(offset);
        if (distance <= threshold && (best === null || distance < best.distance)) {
          best = { offset, guide: otherAnchor, distance };
        }
      }
    }
  }
  return best;
}

/**
 * Snap the moving rect's left/center/right and top/middle/bottom anchors to
 * the same anchors of any nearby rect. Returns the offset to apply and the
 * guide lines to draw.
 */
export function getSnapResult(
  moving: SnapRect,
  others: SnapRect[],
  threshold: number,
): SnapResult {
  const xMatch = findAxisMatch(
    moving.x,
    moving.width,
    others.map((other) => ({ start: other.x, size: other.width })),
    threshold,
  );
  const yMatch = findAxisMatch(
    moving.y,
    moving.height,
    others.map((other) => ({ start: other.y, size: other.height })),
    threshold,
  );
  return {
    offsetX: xMatch?.offset ?? 0,
    offsetY: yMatch?.offset ?? 0,
    guides: { vertical: xMatch?.guide, horizontal: yMatch?.guide },
  };
}
