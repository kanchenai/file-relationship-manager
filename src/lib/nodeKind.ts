import type { NodeRecord } from './types';

/** Placeholder path for manually created ordinary/text nodes not backed by a folder. */
export const SYNTHETIC_NODE_PATH_PREFIX = '__parent__:';

export function isSyntheticNodePath(path: string): boolean {
  return path.startsWith(SYNTHETIC_NODE_PATH_PREFIX);
}

/** Ordinary nodes: manually created groups and nodes created from dropped folders. */
export function isOrdinaryNode(
  record: Pick<NodeRecord, 'nodeType' | 'isText'>,
): boolean {
  return record.nodeType === 'parent' && !record.isText;
}

/** File, image, and text nodes; text nodes are file-like for ownership rules. */
export function isFileLikeNode(
  record: Pick<NodeRecord, 'nodeType' | 'isText'>,
): boolean {
  return record.isText || record.nodeType === 'file';
}

/** Content-bearing text nodes. They are file-like (node_type='file'). */
export function isTextContentNode(record: Pick<NodeRecord, 'isText'>): boolean {
  return record.isText;
}

export function nodeKindLabel(
  record: Pick<NodeRecord, 'nodeType' | 'isText' | 'origin'>,
): string {
  if (record.isText) return '文本节点';
  if (record.nodeType === 'file') {
    return record.origin === 'external' ? '外部文件' : '文件';
  }
  return '普通节点';
}
