export interface ScanEntry {
  path: string;
  name: string;
  isDir: boolean;
  size: number | null;
  mtime: number | null;
}

export type FileOrigin = 'project' | 'external';

export type NodeType = 'file' | 'parent';

export interface ProjectRecord {
  id: number;
  name: string;
  rootPath: string;
  createdAt: number;
  updatedAt: number;
}

export interface ProjectSummary extends ProjectRecord {
  nodeCount: number;
}

export interface NodeRecord {
  id: number;
  projectId: number;
  nodeType: NodeType;
  /** True for content-bearing text/link nodes, which are file-like (leaves). */
  isText: boolean;
  /** True for a link node; `content` holds its web address. */
  isLink: boolean;
  path: string;
  origin: FileOrigin;
  parentId: number | null;
  parentLabel: string;
  name: string;
  extension: string;
  size: number | null;
  mtime: number | null;
  x: number;
  y: number;
  width: number | null;
  height: number | null;
  description: string;
  /** Content of a text node; separate from its short description. */
  content: string;
  missing: boolean;
  collapsed: boolean;
}

export interface NodeVersionRecord {
  id: number;
  projectId: number;
  nodeId: number;
  path: string;
  name: string;
  extension: string;
  origin: FileOrigin;
  size: number | null;
  mtime: number | null;
  missing: boolean;
  /** Optional display date; it never affects the manual version order. */
  versionDate: string | null;
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
}

export interface EdgeRecord {
  id: number;
  projectId: number;
  source: number;
  target: number;
  sourceHandle: string | null;
  targetHandle: string | null;
  label: string;
}

export interface NoteStep {
  id: string;
  text: string;
  done?: boolean;
}

export type NoteContent =
  | { version: 1; kind: 'text'; text: string }
  | { version: 1; kind: 'steps'; steps: NoteStep[] };

export interface NoteRecord {
  id: number;
  projectId: number;
  /** Owner node; null when the note is detached and floats on the canvas. */
  nodeId: number | null;
  ownerLabel: string;
  title: string;
  content: NoteContent;
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
  /** Saved canvas position; null means the note still auto-stacks under its owner. */
  x: number | null;
  y: number | null;
}

export type NoteEndpointKind = 'node' | 'note';

export interface NoteEdgeRecord {
  id: number;
  projectId: number;
  sourceKind: NoteEndpointKind;
  sourceId: number;
  targetKind: NoteEndpointKind;
  targetId: number;
  sourceHandle: string | null;
  targetHandle: string | null;
  label: string;
}

export interface TreeNode {
  path: string;
  name: string;
  isDir: boolean;
  children: TreeNode[];
}

export interface PathStat {
  path: string;
  exists: boolean;
  isDir: boolean;
  size: number | null;
  mtime: number | null;
}
