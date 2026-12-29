export interface QueryResult {
  rowsAffected: number;
  lastInsertId?: number;
}

/** Minimal database surface used by the repositories (implemented by plugin-sql). */
export interface SqlDb {
  select<T>(query: string, values?: unknown[]): Promise<T>;
  execute(query: string, values?: unknown[]): Promise<QueryResult>;
}
