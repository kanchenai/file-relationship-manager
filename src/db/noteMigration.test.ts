import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { migrateNoteCanvasSchema } from './noteMigration';
import type { SqlDb } from './types';

class LegacyNoteDb implements SqlDb {
  private readonly db = new DatabaseSync(':memory:');

  constructor() {
    this.db.exec('PRAGMA foreign_keys = ON');
    this.db.exec(`
      CREATE TABLE projects (id INTEGER PRIMARY KEY, name TEXT NOT NULL, root_path TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
      CREATE TABLE nodes (id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL REFERENCES projects(id));
      CREATE TABLE node_notes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        node_id INTEGER NOT NULL REFERENCES nodes(id) ON DELETE CASCADE,
        title TEXT NOT NULL DEFAULT '',
        content_json TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      INSERT INTO projects VALUES (1, 'demo', '/tmp/demo', 1, 1);
      INSERT INTO nodes VALUES (10, 1);
      INSERT INTO node_notes (node_id, title, content_json, sort_order, created_at, updated_at)
      VALUES (10, '旧说明', '{"version":1,"kind":"text","text":"内容"}', 2, 3, 4);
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

describe('note canvas migration', () => {
  it('rebuilds old notes with project ids and nullable owners', async () => {
    const db = new LegacyNoteDb();
    await migrateNoteCanvasSchema(db);

    const columns = await db.select<Array<{ name: string; notnull: number }>>(
      'PRAGMA table_info(node_notes)',
    );
    const byName = new Map(columns.map((column) => [column.name, column.notnull]));
    expect(byName.get('node_id')).toBe(0);
    expect(byName.has('project_id')).toBe(true);
    expect(byName.has('x')).toBe(true);
    expect(byName.has('y')).toBe(true);
    expect(byName.has('owner_label')).toBe(true);

    const notes = await db.select<
      Array<{ id: number; projectId: number; nodeId: number; x: number | null; ownerLabel: string }>
    >(
      'SELECT id, project_id AS projectId, node_id AS nodeId, x, owner_label AS ownerLabel FROM node_notes',
    );
    expect(notes).toEqual([{ id: 1, projectId: 1, nodeId: 10, x: null, ownerLabel: '' }]);

    // A second open on an already-migrated database is a no-op.
    await migrateNoteCanvasSchema(db);
  });
});
