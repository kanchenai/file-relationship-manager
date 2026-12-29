import { compareNames } from './fileTree';
import {
  FILE_NODE_HEIGHT_ESTIMATE,
  FILE_NODE_WIDTH,
  PARENT_GAP,
  PARENT_HEADER_HEIGHT,
  PARENT_MAX_COLUMNS,
  PARENT_MIN_HEIGHT,
  PARENT_MIN_WIDTH,
  PARENT_PADDING,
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

export interface PositionedFolderNode extends FolderLayoutItem {
  kind: 'file' | 'parent';
  x: number;
  y: number;
  width: number;
  height: number;
  children: PositionedFolderNode[];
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

/**
 * Assign sizes and relative positions bottom-up. Files use a fixed width and an
 * estimated height; each parent wraps its direct children in up to 3 columns.
 */
export function layoutFolderTree(item: FolderLayoutItem): PositionedFolderNode {
  if (item.kind === 'file') {
    return {
      ...item,
      kind: 'file',
      x: 0,
      y: 0,
      width: FILE_NODE_WIDTH,
      height: FILE_NODE_HEIGHT_ESTIMATE,
      children: [],
    };
  }

  const children = item.children.map(layoutFolderTree);
  if (children.length === 0) {
    return {
      ...item,
      kind: 'parent',
      x: 0,
      y: 0,
      width: PARENT_MIN_WIDTH,
      height: PARENT_MIN_HEIGHT,
      children: [],
    };
  }

  const columns = Math.min(PARENT_MAX_COLUMNS, children.length);
  const rows = Math.ceil(children.length / columns);
  const columnWidths = Array.from({ length: columns }, () => 0);
  const rowHeights = Array.from({ length: rows }, () => 0);
  children.forEach((child, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    columnWidths[column] = Math.max(columnWidths[column], child.width);
    rowHeights[row] = Math.max(rowHeights[row], child.height);
  });

  const contentWidth =
    columnWidths.reduce((sum, width) => sum + width, 0) + PARENT_GAP * (columns - 1);
  const contentHeight =
    rowHeights.reduce((sum, height) => sum + height, 0) + PARENT_GAP * (rows - 1);
  const width = Math.max(PARENT_MIN_WIDTH, PARENT_PADDING * 2 + contentWidth);
  const height = Math.max(
    PARENT_MIN_HEIGHT,
    PARENT_HEADER_HEIGHT + PARENT_PADDING * 2 + contentHeight,
  );

  const positionedChildren = children.map((child, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    const x =
      PARENT_PADDING +
      columnWidths.slice(0, column).reduce((sum, itemWidth) => sum + itemWidth, 0) +
      PARENT_GAP * column;
    const y =
      PARENT_HEADER_HEIGHT +
      PARENT_PADDING +
      rowHeights.slice(0, row).reduce((sum, itemHeight) => sum + itemHeight, 0) +
      PARENT_GAP * row;
    return { ...child, x, y };
  });

  return { ...item, kind: 'parent', x: 0, y: 0, width, height, children: positionedChildren };
}
