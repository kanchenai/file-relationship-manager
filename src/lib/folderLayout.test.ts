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
  it('nests scan entries under folder nodes with the root as a parent', () => {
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
  it('lays children out in up to three columns and sizes parents around them', () => {
    const laidOut = layoutFolderTree(buildFolderTree(entries, '/proj', 'proj'));
    expect(laidOut.width).toBe(992);
    expect(laidOut.height).toBe(370);

    const [sub, a, b] = laidOut.children;
    expect(sub).toMatchObject({ x: 16, y: 84, width: 488, height: 270 });
    expect(a).toMatchObject({ x: 520, y: 84, width: 220, height: 170 });
    expect(b).toMatchObject({ x: 756, y: 84 });

    expect(sub.children[0]).toMatchObject({ x: 16, y: 84 });
    expect(sub.children[1]).toMatchObject({ x: 252, y: 84 });
  });

  it('gives an empty folder the minimum size', () => {
    const laidOut = layoutFolderTree(buildFolderTree([], '/empty', 'empty'));
    expect(laidOut).toMatchObject({ width: 320, height: 220, children: [] });
  });
});
