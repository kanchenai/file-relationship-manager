import type { SqlDb } from './types';

const MARKER = 'text_node_content_split_v1';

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
