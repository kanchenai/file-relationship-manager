import { describe, expect, it } from 'vitest';
import {
  isOrdinaryNode,
  isSyntheticNodePath,
  isTextContentNode,
  nodeKindLabel,
} from './nodeKind';

describe('nodeKind', () => {
  it('recognizes synthetic paths used by manually created nodes', () => {
    expect(isSyntheticNodePath('__parent__:abc')).toBe(true);
    expect(isSyntheticNodePath('/Users/me/project')).toBe(false);
  });

  it('distinguishes ordinary nodes from file-like text nodes', () => {
    expect(isOrdinaryNode({ nodeType: 'parent' })).toBe(true);
    expect(isOrdinaryNode({ nodeType: 'file' })).toBe(false);
    expect(isTextContentNode({ isText: true })).toBe(true);
    expect(isTextContentNode({ isText: false })).toBe(false);
  });

  it('labels node kinds for pickers and summaries', () => {
    expect(nodeKindLabel({ nodeType: 'parent', isText: false, origin: 'project' })).toBe(
      '普通节点',
    );
    expect(nodeKindLabel({ nodeType: 'file', isText: true, origin: 'project' })).toBe(
      '文本节点',
    );
    expect(nodeKindLabel({ nodeType: 'file', isText: false, origin: 'external' })).toBe(
      '外部文件',
    );
  });
});
