import { describe, expect, it } from 'vitest';
import { defaultsToOwnership, getOwnershipCandidates } from './relationships';
import type { NodeRecord } from './types';

function node(
  partial: Partial<NodeRecord> & Pick<NodeRecord, 'id' | 'nodeType' | 'parentId'>,
): NodeRecord {
  return {
    projectId: 1,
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
    missing: false,
    collapsed: false,
    ...partial,
  };
}

describe('defaultsToOwnership', () => {
  it('makes a new text-to-file line ownership only when the file is unowned', () => {
    expect(
      defaultsToOwnership(
        { nodeType: 'parent' },
        { nodeType: 'file', parentId: null },
      ),
    ).toBe(true);
    expect(
      defaultsToOwnership(
        { nodeType: 'parent' },
        { nodeType: 'file', parentId: 5 },
      ),
    ).toBe(false);
    expect(
      defaultsToOwnership(
        { nodeType: 'file' },
        { nodeType: 'file', parentId: null },
      ),
    ).toBe(false);
    expect(
      defaultsToOwnership(
        { nodeType: 'file' },
        { nodeType: 'parent', parentId: null },
      ),
    ).toBe(false);
    expect(
      defaultsToOwnership(
        { nodeType: 'parent' },
        { nodeType: 'parent', parentId: null },
      ),
    ).toBe(false);
  });
});

describe('getOwnershipCandidates', () => {
  it('offers only the text parent for a free file', () => {
    const text = node({ id: 1, nodeType: 'parent', parentId: null });
    const file = node({ id: 2, nodeType: 'file', parentId: null });
    expect(getOwnershipCandidates(file, text, [text, file])).toEqual([
      { parentId: 1, childId: 2 },
    ]);
    const parentedFile = node({ id: 2, nodeType: 'file', parentId: 4 });
    expect(
      getOwnershipCandidates(parentedFile, text, [text, parentedFile]),
    ).toEqual([]);
  });

  it('offers both directions between two unowned text nodes', () => {
    const first = node({ id: 1, nodeType: 'parent', parentId: null });
    const second = node({ id: 2, nodeType: 'parent', parentId: null });
    expect(getOwnershipCandidates(first, second, [first, second])).toEqual([
      { parentId: 1, childId: 2 },
      { parentId: 2, childId: 1 },
    ]);
  });

  it('does not offer a direction whose child already has a parent or a cycle', () => {
    const parented = node({ id: 1, nodeType: 'parent', parentId: 9 });
    const free = node({ id: 2, nodeType: 'parent', parentId: null });
    expect(getOwnershipCandidates(parented, free, [parented, free])).toEqual([
      { parentId: 1, childId: 2 },
    ]);

    const ancestor = node({ id: 1, nodeType: 'parent', parentId: null });
    const descendant = node({ id: 2, nodeType: 'parent', parentId: 1 });
    expect(getOwnershipCandidates(ancestor, descendant, [ancestor, descendant])).toEqual([]);
  });
});
