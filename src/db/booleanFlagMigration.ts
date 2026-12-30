import type { SqlDb } from './types';

const MARKER = 'node_flags_as_integers_v1';

/**
 * Earlier builds bound JS booleans through JSON, leaving SQLite text
 * "true"/"false" in integer flag columns. Normalize those values before the
 * text-node migrations and future SQL checks use them.
 */
export async function migrateBooleanFlags(db: SqlDb): Promise<void> {
  const marker = await db.select<Array<{ key: string }>>(
    'SELECT key FROM schema_meta WHERE key = $1',
    [MARKER],
  );
  if (marker.length > 0) return;

  await db.execute('BEGIN IMMEDIATE');
  try {
    await db.execute(`
      UPDATE nodes
      SET
        is_text = CASE WHEN lower(trim(CAST(is_text AS TEXT))) IN ('1', 'true') THEN 1 ELSE 0 END,
        missing = CASE WHEN lower(trim(CAST(missing AS TEXT))) IN ('1', 'true') THEN 1 ELSE 0 END,
        collapsed = CASE WHEN lower(trim(CAST(collapsed AS TEXT))) IN ('1', 'true') THEN 1 ELSE 0 END
    `);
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
