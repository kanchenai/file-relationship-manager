import type { SqlDb } from './types';

const MARKER = 'text_node_content_split_v1';
const DETACH_MARKER = 'text_node_source_detached_v1';

/**
 * Earlier builds stored a text node's content in `description`. Once the short
 * description was added below text nodes, content moved to its own column.
 */
export async function migrateTextNodeContent(db: SqlDb): Promise<void> {
  const marker = await db.select<Array<{ key: string }>>(
    'SELECT key FROM schema_meta WHERE key = $1',
    [MARKER],
  );
  if (marker.length > 0) return;

  await db.execute('BEGIN IMMEDIATE');
  try {
    await db.execute(
      "UPDATE nodes SET content = description, description = '' WHERE is_text = 1",
    );
    await db.execute(
      'INSERT OR IGNORE INTO schema_meta (key, value) VALUES ($1, $2)',
      [MARKER, '1'],
    );
    await db.execute('COMMIT');
  } catch (error) {
    await db.execute('ROLLBACK').catch(() => undefined);
    throw error;
  }
}

/**
 * Text nodes converted from dropped files used to keep the source path. They
 * are content nodes, not file nodes, and dragging the same file again must be
 * allowed, so old converted nodes are detached from their source paths.
 */
export async function migrateDetachedTextSources(db: SqlDb): Promise<void> {
  const marker = await db.select<Array<{ key: string }>>(
    'SELECT key FROM schema_meta WHERE key = $1',
    [DETACH_MARKER],
  );
  if (marker.length > 0) return;

  await db.execute('BEGIN IMMEDIATE');
  try {
    await db.execute(`
      UPDATE nodes
      SET
        path = '__parent__:detached-' || id || '-' || lower(hex(randomblob(6))),
        origin = 'project',
        size = NULL,
        mtime = NULL,
        missing = 0
      WHERE is_text = 1
        AND path NOT LIKE '__parent__:%'
    `);
    await db.execute(
      'INSERT OR IGNORE INTO schema_meta (key, value) VALUES ($1, $2)',
      [DETACH_MARKER, '1'],
    );
    await db.execute('COMMIT');
  } catch (error) {
    await db.execute('ROLLBACK').catch(() => undefined);
    throw error;
  }
}
