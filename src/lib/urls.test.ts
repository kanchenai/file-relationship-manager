import { describe, expect, it } from 'vitest';
import { normalizeHttpUrl } from './urls';

describe('normalizeHttpUrl', () => {
  it('keeps http(s) addresses and adds https to bare hosts', () => {
    expect(normalizeHttpUrl('https://example.com/a?b=1')).toBe(
      'https://example.com/a?b=1',
    );
    expect(normalizeHttpUrl(' http://localhost:1420 ')).toBe(
      'http://localhost:1420/',
    );
    expect(normalizeHttpUrl('example.com/docs')).toBe(
      'https://example.com/docs',
    );
    expect(normalizeHttpUrl('example.com:8080/docs')).toBe(
      'https://example.com:8080/docs',
    );
  });

  it('rejects empty and non-browser addresses', () => {
    expect(normalizeHttpUrl('')).toBeNull();
    expect(normalizeHttpUrl('   ')).toBeNull();
    expect(normalizeHttpUrl('mailto:someone@example.com')).toBeNull();
    expect(normalizeHttpUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeHttpUrl('not a url')).toBeNull();
  });
});
