import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { migrateBooleanFlags } from './booleanFlagMigration';
import type { SqlDb } from './types';

class FlagDb implements SqlDb {
  private readonly db = new DatabaseSync(':memory:');

  constructor() {
    this.db.exec(`
      CREATE TABLE schema_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE nodes (
        id INTEGER PRIMARY KEY,
        is_text INTEGER NOT NULL DEFAULT 0,
        missing INTEGER NOT NULL DEFAULT 0,
        collapsed INTEGER NOT NULL DEFAULT 0
      );
      INSERT INTO nodes (id, is_text, missing, collapsed) VALUES (1, 'true', 'false', 'false');
      INSERT INTO nodes (id, is_text, missing, collapsed) VALUES (2, 'false', 'true', 'true');
      INSERT INTO nodes (id, is_text, missing, collapsed) VALUES (3, 0, 1, 0);
    `);
  }

  async execute(query: string, values: unknown[] = []) {
    const statement = this.db.prepare(query.replace(/\$(\d+)/g, '?'));
    const result = statement.run(...(values as never[]));
    return {
      rowsAffected: Number(result.changes),
      lastInsertId:
        result.lastInsertRowid === undefined ? undefined : Number(result.lastInsertRowid),
    };
  }

  async select<T>(query: string, values: unknown[] = []): Promise<T> {
    const statement = this.db.prepare(query.replace(/\$(\d+)/g, '?'));
    return statement.all(...(values as never[])) as unknown as T;
  }
}

describe('boolean flag migration', () => {
  it('normalizes text booleans to integer flags once', async () => {
    const db = new FlagDb();
    await migrateBooleanFlags(db);
    const rows = await db.select<
      Array<{
        id: number;
        is_text: number;
        missing: number;
        collapsed: number;
        is_text_type: string;
        missing_type: string;
        collapsed_type: string;
      }>
    >(
      `SELECT id, is_text, missing, collapsed,
         typeof(is_text) AS is_text_type,
         typeof(missing) AS missing_type,
         typeof(collapsed) AS collapsed_type
       FROM nodes ORDER BY id`,
    );
    expect(rows).toEqual([
      {
        id: 1,
        is_text: 1,
        missing: 0,
        collapsed: 0,
        is_text_type: 'integer',
        missing_type: 'integer',
        collapsed_type: 'integer',
      },
      {
        id: 2,
        is_text: 0,
        missing: 1,
        collapsed: 1,
        is_text_type: 'integer',
        missing_type: 'integer',
        collapsed_type: 'integer',
      },
      {
        id: 3,
        is_text: 0,
        missing: 1,
        collapsed: 0,
        is_text_type: 'integer',
        missing_type: 'integer',
        collapsed_type: 'integer',
      },
    ]);

    // The marker makes a later run a no-op.
    await migrateBooleanFlags(db);
    expect(
      await db.select<Array<{ is_text: number; missing: number; collapsed: number }>>(
        'SELECT is_text, missing, collapsed FROM nodes ORDER BY id',
      ),
    ).toEqual([
      { is_text: 1, missing: 0, collapsed: 0 },
      { is_text: 0, missing: 1, collapsed: 1 },
      { is_text: 0, missing: 1, collapsed: 0 },
    ]);
  });
});
