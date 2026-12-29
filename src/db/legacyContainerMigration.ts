import { edgePairKey } from '../lib/edges';
import { migrateLegacyContainment } from '../lib/legacyContainment';
import type { SqlDb } from './types';

interface LegacyNodeRow {
  id: number;
  projectId: number;
  parentId: number | null;
  x: number;
  y: number;
}

interface ExistingEdgeRow {
  projectId: number;
  source: number;
  target: number;
}

/**
 * Pre-hierarchy builds stored old-style containers as parent_id plus relative
 * positions. That model was removed; convert any leftover rows to ordinary
 * edges and absolute positions exactly once. New ownership rows are never
 * passed to this function because the database records a migration marker
 * before ownership features are used.
 */
export async function migrateLegacyContainers(db: SqlDb): Promise<void> {
  const rows = await db.select<LegacyNodeRow[]>(
    `SELECT id, project_id AS projectId, parent_id AS parentId, x, y FROM nodes`,
  );
  if (!rows.some((row) => row.parentId !== null)) return;

  const migration = migrateLegacyContainment(
    rows.map((row) => ({
      id: Number(row.id),
      parentId: row.parentId === null ? null : Number(row.parentId),
      x: Number(row.x),
      y: Number(row.y),
    })),
  );
  if (migration.nodes.length === 0) return;

  const byId = new Map(rows.map((row) => [Number(row.id), row]));
  const existingRows = await db.select<ExistingEdgeRow[]>(
    `SELECT project_id AS projectId, source_node_id AS source, target_node_id AS target FROM edges`,
  );
  const existing = new Set(
    existingRows.map(
      (row) => `${Number(row.projectId)}:${edgePairKey(Number(row.source), Number(row.target))}`,
    ),
  );

  for (const link of migration.edges) {
    const parent = byId.get(link.parentId);
    const child = byId.get(link.childId);
    if (!parent || !child || Number(parent.projectId) !== Number(child.projectId)) continue;
    const projectId = Number(parent.projectId);
    const pairKey = `${projectId}:${edgePairKey(link.parentId, link.childId)}`;
    if (existing.has(pairKey)) continue;

    let source = link.parentId;
    let target = link.childId;
    let sourceHandle = 'right';
    let targetHandle = 'left';
    if (source > target) {
      [source, target] = [target, source];
      [sourceHandle, targetHandle] = [targetHandle, sourceHandle];
    }
    await db.execute(
      `INSERT OR IGNORE INTO edges
         (project_id, source_node_id, target_node_id, source_handle, target_handle, label)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [projectId, source, target, sourceHandle, targetHandle, ''],
    );
    existing.add(pairKey);
  }

  for (const update of migration.nodes) {
    await db.execute(
      "UPDATE nodes SET x = $1, y = $2, parent_id = NULL, parent_label = '' WHERE id = $3",
      [update.x, update.y, update.id],
    );
  }
}
