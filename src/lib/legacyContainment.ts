import type { NodeRecord } from './types';

export interface LegacyNodeUpdate {
  id: number;
  x: number;
  y: number;
}

export interface LegacyEdgeLink {
  parentId: number;
  childId: number;
}

export interface LegacyContainmentMigration {
  /** Nodes that used to have a parentId: new absolute positions. */
  nodes: LegacyNodeUpdate[];
  /** parent_id links that become edges. */
  edges: LegacyEdgeLink[];
}

/**
 * Old versions represented parent/child by containment (parent_id + relative
 * positions). The current model uses ordinary nodes connected by edges, so
 * convert each link into an edge and make positions absolute.
 */
export function migrateLegacyContainment(
  nodes: Array<Pick<NodeRecord, 'id' | 'parentId' | 'x' | 'y'>>,
): LegacyContainmentMigration {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const memo = new Map<number, { x: number; y: number }>();

  const resolve = (id: number, seen: Set<number>): { x: number; y: number } => {
    const cached = memo.get(id);
    if (cached) return cached;
    const node = byId.get(id);
    if (!node) return { x: 0, y: 0 };

    let base = { x: 0, y: 0 };
    if (node.parentId !== null && byId.has(node.parentId) && !seen.has(node.parentId)) {
      const nextSeen = new Set(seen);
      nextSeen.add(node.parentId);
      base = resolve(node.parentId, nextSeen);
    }
    const point = { x: base.x + node.x, y: base.y + node.y };
    memo.set(id, point);
    return point;
  };

  const nodeUpdates: LegacyNodeUpdate[] = [];
  const edges: LegacyEdgeLink[] = [];
  for (const node of nodes) {
    if (node.parentId === null) continue;
    const point = resolve(node.id, new Set([node.id]));
    nodeUpdates.push({ id: node.id, x: point.x, y: point.y });
    if (node.parentId !== node.id && byId.has(node.parentId)) {
      edges.push({ parentId: node.parentId, childId: node.id });
    }
  }
  return { nodes: nodeUpdates, edges };
}
