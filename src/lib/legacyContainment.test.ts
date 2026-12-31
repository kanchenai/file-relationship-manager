import { describe, expect, it } from 'vitest';
import { migrateLegacyContainment } from './legacyContainment';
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

describe('migrateLegacyContainment', () => {
  const nodes = [
    node({ id: 1, parentId: null, nodeType: 'parent', x: 100, y: 100 }),
    node({ id: 2, parentId: 1, nodeType: 'parent', x: 20, y: 30 }),
    node({ id: 3, parentId: 2, x: 10, y: 20 }),
    node({ id: 4, parentId: null, x: 5, y: 5 }),
  ];

  it('turns each parent link into an edge and makes positions absolute', () => {
    const migration = migrateLegacyContainment(nodes);
    expect(migration.nodes).toEqual([
      { id: 2, x: 120, y: 130 },
      { id: 3, x: 130, y: 150 },
    ]);
    expect(migration.edges).toEqual([
      { parentId: 1, childId: 2 },
      { parentId: 2, childId: 3 },
    ]);
  });

  it('does nothing when there are no legacy parent links', () => {
    expect(migrateLegacyContainment([node({ id: 1, parentId: null })])).toEqual({
      nodes: [],
      edges: [],
    });
  });

  it('clears the link but skips the edge when the parent is missing', () => {
    const migration = migrateLegacyContainment([
      node({ id: 1, parentId: 99, x: 7, y: 8 }),
    ]);
    expect(migration.nodes).toEqual([{ id: 1, x: 7, y: 8 }]);
    expect(migration.edges).toEqual([]);
  });

  it('survives a cyclic parent chain', () => {
    const migration = migrateLegacyContainment([
      node({ id: 1, parentId: 2, x: 1, y: 1 }),
      node({ id: 2, parentId: 1, x: 2, y: 2 }),
    ]);
    expect(migration.nodes).toHaveLength(2);
    expect(migration.edges).toHaveLength(2);
  });
});
