import Database from '@tauri-apps/plugin-sql';
import { SCHEMA_STATEMENTS, nodeColumnMigrationStatements } from './schema';
import type { SqlDb } from './types';

let databasePromise: Promise<SqlDb> | null = null;

/**
 * Load the app's SQLite database from the app data directory and make sure the
 * schema exists. Never opens a database inside a user's project folder.
 */
export function openDatabase(): Promise<SqlDb> {
  if (!databasePromise) {
    databasePromise = (async () => {
      const db = await Database.load('sqlite:file-relationship-manager.db');
      await db.execute('PRAGMA foreign_keys = ON');
      for (const statement of SCHEMA_STATEMENTS) {
        await db.execute(statement);
      }
      const columns = await db.select<Array<{ name: string }>>('PRAGMA table_info(nodes)');
      for (const statement of nodeColumnMigrationStatements(columns.map((column) => column.name))) {
        await db.execute(statement);
      }
      return db;
    })().catch((error: unknown) => {
      databasePromise = null;
      throw error;
    });
  }
  return databasePromise;
}
