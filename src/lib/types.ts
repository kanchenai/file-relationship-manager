export interface ScanEntry {
  path: string;
  name: string;
  isDir: boolean;
  size: number | null;
  mtime: number | null;
}

export type FileOrigin = 'project' | 'external';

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
  path: string;
  origin: FileOrigin;
  name: string;
  extension: string;
  size: number | null;
  mtime: number | null;
  x: number;
  y: number;
  description: string;
  missing: boolean;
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

export interface TreeNode {
  path: string;
  name: string;
  isDir: boolean;
  children: TreeNode[];
}

export interface PathStat {
  path: string;
  exists: boolean;
  size: number | null;
  mtime: number | null;
}
