export const SCHEMA_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    root_path TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS nodes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    node_type TEXT NOT NULL DEFAULT 'file' CHECK (node_type IN ('file', 'parent')),
    path TEXT NOT NULL,
    origin TEXT NOT NULL CHECK (origin IN ('project', 'external')),
    parent_id INTEGER REFERENCES nodes(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    extension TEXT NOT NULL DEFAULT '',
    size INTEGER,
    mtime INTEGER,
    x REAL NOT NULL,
    y REAL NOT NULL,
    width REAL,
    height REAL,
    description TEXT NOT NULL DEFAULT '',
    missing INTEGER NOT NULL DEFAULT 0,
    collapsed INTEGER NOT NULL DEFAULT 0,
    parent_label TEXT NOT NULL DEFAULT '',
    UNIQUE(project_id, path)
  )`,
  `CREATE TABLE IF NOT EXISTS node_notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    node_id INTEGER NOT NULL REFERENCES nodes(id) ON DELETE CASCADE,
    title TEXT NOT NULL DEFAULT '',
    content_json TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS schema_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS edges (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    source_node_id INTEGER NOT NULL REFERENCES nodes(id) ON DELETE CASCADE,
    target_node_id INTEGER NOT NULL REFERENCES nodes(id) ON DELETE CASCADE,
    source_handle TEXT,
    target_handle TEXT,
    label TEXT NOT NULL DEFAULT '',
    CHECK (source_node_id < target_node_id),
    UNIQUE(project_id, source_node_id, target_node_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_nodes_project_id ON nodes(project_id)`,
  `CREATE INDEX IF NOT EXISTS idx_edges_project_id ON edges(project_id)`,
  `CREATE INDEX IF NOT EXISTS idx_node_notes_node_id ON node_notes(node_id)`,
];

/**
 * Columns added after the first released schema. New databases get them from
 * the CREATE TABLE above; existing databases get them through ALTER TABLE so
 * user data survives the upgrade.
 */
export const NODE_COLUMN_MIGRATIONS: Array<{ name: string; definition: string }> = [
  { name: 'node_type', definition: "TEXT NOT NULL DEFAULT 'file'" },
  { name: 'parent_id', definition: 'INTEGER' },
  { name: 'width', definition: 'REAL' },
  { name: 'height', definition: 'REAL' },
  { name: 'collapsed', definition: 'INTEGER NOT NULL DEFAULT 0' },
  { name: 'parent_label', definition: "TEXT NOT NULL DEFAULT ''" },
];

export function nodeColumnMigrationStatements(existingColumns: Iterable<string>): string[] {
  const existing = new Set(existingColumns);
  return NODE_COLUMN_MIGRATIONS.filter((column) => !existing.has(column.name)).map(
    (column) => `ALTER TABLE nodes ADD COLUMN ${column.name} ${column.definition}`,
  );
}
