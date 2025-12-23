import type { DatabaseSync } from 'node:sqlite';
import type { SQLiteQueueOptions } from './definitions.ts';
import { SQLiteConnector } from './sqlite-connector.ts';

/**
 * The version number of the SQLite cache store implementation.
 * Used to track schema compatibility and migrations.
 * @constant
 * @type {number}
 */
const SCHEMA_VERSION = 1;

export class SQLiteQueueing<_Metadata extends object = Record<PropertyKey, unknown>> {
  /**
   * The SQLite database connection instance.
   * @private
   */
  #db: DatabaseSync;

  constructor(options: Readonly<SQLiteQueueOptions> = {}) {
    const { filename, timeout } = options;

    this.#db = SQLiteConnector.getInstance(filename, timeout).createConnection();

    this.#db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      PRAGMA temp_store = memory;
      PRAGMA optimize;
      PRAGMA busy_timeout = 5000;

      CREATE TABLE IF NOT EXISTS queue_v${SCHEMA_VERSION} (
      id TEXT PRIMARY KEY DEFAULT ('m_' || lower(hex(randomblob(16)))),
      created TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ')),
      updated TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ')),
      name TEXT NOT NULL CHECK(length(name) <= 255),
      body BLOB NOT NULL,
      timeout INTEGER NOT NULL DEFAULT (unixepoch('now','subsec') * 1000) CHECK(timeout >= 0),
      received INTEGER NOT NULL DEFAULT 0,
      priority INTEGER NOT NULL DEFAULT 0 CHECK(priority >= 0 AND priority <= 255)
    ) STRICT;

    CREATE TRIGGER queue_updated_timestamp AFTER UPDATE ON queue_v${SCHEMA_VERSION} BEGIN
      UPDATE queue_v${SCHEMA_VERSION} SET updated = strftime('%Y-%m-%dT%H:%M:%fZ') WHERE id = old.id;
    end;

    CREATE INDEX queue_priority_created_idx ON queue_v${SCHEMA_VERSION} (name, priority desc, created);
    `);
  }

  /**
   * Closes the SQLite database connection.
   * This method should be called when the cache store is no longer needed to free up resources.
   */
  close(): void {
    this.#db.close();
  }
}
