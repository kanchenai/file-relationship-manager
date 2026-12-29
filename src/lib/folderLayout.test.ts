import { describe, expect, it } from 'vitest';
import { buildFolderTree, countFolderNodes, layoutFolderTree } from './folderLayout';
import type { ScanEntry } from './types';

function dir(path: string, name: string): ScanEntry {
  return { path, name, isDir: true, size: null, mtime: 1 };
}

function file(path: string, name: string): ScanEntry {
  return { path, name, isDir: false, size: 5, mtime: 1 };
}

const entries: ScanEntry[] = [
  file('/proj/a.txt', 'a.txt'),
  file('/proj/b.txt', 'b.txt'),
  dir('/proj/sub', 'sub'),
  file('/proj/sub/c.txt', 'c.txt'),
  file('/proj/sub/d.txt', 'd.txt'),
];

describe('buildFolderTree', () => {
  it('nests scan entries under folder entries with the root as a parent', () => {
    const tree = buildFolderTree(entries, '/proj', 'proj');
    expect(tree.kind).toBe('parent');
    expect(tree.name).toBe('proj');
    expect(tree.children.map((child) => child.name)).toEqual(['sub', 'a.txt', 'b.txt']);
    const sub = tree.children[0];
    expect(sub.kind).toBe('parent');
    expect(sub.children.map((child) => child.name)).toEqual(['c.txt', 'd.txt']);
    expect(tree.children[1]).toMatchObject({ kind: 'file', extension: 'txt', size: 5 });
  });

  it('counts every node in the expansion', () => {
    expect(countFolderNodes(buildFolderTree(entries, '/proj', 'proj'))).toBe(6);
  });
});

describe('layoutFolderTree', () => {
  it('places the tree left-to-right and records parent links', () => {
    const layout = layoutFolderTree(buildFolderTree(entries, '/proj', 'proj'));
    expect(layout.width).toBe(820);
    expect(layout.height).toBe(752);

    const byName = new Map(layout.nodes.map((node) => [node.name, node]));
    expect(byName.get('proj')).toMatchObject({ x: 0, y: 340, parentPath: null });
    expect(byName.get('sub')).toMatchObject({ x: 300, y: 146, parentPath: '/proj' });
    expect(byName.get('c.txt')).toMatchObject({ x: 600, y: 0, parentPath: '/proj/sub' });
    expect(byName.get('d.txt')).toMatchObject({ x: 600, y: 194, parentPath: '/proj/sub' });
    expect(byName.get('a.txt')).toMatchObject({ x: 300, y: 388, parentPath: '/proj' });
    expect(byName.get('b.txt')).toMatchObject({ x: 300, y: 582, parentPath: '/proj' });
  });

  it('lists parents before their children', () => {
    const layout = layoutFolderTree(buildFolderTree(entries, '/proj', 'proj'));
    expect(layout.nodes.map((node) => node.name)).toEqual(['proj', 'sub', 'c.txt', 'd.txt', 'a.txt', 'b.txt']);
  });

  it('gives an empty folder a single node', () => {
    const layout = layoutFolderTree(buildFolderTree([], '/empty', 'empty'));
    expect(layout.nodes).toHaveLength(1);
    expect(layout.nodes[0]).toMatchObject({ x: 0, y: 0, parentPath: null });
  });
});
