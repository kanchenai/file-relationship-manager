import { isOrdinaryNode } from './nodeKind';
import type { NodeRecord } from './types';

type HierarchyNode = Pick<NodeRecord, 'id' | 'parentId' | 'nodeType' | 'collapsed'>;

export function canNodeBeParent(
  node: Pick<NodeRecord, 'nodeType' | 'isText'>,
): boolean {
  return isOrdinaryNode(node);
}

export function buildChildrenMap(nodes: HierarchyNode[]): Map<number, number[]> {
  const children = new Map<number, number[]>();
  for (const node of nodes) {
    if (node.parentId === null) continue;
    const list = children.get(node.parentId);
    if (list) list.push(node.id);
    else children.set(node.parentId, [node.id]);
  }
  return children;
}

export function getChildrenIds(nodes: HierarchyNode[], parentId: number): number[] {
  return nodes.filter((node) => node.parentId === parentId).map((node) => node.id);
}

/** All descendants below `nodeId`, excluding the node itself. */
export function getDescendantIds(nodes: HierarchyNode[], nodeId: number): number[] {
  const children = buildChildrenMap(nodes);
  const result: number[] = [];
  const seen = new Set<number>([nodeId]);
  const stack = [...(children.get(nodeId) ?? [])];
  while (stack.length > 0) {
    const id = stack.pop();
    if (id === undefined || seen.has(id)) continue;
    seen.add(id);
    result.push(id);
    for (const childId of children.get(id) ?? []) {
      if (!seen.has(childId)) stack.push(childId);
    }
  }
  return result;
}

export function getAncestorIds(nodes: HierarchyNode[], nodeId: number): number[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const result: number[] = [];
  const seen = new Set<number>([nodeId]);
  let current = byId.get(nodeId);
  while (current?.parentId !== null && current?.parentId !== undefined) {
    const parentId = current.parentId;
    if (seen.has(parentId)) break;
    seen.add(parentId);
    result.push(parentId);
    current = byId.get(parentId);
  }
  return result;
}

export function wouldCreateCycle(
  nodes: HierarchyNode[],
  nodeId: number,
  parentId: number | null,
): boolean {
  if (parentId === null) return false;
  return parentId === nodeId || getDescendantIds(nodes, nodeId).includes(parentId);
}

/** IDs of nodes currently hidden because an ancestor is collapsed. */
export function getHiddenNodeIds(nodes: HierarchyNode[]): Set<number> {
  const hidden = new Set<number>();
  for (const node of nodes) {
    if (!node.collapsed) continue;
    for (const descendantId of getDescendantIds(nodes, node.id)) {
      hidden.add(descendantId);
    }
  }
  return hidden;
}

export function idsWithChildren(nodes: HierarchyNode[]): Set<number> {
  return new Set(
    nodes
      .filter((node) => node.parentId !== null)
      .map((node) => node.parentId as number),
  );
}
