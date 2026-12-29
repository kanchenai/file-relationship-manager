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
    path TEXT NOT NULL,
    origin TEXT NOT NULL CHECK (origin IN ('project', 'external')),
    name TEXT NOT NULL,
    extension TEXT NOT NULL DEFAULT '',
    size INTEGER,
    mtime INTEGER,
    x REAL NOT NULL,
    y REAL NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    missing INTEGER NOT NULL DEFAULT 0,
    UNIQUE(project_id, path)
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
];
