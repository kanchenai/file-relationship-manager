import { compareNames } from './fileTree';
import {
  FILE_NODE_HEIGHT_ESTIMATE,
  FILE_NODE_WIDTH,
  PARENT_NODE_HEIGHT_ESTIMATE,
  TREE_HORIZONTAL_GAP,
  TREE_VERTICAL_GAP,
} from './layout';
import { dirname, extensionOf, normalizeSlashes } from './paths';
import type { ScanEntry } from './types';

export interface FolderLayoutItem {
  kind: 'file' | 'parent';
  path: string;
  name: string;
  extension: string;
  size: number | null;
  mtime: number | null;
  children: FolderLayoutItem[];
}

export interface PlacedFolderNode {
  kind: 'file' | 'parent';
  path: string;
  name: string;
  extension: string;
  size: number | null;
  mtime: number | null;
  x: number;
  y: number;
  width: number;
  height: number;
  parentPath: string | null;
}

export interface FolderExpansionLayout {
  /** Parents always appear before their children. */
  nodes: PlacedFolderNode[];
  width: number;
  height: number;
}

/**
 * Turn a scan of a folder (as returned by scan_folder) into a nested tree with
 * the folder itself as the root parent.
 */
export function buildFolderTree(
  entries: ScanEntry[],
  rootPath: string,
  rootName: string,
): FolderLayoutItem {
  const root: FolderLayoutItem = {
    kind: 'parent',
    path: rootPath,
    name: rootName,
    extension: '',
    size: null,
    mtime: null,
    children: [],
  };
  const byPath = new Map<string, FolderLayoutItem>();
  byPath.set(normalizeSlashes(rootPath), root);

  const items = entries.map((entry) => {
    const item: FolderLayoutItem = {
      kind: entry.isDir ? 'parent' : 'file',
      path: entry.path,
      name: entry.name,
      extension: entry.isDir ? '' : extensionOf(entry.path),
      size: entry.isDir ? null : entry.size,
      mtime: entry.mtime,
      children: [],
    };
    byPath.set(normalizeSlashes(entry.path), item);
    return item;
  });

  entries.forEach((entry, index) => {
    const parent = byPath.get(normalizeSlashes(dirname(entry.path)));
    (parent ?? root).children.push(items[index]);
  });

  const sortRecursively = (item: FolderLayoutItem) => {
    item.children.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'parent' ? -1 : 1;
      return compareNames(a.name, b.name);
    });
    for (const child of item.children) sortRecursively(child);
  };
  sortRecursively(root);
  return root;
}

export function countFolderNodes(item: FolderLayoutItem): number {
  return 1 + item.children.reduce((sum, child) => sum + countFolderNodes(child), 0);
}

function nodeHeight(item: FolderLayoutItem): number {
  return item.kind === 'parent' ? PARENT_NODE_HEIGHT_ESTIMATE : FILE_NODE_HEIGHT_ESTIMATE;
}

function blockHeight(item: FolderLayoutItem): number {
  if (item.children.length === 0) return nodeHeight(item);
  const childrenHeight =
    item.children.reduce((sum, child) => sum + blockHeight(child), 0) +
    TREE_VERTICAL_GAP * (item.children.length - 1);
  return Math.max(nodeHeight(item), childrenHeight);
}

/**
 * Lay the tree out left-to-right: each depth is one column, children are
 * stacked vertically and parents are centred on their children's block.
 * Returns absolute positions and parent/child links (edges are created by the
 * caller from `parentPath`).
 */
export function layoutFolderTree(root: FolderLayoutItem): FolderExpansionLayout {
  const nodes: PlacedFolderNode[] = [];
  let maxX = FILE_NODE_WIDTH;
  let maxY = nodeHeight(root);

  const place = (item: FolderLayoutItem, depth: number, topY: number, parentPath: string | null) => {
    const height = nodeHeight(item);
    const totalHeight = blockHeight(item);
    const x = depth * (FILE_NODE_WIDTH + TREE_HORIZONTAL_GAP);
    const y = topY + (totalHeight - height) / 2;
    nodes.push({
      kind: item.kind,
      path: item.path,
      name: item.name,
      extension: item.extension,
      size: item.size,
      mtime: item.mtime,
      x,
      y,
      width: FILE_NODE_WIDTH,
      height,
      parentPath,
    });
    maxX = Math.max(maxX, x + FILE_NODE_WIDTH);
    maxY = Math.max(maxY, y + height);

    if (item.children.length > 0) {
      let cursor = topY;
      for (const child of item.children) {
        place(child, depth + 1, cursor, item.path);
        cursor += blockHeight(child) + TREE_VERTICAL_GAP;
      }
    }
  };

  place(root, 0, 0, null);
  return { nodes, width: maxX, height: maxY };
}
