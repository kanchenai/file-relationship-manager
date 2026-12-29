import { describe, expect, it } from 'vitest';
import {
  absolutePositions,
  clampChildPosition,
  findDeepestParentAtPoint,
  fitParentSize,
  orderNodesByDepth,
  planPromotions,
  subtreeIds,
  type CanvasGeometryNode,
} from './parenting';

const nodes: CanvasGeometryNode[] = [
  { id: 1, nodeType: 'parent', parentId: null, x: 100, y: 100, width: 400, height: 300 },
  { id: 2, nodeType: 'parent', parentId: 1, x: 20, y: 80, width: 200, height: 150 },
  { id: 3, nodeType: 'file', parentId: 2, x: 10, y: 20, width: 220, height: 170 },
  { id: 4, nodeType: 'file', parentId: null, x: 0, y: 0, width: 220, height: 170 },
];

describe('absolutePositions', () => {
  it('accumulates parent-relative positions through nested containers', () => {
    const absolute = absolutePositions(nodes);
    expect(absolute.get(1)).toEqual({ x: 100, y: 100 });
    expect(absolute.get(2)).toEqual({ x: 120, y: 180 });
    expect(absolute.get(3)).toEqual({ x: 130, y: 200 });
    expect(absolute.get(4)).toEqual({ x: 0, y: 0 });
  });
});

describe('findDeepestParentAtPoint', () => {
  it('picks the deepest nested parent containing the point', () => {
    expect(findDeepestParentAtPoint(nodes, { x: 150, y: 200 })).toBe(2);
    expect(findDeepestParentAtPoint(nodes, { x: 450, y: 350 })).toBe(1);
    expect(findDeepestParentAtPoint(nodes, { x: 10, y: 10 })).toBeNull();
  });

  it('never picks an excluded node or its descendants', () => {
    expect(findDeepestParentAtPoint(nodes, { x: 150, y: 200 }, subtreeIds(nodes, 2))).toBe(1);
    expect(findDeepestParentAtPoint(nodes, { x: 150, y: 200 }, subtreeIds(nodes, 1))).toBeNull();
  });
});

describe('fitParentSize', () => {
  it('grows a parent to contain its children and reports no change afterwards', () => {
    expect(fitParentSize(nodes, 2)).toEqual({ id: 2, width: 320, height: 220 });
    const grown = nodes.map((node) =>
      node.id === 2 ? { ...node, width: 320, height: 220 } : node,
    );
    expect(fitParentSize(grown, 2)).toBeNull();
  });

  it('returns null for non-parents and empty containers', () => {
    expect(fitParentSize(nodes, 3)).toBeNull();
    const empty = [{ ...nodes[0], id: 9 }];
    expect(fitParentSize(empty, 9)).toBeNull();
  });
});

describe('planPromotions', () => {
  it('promotes children to the nearest surviving ancestor keeping absolute positions', () => {
    const updates = planPromotions(nodes, new Set([2]));
    expect(updates).toEqual([{ id: 3, parentId: 1, x: 30, y: 100 }]);
  });

  it('promotes to the canvas root when the whole parent chain is deleted', () => {
    const updates = planPromotions(nodes, new Set([1, 2]));
    expect(updates).toEqual([{ id: 3, parentId: null, x: 130, y: 200 }]);
  });

  it('does nothing when a surviving node keeps its parent', () => {
    expect(planPromotions(nodes, new Set([4]))).toEqual([]);
  });
});

describe('orderNodesByDepth', () => {
  it('puts descendants before their ancestors', () => {
    const ordered = orderNodesByDepth([
      { id: 1, parentId: null },
      { id: 2, parentId: 1 },
      { id: 3, parentId: 2 },
      { id: 4, parentId: null },
    ]);
    expect(ordered.map((node) => node.id)).toEqual([3, 2, 1, 4]);
  });
});

describe('clampChildPosition', () => {
  it('keeps children below the header and inside the left padding', () => {
    expect(clampChildPosition(-20, 0)).toEqual({ x: 16, y: 84 });
    expect(clampChildPosition(100, 200)).toEqual({ x: 100, y: 200 });
  });
});
