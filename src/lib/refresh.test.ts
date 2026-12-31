import { describe, expect, it } from 'vitest';
import { computeNodeVersionRefreshPatches, computeRefreshPatches } from './refresh';
import type { NodeRecord, NodeVersionRecord, PathStat, ScanEntry } from './types';

function node(partial: Partial<NodeRecord> & Pick<NodeRecord, 'id' | 'path' | 'origin'>): NodeRecord {
  return {
    projectId: 1,
    nodeType: 'file',
    isText: false,
    isLink: false,
    parentId: null,
    parentLabel: '',
    name: partial.path.split('/').pop() ?? partial.path,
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

const externalStat: PathStat = {
  path: '/outside/logo.png',
  exists: true,
  isDir: false,
  size: 42,
  mtime: 7,
};

describe('computeRefreshPatches', () => {
  const nodes = [
    node({ id: 1, path: '/proj/a.txt', origin: 'project' }),
    node({ id: 2, path: '/proj/gone.txt', origin: 'project' }),
    node({ id: 3, path: '/outside/logo.png', origin: 'external' }),
    node({ id: 4, path: '/outside/gone.png', origin: 'external' }),
  ];
  const scan: ScanEntry[] = [
    { path: '/proj', name: 'proj', isDir: true, size: null, mtime: null },
    { path: '/proj/a.txt', name: 'a.txt', isDir: false, size: 5, mtime: 3 },
  ];
  const stats: PathStat[] = [
    externalStat,
    { path: '/outside/gone.png', exists: false, isDir: false, size: null, mtime: null },
  ];

  it('marks missing project and external files while keeping the node', () => {
    const patches = computeRefreshPatches(nodes, scan, stats);
    expect(patches).toEqual([
      { id: 1, missing: false, size: 5, mtime: 3 },
      { id: 2, missing: true, size: null, mtime: null },
      { id: 3, missing: false, size: 42, mtime: 7 },
      { id: 4, missing: true, size: null, mtime: null },
    ]);
  });

  it('falls back to path stats for project files when the scan failed', () => {
    const patches = computeRefreshPatches(nodes, null, stats);
    expect(patches[0].missing).toBe(true);
    expect(patches[1].missing).toBe(true);
    expect(patches[2]).toEqual({ id: 3, missing: false, size: 42, mtime: 7 });
  });

  it('skips parent container nodes', () => {
    const container = node({
      id: 9,
      path: '/proj/group',
      origin: 'project',
      nodeType: 'parent',
    });
    const patches = computeRefreshPatches([container], [], []);
    expect(patches).toEqual([]);
  });

  it('skips content text nodes even though they are file-like', () => {
    const textNode = node({
      id: 10,
      path: '__parent__:text',
      origin: 'project',
      isText: true,
    });
    expect(computeRefreshPatches([textNode], [], [])).toEqual([]);
  });
});

describe('computeNodeVersionRefreshPatches', () => {
  const versions: NodeVersionRecord[] = [
    {
      id: 11,
      projectId: 1,
      nodeId: 1,
      path: '/proj/a.txt',
      name: 'a.txt',
      extension: 'txt',
      origin: 'project',
      size: null,
      mtime: null,
      missing: false,
      versionDate: null,
      sortOrder: 0,
      createdAt: 1,
      updatedAt: 1,
    },
    {
      id: 12,
      projectId: 1,
      nodeId: 1,
      path: '/outside/logo.png',
      name: 'logo.png',
      extension: 'png',
      origin: 'external',
      size: null,
      mtime: null,
      missing: false,
      versionDate: '2026-12-31',
      sortOrder: 1,
      createdAt: 1,
      updatedAt: 1,
    },
  ];

  it('refreshes each version from the scan or path stats independently', () => {
    expect(
      computeNodeVersionRefreshPatches(
        versions,
        [
          { path: '/proj/a.txt', name: 'a.txt', isDir: false, size: 5, mtime: 3 },
        ],
        [
          { path: '/outside/logo.png', exists: true, isDir: false, size: 42, mtime: 7 },
        ],
      ),
    ).toEqual([
      { id: 11, missing: false, size: 5, mtime: 3 },
      { id: 12, missing: false, size: 42, mtime: 7 },
    ]);
  });

  it('uses stats for every version when the scan fails', () => {
    expect(
      computeNodeVersionRefreshPatches(versions, null, [
        { path: '/proj/a.txt', exists: true, isDir: false, size: 8, mtime: 9 },
      ]),
    ).toEqual([
      { id: 11, missing: false, size: 8, mtime: 9 },
      { id: 12, missing: true, size: null, mtime: null },
    ]);
  });
});
