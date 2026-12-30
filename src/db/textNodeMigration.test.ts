import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import {
  migrateDetachedTextSources,
  migrateTextNodeContent,
} from './textNodeMigration';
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
        is_text INTEGER NOT NULL DEFAULT 0,
        path TEXT NOT NULL DEFAULT '',
        origin TEXT NOT NULL DEFAULT 'project',
        size INTEGER,
        mtime INTEGER,
        missing INTEGER NOT NULL DEFAULT 0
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

describe('detached text source migration', () => {
  it('detaches old file-converted text nodes while keeping manual text nodes', async () => {
    const db = new LegacyTextNodeDb();
    await db.execute(`
      INSERT INTO nodes (id, description, content, is_text, path, origin, size, mtime, missing)
      VALUES (3, '', '旧文件内容', 1, '/Users/me/source.txt', 'external', 100, 200, 1)
    `);
    await db.execute(`
      INSERT INTO nodes (id, description, content, is_text, path, origin, size, mtime, missing)
      VALUES (4, '', '手动文本内容', 1, '__parent__:manual', 'project', NULL, NULL, 0)
    `);
    await db.execute(`
      INSERT INTO nodes (id, description, content, is_text, path, origin, size, mtime, missing)
      VALUES (5, '', '', 0, '/Users/me/source.txt', 'external', 100, 200, 0)
    `);

    await migrateDetachedTextSources(db);
    const textRows = await db.select<
      Array<{ id: number; path: string; origin: string; size: number | null; mtime: number | null; missing: number }>
    >(
      'SELECT id, path, origin, size, mtime, missing FROM nodes WHERE id IN (3, 4) ORDER BY id',
    );
    expect(textRows[0]).toMatchObject({
      id: 3,
      path: expect.stringMatching(/^__parent__:detached-3-/),
      origin: 'project',
      size: null,
      mtime: null,
      missing: 0,
    });
    expect(textRows[1]).toMatchObject({
      id: 4,
      path: '__parent__:manual',
      origin: 'project',
    });
    expect(
      await db.select<Array<{ path: string; origin: string; missing: number }>>(
        'SELECT path, origin, missing FROM nodes WHERE id = 5',
      ),
    ).toEqual([{ path: '/Users/me/source.txt', origin: 'external', missing: 0 }]);

    // The marker makes repeated runs a no-op.
    const path = textRows[0].path;
    await migrateDetachedTextSources(db);
    expect(
      await db.select<Array<{ path: string }>>('SELECT path FROM nodes WHERE id = 3'),
    ).toEqual([{ path }]);
  });
});
