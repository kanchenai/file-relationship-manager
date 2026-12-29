import { describe, expect, it } from 'vitest';
import { parseHierarchyEdgeId, toFlowNode, toHierarchyEdge } from './flow';
import type { NodeRecord } from './types';

function node(
  partial: Partial<NodeRecord> & Pick<NodeRecord, 'id' | 'nodeType'>,
): NodeRecord {
  return {
    projectId: 1,
    path: `/proj/${partial.id}`,
    origin: 'project',
    parentId: null,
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
    missing: false,
    collapsed: false,
    ...partial,
  };
}

describe('hierarchy edges', () => {
  it('carries the child ownership label and parses its stable id', () => {
    const parent = toFlowNode(node({ id: 1, nodeType: 'parent' }));
    const child = toFlowNode(
      node({
        id: 2,
        nodeType: 'file',
        parentId: 1,
        parentLabel: '从属说明',
      }),
    );
    const edge = toHierarchyEdge(parent, child);
    expect(edge).toMatchObject({
      id: 'hierarchy:1->2',
      source: '1',
      target: '2',
      data: { kind: 'hierarchy', label: '从属说明' },
    });
    expect(parseHierarchyEdgeId(edge.id)).toEqual({ parentId: 1, childId: 2 });
    expect(parseHierarchyEdgeId('42')).toBeNull();
  });
});
