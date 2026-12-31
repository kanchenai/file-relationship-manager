import { describe, expect, it } from 'vitest';
import {
  canNodeBeParent,
  getAncestorIds,
  getChildrenIds,
  getDescendantIds,
  getHiddenNodeIds,
  idsWithChildren,
  wouldCreateCycle,
} from './hierarchy';
import type { NodeRecord } from './types';

function node(
  partial: Partial<NodeRecord> & Pick<NodeRecord, 'id' | 'parentId'>,
): NodeRecord {
  return {
    projectId: 1,
    nodeType: 'file',
    isText: false,
    isLink: false,
    path: `/proj/${partial.id}`,
    origin: 'project',
    parentLabel: '',
    name: `node-${partial.id}`,
    extension: '',
    size: null,
    mtime: null,
    x: 0,
    y: 0,
    width: null,
    height: null,
    description: '',
    content: '',
    missing: false,
    collapsed: false,
    ...partial,
  };
}

const nodes = [
  node({ id: 1, parentId: null, nodeType: 'parent' }),
  node({ id: 2, parentId: 1, nodeType: 'parent' }),
  node({ id: 3, parentId: 2 }),
  node({ id: 4, parentId: 1 }),
  node({ id: 5, parentId: null }),
];

describe('hierarchy', () => {
  it('only allows ordinary nodes to own children', () => {
    expect(canNodeBeParent(nodes[0])).toBe(true);
    expect(canNodeBeParent(nodes[2])).toBe(false);
    expect(
      canNodeBeParent(node({ id: 6, parentId: null, nodeType: 'file', isText: true })),
    ).toBe(false);
    expect(
      canNodeBeParent(node({ id: 7, parentId: null, nodeType: 'parent', isText: true })),
    ).toBe(false);
  });

  it('finds direct children and all descendants', () => {
    expect(getChildrenIds(nodes, 1)).toEqual([2, 4]);
    expect(getDescendantIds(nodes, 1).sort()).toEqual([2, 3, 4]);
    expect(getAncestorIds(nodes, 3)).toEqual([2, 1]);
    expect(idsWithChildren(nodes)).toEqual(new Set([1, 2]));
  });

  it('prevents cycles and self-parenting', () => {
    expect(wouldCreateCycle(nodes, 1, 1)).toBe(true);
    expect(wouldCreateCycle(nodes, 1, 3)).toBe(true);
    expect(wouldCreateCycle(nodes, 2, 5)).toBe(false);
    expect(wouldCreateCycle(nodes, 1, null)).toBe(false);
  });

  it('hides all descendants of collapsed nodes, not the collapsed node itself', () => {
    const collapsed = nodes.map((item) =>
      item.id === 1 ? { ...item, collapsed: true } : item,
    );
    expect(getHiddenNodeIds(collapsed)).toEqual(new Set([2, 3, 4]));
  });

  it('keeps a child collapsed state independent after the parent expands', () => {
    const collapsed = nodes.map((item) =>
      item.id === 2 ? { ...item, collapsed: true } : item,
    );
    expect(getHiddenNodeIds(collapsed)).toEqual(new Set([3]));
  });
});
