import { canonicalPair } from '../lib/edges';
import type {
  EdgeRecord,
  FileOrigin,
  NodeRecord,
  NodeType,
  ProjectRecord,
  ProjectSummary,
} from '../lib/types';
import type { SqlDb } from './types';

interface ProjectRow {
  id: number;
  name: string;
  rootPath: string;
  createdAt: number;
  updatedAt: number;
  nodeCount?: number;
}

interface NodeRow {
  id: number;
  projectId: number;
  nodeType: string;
  path: string;
  origin: string;
  parentId: number | null;
  name: string;
  extension: string;
  size: number | null;
  mtime: number | null;
  x: number;
  y: number;
  width: number | null;
  height: number | null;
  description: string;
  missing: number;
}

interface EdgeRow {
  id: number;
  projectId: number;
  source: number;
  target: number;
  sourceHandle: string | null;
  targetHandle: string | null;
  label: string;
}

function mapProject(row: ProjectRow): ProjectRecord {
  return {
    id: Number(row.id),
    name: row.name,
    rootPath: row.rootPath,
    createdAt: Number(row.createdAt),
    updatedAt: Number(row.updatedAt),
  };
}

function mapNode(row: NodeRow): NodeRecord {
  return {
    id: Number(row.id),
    projectId: Number(row.projectId),
    nodeType: row.nodeType === 'parent' ? 'parent' : 'file',
    path: row.path,
    origin: row.origin === 'external' ? 'external' : 'project',
    parentId: row.parentId === null || row.parentId === undefined ? null : Number(row.parentId),
    name: row.name,
    extension: row.extension,
    size: row.size === null ? null : Number(row.size),
    mtime: row.mtime === null ? null : Number(row.mtime),
    x: Number(row.x),
    y: Number(row.y),
    width: row.width === null || row.width === undefined ? null : Number(row.width),
    height: row.height === null || row.height === undefined ? null : Number(row.height),
    description: row.description,
    missing: Boolean(row.missing),
  };
}

function mapEdge(row: EdgeRow): EdgeRecord {
  return {
    id: Number(row.id),
    projectId: Number(row.projectId),
    source: Number(row.source),
    target: Number(row.target),
    sourceHandle: row.sourceHandle,
    targetHandle: row.targetHandle,
    label: row.label,
  };
}

// ---------------------------------------------------------------- projects

export async function listProjects(db: SqlDb): Promise<ProjectSummary[]> {
  const rows = await db.select<ProjectRow[]>(
    `SELECT p.id, p.name, p.root_path AS rootPath, p.created_at AS createdAt,
            p.updated_at AS updatedAt,
            (SELECT COUNT(*) FROM nodes n WHERE n.project_id = p.id) AS nodeCount
     FROM projects p
     ORDER BY p.updated_at DESC, p.id DESC`,
  );
  return rows.map((row) => ({ ...mapProject(row), nodeCount: Number(row.nodeCount ?? 0) }));
}

export async function getProject(db: SqlDb, id: number): Promise<ProjectRecord | null> {
  const rows = await db.select<ProjectRow[]>(
    `SELECT id, name, root_path AS rootPath, created_at AS createdAt, updated_at AS updatedAt
     FROM projects WHERE id = $1`,
    [id],
  );
  return rows[0] ? mapProject(rows[0]) : null;
}

export async function createProject(
  db: SqlDb,
  name: string,
  rootPath: string,
  now: number,
): Promise<ProjectRecord> {
  const result = await db.execute(
    `INSERT INTO projects (name, root_path, created_at, updated_at)
     VALUES ($1, $2, $3, $4)`,
    [name, rootPath, now, now],
  );
  const project = await getProject(db, Number(result.lastInsertId));
  if (!project) throw new Error('创建项目失败');
  return project;
}

export async function renameProject(
  db: SqlDb,
  id: number,
  name: string,
  now: number,
): Promise<void> {
  await db.execute('UPDATE projects SET name = $1, updated_at = $2 WHERE id = $3', [
    name,
    now,
    id,
  ]);
}

export async function touchProject(db: SqlDb, id: number, now: number): Promise<void> {
  await db.execute('UPDATE projects SET updated_at = $1 WHERE id = $2', [now, id]);
}

export async function deleteProject(db: SqlDb, id: number): Promise<void> {
  await db.execute('DELETE FROM edges WHERE project_id = $1', [id]);
  await db.execute('DELETE FROM nodes WHERE project_id = $1', [id]);
  await db.execute('DELETE FROM projects WHERE id = $1', [id]);
}

// ---------------------------------------------------------------- nodes

export interface NewNodeInput {
  projectId: number;
  nodeType?: NodeType;
  path: string;
  origin: FileOrigin;
  parentId?: number | null;
  name: string;
  extension: string;
  size: number | null;
  mtime: number | null;
  x: number;
  y: number;
  width?: number | null;
  height?: number | null;
  description?: string;
  missing?: boolean;
}

const NODE_COLUMNS = `id, project_id AS projectId, node_type AS nodeType, path, origin,
  parent_id AS parentId, name, extension, size, mtime, x, y, width, height,
  description, missing`;

export async function getNode(db: SqlDb, id: number): Promise<NodeRecord | null> {
  const rows = await db.select<NodeRow[]>(
    `SELECT ${NODE_COLUMNS} FROM nodes WHERE id = $1`,
    [id],
  );
  return rows[0] ? mapNode(rows[0]) : null;
}

export async function listNodes(db: SqlDb, projectId: number): Promise<NodeRecord[]> {
  const rows = await db.select<NodeRow[]>(
    `SELECT ${NODE_COLUMNS} FROM nodes WHERE project_id = $1 ORDER BY id`,
    [projectId],
  );
  return rows.map(mapNode);
}

export async function insertNode(db: SqlDb, input: NewNodeInput): Promise<NodeRecord> {
  const result = await db.execute(
    `INSERT INTO nodes
       (project_id, node_type, path, origin, parent_id, name, extension, size, mtime,
        x, y, width, height, description, missing)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
    [
      input.projectId,
      input.nodeType ?? 'file',
      input.path,
      input.origin,
      input.parentId ?? null,
      input.name,
      input.extension,
      input.size,
      input.mtime,
      input.x,
      input.y,
      input.width ?? null,
      input.height ?? null,
      input.description ?? '',
      input.missing ?? false,
    ],
  );
  const node = await getNode(db, Number(result.lastInsertId));
  if (!node) throw new Error('创建节点失败');
  return node;
}

export async function updateNodePosition(
  db: SqlDb,
  id: number,
  x: number,
  y: number,
): Promise<void> {
  await db.execute('UPDATE nodes SET x = $1, y = $2 WHERE id = $3', [x, y, id]);
}

export async function updateNodeDescription(
  db: SqlDb,
  id: number,
  description: string,
): Promise<void> {
  await db.execute('UPDATE nodes SET description = $1 WHERE id = $2', [description, id]);
}

export async function updateNodeMetrics(
  db: SqlDb,
  id: number,
  metrics: { missing: boolean; size: number | null; mtime: number | null },
): Promise<void> {
  await db.execute('UPDATE nodes SET missing = $1, size = $2, mtime = $3 WHERE id = $4', [
    metrics.missing,
    metrics.size,
    metrics.mtime,
    id,
  ]);
}

export async function updateNodeParent(
  db: SqlDb,
  id: number,
  parentId: number | null,
  x: number,
  y: number,
): Promise<void> {
  await db.execute(
    'UPDATE nodes SET parent_id = $1, x = $2, y = $3 WHERE id = $4',
    [parentId, x, y, id],
  );
}

export async function updateNodeName(db: SqlDb, id: number, name: string): Promise<void> {
  await db.execute('UPDATE nodes SET name = $1 WHERE id = $2', [name, id]);
}

export async function updateNodeSize(
  db: SqlDb,
  id: number,
  width: number,
  height: number,
): Promise<void> {
  await db.execute('UPDATE nodes SET width = $1, height = $2 WHERE id = $3', [width, height, id]);
}

export async function updateNodeWidth(db: SqlDb, id: number, width: number): Promise<void> {
  await db.execute('UPDATE nodes SET width = $1 WHERE id = $2', [width, id]);
}

export async function deleteNode(db: SqlDb, id: number): Promise<void> {
  await db.execute(
    'DELETE FROM edges WHERE source_node_id = $1 OR target_node_id = $2',
    [id, id],
  );
  await db.execute('DELETE FROM nodes WHERE id = $1', [id]);
}

// ---------------------------------------------------------------- edges

export interface NewEdgeInput {
  projectId: number;
  source: number;
  target: number;
  sourceHandle: string | null;
  targetHandle: string | null;
  label?: string;
}

export async function getEdge(db: SqlDb, id: number): Promise<EdgeRecord | null> {
  const rows = await db.select<EdgeRow[]>(
    `SELECT id, project_id AS projectId, source_node_id AS source, target_node_id AS target,
            source_handle AS sourceHandle, target_handle AS targetHandle, label
     FROM edges WHERE id = $1`,
    [id],
  );
  return rows[0] ? mapEdge(rows[0]) : null;
}

export async function listEdges(db: SqlDb, projectId: number): Promise<EdgeRecord[]> {
  const rows = await db.select<EdgeRow[]>(
    `SELECT id, project_id AS projectId, source_node_id AS source, target_node_id AS target,
            source_handle AS sourceHandle, target_handle AS targetHandle, label
     FROM edges WHERE project_id = $1 ORDER BY id`,
    [projectId],
  );
  return rows.map(mapEdge);
}

/**
 * Insert an undirected edge. The node pair is ordered so the same two nodes
 * can only ever have one edge; throws (DB constraint) on duplicates.
 */
export async function insertEdge(db: SqlDb, input: NewEdgeInput): Promise<EdgeRecord> {
  if (input.source === input.target) throw new Error('不能连接节点自身');

  let source = input.source;
  let target = input.target;
  let sourceHandle = input.sourceHandle;
  let targetHandle = input.targetHandle;
  if (source > target) {
    const [low, high] = canonicalPair(source, target);
    source = low;
    target = high;
    const swap = sourceHandle;
    sourceHandle = targetHandle;
    targetHandle = swap;
  }

  const result = await db.execute(
    `INSERT INTO edges
       (project_id, source_node_id, target_node_id, source_handle, target_handle, label)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [input.projectId, source, target, sourceHandle, targetHandle, input.label ?? ''],
  );
  const edge = await getEdge(db, Number(result.lastInsertId));
  if (!edge) throw new Error('创建连线失败');
  return edge;
}

export async function updateEdgeLabel(db: SqlDb, id: number, label: string): Promise<void> {
  await db.execute('UPDATE edges SET label = $1 WHERE id = $2', [label, id]);
}

export async function deleteEdge(db: SqlDb, id: number): Promise<void> {
  await db.execute('DELETE FROM edges WHERE id = $1', [id]);
}
