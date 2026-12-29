import { describe, expect, it } from 'vitest';
import { isSyntheticNodePath, isTextNode } from './nodeKind';

describe('nodeKind', () => {
  it('recognizes synthetic paths used by manual text nodes', () => {
    expect(isSyntheticNodePath('__parent__:abc')).toBe(true);
    expect(isSyntheticNodePath('/Users/me/project')).toBe(false);
  });

  it('treats every non-file node as the same text-node kind regardless of path', () => {
    expect(isTextNode({ nodeType: 'parent' })).toBe(true);
    expect(isTextNode({ nodeType: 'file' })).toBe(false);
  });
});
