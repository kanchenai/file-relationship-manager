import { describe, expect, it } from 'vitest';
import {
  isFileLikeNode,
  isLinkNode,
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
    expect(isOrdinaryNode({ nodeType: 'parent', isText: false })).toBe(true);
    expect(isOrdinaryNode({ nodeType: 'parent', isText: true })).toBe(false);
    expect(isOrdinaryNode({ nodeType: 'file', isText: false })).toBe(false);
    expect(isFileLikeNode({ nodeType: 'file', isText: false })).toBe(true);
    expect(isFileLikeNode({ nodeType: 'file', isText: true })).toBe(true);
    expect(isFileLikeNode({ nodeType: 'parent', isText: true })).toBe(true);
    expect(isFileLikeNode({ nodeType: 'parent', isText: false })).toBe(false);
    expect(isTextContentNode({ isText: true })).toBe(true);
    expect(isTextContentNode({ isText: false })).toBe(false);
    expect(isLinkNode({ isLink: true })).toBe(true);
    expect(isLinkNode({ isLink: false })).toBe(false);
  });

  it('labels node kinds for pickers and summaries', () => {
    expect(nodeKindLabel({ nodeType: 'parent', isText: false, isLink: false, origin: 'project' })).toBe(
      '普通节点',
    );
    expect(nodeKindLabel({ nodeType: 'file', isText: true, isLink: false, origin: 'project' })).toBe(
      '文本节点',
    );
    expect(nodeKindLabel({ nodeType: 'file', isText: true, isLink: true, origin: 'project' })).toBe(
      '链接节点',
    );
    expect(nodeKindLabel({ nodeType: 'file', isText: false, isLink: false, origin: 'external' })).toBe(
      '外部文件',
    );
  });
});
