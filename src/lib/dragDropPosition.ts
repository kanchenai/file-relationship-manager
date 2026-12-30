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
  pageTopInset = 0,
): XYPosition {
  const isWindows = /Windows/i.test(userAgent);
  const isMac = /Mac/i.test(userAgent);
  const scale = isWindows && devicePixelRatio > 0 ? devicePixelRatio : 1;
  return {
    x: position.x / scale,
    y: position.y / scale - (isMac ? Math.max(0, pageTopInset) : 0),
  };
}

/**
 * macOS Tauri windows use a full-size webview under the title bar, while the
 * page starts below it. wry reports drag positions relative to the webview, so
 * the page's top inset has to be removed.
 */
export function pageContentTopInset(
  viewportHeight: number,
  nativeInnerHeight: number,
  scaleFactor: number,
): number {
  if (!(scaleFactor > 0)) return 0;
  return Math.max(0, nativeInnerHeight / scaleFactor - viewportHeight);
}
