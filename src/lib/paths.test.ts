import { describe, expect, it } from 'vitest';
import { basename, dirname, extensionOf, isPathInside, normalizeSlashes } from './paths';

describe('paths', () => {
  it('handles POSIX and Windows separators', () => {
    expect(normalizeSlashes('C:\\Users\\me\\a.txt')).toBe('C:/Users/me/a.txt');
    expect(basename('/Users/me/proj')).toBe('proj');
    expect(basename('C:\\Users\\me\\proj\\')).toBe('proj');
    expect(dirname('/Users/me/proj')).toBe('/Users/me');
    expect(dirname('C:\\Users\\me\\proj')).toBe('C:/Users/me');
    expect(dirname('/proj')).toBe('/');
  });

  it('extracts lowercase extensions', () => {
    expect(extensionOf('/a/b/IMAGE.PNG')).toBe('png');
    expect(extensionOf('/a/noext')).toBe('');
    expect(extensionOf('/a/.hidden')).toBe('');
    expect(extensionOf('C:\\a\\b.tar.gz')).toBe('gz');
  });

  it('detects containment case-insensitively with normalized separators', () => {
    expect(isPathInside('/Users/me/proj', '/Users/me/proj/a/b.txt')).toBe(true);
    expect(isPathInside('/Users/me/proj', '/Users/me/proj')).toBe(true);
    expect(isPathInside('/Users/me/proj', '/Users/me/project2/a.txt')).toBe(false);
    expect(isPathInside('C:\\Work\\Proj', 'c:/work/proj/assets/a.png')).toBe(true);
    expect(isPathInside('/Users/me/proj', '/Users/me/proj2')).toBe(false);
  });
});
