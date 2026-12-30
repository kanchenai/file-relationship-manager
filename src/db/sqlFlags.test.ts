import { describe, expect, it } from 'vitest';
import { readSqlFlag, writeSqlFlag } from './sqlFlags';

describe('SQL boolean flags', () => {
  it('reads numeric and legacy text flags', () => {
    expect(readSqlFlag(0)).toBe(false);
    expect(readSqlFlag(1)).toBe(true);
    expect(readSqlFlag('0')).toBe(false);
    expect(readSqlFlag('false')).toBe(false);
    expect(readSqlFlag('1')).toBe(true);
    expect(readSqlFlag('true')).toBe(true);
    expect(readSqlFlag(true)).toBe(true);
    expect(readSqlFlag(null)).toBe(false);
  });

  it('always writes integer flags', () => {
    expect(writeSqlFlag(true)).toBe(1);
    expect(writeSqlFlag(false)).toBe(0);
    expect(writeSqlFlag(undefined)).toBe(0);
  });
});
