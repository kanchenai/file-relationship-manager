import type { Edge, Node } from '@xyflow/react';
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
  if (record.nodeType === 'parent') {
    return {
      id: String(record.id),
      type: 'parent',
      position: { x: record.x, y: record.y },
      data: { record },
    };
  }
  return {
    id: String(record.id),
    type: 'file',
    position: { x: record.x, y: record.y },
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
