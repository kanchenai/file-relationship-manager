import { describe, expect, it } from 'vitest';
import {
  isSameFileKind,
  isValidVersionDate,
  latestVersionForNode,
  reorderVersionIdsForDrop,
  sortNodeVersions,
  versionsForNode,
} from './versions';
import type { NodeVersionRecord } from './types';

function version(
  id: number,
  nodeId: number,
  sortOrder: number,
  extension = 'txt',
): NodeVersionRecord {
  return {
    id,
    projectId: 1,
    nodeId,
    path: `/proj/${id}.${extension}`,
    name: `${id}.${extension}`,
    extension,
    origin: 'project',
    size: null,
    mtime: null,
    missing: false,
    versionDate: null,
    sortOrder,
    createdAt: 1,
    updatedAt: 1,
  };
}

describe('node versions', () => {
  it('sorts versions by manual order and selects the last as latest', () => {
    const versions = [
      version(1, 10, 1),
      version(2, 10, 0),
      version(3, 20, 5),
      version(4, 10, 2),
    ];
    expect(sortNodeVersions(versions).map((item) => item.id)).toEqual([2, 1, 4, 3]);
    expect(versionsForNode(versions, 10).map((item) => item.id)).toEqual([2, 1, 4]);
    expect(latestVersionForNode(versions, 10)?.id).toBe(4);
    expect(latestVersionForNode(versions, 99)).toBeNull();
  });

  it('matches version types by file kind category', () => {
    expect(isSameFileKind('png', 'jpg')).toBe(true);
    expect(isSameFileKind('doc', 'docx')).toBe(true);
    expect(isSameFileKind('png', 'pdf')).toBe(false);
  });

  it('accepts only valid YYYY-MM-DD dates', () => {
    expect(isValidVersionDate('2026-12-31')).toBe(true);
    expect(isValidVersionDate('2024-02-29')).toBe(true);
    expect(isValidVersionDate('2025-02-29')).toBe(false);
    expect(isValidVersionDate('2026/12/31')).toBe(false);
    expect(isValidVersionDate('')).toBe(false);
  });

  it('inserts a version before or after the drop target', () => {
    const versions = [version(1, 10, 0), version(2, 10, 1), version(3, 10, 2)];
    expect(reorderVersionIdsForDrop(versions, 1, 3, true)).toEqual([2, 3, 1]);
    expect(reorderVersionIdsForDrop(versions, 3, 1, false)).toEqual([3, 1, 2]);
    expect(reorderVersionIdsForDrop(versions, 2, 3, true)).toEqual([1, 3, 2]);
    expect(reorderVersionIdsForDrop(versions, 2, 1, false)).toEqual([2, 1, 3]);
    expect(reorderVersionIdsForDrop(versions, 2, 1, true)).toEqual([1, 2, 3]);
    expect(reorderVersionIdsForDrop(versions, 2, 2, true)).toEqual([1, 2, 3]);
  });
});
