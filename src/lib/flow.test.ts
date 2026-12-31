import { describe, expect, it } from 'vitest';
import {
  noteNodeId,
  parseHierarchyEdgeId,
  parseNoteNodeId,
  parseNoteOwnerEdgeId,
  parseNoteRelationEdgeId,
  toFlowNode,
  toHierarchyEdge,
  toNoteFlowNode,
  toNoteOwnerEdge,
  toNoteRelationEdge,
} from './flow';
import type { NoteRecord, NodeRecord } from './types';

function node(
  partial: Partial<NodeRecord> & Pick<NodeRecord, 'id' | 'nodeType'>,
): NodeRecord {
  return {
    projectId: 1,
    path: `/proj/${partial.id}`,
    isText: false,
    isLink: false,
    origin: 'project',
    parentId: null,
    parentLabel: '',
    name: `node-${partial.id}`,
    extension: '',
    size: null,
    mtime: null,
    x: 0,
    y: 0,
    width: null,
    height: null,
    description: '',
    content: '',
    missing: false,
    collapsed: false,
    ...partial,
  };
}

describe('hierarchy edges', () => {
  it('renders a file-like text node with the dedicated text node type', () => {
    const textNode = toFlowNode(
      node({ id: 8, nodeType: 'file', isText: true }),
    );
    expect(textNode.type).toBe('text');
  });

  it('carries the child ownership label and parses its stable id', () => {
    const parent = toFlowNode(node({ id: 1, nodeType: 'parent' }));
    const child = toFlowNode(
      node({
        id: 2,
        nodeType: 'file',
        parentId: 1,
        parentLabel: '从属说明',
      }),
    );
    const edge = toHierarchyEdge(parent, child);
    expect(edge).toMatchObject({
      id: 'hierarchy:1->2',
      source: '1',
      target: '2',
      data: { kind: 'hierarchy', label: '从属说明' },
    });
    expect(parseHierarchyEdgeId(edge.id)).toEqual({ parentId: 1, childId: 2 });
    expect(parseHierarchyEdgeId('42')).toBeNull();
  });
});

function note(partial: Partial<NoteRecord> & { id: number }): NoteRecord {
  return {
    projectId: 1,
    nodeId: null,
    ownerLabel: '',
    title: '',
    content: { version: 1, kind: 'text', text: '' },
    sortOrder: 0,
    createdAt: 1,
    updatedAt: 1,
    x: null,
    y: null,
    ...partial,
  };
}

describe('note connectors', () => {
  it('builds stable note node ids and parses owner/relation edges', () => {
    const owner = toFlowNode(node({ id: 1, nodeType: 'parent' }));
    const noteNode = toNoteFlowNode(
      note({ id: 7, nodeId: 1, ownerLabel: '属于一', title: '说明', x: 40, y: 80 }),
      { x: 40, y: 80 },
      false,
      true,
    );
    expect(noteNode).toMatchObject({
      id: 'note:7',
      type: 'note',
      draggable: true,
      selected: true,
      selectable: true,
      hidden: false,
      position: { x: 40, y: 80 },
      data: { note: { id: 7 } },
    });
    expect(parseNoteNodeId(noteNodeId(7))).toBe(7);

    const ownerEdge = toNoteOwnerEdge(owner, noteNode);
    expect(ownerEdge.data).toEqual({ kind: 'noteOwner', label: '属于一' });
    expect(ownerEdge.className).toContain('note-owner-edge');
    expect(parseNoteOwnerEdgeId(ownerEdge.id)).toBe(7);

    const relationEdge = toNoteRelationEdge({
      id: 3,
      projectId: 1,
      sourceKind: 'node',
      sourceId: 1,
      targetKind: 'note',
      targetId: 7,
      sourceHandle: 'right',
      targetHandle: 'left',
      label: '关联',
    });
    expect(relationEdge).toMatchObject({
      id: 'note-edge:3',
      source: '1',
      target: 'note:7',
      data: { kind: 'noteRelation', label: '关联' },
    });
    expect(parseNoteRelationEdgeId(relationEdge.id)).toBe(3);
  });
});
