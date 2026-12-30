import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { migrateTextNodeContent } from './textNodeMigration';
import type { SqlDb } from './types';

class LegacyTextNodeDb implements SqlDb {
  private readonly db = new DatabaseSync(':memory:');

  constructor() {
    this.db.exec(`
      CREATE TABLE schema_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE nodes (
        id INTEGER PRIMARY KEY,
        description TEXT NOT NULL DEFAULT '',
        content TEXT NOT NULL DEFAULT '',
        is_text INTEGER NOT NULL DEFAULT 0
      );
      INSERT INTO nodes (id, description, content, is_text) VALUES (1, '旧文本内容', '', 1);
      INSERT INTO nodes (id, description, content, is_text) VALUES (2, '普通说明', '', 0);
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

describe('text node content migration', () => {
  it('moves old text-node description content into the content column once', async () => {
    const db = new LegacyTextNodeDb();
    await migrateTextNodeContent(db);
    const rows = await db.select<Array<{ id: number; description: string; content: string }>>(
      'SELECT id, description, content FROM nodes ORDER BY id',
    );
    expect(rows).toEqual([
      { id: 1, description: '', content: '旧文本内容' },
      { id: 2, description: '普通说明', content: '' },
    ]);

    // A later run must not move a text node's new short description into content.
    await db.execute("UPDATE nodes SET description = '新的短说明' WHERE id = 1");
    await migrateTextNodeContent(db);
    expect(
      await db.select<Array<{ description: string; content: string }>>(
        'SELECT description, content FROM nodes WHERE id = 1',
      ),
    ).toEqual([{ description: '新的短说明', content: '旧文本内容' }]);
  });
});
