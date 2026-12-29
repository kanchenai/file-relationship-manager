import type { Edge, Node } from '@xyflow/react';
import { PARENT_DEFAULT_HEIGHT, PARENT_DEFAULT_WIDTH } from './layout';
import type { EdgeRecord, NodeRecord } from './types';

export type FileNodeData = {
  record: NodeRecord;
};

export type FileFlowNode = Node<FileNodeData, 'file' | 'parent'>;

export type LinkEdgeData = {
  label: string;
};

export type LinkFlowEdge = Edge<LinkEdgeData, 'link'>;

export function toFlowNode(record: NodeRecord): FileFlowNode {
  const parentId = record.parentId !== null ? String(record.parentId) : undefined;
  if (record.nodeType === 'parent') {
    const width = record.width ?? PARENT_DEFAULT_WIDTH;
    const height = record.height ?? PARENT_DEFAULT_HEIGHT;
    return {
      id: String(record.id),
      type: 'parent',
      position: { x: record.x, y: record.y },
      width,
      height,
      style: { width, height },
      parentId,
      data: { record },
    };
  }
  return {
    id: String(record.id),
    type: 'file',
    position: { x: record.x, y: record.y },
    parentId,
    data: { record },
  };
}

export function toFlowEdge(record: EdgeRecord): LinkFlowEdge {
  return {
    id: String(record.id),
    source: String(record.source),
    target: String(record.target),
    sourceHandle: record.sourceHandle ?? undefined,
    targetHandle: record.targetHandle ?? undefined,
    type: 'link',
    data: { label: record.label },
  };
}
