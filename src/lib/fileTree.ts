import { dirname, normalizeSlashes } from './paths';
import type { ScanEntry, TreeNode } from './types';

export function compareNames(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

/**
 * Build the read-only file tree from a flat scan result.
 * Directories sort before files; both sort by name, natural order.
 */
export function buildFileTree(entries: ScanEntry[]): TreeNode[] {
  const byPath = new Map<string, TreeNode>();
  for (const entry of entries) {
    byPath.set(normalizeSlashes(entry.path), {
      path: entry.path,
      name: entry.name,
      isDir: entry.isDir,
      children: [],
    });
  }

  const roots: TreeNode[] = [];
  for (const entry of entries) {
    const node = byPath.get(normalizeSlashes(entry.path));
    if (!node) continue;
    const parent = byPath.get(dirname(entry.path));
    if (parent) parent.children.push(node);
    else roots.push(node);
  }

  const sortRecursively = (nodes: TreeNode[]) => {
    nodes.sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      return compareNames(a.name, b.name);
    });
    for (const node of nodes) sortRecursively(node.children);
  };
  sortRecursively(roots);
  return roots;
}

/**
 * Filter the tree by name. Matching directories keep their whole subtree;
 * non-matching directories stay when at least one descendant matches.
 */
export function filterTree(tree: TreeNode[], rawQuery: string): TreeNode[] {
  const query = rawQuery.trim().toLowerCase();
  if (!query) return tree;

  const walk = (node: TreeNode): TreeNode | null => {
    const selfMatches = node.name.toLowerCase().includes(query);
    if (node.isDir) {
      const filteredChildren = node.children
        .map(walk)
        .filter((child): child is TreeNode => child !== null);
      if (selfMatches) return { ...node, children: node.children };
      if (filteredChildren.length > 0) return { ...node, children: filteredChildren };
      return null;
    }
    return selfMatches ? node : null;
  };

  return tree.map(walk).filter((node): node is TreeNode => node !== null);
}
