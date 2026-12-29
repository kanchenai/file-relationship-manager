import type { Edge, Node } from '@xyflow/react';
import type { EdgeRecord, NodeRecord } from './types';

export type FileNodeData = {
  record: NodeRecord;
};

export type FileFlowNode = Node<FileNodeData, 'file' | 'parent'>;

export type LinkEdgeData = {
  label: string;
  kind: 'relation' | 'hierarchy';
};

export type LinkFlowEdge = Edge<LinkEdgeData, 'link'>;

const HIERARCHY_EDGE_PREFIX = 'hierarchy:';

export function toFlowNode(record: NodeRecord): FileFlowNode {
  if (record.nodeType === 'parent') {
    return {
      id: String(record.id),
      type: 'parent',
      position: { x: record.x, y: record.y },
      zIndex: 2,
      data: { record },
    };
  }
  return {
    id: String(record.id),
    type: 'file',
    position: { x: record.x, y: record.y },
    zIndex: 2,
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
    data: { label: record.label, kind: 'relation' },
  };
}

/** A generated solid connector for a single-parent ownership relation. */
export function toHierarchyEdge(parent: FileFlowNode, child: FileFlowNode): LinkFlowEdge {
  const childToRight = child.position.x >= parent.position.x;
  return {
    id: `${HIERARCHY_EDGE_PREFIX}${parent.id}->${child.id}`,
    source: parent.id,
    target: child.id,
    sourceHandle: childToRight ? 'right' : 'left',
    targetHandle: childToRight ? 'left' : 'right',
    type: 'link',
    className: 'hierarchy-edge',
    data: { label: child.data.record.parentLabel, kind: 'hierarchy' },
    selectable: false,
    deletable: false,
    focusable: false,
  };
}

export function parseHierarchyEdgeId(
  edgeId: string,
): { parentId: number; childId: number } | null {
  if (!edgeId.startsWith(HIERARCHY_EDGE_PREFIX)) return null;
  const match = edgeId.slice(HIERARCHY_EDGE_PREFIX.length).match(/^(\d+)->(\d+)$/);
  if (!match) return null;
  return { parentId: Number(match[1]), childId: Number(match[2]) };
}
