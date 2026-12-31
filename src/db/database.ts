import Database from '@tauri-apps/plugin-sql';
import { SCHEMA_STATEMENTS, nodeColumnMigrationStatements } from './schema';
import { migrateBooleanFlags } from './booleanFlagMigration';
import { migrateLegacyContainers } from './legacyContainerMigration';
import { migrateNoteCanvasSchema } from './noteMigration';
import { migrateNodeVersions } from './nodeVersionMigration';
import {
  migrateDetachedTextSources,
  migrateTextNodeContent,
} from './textNodeMigration';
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
      await migrateBooleanFlags(db);
      await migrateNoteCanvasSchema(db);
      await migrateTextNodeContent(db);
      await migrateDetachedTextSources(db);
      await migrateNodeVersions(db);
      await db.execute(
        'CREATE INDEX IF NOT EXISTS idx_node_notes_project_id ON node_notes(project_id)',
      );
      await db.execute('CREATE INDEX IF NOT EXISTS idx_node_notes_node_id ON node_notes(node_id)');
      // One-time upgrade of the old "container by parent_id" model. The marker
      // guarantees that new ownership parent_ids are never treated as legacy
      // containers.
      const marker = await db.select<Array<{ key: string }>>(
        'SELECT key FROM schema_meta WHERE key = $1',
        ['legacy_containers_migrated'],
      );
      if (marker.length === 0) {
        await migrateLegacyContainers(db);
        await db.execute(
          'INSERT OR IGNORE INTO schema_meta (key, value) VALUES ($1, $2)',
          ['legacy_containers_migrated', '1'],
        );
      }
      return db;
    })().catch((error: unknown) => {
      databasePromise = null;
      throw error;
    });
  }
  return databasePromise;
}
