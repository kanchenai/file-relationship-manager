import type { Edge, Node } from '@xyflow/react';
import type { EdgeRecord, NoteEdgeRecord, NoteRecord, NodeRecord } from './types';

export type FileNodeData = {
  record: NodeRecord;
};

export type FileFlowNode = Node<FileNodeData, 'file' | 'parent' | 'text'>;

export type LinkEdgeData = {
  label: string;
  kind: 'relation' | 'hierarchy' | 'noteOwner' | 'noteRelation';
};

export type LinkFlowEdge = Edge<LinkEdgeData, 'link'>;

export type NoteNodeData = {
  note: NoteRecord;
};

export type NoteFlowNode = Node<NoteNodeData, 'note'>;

/** Every node-like entity rendered by React Flow: real nodes plus note cards. */
export type CanvasFlowNode = FileFlowNode | NoteFlowNode;

const HIERARCHY_EDGE_PREFIX = 'hierarchy:';
const NOTE_NODE_PREFIX = 'note:';
const NOTE_OWNER_EDGE_PREFIX = 'note-owner:';
const NOTE_EDGE_PREFIX = 'note-edge:';

export function noteNodeId(id: number): string {
  return `${NOTE_NODE_PREFIX}${id}`;
}

export function parseNoteNodeId(id: string): number | null {
  if (!id.startsWith(NOTE_NODE_PREFIX)) return null;
  const match = id.slice(NOTE_NODE_PREFIX.length).match(/^(\d+)$/);
  return match ? Number(match[1]) : null;
}

export function isNoteNodeId(id: string): boolean {
  return parseNoteNodeId(id) !== null;
}

export function toFlowNode(record: NodeRecord): FileFlowNode {
  if (record.isText) {
    return {
      id: String(record.id),
      type: 'text',
      position: { x: record.x, y: record.y },
      zIndex: 2,
      data: { record },
    };
  }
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

export function toNoteFlowNode(
  note: NoteRecord,
  position: { x: number; y: number },
  hidden: boolean,
  selected = false,
): NoteFlowNode {
  return {
    id: noteNodeId(note.id),
    type: 'note',
    position,
    zIndex: 1,
    hidden,
    selected,
    selectable: true,
    draggable: true,
    connectable: true,
    deletable: false,
    focusable: true,
    data: { note },
  };
}

/** The solid ownership connector from a note card to its node. */
export function toNoteOwnerEdge(owner: FileFlowNode, note: NoteFlowNode): LinkFlowEdge {
  const noteToRight = note.position.x >= owner.position.x;
  return {
    id: `${NOTE_OWNER_EDGE_PREFIX}${note.data.note.id}`,
    source: owner.id,
    target: note.id,
    sourceHandle: noteToRight ? 'right' : 'left',
    targetHandle: noteToRight ? 'left' : 'right',
    type: 'link',
    className: 'hierarchy-edge note-owner-edge',
    data: { label: note.data.note.ownerLabel, kind: 'noteOwner' },
    selectable: true,
    deletable: true,
    focusable: true,
  };
}

export function noteFlowId(kind: 'node' | 'note', id: number): string {
  return kind === 'note' ? noteNodeId(id) : String(id);
}

export function toNoteRelationEdge(record: NoteEdgeRecord): LinkFlowEdge {
  return {
    id: `${NOTE_EDGE_PREFIX}${record.id}`,
    source: noteFlowId(record.sourceKind, record.sourceId),
    target: noteFlowId(record.targetKind, record.targetId),
    sourceHandle: record.sourceHandle ?? undefined,
    targetHandle: record.targetHandle ?? undefined,
    type: 'link',
    className: 'note-relation-edge',
    data: { label: record.label, kind: 'noteRelation' },
    selectable: true,
    deletable: true,
    focusable: true,
  };
}

export function parseNoteOwnerEdgeId(edgeId: string): number | null {
  if (!edgeId.startsWith(NOTE_OWNER_EDGE_PREFIX)) return null;
  const match = edgeId.slice(NOTE_OWNER_EDGE_PREFIX.length).match(/^(\d+)$/);
  return match ? Number(match[1]) : null;
}

export function parseNoteRelationEdgeId(edgeId: string): number | null {
  if (!edgeId.startsWith(NOTE_EDGE_PREFIX)) return null;
  const match = edgeId.slice(NOTE_EDGE_PREFIX.length).match(/^(\d+)$/);
  return match ? Number(match[1]) : null;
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
    selectable: true,
    deletable: true,
    focusable: true,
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
