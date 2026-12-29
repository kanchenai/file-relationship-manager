import {
  PARENT_HEADER_HEIGHT,
  PARENT_MIN_HEIGHT,
  PARENT_MIN_WIDTH,
  PARENT_PADDING,
} from './layout';
import type { NodeType } from './types';

export interface CanvasGeometryNode {
  id: number;
  nodeType: NodeType;
  parentId: number | null;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface ParentSizeUpdate {
  id: number;
  width: number;
  height: number;
}

export interface ParentPromotion {
  id: number;
  parentId: number | null;
  x: number;
  y: number;
}

/** Absolute positions derived from the parent chain (positions are parent-relative). */
export function absolutePositions(nodes: CanvasGeometryNode[]): Map<number, Point> {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const memo = new Map<number, Point>();

  const resolve = (id: number, seen: Set<number>): Point => {
    const cached = memo.get(id);
    if (cached) return cached;
    const node = byId.get(id);
    if (!node) return { x: 0, y: 0 };

    let base: Point = { x: 0, y: 0 };
    if (node.parentId !== null && byId.has(node.parentId) && !seen.has(node.parentId)) {
      seen.add(node.parentId);
      base = resolve(node.parentId, seen);
    }
    const point = { x: base.x + node.x, y: base.y + node.y };
    memo.set(id, point);
    return point;
  };

  for (const node of nodes) resolve(node.id, new Set());
  return memo;
}

export function depthOf(id: number, byId: Map<number, CanvasGeometryNode>): number {
  let depth = 0;
  let current = byId.get(id);
  const seen = new Set<number>();
  while (current && current.parentId !== null && byId.has(current.parentId)) {
    if (seen.has(current.parentId)) break;
    seen.add(current.parentId);
    depth += 1;
    current = byId.get(current.parentId);
  }
  return depth;
}

/** The node itself plus every descendant, used to prevent reparenting into itself. */
export function subtreeIds(nodes: CanvasGeometryNode[], rootId: number): Set<number> {
  const childrenByParent = new Map<number, number[]>();
  for (const node of nodes) {
    if (node.parentId === null) continue;
    const list = childrenByParent.get(node.parentId) ?? [];
    list.push(node.id);
    childrenByParent.set(node.parentId, list);
  }
  const result = new Set<number>();
  const stack = [rootId];
  while (stack.length > 0) {
    const id = stack.pop();
    if (id === undefined || result.has(id)) continue;
    result.add(id);
    for (const child of childrenByParent.get(id) ?? []) stack.push(child);
  }
  return result;
}

/** Deepest parent container whose box contains the point. */
export function findDeepestParentAtPoint(
  nodes: CanvasGeometryNode[],
  point: Point,
  excludeIds: Iterable<number> = [],
): number | null {
  const excluded = new Set(excludeIds);
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const absolute = absolutePositions(nodes);
  let best: { id: number; depth: number; area: number } | null = null;

  for (const node of nodes) {
    if (node.nodeType !== 'parent' || excluded.has(node.id)) continue;
    const at = absolute.get(node.id);
    if (!at) continue;
    const inside =
      point.x >= at.x &&
      point.x <= at.x + node.width &&
      point.y >= at.y &&
      point.y <= at.y + node.height;
    if (!inside) continue;

    const depth = depthOf(node.id, byId);
    const area = node.width * node.height;
    if (!best || depth > best.depth || (depth === best.depth && area < best.area)) {
      best = { id: node.id, depth, area };
    }
  }
  return best?.id ?? null;
}

/** Grow a parent (never shrink) so its direct children stay inside with padding. */
export function fitParentSize(
  nodes: CanvasGeometryNode[],
  parentId: number,
): ParentSizeUpdate | null {
  const parent = nodes.find((node) => node.id === parentId);
  if (!parent || parent.nodeType !== 'parent') return null;
  const children = nodes.filter((node) => node.parentId === parentId);
  if (children.length === 0) return null;

  const maxRight = Math.max(...children.map((child) => child.x + child.width));
  const maxBottom = Math.max(...children.map((child) => child.y + child.height));
  const width = Math.max(parent.width, PARENT_MIN_WIDTH, maxRight + PARENT_PADDING);
  const height = Math.max(parent.height, PARENT_MIN_HEIGHT, maxBottom + PARENT_PADDING);
  if (width <= parent.width && height <= parent.height) return null;
  return { id: parentId, width, height };
}

/**
 * When nodes are deleted, survive their children by moving them to the nearest
 * surviving ancestor while keeping their absolute positions.
 */
export function planPromotions(
  nodes: CanvasGeometryNode[],
  deletedIds: Set<number>,
): ParentPromotion[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const absolute = absolutePositions(nodes);
  const updates: ParentPromotion[] = [];

  for (const node of nodes) {
    if (deletedIds.has(node.id)) continue;
    if (node.parentId === null || !deletedIds.has(node.parentId)) continue;

    let ancestor: number | null = byId.get(node.parentId)?.parentId ?? null;
    const seen = new Set<number>([node.parentId]);
    while (ancestor !== null && deletedIds.has(ancestor)) {
      if (seen.has(ancestor)) {
        ancestor = null;
        break;
      }
      seen.add(ancestor);
      ancestor = byId.get(ancestor)?.parentId ?? null;
    }
    if (ancestor !== null && !byId.has(ancestor)) ancestor = null;

    const nodeAbsolute = absolute.get(node.id) ?? { x: node.x, y: node.y };
    const base =
      ancestor !== null ? absolute.get(ancestor) ?? { x: 0, y: 0 } : { x: 0, y: 0 };
    updates.push({
      id: node.id,
      parentId: ancestor,
      x: nodeAbsolute.x - base.x,
      y: nodeAbsolute.y - base.y,
    });
  }
  return updates;
}

/** React Flow needs children before their parents in the nodes array. */
export function orderNodesByDepth<T extends { id: number; parentId: number | null }>(
  nodes: T[],
): T[] {
  return orderByParent(
    nodes,
    (node) => node.id,
    (node) => node.parentId,
  );
}

export function orderByParent<T>(
  items: T[],
  idOf: (item: T) => number,
  parentIdOf: (item: T) => number | null,
): T[] {
  const parentIds = new Map(items.map((item) => [idOf(item), parentIdOf(item)]));
  const depthMemo = new Map<number, number>();
  const depthOfItem = (id: number): number => {
    const cached = depthMemo.get(id);
    if (cached !== undefined) return cached;
    let depth = 0;
    let current = parentIds.get(id);
    const seen = new Set<number>();
    while (current !== null && current !== undefined && parentIds.has(current)) {
      if (seen.has(current)) break;
      seen.add(current);
      depth += 1;
      current = parentIds.get(current) ?? null;
    }
    depthMemo.set(id, depth);
    return depth;
  };
  return [...items].sort((a, b) => depthOfItem(idOf(b)) - depthOfItem(idOf(a)));
}

/** Keep a child below the parent's header and away from its left edge. */
export function clampChildPosition(x: number, y: number): Point {
  return {
    x: Math.max(PARENT_PADDING, x),
    y: Math.max(PARENT_HEADER_HEIGHT + PARENT_PADDING, y),
  };
}
