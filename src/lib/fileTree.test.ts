import { describe, expect, it } from 'vitest';
import { buildFileTree, filterTree } from './fileTree';
import type { ScanEntry, TreeNode } from './types';

function dir(path: string, name: string): ScanEntry {
  return { path, name, isDir: true, size: null, mtime: null };
}

function file(path: string, name: string): ScanEntry {
  return { path, name, isDir: false, size: 10, mtime: 1 };
}

const entries: ScanEntry[] = [
  dir('/proj/src', 'src'),
  file('/proj/src/a.ts', 'a.ts'),
  dir('/proj/src/utils', 'utils'),
  file('/proj/src/utils/b.ts', 'b.ts'),
  file('/proj/README.md', 'README.md'),
  file('/proj/image.png', 'image.png'),
  dir('/proj/docs', 'docs'),
  file('/proj/docs/spec.md', 'spec.md'),
];

function names(nodes: TreeNode[]): string[] {
  return nodes.map((node) => node.name);
}

describe('buildFileTree', () => {
  it('nests children under their directories and sorts dirs before files', () => {
    const tree = buildFileTree(entries);
    expect(names(tree)).toEqual(['docs', 'src', 'image.png', 'README.md']);

    const docs = tree.find((node) => node.name === 'docs');
    expect(docs?.children.map((node) => node.name)).toEqual(['spec.md']);

    const src = tree.find((node) => node.name === 'src');
    expect(names(src?.children ?? [])).toEqual(['utils', 'a.ts']);
    expect(names(src?.children.find((node) => node.name === 'utils')?.children ?? [])).toEqual([
      'b.ts',
    ]);
  });

  it('keeps empty directories', () => {
    const tree = buildFileTree([dir('/proj/empty', 'empty')]);
    expect(tree).toHaveLength(1);
    expect(tree[0].children).toEqual([]);
  });

  it('sorts numerically', () => {
    const tree = buildFileTree([
      file('/proj/file10.txt', 'file10.txt'),
      file('/proj/file2.txt', 'file2.txt'),
      file('/proj/file1.txt', 'file1.txt'),
    ]);
    expect(names(tree)).toEqual(['file1.txt', 'file2.txt', 'file10.txt']);
  });
});

describe('filterTree', () => {
  it('returns the whole tree for an empty query', () => {
    const tree = buildFileTree(entries);
    expect(filterTree(tree, '  ')).toBe(tree);
  });

  it('keeps ancestors of matching files', () => {
    const filtered = filterTree(buildFileTree(entries), 'spec');
    expect(names(filtered)).toEqual(['docs']);
    expect(names(filtered[0].children)).toEqual(['spec.md']);
  });

  it('keeps the whole subtree when a directory name matches', () => {
    const filtered = filterTree(buildFileTree(entries), 'src');
    expect(names(filtered)).toEqual(['src']);
    expect(names(filtered[0].children)).toEqual(['utils', 'a.ts']);
  });

  it('matches case-insensitively', () => {
    const filtered = filterTree(buildFileTree(entries), 'README');
    expect(names(filtered)).toEqual(['README.md']);
  });

  it('drops everything when nothing matches', () => {
    expect(filterTree(buildFileTree(entries), 'zzz')).toEqual([]);
  });
});
