import { wouldCreateCycle } from './hierarchy';
import { isFileLikeNode, isOrdinaryNode } from './nodeKind';
import type { NodeRecord } from './types';

type RelationshipNode = Pick<NodeRecord, 'id' | 'nodeType' | 'isText' | 'parentId'>;

export interface OwnershipCandidate {
  parentId: number;
  childId: number;
}

/**
 * A new line defaults to ownership only when it is drawn from an ordinary node
 * to an unowned file-like node. Everything else starts as an ordinary relation
 * and can be changed later from the edge menu.
 */
export function defaultsToOwnership(
  source: Pick<NodeRecord, 'nodeType' | 'isText'>,
  target: Pick<NodeRecord, 'nodeType' | 'isText' | 'parentId'>,
): boolean {
  return isOrdinaryNode(source) && isFileLikeNode(target) && target.parentId === null;
}

/**
 * All valid ownership directions for an ordinary relation. The would-be child
 * must currently be unowned, and converting must not introduce a cycle.
 */
export function getOwnershipCandidates(
  first: RelationshipNode,
  second: RelationshipNode,
  nodes: NodeRecord[],
): OwnershipCandidate[] {
  if (first.id === second.id) return [];
  const candidates: OwnershipCandidate[] = [];
  if (
    isOrdinaryNode(first) &&
    second.parentId !== first.id &&
    !wouldCreateCycle(nodes, second.id, first.id)
  ) {
    candidates.push({ parentId: first.id, childId: second.id });
  }
  if (
    isOrdinaryNode(second) &&
    first.parentId !== second.id &&
    !wouldCreateCycle(nodes, first.id, second.id)
  ) {
    candidates.push({ parentId: second.id, childId: first.id });
  }
  return candidates;
}
