import { canonicalPair } from '../lib/edges';
import { compareNoteEndpoints } from '../lib/noteEdges';
import type {
  EdgeRecord,
  FileOrigin,
  NoteContent,
  NoteEdgeRecord,
  NoteEndpointKind,
  NoteRecord,
  NodeRecord,
  NodeType,
  ProjectRecord,
  ProjectSummary,
} from '../lib/types';
import type { SqlDb } from './types';
import { readSqlFlag, writeSqlFlag, type SqlFlag } from './sqlFlags';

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
  isText: SqlFlag;
  path: string;
  origin: string;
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
  content: string;
  missing: SqlFlag;
  collapsed: SqlFlag;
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

interface NoteRow {
  id: number;
  projectId: number;
  nodeId: number | null;
  ownerLabel: string;
  title: string;
  contentJson: string;
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
  x: number | null;
  y: number | null;
}

interface NoteEdgeRow {
  id: number;
  projectId: number;
  sourceKind: string;
  sourceId: number;
  targetKind: string;
  targetId: number;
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
    isText: readSqlFlag(row.isText),
    path: row.path,
    origin: row.origin === 'external' ? 'external' : 'project',
    parentId: row.parentId === null || row.parentId === undefined ? null : Number(row.parentId),
    parentLabel: row.parentLabel ?? '',
    name: row.name,
    extension: row.extension,
    size: row.size === null ? null : Number(row.size),
    mtime: row.mtime === null ? null : Number(row.mtime),
    x: Number(row.x),
    y: Number(row.y),
    width: row.width === null || row.width === undefined ? null : Number(row.width),
    height: row.height === null || row.height === undefined ? null : Number(row.height),
    description: row.description,
    content: row.content ?? '',
    missing: readSqlFlag(row.missing),
    collapsed: readSqlFlag(row.collapsed),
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

function parseNoteContent(raw: string): NoteContent {
  try {
    const parsed = JSON.parse(raw) as Partial<NoteContent> | null;
    if (parsed && parsed.version === 1) {
      if (parsed.kind === 'text' && typeof parsed.text === 'string') {
        return { version: 1, kind: 'text', text: parsed.text };
      }
      if (parsed.kind === 'steps' && Array.isArray(parsed.steps)) {
        return {
          version: 1,
          kind: 'steps',
          steps: parsed.steps
            .filter(
              (step): step is { id: string; text: string; done?: boolean } =>
                Boolean(step) &&
                typeof step.id === 'string' &&
                typeof step.text === 'string' &&
                (step.done === undefined || typeof step.done === 'boolean'),
            )
            .map((step) => ({
              id: step.id,
              text: step.text,
              ...(step.done === undefined ? {} : { done: step.done }),
            })),
        };
      }
    }
  } catch {
    // Fall back to the raw text below for manually edited/corrupted rows.
  }
  return { version: 1, kind: 'text', text: raw };
}

function mapNote(row: NoteRow): NoteRecord {
  return {
    id: Number(row.id),
    projectId: Number(row.projectId),
    nodeId: row.nodeId === null || row.nodeId === undefined ? null : Number(row.nodeId),
    ownerLabel: row.ownerLabel ?? '',
    title: row.title,
    content: parseNoteContent(row.contentJson),
    sortOrder: Number(row.sortOrder),
    createdAt: Number(row.createdAt),
    updatedAt: Number(row.updatedAt),
    x: row.x === null || row.x === undefined ? null : Number(row.x),
    y: row.y === null || row.y === undefined ? null : Number(row.y),
  };
}

function mapNoteEdge(row: NoteEdgeRow): NoteEdgeRecord {
  return {
    id: Number(row.id),
    projectId: Number(row.projectId),
    sourceKind: row.sourceKind === 'note' ? 'note' : 'node',
    sourceId: Number(row.sourceId),
    targetKind: row.targetKind === 'note' ? 'note' : 'node',
    targetId: Number(row.targetId),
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
  await db.execute('DELETE FROM note_edges WHERE project_id = $1', [id]);
  await db.execute('DELETE FROM node_notes WHERE project_id = $1', [id]);
  await db.execute('DELETE FROM edges WHERE project_id = $1', [id]);
  await db.execute('DELETE FROM nodes WHERE project_id = $1', [id]);
  await db.execute('DELETE FROM projects WHERE id = $1', [id]);
}

// ---------------------------------------------------------------- nodes

export interface NewNodeInput {
  projectId: number;
  nodeType?: NodeType;
  isText?: boolean;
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
  content?: string;
  missing?: boolean;
}

const NODE_COLUMNS = `id, project_id AS projectId, node_type AS nodeType, path, origin,
  parent_id AS parentId, parent_label AS parentLabel, name, extension, size, mtime, x, y, width, height,
  description, content, is_text AS isText, missing, collapsed`;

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
       (project_id, node_type, is_text, path, origin, parent_id, name, extension, size, mtime,
        x, y, width, height, description, content, missing)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)`,
    [
      input.projectId,
      input.nodeType ?? 'file',
      writeSqlFlag(input.isText),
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
      input.content ?? '',
      writeSqlFlag(input.missing),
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

export async function updateNodeContent(
  db: SqlDb,
  id: number,
  content: string,
): Promise<void> {
  await db.execute('UPDATE nodes SET content = $1 WHERE id = $2', [content, id]);
}

export async function updateNodeMetrics(
  db: SqlDb,
  id: number,
  metrics: { missing: boolean; size: number | null; mtime: number | null },
): Promise<void> {
  await db.execute('UPDATE nodes SET missing = $1, size = $2, mtime = $3 WHERE id = $4', [
    writeSqlFlag(metrics.missing),
    metrics.size,
    metrics.mtime,
    id,
  ]);
}

/** Set or clear a node's single ownership parent without touching position. */
export async function updateNodeParentId(
  db: SqlDb,
  id: number,
  parentId: number | null,
  parentLabel = '',
): Promise<void> {
  await db.execute('UPDATE nodes SET parent_id = $1, parent_label = $2 WHERE id = $3', [
    parentId,
    parentId === null ? '' : parentLabel,
    id,
  ]);
}

export async function updateNodeParentLabel(
  db: SqlDb,
  id: number,
  parentLabel: string,
): Promise<void> {
  await db.execute('UPDATE nodes SET parent_label = $1 WHERE id = $2', [parentLabel, id]);
}

export async function updateNodeCollapsed(
  db: SqlDb,
  id: number,
  collapsed: boolean,
): Promise<void> {
  await db.execute('UPDATE nodes SET collapsed = $1 WHERE id = $2', [
    writeSqlFlag(collapsed),
    id,
  ]);
}

export async function updateNodeName(db: SqlDb, id: number, name: string): Promise<void> {
  await db.execute('UPDATE nodes SET name = $1 WHERE id = $2', [name, id]);
}

export async function updateNodeWidth(db: SqlDb, id: number, width: number): Promise<void> {
  await db.execute('UPDATE nodes SET width = $1 WHERE id = $2', [width, id]);
}

export async function deleteNode(db: SqlDb, id: number): Promise<void> {
  // Older databases may not have the FK constraint on parent_id, and SQLite's
  // foreign_keys pragma is per-connection, so clean both explicitly.
  await db.execute(
    `DELETE FROM note_edges
     WHERE (source_kind = 'node' AND source_id = $1)
        OR (target_kind = 'node' AND target_id = $2)
        OR (source_kind = 'note' AND source_id IN (SELECT id FROM node_notes WHERE node_id = $3))
        OR (target_kind = 'note' AND target_id IN (SELECT id FROM node_notes WHERE node_id = $4))`,
    [id, id, id, id],
  );
  await db.execute('DELETE FROM node_notes WHERE node_id = $1', [id]);
  await db.execute(
    "UPDATE nodes SET parent_id = NULL, parent_label = '' WHERE parent_id = $1",
    [id],
  );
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

// ---------------------------------------------------------------- node notes

export interface NewNoteInput {
  projectId: number;
  nodeId: number | null;
  title: string;
  content: NoteContent;
  sortOrder?: number;
  now: number;
  x?: number | null;
  y?: number | null;
}

export async function getNodeNote(db: SqlDb, id: number): Promise<NoteRecord | null> {
  const rows = await db.select<NoteRow[]>(
    `SELECT id, project_id AS projectId, node_id AS nodeId, owner_label AS ownerLabel, title,
            content_json AS contentJson, sort_order AS sortOrder,
            created_at AS createdAt, updated_at AS updatedAt, x, y
     FROM node_notes WHERE id = $1`,
    [id],
  );
  return rows[0] ? mapNote(rows[0]) : null;
}

export async function listNotes(db: SqlDb, projectId: number): Promise<NoteRecord[]> {
  const rows = await db.select<NoteRow[]>(
    `SELECT id, project_id AS projectId, node_id AS nodeId, owner_label AS ownerLabel, title,
            content_json AS contentJson, sort_order AS sortOrder,
            created_at AS createdAt, updated_at AS updatedAt, x, y
     FROM node_notes
     WHERE project_id = $1
     ORDER BY node_id, sort_order, id`,
    [projectId],
  );
  return rows.map(mapNote);
}

export async function insertNodeNote(db: SqlDb, input: NewNoteInput): Promise<NoteRecord> {
  let sortOrder = input.sortOrder;
  if (sortOrder === undefined) {
    const rows = await db.select<Array<{ nextOrder: number | null }>>(
      'SELECT MAX(sort_order) AS nextOrder FROM node_notes WHERE project_id = $1 AND node_id IS $2',
      [input.projectId, input.nodeId],
    );
    sortOrder = Number(rows[0]?.nextOrder ?? -1) + 1;
  }
  const result = await db.execute(
    `INSERT INTO node_notes
       (project_id, node_id, title, content_json, sort_order, created_at, updated_at, x, y)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      input.projectId,
      input.nodeId,
      input.title,
      JSON.stringify(input.content),
      sortOrder,
      input.now,
      input.now,
      input.x ?? null,
      input.y ?? null,
    ],
  );
  const note = await getNodeNote(db, Number(result.lastInsertId));
  if (!note) throw new Error('创建说明失败');
  return note;
}

export async function updateNodeNote(
  db: SqlDb,
  id: number,
  title: string,
  content: NoteContent,
  now: number,
): Promise<NoteRecord> {
  await db.execute(
    'UPDATE node_notes SET title = $1, content_json = $2, updated_at = $3 WHERE id = $4',
    [title, JSON.stringify(content), now, id],
  );
  const note = await getNodeNote(db, id);
  if (!note) throw new Error('保存说明失败');
  return note;
}

export async function deleteNodeNote(db: SqlDb, id: number): Promise<void> {
  await db.execute(
    `DELETE FROM note_edges
     WHERE (source_kind = 'note' AND source_id = $1)
        OR (target_kind = 'note' AND target_id = $2)`,
    [id, id],
  );
  await db.execute('DELETE FROM node_notes WHERE id = $1', [id]);
}

export async function updateNoteOwner(
  db: SqlDb,
  id: number,
  nodeId: number | null,
): Promise<void> {
  await db.execute('UPDATE node_notes SET node_id = $1 WHERE id = $2', [nodeId, id]);
}

export async function updateNoteOwnerLabel(
  db: SqlDb,
  id: number,
  ownerLabel: string,
): Promise<void> {
  await db.execute('UPDATE node_notes SET owner_label = $1 WHERE id = $2', [ownerLabel, id]);
}

export async function clearNoteOwner(db: SqlDb, id: number): Promise<void> {
  await db.execute("UPDATE node_notes SET node_id = NULL, owner_label = '' WHERE id = $1", [
    id,
  ]);
}

export async function updateNotePosition(
  db: SqlDb,
  id: number,
  x: number,
  y: number,
): Promise<void> {
  await db.execute('UPDATE node_notes SET x = $1, y = $2 WHERE id = $3', [x, y, id]);
}

// ---------------------------------------------------------------- note edges

export interface NewNoteEdgeInput {
  projectId: number;
  sourceKind: NoteEndpointKind;
  sourceId: number;
  targetKind: NoteEndpointKind;
  targetId: number;
  sourceHandle: string | null;
  targetHandle: string | null;
  label?: string;
}

export async function listNoteEdges(
  db: SqlDb,
  projectId: number,
): Promise<NoteEdgeRecord[]> {
  const rows = await db.select<NoteEdgeRow[]>(
    `SELECT id, project_id AS projectId, source_kind AS sourceKind,
            source_id AS sourceId, target_kind AS targetKind, target_id AS targetId,
            source_handle AS sourceHandle, target_handle AS targetHandle, label
     FROM note_edges WHERE project_id = $1 ORDER BY id`,
    [projectId],
  );
  return rows.map(mapNoteEdge);
}

export async function getNoteEdge(
  db: SqlDb,
  id: number,
): Promise<NoteEdgeRecord | null> {
  const rows = await db.select<NoteEdgeRow[]>(
    `SELECT id, project_id AS projectId, source_kind AS sourceKind,
            source_id AS sourceId, target_kind AS targetKind, target_id AS targetId,
            source_handle AS sourceHandle, target_handle AS targetHandle, label
     FROM note_edges WHERE id = $1`,
    [id],
  );
  return rows[0] ? mapNoteEdge(rows[0]) : null;
}

export async function insertNoteEdge(
  db: SqlDb,
  input: NewNoteEdgeInput,
): Promise<NoteEdgeRecord> {
  if (
    input.sourceKind === input.targetKind &&
    input.sourceId === input.targetId
  ) {
    throw new Error('不能连接自身');
  }
  if (input.sourceKind === 'node' && input.targetKind === 'node') {
    throw new Error('说明连线至少需要一端是说明');
  }

  let sourceKind = input.sourceKind;
  let sourceId = input.sourceId;
  let targetKind = input.targetKind;
  let targetId = input.targetId;
  let sourceHandle = input.sourceHandle;
  let targetHandle = input.targetHandle;
  if (
    compareNoteEndpoints(
      { kind: sourceKind, id: sourceId },
      { kind: targetKind, id: targetId },
    ) > 0
  ) {
    sourceKind = input.targetKind;
    sourceId = input.targetId;
    targetKind = input.sourceKind;
    targetId = input.sourceId;
    sourceHandle = input.targetHandle;
    targetHandle = input.sourceHandle;
  }

  const result = await db.execute(
    `INSERT INTO note_edges
       (project_id, source_kind, source_id, target_kind, target_id,
        source_handle, target_handle, label)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      input.projectId,
      sourceKind,
      sourceId,
      targetKind,
      targetId,
      sourceHandle,
      targetHandle,
      input.label ?? '',
    ],
  );
  const edge = await getNoteEdge(db, Number(result.lastInsertId));
  if (!edge) throw new Error('创建说明连线失败');
  return edge;
}

export async function updateNoteEdgeLabel(
  db: SqlDb,
  id: number,
  label: string,
): Promise<void> {
  await db.execute('UPDATE note_edges SET label = $1 WHERE id = $2', [label, id]);
}

export async function deleteNoteEdge(db: SqlDb, id: number): Promise<void> {
  await db.execute('DELETE FROM note_edges WHERE id = $1', [id]);
}
