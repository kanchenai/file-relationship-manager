import { describe, expect, it } from 'vitest';
import { defaultsToOwnership, getOwnershipCandidates } from './relationships';
import type { NodeRecord } from './types';

function node(
  partial: Partial<NodeRecord> & Pick<NodeRecord, 'id' | 'nodeType' | 'parentId'>,
): NodeRecord {
  return {
    projectId: 1,
    path: `/proj/${partial.id}`,
    isText: false,
    isLink: false,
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

describe('defaultsToOwnership', () => {
  it('makes a new ordinary-to-file line ownership only when the file is unowned', () => {
    expect(
      defaultsToOwnership(
        { nodeType: 'parent', isText: false },
        { nodeType: 'file', isText: false, parentId: 5 },
      ),
    ).toBe(false);
    expect(
      defaultsToOwnership(
        { nodeType: 'file', isText: false },
        { nodeType: 'file', isText: false, parentId: null },
      ),
    ).toBe(false);
    expect(
      defaultsToOwnership(
        { nodeType: 'file', isText: false },
        { nodeType: 'parent', isText: false, parentId: null },
      ),
    ).toBe(false);
    expect(
      defaultsToOwnership(
        { nodeType: 'parent', isText: false },
        { nodeType: 'parent', isText: false, parentId: null },
      ),
    ).toBe(false);
    expect(
      defaultsToOwnership(
        { nodeType: 'parent', isText: false },
        { nodeType: 'file', isText: false, parentId: null },
      ),
    ).toBe(true);
  });

  it('treats an unowned text node as file-like but never as the parent', () => {
    expect(
      defaultsToOwnership(
        { nodeType: 'parent', isText: false },
        { nodeType: 'file', isText: true, parentId: null },
      ),
    ).toBe(true);
    expect(
      defaultsToOwnership(
        { nodeType: 'file', isText: true },
        { nodeType: 'parent', isText: false, parentId: null },
      ),
    ).toBe(false);
    expect(
      defaultsToOwnership(
        { nodeType: 'parent', isText: false },
        { nodeType: 'file', isText: true, parentId: 9 },
      ),
    ).toBe(false);
    // Even malformed legacy rows are treated by the text flag.
    expect(
      defaultsToOwnership(
        { nodeType: 'parent', isText: false },
        { nodeType: 'parent', isText: true, parentId: null },
      ),
    ).toBe(true);
  });
});

describe('getOwnershipCandidates', () => {
  it('offers the ordinary parent for a free or already-parented file', () => {
    const ordinary = node({ id: 1, nodeType: 'parent', parentId: null });
    const file = node({ id: 2, nodeType: 'file', parentId: null });
    expect(getOwnershipCandidates(file, ordinary, [ordinary, file])).toEqual([
      { parentId: 1, childId: 2 },
    ]);
    const parentedFile = node({ id: 2, nodeType: 'file', parentId: 4 });
    expect(
      getOwnershipCandidates(parentedFile, ordinary, [ordinary, parentedFile]),
    ).toEqual([{ parentId: 1, childId: 2 }]);
  });

  it('offers both directions between two unowned ordinary nodes', () => {
    const first = node({ id: 1, nodeType: 'parent', parentId: null });
    const second = node({ id: 2, nodeType: 'parent', parentId: null });
    expect(getOwnershipCandidates(first, second, [first, second])).toEqual([
      { parentId: 1, childId: 2 },
      { parentId: 2, childId: 1 },
    ]);
  });

  it('can make a text node a child but not a parent', () => {
    const ordinary = node({ id: 1, nodeType: 'parent', parentId: null });
    const textNode = node({
      id: 2,
      nodeType: 'file',
      isText: true,
      parentId: null,
    });
    expect(
      getOwnershipCandidates(ordinary, textNode, [ordinary, textNode]),
    ).toEqual([{ parentId: 1, childId: 2 }]);
  });

  it('never treats a text node as a parent candidate', () => {
    const ordinary = node({ id: 1, nodeType: 'parent', parentId: null });
    const malformedText = node({
      id: 2,
      nodeType: 'parent',
      isText: true,
      parentId: null,
    });
    expect(
      getOwnershipCandidates(ordinary, malformedText, [ordinary, malformedText]),
    ).toEqual([{ parentId: 1, childId: 2 }]);
  });

  it('offers reparenting directions but not cycles or existing direct ownership', () => {
    const parented = node({ id: 1, nodeType: 'parent', parentId: 9 });
    const free = node({ id: 2, nodeType: 'parent', parentId: null });
    expect(getOwnershipCandidates(parented, free, [parented, free])).toEqual([
      { parentId: 1, childId: 2 },
      { parentId: 2, childId: 1 },
    ]);

    const ancestor = node({ id: 1, nodeType: 'parent', parentId: null });
    const descendant = node({ id: 2, nodeType: 'parent', parentId: 1 });
    expect(getOwnershipCandidates(ancestor, descendant, [ancestor, descendant])).toEqual([]);
  });
});
