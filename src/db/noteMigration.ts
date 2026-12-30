import type { SqlDb } from './types';

interface TableInfoRow {
  name: string;
  notnull: number;
}

/**
 * Notes used to belong to exactly one node and had no position. They are now
 * canvas cards that can be detached and moved, so they need a project id and
 * their own coordinates. SQLite cannot drop the NOT NULL on node_id in place;
 * rebuild the table once when the old shape is detected.
 */
export async function migrateNoteCanvasSchema(db: SqlDb): Promise<void> {
  const columns = await db.select<TableInfoRow[]>('PRAGMA table_info(node_notes)');
  const names = new Set(columns.map((column) => column.name));
  const ownerColumn = columns.find((column) => column.name === 'node_id');
  const needsRebuild =
    !names.has('project_id') ||
    !names.has('x') ||
    !names.has('y') ||
    !names.has('owner_label') ||
    ownerColumn?.notnull === 1;
  if (!needsRebuild) return;

  const projectExpr = names.has('project_id')
    ? 'COALESCE(n.project_id, node.project_id)'
    : 'node.project_id';
  const xExpr = names.has('x') ? 'n.x' : 'NULL';
  const yExpr = names.has('y') ? 'n.y' : 'NULL';
  const ownerLabelExpr = names.has('owner_label') ? 'n.owner_label' : "''";

  await db.execute('BEGIN IMMEDIATE');
  try {
    await db.execute('DROP TABLE IF EXISTS node_notes_migrated');
    await db.execute(
      `CREATE TABLE node_notes_migrated (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        node_id INTEGER REFERENCES nodes(id) ON DELETE CASCADE,
        title TEXT NOT NULL DEFAULT '',
        content_json TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        x REAL,
        y REAL,
        owner_label TEXT NOT NULL DEFAULT ''
      )`,
    );
    await db.execute(
      `INSERT INTO node_notes_migrated
         (id, project_id, node_id, title, content_json, sort_order, created_at, updated_at,
          x, y, owner_label)
       SELECT n.id, ${projectExpr}, n.node_id, n.title, n.content_json, n.sort_order,
              n.created_at, n.updated_at, ${xExpr}, ${yExpr}, ${ownerLabelExpr}
       FROM node_notes n
       LEFT JOIN nodes node ON node.id = n.node_id`,
    );
    await db.execute('DROP TABLE node_notes');
    await db.execute('ALTER TABLE node_notes_migrated RENAME TO node_notes');
    await db.execute(
      'CREATE INDEX IF NOT EXISTS idx_node_notes_project_id ON node_notes(project_id)',
    );
    await db.execute('CREATE INDEX IF NOT EXISTS idx_node_notes_node_id ON node_notes(node_id)');
    await db.execute('COMMIT');
  } catch (error) {
    await db.execute('ROLLBACK').catch(() => undefined);
    throw error;
  }
}
