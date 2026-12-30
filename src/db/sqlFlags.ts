/**
 * Tauri's SQL plugin serializes JS booleans into SQLite text values for binds
 * that go through JSON. Boolean columns are stored as integer flags instead,
 * and reads accept both legacy text and integer forms.
 */
export type SqlFlag = number | string | boolean | null | undefined;

export function readSqlFlag(value: SqlFlag): boolean {
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    return normalized === '1' || normalized === 'true';
  }
  return value === true || value === 1;
}

export function writeSqlFlag(value: boolean | undefined): 0 | 1 {
  return value ? 1 : 0;
}
