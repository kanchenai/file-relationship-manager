import type { SqlDb } from './types';

const MIGRATION_KEY = 'node_versions_initialized';

/**
 * Backfill one version row for every pre-existing disk file node. File nodes
 * created after this migration insert their initial version through the
 * repository layer.
 */
export async function migrateNodeVersions(db: SqlDb): Promise<void> {
  const marker = await db.select<Array<{ key: string }>>(
    'SELECT key FROM schema_meta WHERE key = $1',
    [MIGRATION_KEY],
  );
  if (marker.length > 0) return;

  const now = Date.now();
  await db.execute(
    `INSERT OR IGNORE INTO node_versions
       (project_id, node_id, path, name, extension, origin, size, mtime, missing,
        version_date, sort_order, created_at, updated_at)
     SELECT project_id, id, path, name, extension, origin, size, mtime, missing,
            NULL, 0, $1, $2
     FROM nodes
     WHERE node_type = 'file' AND is_text = 0`,
    [now, now],
  );
  await db.execute(
    'INSERT OR IGNORE INTO schema_meta (key, value) VALUES ($1, $2)',
    [MIGRATION_KEY, '1'],
  );
}
