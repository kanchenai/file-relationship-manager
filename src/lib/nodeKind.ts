import type { NodeRecord } from './types';

/** Placeholder path for free nodes that are not backed by a folder or file. */
export const SYNTHETIC_NODE_PATH_PREFIX = '__parent__:';

export function isSyntheticNodePath(path: string): boolean {
  return path.startsWith(SYNTHETIC_NODE_PATH_PREFIX);
}

/** Nodes that do not need an associated file (folders and manual nodes). */
export function isFreeNode(record: Pick<NodeRecord, 'nodeType'>): boolean {
  return record.nodeType !== 'file';
}

/** A free node created by expanding a real folder on disk. */
export function isFolderNode(
  record: Pick<NodeRecord, 'nodeType' | 'path'>,
): boolean {
  return isFreeNode(record) && !isSyntheticNodePath(record.path);
}
