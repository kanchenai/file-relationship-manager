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
    content TEXT NOT NULL DEFAULT '',
    is_text INTEGER NOT NULL DEFAULT 0,
    is_link INTEGER NOT NULL DEFAULT 0,
    missing INTEGER NOT NULL DEFAULT 0,
    collapsed INTEGER NOT NULL DEFAULT 0,
    parent_label TEXT NOT NULL DEFAULT '',
    UNIQUE(project_id, path)
  )`,
  `CREATE TABLE IF NOT EXISTS node_versions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    node_id INTEGER NOT NULL REFERENCES nodes(id) ON DELETE CASCADE,
    path TEXT NOT NULL,
    name TEXT NOT NULL,
    extension TEXT NOT NULL DEFAULT '',
    origin TEXT NOT NULL CHECK (origin IN ('project', 'external')),
    size INTEGER,
    mtime INTEGER,
    missing INTEGER NOT NULL DEFAULT 0,
    version_date TEXT,
    sort_order INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    UNIQUE(project_id, path)
  )`,
  `CREATE TABLE IF NOT EXISTS node_notes (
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
  `CREATE INDEX IF NOT EXISTS idx_node_versions_project_id ON node_versions(project_id)`,
  `CREATE INDEX IF NOT EXISTS idx_node_versions_node_id ON node_versions(node_id)`,
  `CREATE INDEX IF NOT EXISTS idx_node_versions_node_order ON node_versions(node_id, sort_order)`,
  `CREATE INDEX IF NOT EXISTS idx_edges_project_id ON edges(project_id)`,
  `CREATE INDEX IF NOT EXISTS idx_node_notes_node_id ON node_notes(node_id)`,
  `CREATE TABLE IF NOT EXISTS note_edges (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    source_kind TEXT NOT NULL CHECK (source_kind IN ('node', 'note')),
    source_id INTEGER NOT NULL,
    target_kind TEXT NOT NULL CHECK (target_kind IN ('node', 'note')),
    target_id INTEGER NOT NULL,
    source_handle TEXT,
    target_handle TEXT,
    label TEXT NOT NULL DEFAULT '',
    CHECK (source_kind = 'note' OR target_kind = 'note'),
    CHECK (source_kind <> target_kind OR source_id <> target_id),
    UNIQUE(project_id, source_kind, source_id, target_kind, target_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_note_edges_project_id ON note_edges(project_id)`,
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
  { name: 'is_text', definition: 'INTEGER NOT NULL DEFAULT 0' },
  { name: 'is_link', definition: 'INTEGER NOT NULL DEFAULT 0' },
  { name: 'content', definition: "TEXT NOT NULL DEFAULT ''" },
];

export function nodeColumnMigrationStatements(existingColumns: Iterable<string>): string[] {
  const existing = new Set(existingColumns);
  return NODE_COLUMN_MIGRATIONS.filter((column) => !existing.has(column.name)).map(
    (column) => `ALTER TABLE nodes ADD COLUMN ${column.name} ${column.definition}`,
  );
}
