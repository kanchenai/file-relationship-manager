import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { SCHEMA_STATEMENTS, nodeColumnMigrationStatements } from './schema';
import { migrateLegacyContainers } from './legacyContainerMigration';
import { migrateNodeVersions } from './nodeVersionMigration';
import {
  createProject,
  deleteNodeVersion,
  deleteNodeNote,
  deleteNode,
  deleteProject,
  insertNodeNote,
  insertNoteEdge,
  insertEdge,
  insertNode,
  insertNodeVersion,
  listEdges,
  listNoteEdges,
  listNodeVersions,
  listNodes,
  listNotes,
  listProjects,
  updateEdgeLabel,
  updateNodeDescription,
  updateNodeCollapsed,
  updateNodeMetrics,
  updateNodeName,
  updateNodeParentId,
  updateNodeParentLabel,
  updateNodePosition,
  updateNodeActiveFile,
  updateNodeVersionDate,
  updateNodeVersionMetrics,
  updateNodeVersionOrders,
  updateNodeWidth,
  updateNodeNote,
  updateNoteEdgeLabel,
  updateNoteOwner,
  updateNoteOwnerLabel,
  updateNotePosition,
} from './repositories';
import type { SqlDb } from './types';

/** Run the repositories against an in-memory SQLite via node:sqlite. */
class TestDb implements SqlDb {
  private readonly db = new DatabaseSync(':memory:');

  constructor() {
    this.db.exec('PRAGMA foreign_keys = ON');
    for (const statement of SCHEMA_STATEMENTS) this.db.exec(statement);
  }

  async execute(query: string, values: unknown[] = []) {
    const statement = this.db.prepare(toQmark(query));
    const result = statement.run(...(values as never[]));
    return {
      rowsAffected: Number(result.changes),
      lastInsertId:
        result.lastInsertRowid === undefined ? undefined : Number(result.lastInsertRowid),
    };
  }

  async select<T>(query: string, values: unknown[] = []): Promise<T> {
    const statement = this.db.prepare(toQmark(query));
    return statement.all(...(values as never[])) as unknown as T;
  }
}

/** sqlx uses $1 placeholders for SQLite; node:sqlite uses ?. */
function toQmark(query: string): string {
  return query.replace(/\$(\d+)/g, '?');
}

async function setup() {
  const db = new TestDb();
  const project = await createProject(db, 'demo', '/proj', 100);
  return { db, project };
}

describe('project repositories', () => {
  it('creates, counts, and deletes projects', async () => {
    const { db, project } = await setup();
    await insertNode(db, {
      projectId: project.id,
      path: '/proj/a.txt',
      origin: 'project',
      name: 'a.txt',
      extension: 'txt',
      size: 3,
      mtime: 5,
      x: 1,
      y: 2,
    });

    const projects = await listProjects(db);
    expect(projects).toHaveLength(1);
    expect(projects[0]).toMatchObject({ name: 'demo', rootPath: '/proj', nodeCount: 1 });

    await deleteProject(db, project.id);
    expect(await listProjects(db)).toEqual([]);
    expect(await listNodes(db, project.id)).toEqual([]);
    expect(await listNodeVersions(db, project.id)).toEqual([]);
  });
});

describe('node repositories', () => {
  it('inserts and updates node fields', async () => {
    const { db, project } = await setup();
    const node = await insertNode(db, {
      projectId: project.id,
      path: '/proj/a.txt',
      origin: 'project',
      name: 'a.txt',
      extension: 'txt',
      size: 3,
      mtime: 5,
      x: 1,
      y: 2,
    });
    expect(node).toMatchObject({ name: 'a.txt', x: 1, y: 2, missing: false });

    await updateNodePosition(db, node.id, 10, 20);
    await updateNodeDescription(db, node.id, '第一个文件');
    await updateNodeMetrics(db, node.id, { missing: true, size: 9, mtime: 8 });
    await updateNodeWidth(db, node.id, 326);
    const [updated] = await listNodes(db, project.id);
    expect(updated).toMatchObject({
      x: 10,
      y: 20,
      width: 326,
      description: '第一个文件',
      missing: true,
      size: 9,
      mtime: 8,
    });
  });

  it('stores node flags as integers and reads legacy SQLite text flags', async () => {
    const { db, project } = await setup();
    const node = await insertNode(db, {
      projectId: project.id,
      nodeType: 'parent',
      path: '__parent__:flags',
      origin: 'project',
      name: 'flags',
      extension: '',
      size: null,
      mtime: null,
      x: 0,
      y: 0,
    });
    expect(
      await db.select<
        Array<{
          is_text: number;
          missing: number;
          collapsed: number;
          is_text_type: string;
          missing_type: string;
          collapsed_type: string;
        }>
      >(
        `SELECT is_text, missing, collapsed,
           typeof(is_text) AS is_text_type,
           typeof(missing) AS missing_type,
           typeof(collapsed) AS collapsed_type
         FROM nodes WHERE id = $1`,
        [node.id],
      ),
    ).toEqual([
      {
        is_text: 0,
        missing: 0,
        collapsed: 0,
        is_text_type: 'integer',
        missing_type: 'integer',
        collapsed_type: 'integer',
      },
    ]);

    await db.execute(
      "UPDATE nodes SET is_text = 'false', missing = 'false', collapsed = 'false' WHERE id = $1",
      [node.id],
    );
    expect(
      (await listNodes(db, project.id)).find((item) => item.id === node.id),
    ).toMatchObject({ isText: false, missing: false, collapsed: false });

    await db.execute(
      "UPDATE nodes SET is_text = 'true', missing = 'true', collapsed = 'true' WHERE id = $1",
      [node.id],
    );
    expect(
      (await listNodes(db, project.id)).find((item) => item.id === node.id),
    ).toMatchObject({ isText: true, missing: true, collapsed: true });
  });

  it('stores link nodes as text-like nodes without creating a file version', async () => {
    const { db, project } = await setup();
    const node = await insertNode(db, {
      projectId: project.id,
      nodeType: 'file',
      isLink: true,
      path: '__link__:docs',
      origin: 'project',
      name: '文档',
      extension: '',
      size: null,
      mtime: null,
      x: 0,
      y: 0,
      content: 'https://example.com/docs',
    });
    expect(node).toMatchObject({
      isText: true,
      isLink: true,
      content: 'https://example.com/docs',
    });
    expect(await listNodeVersions(db, project.id)).toEqual([]);
  });

  it('binds node flags as numeric values for the SQLite plugin', async () => {
    const base = new TestDb();
    const project = await createProject(base, 'flags', '/flags', 100);
    const captured: unknown[][] = [];
    const db: SqlDb = {
      execute: async (query, values = []) => {
        if (query.startsWith('INSERT INTO nodes')) captured.push(values);
        return base.execute(query, values);
      },
      select: async (query, values = []) => base.select(query, values),
    };
    await insertNode(db, {
      projectId: project.id,
      nodeType: 'parent',
      path: '__parent__:numeric-flags',
      origin: 'project',
      name: 'numeric',
      extension: '',
      size: null,
      mtime: null,
      x: 0,
      y: 0,
    });

    expect(captured).toHaveLength(1);
    expect(captured[0][2]).toBe(0);
    expect(captured[0][16]).toBe(0);
  });

  it('enforces one node per path within a project', async () => {
    const { db, project } = await setup();
    const input = {
      projectId: project.id,
      path: '/proj/a.txt',
      origin: 'project' as const,
      name: 'a.txt',
      extension: 'txt',
      size: 3,
      mtime: 5,
      x: 1,
      y: 2,
    };
    await insertNode(db, input);
    await expect(insertNode(db, input)).rejects.toThrow();
  });

  it('stores container nodes with parent links, size, and names', async () => {
    const { db, project } = await setup();
    const parent = await insertNode(db, {
      projectId: project.id,
      nodeType: 'parent',
      path: '__parent__:1',
      origin: 'project',
      name: '分组',
      extension: '',
      size: null,
      mtime: null,
      x: 1,
      y: 2,
      width: 320,
      height: 200,
    });
    expect(parent).toMatchObject({
      nodeType: 'parent',
      parentId: null,
      width: 320,
      height: 200,
    });

    const child = await insertNode(db, {
      projectId: project.id,
      parentId: parent.id,
      path: '/proj/a.txt',
      origin: 'project',
      name: 'a.txt',
      extension: 'txt',
      size: 3,
      mtime: 5,
      x: 10,
      y: 20,
    });
    expect(child.parentId).toBe(parent.id);

    await updateNodeParentId(db, child.id, null);
    await updateNodePosition(db, child.id, 30, 40);
    await updateNodeName(db, parent.id, '新名字');
    const nodes = await listNodes(db, project.id);
    expect(nodes.find((item) => item.id === child.id)).toMatchObject({
      parentId: null,
      x: 30,
      y: 40,
    });
    expect(nodes.find((item) => item.id === parent.id)).toMatchObject({
      name: '新名字',
      width: 320,
      height: 200,
    });
  });

  it('stores file-like text nodes with separate content and description', async () => {
    const { db, project } = await setup();
    const textNode = await insertNode(db, {
      projectId: project.id,
      nodeType: 'file',
      isText: true,
      path: '__parent__:text-node',
      origin: 'project',
      name: '标题',
      extension: '',
      size: null,
      mtime: null,
      description: '短说明',
      content: '文本节点的实际内容',
      x: 15,
      y: 25,
    });
    expect(textNode).toMatchObject({
      nodeType: 'file',
      isText: true,
      name: '标题',
      description: '短说明',
      content: '文本节点的实际内容',
    });
    expect((await listNodes(db, project.id))[0]).toMatchObject({
      isText: true,
      description: '短说明',
      content: '文本节点的实际内容',
    });
  });

  it('stores collapsed state and promotes children when a parent is deleted', async () => {
    const { db, project } = await setup();
    const parent = await insertNode(db, {
      projectId: project.id,
      nodeType: 'parent',
      path: '__parent__:collapse',
      origin: 'project',
      name: '可收起节点',
      extension: '',
      size: null,
      mtime: null,
      x: 0,
      y: 0,
    });
    const child = await insertNode(db, {
      projectId: project.id,
      path: '/proj/child.txt',
      origin: 'project',
      parentId: parent.id,
      name: 'child.txt',
      extension: 'txt',
      size: 1,
      mtime: 1,
      x: 0,
      y: 0,
    });

    await updateNodeCollapsed(db, parent.id, true);
    expect((await listNodes(db, project.id)).find((item) => item.id === parent.id)?.collapsed).toBe(
      true,
    );

    await deleteNode(db, parent.id);
    expect((await listNodes(db, project.id)).find((item) => item.id === child.id)?.parentId).toBe(
      null,
    );
  });

  it('stores a label on an ownership relation and clears it when the child is promoted', async () => {
    const { db, project } = await setup();
    const parent = await insertNode(db, {
      projectId: project.id,
      nodeType: 'parent',
      path: '__parent__:label',
      origin: 'project',
      name: '父节点',
      extension: '',
      size: null,
      mtime: null,
      x: 0,
      y: 0,
    });
    const child = await insertNode(db, {
      projectId: project.id,
      path: '/proj/labeled.txt',
      origin: 'project',
      name: 'labeled.txt',
      extension: 'txt',
      size: 1,
      mtime: 1,
      x: 0,
      y: 0,
    });

    await updateNodeParentId(db, child.id, parent.id, '从属说明');
    expect((await listNodes(db, project.id)).find((item) => item.id === child.id)).toMatchObject({
      parentId: parent.id,
      parentLabel: '从属说明',
    });
    await updateNodeParentLabel(db, child.id, '改名后的从属说明');
    expect((await listNodes(db, project.id)).find((item) => item.id === child.id)?.parentLabel).toBe(
      '改名后的从属说明',
    );

    await deleteNode(db, parent.id);
    expect((await listNodes(db, project.id)).find((item) => item.id === child.id)).toMatchObject({
      parentId: null,
      parentLabel: '',
    });
  });

  it('creates an initial version for file nodes but not for text or ordinary nodes', async () => {
    const { db, project } = await setup();
    const file = await insertNode(db, {
      projectId: project.id,
      path: '/proj/a.txt',
      origin: 'project',
      name: 'a.txt',
      extension: 'txt',
      size: 3,
      mtime: 5,
      x: 1,
      y: 2,
    });
    const text = await insertNode(db, {
      projectId: project.id,
      nodeType: 'file',
      isText: true,
      path: '__parent__:text-version',
      origin: 'project',
      name: '文本',
      extension: '',
      size: null,
      mtime: null,
      x: 0,
      y: 0,
    });
    const parent = await insertNode(db, {
      projectId: project.id,
      nodeType: 'parent',
      path: '__parent__:no-version',
      origin: 'project',
      name: '分组',
      extension: '',
      size: null,
      mtime: null,
      x: 0,
      y: 0,
    });

    expect(await listNodeVersions(db, project.id)).toEqual([
      expect.objectContaining({
        nodeId: file.id,
        path: '/proj/a.txt',
        sortOrder: 0,
        versionDate: null,
      }),
    ]);
    expect(await listNodeVersions(db, project.id)).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ nodeId: text.id }),
        expect.objectContaining({ nodeId: parent.id }),
      ]),
    );
    await deleteNode(db, file.id);
    expect(await listNodeVersions(db, project.id)).toEqual([]);
  });

  it('orders versions, stores an optional date, and updates the active node file', async () => {
    const { db, project } = await setup();
    const node = await insertNode(db, {
      projectId: project.id,
      path: '/proj/a.txt',
      origin: 'project',
      name: '逻辑文件',
      extension: 'txt',
      size: 3,
      mtime: 5,
      x: 1,
      y: 2,
    });
    const first = (await listNodeVersions(db, project.id))[0];
    const second = await insertNodeVersion(db, {
      projectId: project.id,
      nodeId: node.id,
      path: '/proj/b.txt',
      name: 'b.txt',
      extension: 'txt',
      origin: 'project',
      size: 6,
      mtime: 7,
    });
    expect(second.sortOrder).toBe(1);

    await updateNodeVersionOrders(db, node.id, [second.id, first.id]);
    await updateNodeVersionDate(db, second.id, '2026-12-31');
    await updateNodeVersionMetrics(db, second.id, { missing: true, size: 8, mtime: 9 });
    await updateNodeActiveFile(db, node.id, {
      path: second.path,
      origin: second.origin,
      extension: second.extension,
      size: 8,
      mtime: 9,
      missing: true,
    });

    const versions = await listNodeVersions(db, project.id);
    expect(versions.map((version) => [version.id, version.sortOrder])).toEqual([
      [second.id, 0],
      [first.id, 1],
    ]);
    expect(versions[0]).toMatchObject({
      versionDate: '2026-12-31',
      missing: true,
      size: 8,
      mtime: 9,
    });
    expect((await listNodes(db, project.id))[0]).toMatchObject({
      name: '逻辑文件',
      path: '/proj/b.txt',
      missing: true,
      size: 8,
      mtime: 9,
    });

    await deleteNodeVersion(db, second.id);
    expect(await listNodeVersions(db, project.id)).toHaveLength(1);
  });

  it('rejects a second logical node for the same physical file', async () => {
    const { db, project } = await setup();
    await insertNode(db, {
      projectId: project.id,
      path: '/proj/shared.txt',
      origin: 'project',
      name: 'shared.txt',
      extension: 'txt',
      size: 1,
      mtime: 1,
      x: 0,
      y: 0,
    });
    await expect(
      insertNode(db, {
        projectId: project.id,
        path: '/proj/shared.txt',
        origin: 'project',
        name: 'another.txt',
        extension: 'txt',
        size: 1,
        mtime: 1,
        x: 0,
        y: 0,
      }),
    ).rejects.toThrow();
  });
});

describe('schema migrations', () => {
  it('adds container columns to an existing v1 nodes table', () => {
    const db = new DatabaseSync(':memory:');
    db.exec(`CREATE TABLE nodes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL,
      path TEXT NOT NULL,
      origin TEXT NOT NULL,
      name TEXT NOT NULL,
      extension TEXT NOT NULL DEFAULT '',
      size INTEGER,
      mtime INTEGER,
      x REAL NOT NULL,
      y REAL NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      missing INTEGER NOT NULL DEFAULT 0
    )`);
    const before = db.prepare('PRAGMA table_info(nodes)').all() as Array<{ name: string }>;
    for (const statement of nodeColumnMigrationStatements(before.map((column) => column.name))) {
      db.exec(statement);
    }
    const after = db.prepare('PRAGMA table_info(nodes)').all() as Array<{ name: string }>;
    expect(after.map((column) => column.name)).toEqual(
      expect.arrayContaining([
        'node_type',
        'parent_id',
        'width',
        'height',
        'collapsed',
        'parent_label',
        'is_text',
        'is_link',
        'content',
      ]),
    );
  });

  it('backfills one version for legacy file nodes and skips text nodes', async () => {
    const { db, project } = await setup();
    await db.execute(
      `INSERT INTO nodes
         (project_id, node_type, is_text, path, origin, name, extension, size, mtime,
          x, y, description, content, missing)
       VALUES ($1, 'file', 0, '/proj/legacy.txt', 'project', 'legacy.txt', 'txt', 4, 5,
               0, 0, '', '', 0)`,
      [project.id],
    );
    await db.execute(
      `INSERT INTO nodes
         (project_id, node_type, is_text, path, origin, name, extension, size, mtime,
          x, y, description, content, missing)
       VALUES ($1, 'file', 1, '__parent__:legacy-text', 'project', '文本', '', NULL, NULL,
               0, 0, '', '', 0)`,
      [project.id],
    );

    await migrateNodeVersions(db);
    await migrateNodeVersions(db);
    const versions = await listNodeVersions(db, project.id);
    expect(versions).toEqual([
      expect.objectContaining({
        path: '/proj/legacy.txt',
        name: 'legacy.txt',
        sortOrder: 0,
        versionDate: null,
      }),
    ]);
  });
});

describe('edge repositories', () => {
  async function nodesPair() {
    const { db, project } = await setup();
    const first = await insertNode(db, {
      projectId: project.id,
      path: '/proj/a.txt',
      origin: 'project',
      name: 'a.txt',
      extension: 'txt',
      size: 1,
      mtime: 1,
      x: 0,
      y: 0,
    });
    const second = await insertNode(db, {
      projectId: project.id,
      path: '/proj/b.txt',
      origin: 'project',
      name: 'b.txt',
      extension: 'txt',
      size: 1,
      mtime: 1,
      x: 0,
      y: 0,
    });
    return { db, project, first, second };
  }

  it('stores an undirected pair in canonical order and rejects duplicates', async () => {
    const { db, project, first, second } = await nodesPair();
    const edge = await insertEdge(db, {
      projectId: project.id,
      source: second.id,
      target: first.id,
      sourceHandle: 'right',
      targetHandle: 'left',
      label: '引用',
    });
    expect(edge.source).toBe(first.id);
    expect(edge.target).toBe(second.id);
    expect(edge.sourceHandle).toBe('left');
    expect(edge.targetHandle).toBe('right');

    await expect(
      insertEdge(db, {
        projectId: project.id,
        source: first.id,
        target: second.id,
        sourceHandle: 'right',
        targetHandle: 'left',
      }),
    ).rejects.toThrow();
  });

  it('updates labels and removes edges with their node', async () => {
    const { db, project, first, second } = await nodesPair();
    const edge = await insertEdge(db, {
      projectId: project.id,
      source: first.id,
      target: second.id,
      sourceHandle: null,
      targetHandle: null,
    });
    await updateEdgeLabel(db, edge.id, '相关');
    expect((await listEdges(db, project.id))[0].label).toBe('相关');

    await deleteNode(db, first.id);
    expect(await listEdges(db, project.id)).toEqual([]);
    expect(await listNodes(db, project.id)).toHaveLength(1);
  });

  it('allows one node to connect to multiple different nodes', async () => {
    const { db, project, first, second } = await nodesPair();
    const freeNode = await insertNode(db, {
      projectId: project.id,
      nodeType: 'parent',
      path: '__parent__:multi',
      origin: 'project',
      name: '节点',
      extension: '',
      size: null,
      mtime: null,
      x: 0,
      y: 0,
    });

    await insertEdge(db, {
      projectId: project.id,
      source: first.id,
      target: second.id,
      sourceHandle: null,
      targetHandle: null,
    });
    await insertEdge(db, {
      projectId: project.id,
      source: first.id,
      target: freeNode.id,
      sourceHandle: null,
      targetHandle: null,
    });

    expect(await listEdges(db, project.id)).toHaveLength(2);
  });
});

describe('node note repositories', () => {
  async function noteNode() {
    const { db, project } = await setup();
    const node = await insertNode(db, {
      projectId: project.id,
      path: '/proj/a.txt',
      origin: 'project',
      name: 'a.txt',
      extension: 'txt',
      size: 1,
      mtime: 1,
      x: 0,
      y: 0,
    });
    return { db, project, node };
  }

  it('creates ordered text and step notes and updates them', async () => {
    const { db, project, node } = await noteNode();
    const textNote = await insertNodeNote(db, {
      projectId: project.id,
      nodeId: node.id,
      title: '设计说明',
      content: { version: 1, kind: 'text', text: '第一段\n第二段' },
      now: 1,
    });
    const stepsNote = await insertNodeNote(db, {
      projectId: project.id,
      nodeId: node.id,
      title: '操作步骤',
      content: {
        version: 1,
        kind: 'steps',
        steps: [
          { id: 's1', text: '打开文件', done: false },
          { id: 's2', text: '检查内容' },
        ],
      },
      now: 2,
    });

    expect(textNote.sortOrder).toBe(0);
    expect(stepsNote.sortOrder).toBe(1);

    const notes = await listNotes(db, project.id);
    expect(notes.map((note) => note.title)).toEqual(['设计说明', '操作步骤']);
    expect(notes[1].content).toEqual({
      version: 1,
      kind: 'steps',
      steps: [
        { id: 's1', text: '打开文件', done: false },
        { id: 's2', text: '检查内容' },
      ],
    });

    const updated = await updateNodeNote(
      db,
      textNote.id,
      '更新后的说明',
      { version: 1, kind: 'text', text: '新内容' },
      3,
    );
    expect(updated).toMatchObject({
      title: '更新后的说明',
      content: { version: 1, kind: 'text', text: '新内容' },
      updatedAt: 3,
    });

    await deleteNodeNote(db, textNote.id);
    expect(await listNotes(db, project.id)).toHaveLength(1);
  });

  it('removes notes when their node is deleted', async () => {
    const { db, project, node } = await noteNode();
    await insertNodeNote(db, {
      projectId: project.id,
      nodeId: node.id,
      title: '',
      content: { version: 1, kind: 'text', text: '说明' },
      now: 1,
    });
    await deleteNode(db, node.id);
    expect(await listNotes(db, project.id)).toEqual([]);
  });

  it('detaches notes and stores their own canvas positions', async () => {
    const { db, project, node } = await noteNode();
    const note = await insertNodeNote(db, {
      projectId: project.id,
      nodeId: node.id,
      title: '',
      content: { version: 1, kind: 'text', text: '先归属于节点' },
      now: 1,
    });

    await updateNoteOwner(db, note.id, null);
    await updateNotePosition(db, note.id, 40, 80);
    const [detached] = await listNotes(db, project.id);
    expect(detached).toMatchObject({
      id: note.id,
      projectId: project.id,
      nodeId: null,
      x: 40,
      y: 80,
      ownerLabel: '',
    });
    await updateNoteOwnerLabel(db, note.id, '挂在节点上');
    await updateNoteOwner(db, note.id, node.id);
    expect((await listNotes(db, project.id))[0]).toMatchObject({
      nodeId: node.id,
      ownerLabel: '挂在节点上',
    });
  });

  it('stores dashed note links and cleans them up with their notes', async () => {
    const { db, project, node } = await noteNode();
    const first = await insertNodeNote(db, {
      projectId: project.id,
      nodeId: node.id,
      title: '一',
      content: { version: 1, kind: 'text', text: '第一条' },
      now: 1,
    });
    const second = await insertNodeNote(db, {
      projectId: project.id,
      nodeId: null,
      title: '二',
      content: { version: 1, kind: 'text', text: '第二条' },
      now: 2,
    });

    const nodeLink = await insertNoteEdge(db, {
      projectId: project.id,
      sourceKind: 'note',
      sourceId: first.id,
      targetKind: 'node',
      targetId: node.id,
      sourceHandle: 'left',
      targetHandle: 'right',
      label: '节点关联',
    });
    expect(nodeLink).toMatchObject({
      sourceKind: 'node',
      sourceId: node.id,
      targetKind: 'note',
      targetId: first.id,
      sourceHandle: 'right',
      targetHandle: 'left',
      label: '节点关联',
    });

    await insertNoteEdge(db, {
      projectId: project.id,
      sourceKind: 'note',
      sourceId: first.id,
      targetKind: 'note',
      targetId: second.id,
      sourceHandle: 'right',
      targetHandle: 'left',
    });
    await updateNoteEdgeLabel(db, nodeLink.id, '更新后的节点关联');
    const links = await listNoteEdges(db, project.id);
    expect(links).toHaveLength(2);
    expect(links.find((link) => link.id === nodeLink.id)?.label).toBe('更新后的节点关联');

    await deleteNodeNote(db, first.id);
    expect(await listNoteEdges(db, project.id)).toEqual([]);
  });

  it('removes node-linked notes and dangling note links when a node is deleted', async () => {
    const { db, project, node } = await noteNode();
    const owned = await insertNodeNote(db, {
      projectId: project.id,
      nodeId: node.id,
      title: '所属',
      content: { version: 1, kind: 'text', text: '随节点删除' },
      now: 1,
    });
    const free = await insertNodeNote(db, {
      projectId: project.id,
      nodeId: null,
      title: '独立',
      content: { version: 1, kind: 'text', text: '保留' },
      x: 10,
      y: 20,
      now: 2,
    });
    await insertNoteEdge(db, {
      projectId: project.id,
      sourceKind: 'note',
      sourceId: owned.id,
      targetKind: 'note',
      targetId: free.id,
      sourceHandle: 'right',
      targetHandle: 'left',
    });
    await insertNoteEdge(db, {
      projectId: project.id,
      sourceKind: 'node',
      sourceId: node.id,
      targetKind: 'note',
      targetId: free.id,
      sourceHandle: 'right',
      targetHandle: 'left',
    });

    await deleteNode(db, node.id);
    expect(await listNoteEdges(db, project.id)).toEqual([]);
    expect(await listNotes(db, project.id)).toEqual([
      expect.objectContaining({ id: free.id, nodeId: null, x: 10, y: 20 }),
    ]);
  });
});

describe('legacy container migration', () => {
  it('converts old container links to ordinary edges and absolute positions once', async () => {
    const { db, project } = await setup();
    const parent = await insertNode(db, {
      projectId: project.id,
      nodeType: 'parent',
      path: '__parent__:legacy',
      origin: 'project',
      name: '旧容器',
      extension: '',
      size: null,
      mtime: null,
      x: 100,
      y: 100,
    });
    const child = await insertNode(db, {
      projectId: project.id,
      path: '/proj/child.txt',
      origin: 'project',
      parentId: parent.id,
      name: 'child.txt',
      extension: 'txt',
      size: 1,
      mtime: 1,
      x: 20,
      y: 30,
    });

    await migrateLegacyContainers(db);

    const nodes = await listNodes(db, project.id);
    expect(nodes.find((node) => node.id === child.id)).toMatchObject({
      parentId: null,
      x: 120,
      y: 130,
    });
    const edges = await listEdges(db, project.id);
    expect(edges).toHaveLength(1);
    expect(edges[0]).toMatchObject({
      source: parent.id,
      target: child.id,
      label: '',
    });
  });
});
