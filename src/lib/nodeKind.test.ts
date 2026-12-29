import { describe, expect, it } from 'vitest';
import { isFolderNode, isFreeNode, isSyntheticNodePath } from './nodeKind';

describe('nodeKind', () => {
  it('recognizes synthetic paths used by manual free nodes', () => {
    expect(isSyntheticNodePath('__parent__:abc')).toBe(true);
    expect(isSyntheticNodePath('/Users/me/project')).toBe(false);
  });

  it('treats folders and manual nodes as free nodes', () => {
    expect(isFreeNode({ nodeType: 'parent' })).toBe(true);
    expect(isFreeNode({ nodeType: 'file' })).toBe(false);
  });

  it('distinguishes folder nodes from manual free nodes', () => {
    expect(isFolderNode({ nodeType: 'parent', path: '/Users/me/project/素材' })).toBe(true);
    expect(isFolderNode({ nodeType: 'parent', path: '__parent__:abc' })).toBe(false);
    expect(isFolderNode({ nodeType: 'file', path: '/Users/me/project/a.txt' })).toBe(false);
  });
});
