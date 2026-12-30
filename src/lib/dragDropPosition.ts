import type { XYPosition } from '@xyflow/react';

/**
 * Tauri labels drag-drop positions as physical, but wry reports logical points
 * on macOS/Linux and device pixels only on Windows. Normalize before converting
 * the viewport position to canvas coordinates.
 */
export function normalizeDropPosition(
  position: XYPosition,
  devicePixelRatio: number,
  userAgent: string,
): XYPosition {
  const isWindows = /Windows/i.test(userAgent);
  const scale = isWindows && devicePixelRatio > 0 ? devicePixelRatio : 1;
  return { x: position.x / scale, y: position.y / scale };
}
