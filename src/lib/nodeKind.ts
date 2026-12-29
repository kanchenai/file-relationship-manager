import type { NodeRecord } from './types';

/** Placeholder path for manually created text nodes not backed by a folder. */
export const SYNTHETIC_NODE_PATH_PREFIX = '__parent__:';

export function isSyntheticNodePath(path: string): boolean {
  return path.startsWith(SYNTHETIC_NODE_PATH_PREFIX);
}

/** Non-file nodes: manual text nodes and nodes created from dropped folders. */
export function isTextNode(record: Pick<NodeRecord, 'nodeType'>): boolean {
  return record.nodeType !== 'file';
}
