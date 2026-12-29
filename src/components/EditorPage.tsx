import {
  ReactFlowProvider,
  useReactFlow,
  type Connection,
  type Edge,
  type XYPosition,
} from '@xyflow/react';
import { invoke } from '@tauri-apps/api/core';
import { confirm } from '@tauri-apps/plugin-dialog';
import {
  ArrowLeft,
  CircleAlert,
  ExternalLink,
  FileSearch,
  FolderOpen,
  FolderPlus,
  LoaderCircle,
  Maximize2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { openDatabase } from '../db/database';
import {
  deleteEdge,
  deleteNode,
  getProject,
  insertEdge,
  insertNode,
  listEdges,
  listNodes,
  renameProject,
  touchProject,
  updateEdgeLabel as persistEdgeLabel,
  updateNodeDescription,
  updateNodeMetrics,
  updateNodeName as persistNodeName,
  updateNodeParent,
  updateNodePosition,
  updateNodeSize,
  updateNodeWidth,
} from '../db/repositories';
import type { SqlDb } from '../db/types';
import { edgePairKey } from '../lib/edges';
import { buildFileTree, filterTree } from '../lib/fileTree';
import { isImageExtension } from '../lib/fileKind';
import { toFlowEdge, toFlowNode, type FileFlowNode, type LinkFlowEdge } from '../lib/flow';
import {
  buildFolderTree,
  countFolderNodes,
  layoutFolderTree,
  type PositionedFolderNode,
} from '../lib/folderLayout';
import {
  FILE_NODE_HEIGHT_ESTIMATE,
  FILE_NODE_WIDTH,
  PARENT_DEFAULT_HEIGHT,
  PARENT_DEFAULT_WIDTH,
} from '../lib/layout';
import {
  absolutePositions,
  clampChildPosition,
  findDeepestParentAtPoint,
  fitParentSize,
  orderByParent,
  planPromotions,
  subtreeIds,
  type CanvasGeometryNode,
} from '../lib/parenting';
import { basename, extensionOf, isPathInside } from '../lib/paths';
import { gridPositions } from '../lib/placement';
import { computeRefreshPatches } from '../lib/refresh';
import { nodeMatchesQuery } from '../lib/search';
import type { NodeRecord, PathStat, ProjectRecord, ScanEntry } from '../lib/types';
import { AddFilesDialog, type AddFilesTab } from './AddFilesDialog';
import { BoardContext, type BoardActions } from './BoardContext';
import { CanvasBoard } from './CanvasBoard';
import { ContextMenu, type ContextMenuItem } from './ContextMenu';
import { FileTreePanel } from './FileTreePanel';
import { Lightbox } from './Lightbox';
import { useToast } from './Toast';

/** Where a dropped file card's top-left lands relative to the cursor. */
const FILE_DROP_OFFSET = { x: FILE_NODE_WIDTH / 2, y: 44 };
/** Where a dropped folder container's top-left lands relative to the cursor. */
const FOLDER_DROP_OFFSET = { x: 80, y: 28 };
const LARGE_EXPANSION_THRESHOLD = 150;

type MenuState =
  | { kind: 'node'; x: number; y: number; nodeId: string }
  | { kind: 'edge'; x: number; y: number; edgeId: string }
  | { kind: 'pane'; x: number; y: number; position: XYPosition };

interface LightboxState {
  src: string;
  name: string;
}

interface AddDialogState {
  tab: AddFilesTab;
  /** Drop point in flow coordinates; added nodes land here. */
  anchor: XYPosition;
}

interface DragGhostState {
  name: string;
  x: number;
  y: number;
}

interface EditorPageProps {
  projectId: number;
  onBack(): void;
}

export function EditorPage({ projectId, onBack }: EditorPageProps) {
  return (
    <ReactFlowProvider>
      <EditorInner projectId={projectId} onBack={onBack} />
    </ReactFlowProvider>
  );
}

function EditorInner({ projectId, onBack }: EditorPageProps) {
  const toast = useToast();
  const { screenToFlowPosition, setCenter, fitView } = useReactFlow();

  const dbRef = useRef<SqlDb | null>(null);
  const projectRef = useRef<ProjectRecord | null>(null);
  const nodesRef = useRef<FileFlowNode[]>([]);
  const edgesRef = useRef<LinkFlowEdge[]>([]);
  const measuredSizesRef = useRef<Map<string, { width: number; height: number }>>(new Map());
  const canvasAreaRef = useRef<HTMLDivElement>(null);
  const searchCursorRef = useRef(-1);
  const renameCancelledRef = useRef(false);

  const [project, setProject] = useState<ProjectRecord | null>(null);
  const [nodes, setNodes] = useState<FileFlowNode[]>([]);
  const [edges, setEdges] = useState<LinkFlowEdge[]>([]);
  const [scanEntries, setScanEntries] = useState<ScanEntry[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [editingEdgeId, setEditingEdgeId] = useState<string | null>(null);
  const [renamingNodeId, setRenamingNodeId] = useState<string | null>(null);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);
  const [addDialog, setAddDialog] = useState<AddDialogState | null>(null);
  const [renamingProject, setRenamingProject] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [dragGhost, setDragGhost] = useState<DragGhostState | null>(null);

  const tree = useMemo(() => buildFileTree(scanEntries), [scanEntries]);
  const filteredTree = useMemo(() => filterTree(tree, query), [tree, query]);
  const projectFiles = useMemo(
    () => scanEntries.filter((entry) => !entry.isDir),
    [scanEntries],
  );

  useEffect(() => {
    nodesRef.current = nodes;
  }, [nodes]);

  useEffect(() => {
    edgesRef.current = edges;
  }, [edges]);

  useEffect(() => {
    searchCursorRef.current = -1;
  }, [query]);

  // ------------------------------------------------------------- geometry

  function geometryOfFlowNode(node: FileFlowNode): CanvasGeometryNode {
    const record = node.data.record;
    if (record.nodeType === 'parent') {
      return {
        id: record.id,
        nodeType: 'parent',
        parentId: record.parentId,
        x: node.position.x,
        y: node.position.y,
        width: record.width ?? node.width ?? PARENT_DEFAULT_WIDTH,
        height: record.height ?? node.height ?? PARENT_DEFAULT_HEIGHT,
      };
    }
    const measured = measuredSizesRef.current.get(node.id);
    return {
      id: record.id,
      nodeType: 'file',
      parentId: record.parentId,
      x: node.position.x,
      y: node.position.y,
      width: measured?.width ?? node.width ?? FILE_NODE_WIDTH,
      height: measured?.height ?? node.height ?? FILE_NODE_HEIGHT_ESTIMATE,
    };
  }

  function geometryOfNodes(list: FileFlowNode[]): CanvasGeometryNode[] {
    return list.map(geometryOfFlowNode);
  }

  function orderFlowNodes(list: FileFlowNode[]): FileFlowNode[] {
    return orderByParent(
      list,
      (node) => node.data.record.id,
      (node) => node.data.record.parentId,
    );
  }

  function commitNodes(next: FileFlowNode[], ensureOrder = true) {
    const ordered = ensureOrder ? orderFlowNodes(next) : next;
    nodesRef.current = ordered;
    setNodes(ordered);
  }

  function withParentSize(node: FileFlowNode, width: number, height: number): FileFlowNode {
    return {
      ...node,
      width,
      height,
      style: { ...node.style, width, height },
      data: { record: { ...node.data.record, width, height } },
    };
  }

  /** Grow a parent and its ancestors (never shrink) so new children fit. */
  function growParents(
    list: FileFlowNode[],
    startParentId: number | null,
  ): { nodes: FileFlowNode[]; updates: Map<number, { width: number; height: number }> } {
    const updates = new Map<number, { width: number; height: number }>();
    let working = list;
    let current = startParentId;
    const seen = new Set<number>();
    while (current !== null && !seen.has(current)) {
      seen.add(current);
      const update = fitParentSize(geometryOfNodes(working), current);
      if (!update) break;
      updates.set(update.id, { width: update.width, height: update.height });
      working = working.map((node) =>
        node.data.record.id === update.id
          ? withParentSize(node, update.width, update.height)
          : node,
      );
      current =
        working.find((node) => node.data.record.id === update.id)?.data.record.parentId ?? null;
    }
    return { nodes: working, updates };
  }

  function applyGrowth(
    list: FileFlowNode[],
    parentIds: Array<number | null>,
  ): { nodes: FileFlowNode[]; updates: Map<number, { width: number; height: number }> } {
    let working = list;
    const updates = new Map<number, { width: number; height: number }>();
    for (const parentId of parentIds) {
      if (parentId === null) continue;
      const result = growParents(working, parentId);
      working = result.nodes;
      for (const [id, size] of result.updates) updates.set(id, size);
    }
    return { nodes: working, updates };
  }

  function persistParentSizes(
    db: SqlDb,
    updates: Map<number, { width: number; height: number }>,
  ) {
    for (const [id, size] of updates) {
      void updateNodeSize(db, id, size.width, size.height).catch((error: unknown) => {
        toast.push(`保存父节点尺寸失败：${String(error)}`, 'error');
      });
    }
  }

  function newParentPath(): string {
    return `__parent__:${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }

  function viewportCenterFlow(): XYPosition {
    const rect = canvasAreaRef.current?.getBoundingClientRect();
    const clientX = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
    const clientY = rect ? rect.top + rect.height / 2 : window.innerHeight / 2;
    return screenToFlowPosition({ x: clientX, y: clientY });
  }

  // ------------------------------------------------------------- data load

  async function refresh(silent = false) {
    const db = dbRef.current;
    const currentProject = projectRef.current;
    if (!db || !currentProject) return;
    if (!silent) setRefreshing(true);

    let entries: ScanEntry[] | null = null;
    let errorMessage: string | null = null;
    try {
      entries = await invoke<ScanEntry[]>('scan_folder', { root: currentProject.rootPath });
    } catch (error) {
      errorMessage = String(error);
    }
    setScanEntries(entries ?? []);
    setScanError(errorMessage);

    const currentNodes = nodesRef.current;
    const pathsToStat = currentNodes
      .filter(
        (node) =>
          node.data.record.nodeType === 'file' &&
          (node.data.record.origin === 'external' || entries === null),
      )
      .map((node) => node.data.record.path);

    let stats: PathStat[] = [];
    if (pathsToStat.length > 0) {
      try {
        stats = await invoke<PathStat[]>('stat_paths', { paths: pathsToStat });
      } catch (error) {
        if (!errorMessage) errorMessage = String(error);
      }
    }

    const records = currentNodes.map((node) => node.data.record);
    const patches = computeRefreshPatches(records, entries, stats);
    const patchById = new Map(patches.map((patch) => [patch.id, patch]));
    const recordById = new Map(records.map((record) => [record.id, record]));
    const changed = patches.filter((patch) => {
      const record = recordById.get(patch.id);
      return (
        record &&
        (record.missing !== patch.missing ||
          record.size !== patch.size ||
          record.mtime !== patch.mtime)
      );
    });

    for (const patch of changed) {
      try {
        await updateNodeMetrics(db, patch.id, patch);
      } catch (error) {
        toast.push(`更新节点状态失败：${String(error)}`, 'error');
      }
    }

    if (!silent) {
      try {
        await touchProject(db, currentProject.id, Date.now());
      } catch {
        // A stale timestamp is not worth interrupting the user for.
      }
    }

    const nextNodes = currentNodes.map((node) => {
      const patch = patchById.get(node.data.record.id);
      if (!patch) return node;
      const record = node.data.record;
      if (
        record.missing === patch.missing &&
        record.size === patch.size &&
        record.mtime === patch.mtime
      ) {
        return node;
      }
      return {
        ...node,
        data: {
          record: {
            ...record,
            missing: patch.missing,
            size: patch.size,
            mtime: patch.mtime,
          },
        },
      };
    });
    nodesRef.current = nextNodes;
    setNodes(nextNodes);

    if (!silent) {
      setRefreshing(false);
      if (errorMessage) toast.push(`刷新失败：${errorMessage}`, 'error');
    }
  }

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const db = await openDatabase();
        dbRef.current = db;
        const loadedProject = await getProject(db, projectId);
        if (!loadedProject) {
          toast.push('项目不存在或已被删除', 'error');
          onBack();
          return;
        }
        const [nodeRecords, edgeRecords] = await Promise.all([
          listNodes(db, projectId),
          listEdges(db, projectId),
        ]);
        if (cancelled) return;

        projectRef.current = loadedProject;
        setProject(loadedProject);
        setNameDraft(loadedProject.name);

        const flowNodes = orderFlowNodes(nodeRecords.map(toFlowNode));
        nodesRef.current = flowNodes;
        setNodes(flowNodes);
        const flowEdges = edgeRecords.map(toFlowEdge);
        edgesRef.current = flowEdges;
        setEdges(flowEdges);

        await refresh(true);
        if (!cancelled) setLoading(false);
      } catch (error) {
        if (!cancelled) {
          toast.push(`打开项目失败：${String(error)}`, 'error');
          setLoading(false);
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
    // The load runs once per project; handlers read live state through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  // ------------------------------------------------------------- node text

  function updateDescription(nodeId: string, description: string) {
    const db = dbRef.current;
    if (!db) return;
    const next = nodesRef.current.map((node) =>
      node.id === nodeId
        ? { ...node, data: { record: { ...node.data.record, description } } }
        : node,
    );
    nodesRef.current = next;
    setNodes(next);
    void updateNodeDescription(db, Number(nodeId), description).catch((error: unknown) => {
      toast.push(`保存说明失败：${String(error)}`, 'error');
    });
    if (projectRef.current) void touchProject(db, projectRef.current.id, Date.now());
  }

  function updateName(nodeId: string, name: string) {
    const db = dbRef.current;
    if (!db) return;
    const next = nodesRef.current.map((node) =>
      node.id === nodeId
        ? { ...node, data: { record: { ...node.data.record, name } } }
        : node,
    );
    nodesRef.current = next;
    setNodes(next);
    void persistNodeName(db, Number(nodeId), name).catch((error: unknown) => {
      toast.push(`重命名失败：${String(error)}`, 'error');
    });
    if (projectRef.current) void touchProject(db, projectRef.current.id, Date.now());
  }

  function updateLabel(edgeId: string, label: string) {
    const db = dbRef.current;
    if (!db) return;
    const next = edgesRef.current.map((edge) =>
      edge.id === edgeId ? { ...edge, data: { label } } : edge,
    );
    edgesRef.current = next;
    setEdges(next);
    void persistEdgeLabel(db, Number(edgeId), label).catch((error: unknown) => {
      toast.push(`保存连线说明失败：${String(error)}`, 'error');
    });
    if (projectRef.current) void touchProject(db, projectRef.current.id, Date.now());
  }

  function resizeImageNode(nodeId: string, width: number) {
    const db = dbRef.current;
    if (!db) return;
    const clamped = Math.round(Math.max(80, Math.min(1200, width)));
    const target = nodesRef.current.find((node) => node.id === nodeId);
    if (!target) return;
    const next = nodesRef.current.map((node) =>
      node.id === nodeId
        ? { ...node, data: { record: { ...node.data.record, width: clamped } } }
        : node,
    );
    nodesRef.current = next;
    setNodes(next);
    void updateNodeWidth(db, Number(nodeId), clamped).catch((error: unknown) => {
      toast.push(`保存图片尺寸失败：${String(error)}`, 'error');
    });
    if (projectRef.current) void touchProject(db, projectRef.current.id, Date.now());
  }

  /**
   * When React Flow reports new node dimensions (image loaded, image resized,
   * description edited), let the containing parent grow if it no longer wraps
   * its children.
   */
  function scheduleParentGrowth(nodeIds: string[]) {
    if (nodeIds.length === 0) return;
    window.setTimeout(() => {
      const db = dbRef.current;
      if (!db) return;
      const parentIds = new Set<number>();
      for (const nodeId of nodeIds) {
        const node = nodesRef.current.find((item) => item.id === nodeId);
        const parentId = node?.data.record.parentId ?? null;
        if (parentId !== null) parentIds.add(parentId);
      }
      if (parentIds.size === 0) return;
      const growth = applyGrowth(nodesRef.current, Array.from(parentIds));
      if (growth.updates.size > 0) {
        commitNodes(growth.nodes);
        persistParentSizes(db, growth.updates);
      }
    }, 200);
  }

  // ------------------------------------------------------------- adding nodes

  async function addFileNodes(
    paths: string[],
    dropPoint: XYPosition,
    statsByPath: Map<string, PathStat>,
  ) {
    const db = dbRef.current;
    const currentProject = projectRef.current;
    if (!db || !currentProject || paths.length === 0) return;

    const existing = new Set(nodesRef.current.map((node) => node.data.record.path));
    const unique = paths.filter(
      (path, index) => paths.indexOf(path) === index && !existing.has(path),
    );
    if (unique.length === 0) {
      toast.push('这些文件已经在画布上了');
      return;
    }

    const geometry = geometryOfNodes(nodesRef.current);
    const absolute = absolutePositions(geometry);
    const targetParentId = findDeepestParentAtPoint(geometry, dropPoint);
    const targetAbsolute =
      targetParentId !== null ? absolute.get(targetParentId) ?? { x: 0, y: 0 } : { x: 0, y: 0 };
    const baseAbsolute = {
      x: dropPoint.x - FILE_DROP_OFFSET.x,
      y: dropPoint.y - FILE_DROP_OFFSET.y,
    };
    const grid = gridPositions(baseAbsolute, unique.length, 3, FILE_NODE_WIDTH + 20, 220);
    const created: NodeRecord[] = [];

    for (const [index, path] of unique.entries()) {
      const stat = statsByPath.get(path);
      const absolutePosition = grid[index];
      let x = absolutePosition.x;
      let y = absolutePosition.y;
      if (targetParentId !== null) {
        const clamped = clampChildPosition(
          absolutePosition.x - targetAbsolute.x,
          absolutePosition.y - targetAbsolute.y,
        );
        x = clamped.x;
        y = clamped.y;
      }
      const origin = isPathInside(currentProject.rootPath, path) ? 'project' : 'external';
      try {
        const record = await insertNode(db, {
          projectId: currentProject.id,
          nodeType: 'file',
          path,
          origin,
          parentId: targetParentId,
          name: basename(path),
          extension: extensionOf(path),
          size: stat?.size ?? null,
          mtime: stat?.mtime ?? null,
          x,
          y,
          missing: !stat?.exists,
        });
        existing.add(path);
        created.push(record);
      } catch (error) {
        toast.push(`添加 ${basename(path)} 失败：${String(error)}`, 'error');
      }
    }

    if (created.length > 0) {
      let next = [...nodesRef.current, ...created.map(toFlowNode)];
      const growth = applyGrowth(next, targetParentId !== null ? [targetParentId] : []);
      next = growth.nodes;
      commitNodes(next);
      persistParentSizes(db, growth.updates);
      void touchProject(db, currentProject.id, Date.now());
    }
    const skipped = paths.length - unique.length;
    if (skipped > 0) toast.push(`已跳过 ${skipped} 个重复文件`);
  }

  async function expandFolder(folderPath: string, folderName: string, dropPoint: XYPosition) {
    const db = dbRef.current;
    const currentProject = projectRef.current;
    if (!db || !currentProject) return;

    const existingPaths = new Set(
      nodesRef.current.map((node) => node.data.record.path),
    );
    if (existingPaths.has(folderPath)) {
      toast.push('这个文件夹已经在画布上了');
      return;
    }

    let entries: ScanEntry[];
    try {
      entries = await invoke<ScanEntry[]>('scan_folder', { root: folderPath });
    } catch (error) {
      toast.push(`读取文件夹失败：${String(error)}`, 'error');
      return;
    }

    const tree = buildFolderTree(entries, folderPath, folderName);
    const total = countFolderNodes(tree);
    if (total > LARGE_EXPANSION_THRESHOLD) {
      const proceed = await confirm(
        `这个文件夹会创建约 ${total} 个节点，确定继续展开吗？`,
        { title: '展开文件夹', kind: 'warning', okLabel: '继续', cancelLabel: '取消' },
      );
      if (!proceed) return;
    }

    const laidOut = layoutFolderTree(tree);
    const geometry = geometryOfNodes(nodesRef.current);
    const absolute = absolutePositions(geometry);
    const targetParentId = findDeepestParentAtPoint(geometry, dropPoint);
    const targetAbsolute =
      targetParentId !== null ? absolute.get(targetParentId) ?? { x: 0, y: 0 } : { x: 0, y: 0 };
    const rootAbsolute = {
      x: dropPoint.x - FOLDER_DROP_OFFSET.x,
      y: dropPoint.y - FOLDER_DROP_OFFSET.y,
    };
    let rootX = rootAbsolute.x;
    let rootY = rootAbsolute.y;
    if (targetParentId !== null) {
      const clamped = clampChildPosition(
        rootAbsolute.x - targetAbsolute.x,
        rootAbsolute.y - targetAbsolute.y,
      );
      rootX = clamped.x;
      rootY = clamped.y;
    }

    const knownPaths = new Set(existingPaths);
    const created: NodeRecord[] = [];
    const sqlDb = db;
    const activeProject = currentProject;

    async function createFromLayout(
      item: PositionedFolderNode,
      parentId: number | null,
      x: number,
      y: number,
    ): Promise<void> {
      if (knownPaths.has(item.path)) return;
      const origin = isPathInside(activeProject.rootPath, item.path) ? 'project' : 'external';
      try {
        if (item.kind === 'parent') {
          const record = await insertNode(sqlDb, {
            projectId: activeProject.id,
            nodeType: 'parent',
            path: item.path,
            origin,
            parentId,
            name: item.name,
            extension: '',
            size: null,
            mtime: null,
            x,
            y,
            width: item.width,
            height: item.height,
          });
          knownPaths.add(item.path);
          created.push(record);
          for (const child of item.children) {
            await createFromLayout(child, record.id, child.x, child.y);
          }
        } else {
          const record = await insertNode(sqlDb, {
            projectId: activeProject.id,
            nodeType: 'file',
            path: item.path,
            origin,
            parentId,
            name: item.name,
            extension: item.extension,
            size: item.size,
            mtime: item.mtime,
            x,
            y,
            missing: false,
          });
          knownPaths.add(item.path);
          created.push(record);
        }
      } catch (error) {
        toast.push(`展开 ${item.name} 失败：${String(error)}`, 'error');
      }
    }

    await createFromLayout(laidOut, targetParentId, rootX, rootY);

    if (created.length > 0) {
      let next = [...nodesRef.current, ...created.map(toFlowNode)];
      const growth = applyGrowth(next, targetParentId !== null ? [targetParentId] : []);
      next = growth.nodes;
      commitNodes(next);
      persistParentSizes(db, growth.updates);
      void touchProject(db, currentProject.id, Date.now());
    }
    const skipped = total - created.length;
    if (skipped > 0) toast.push(`已跳过 ${skipped} 个已在画布上的节点`);
  }

  async function addPaths(paths: string[], dropPoint: XYPosition) {
    const db = dbRef.current;
    const currentProject = projectRef.current;
    if (!db || !currentProject || paths.length === 0) return;

    const uniquePaths = Array.from(new Set(paths));
    let stats: PathStat[] = [];
    try {
      stats = await invoke<PathStat[]>('stat_paths', { paths: uniquePaths });
    } catch (error) {
      toast.push(`读取文件信息失败：${String(error)}`, 'error');
      return;
    }
    const statByPath = new Map(stats.map((stat) => [stat.path, stat]));
    const directories = uniquePaths.filter((path) => statByPath.get(path)?.isDir);
    const files = uniquePaths.filter((path) => !statByPath.get(path)?.isDir);

    for (const directory of directories) {
      await expandFolder(directory, basename(directory), dropPoint);
    }
    if (files.length > 0) await addFileNodes(files, dropPoint, statByPath);
    // Dropping files/folders refreshes the project tree and every node's
    // existence/size/mtime so the user never has to press 刷新 afterwards.
    await refresh(false);
  }

  async function createManualParent(point?: XYPosition) {
    const db = dbRef.current;
    const currentProject = projectRef.current;
    if (!db || !currentProject) return;
    const dropPoint = point ?? viewportCenterFlow();
    const width = PARENT_DEFAULT_WIDTH;
    const height = PARENT_DEFAULT_HEIGHT;
    const topLeftAbsolute = {
      x: dropPoint.x - width / 2,
      y: dropPoint.y - height / 2,
    };
    const geometry = geometryOfNodes(nodesRef.current);
    const absolute = absolutePositions(geometry);
    const targetParentId = findDeepestParentAtPoint(geometry, dropPoint);
    const targetAbsolute =
      targetParentId !== null ? absolute.get(targetParentId) ?? { x: 0, y: 0 } : { x: 0, y: 0 };
    let x = topLeftAbsolute.x;
    let y = topLeftAbsolute.y;
    if (targetParentId !== null) {
      const clamped = clampChildPosition(
        topLeftAbsolute.x - targetAbsolute.x,
        topLeftAbsolute.y - targetAbsolute.y,
      );
      x = clamped.x;
      y = clamped.y;
    }
    try {
      const record = await insertNode(db, {
        projectId: currentProject.id,
        nodeType: 'parent',
        path: newParentPath(),
        origin: 'project',
        parentId: targetParentId,
        name: '新建父节点',
        extension: '',
        size: null,
        mtime: null,
        x,
        y,
        width,
        height,
      });
      const growth = applyGrowth(
        [...nodesRef.current, toFlowNode(record)],
        targetParentId !== null ? [targetParentId] : [],
      );
      commitNodes(growth.nodes);
      persistParentSizes(db, growth.updates);
      setEditingNodeId(null);
      setEditingEdgeId(null);
      setRenamingNodeId(String(record.id));
      void touchProject(db, currentProject.id, Date.now());
    } catch (error) {
      toast.push(`新建父节点失败：${String(error)}`, 'error');
    }
  }

  function beginTreeDrag(path: string, name: string, event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    const startX = event.clientX;
    const startY = event.clientY;
    let dragging = false;

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      document.body.classList.remove('is-dragging-file');
      setDragGhost(null);
    };

    const onMove = (moveEvent: PointerEvent) => {
      if (!dragging) {
        if (Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) <= 4) return;
        dragging = true;
        document.body.classList.add('is-dragging-file');
      }
      setDragGhost({ name, x: moveEvent.clientX, y: moveEvent.clientY });
    };

    const onUp = (upEvent: PointerEvent) => {
      cleanup();
      if (!dragging) return;
      const rect = canvasAreaRef.current?.getBoundingClientRect();
      if (
        !rect ||
        upEvent.clientX < rect.left ||
        upEvent.clientX > rect.right ||
        upEvent.clientY < rect.top ||
        upEvent.clientY > rect.bottom
      ) {
        return;
      }
      const position = screenToFlowPosition({ x: upEvent.clientX, y: upEvent.clientY });
      void addPaths([path], position);
    };

    const onCancel = () => cleanup();

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  }

  // ------------------------------------------------------------- edges

  async function handleConnect(connection: Connection) {
    const db = dbRef.current;
    const currentProject = projectRef.current;
    if (!db || !currentProject) return;
    if (!connection.source || !connection.target) return;
    if (connection.source === connection.target) {
      toast.push('不能连接节点自身', 'error');
      return;
    }
    const pairExists = edgesRef.current.some(
      (edge) =>
        edgePairKey(Number(edge.source), Number(edge.target)) ===
        edgePairKey(Number(connection.source), Number(connection.target)),
    );
    if (pairExists) {
      toast.push('这两个节点之间已经有一条连线了');
      return;
    }
    try {
      const record = await insertEdge(db, {
        projectId: currentProject.id,
        source: Number(connection.source),
        target: Number(connection.target),
        sourceHandle: connection.sourceHandle ?? null,
        targetHandle: connection.targetHandle ?? null,
      });
      const next = [...edgesRef.current, toFlowEdge(record)];
      edgesRef.current = next;
      setEdges(next);
      void touchProject(db, currentProject.id, Date.now());
    } catch (error) {
      toast.push(`创建连线失败：${String(error)}`, 'error');
    }
  }

  function isValidConnection(connection: Edge | Connection): boolean {
    if (!connection.source || !connection.target) return false;
    if (connection.source === connection.target) return false;
    return !edgesRef.current.some(
      (edge) =>
        edgePairKey(Number(edge.source), Number(edge.target)) ===
        edgePairKey(Number(connection.source), Number(connection.target)),
    );
  }

  // ------------------------------------------------------------- deleting

  async function deleteNodesFromCanvas(deleted: FileFlowNode[], removeConnectedEdges: boolean) {
    const db = dbRef.current;
    if (!db) return;
    const deletedIds = new Set(deleted.map((node) => node.data.record.id));
    const current = nodesRef.current;
    const full = [
      ...current,
      ...deleted.filter((node) => !current.some((item) => item.id === node.id)),
    ];
    const geometry = geometryOfNodes(full);
    const promotions = planPromotions(geometry, deletedIds);
    const promotionById = new Map(promotions.map((promotion) => [promotion.id, promotion]));
    let remaining = current
      .filter((node) => !deletedIds.has(node.data.record.id))
      .map((node) => {
        const promotion = promotionById.get(node.data.record.id);
        if (!promotion) return node;
        return {
          ...node,
          position: { x: promotion.x, y: promotion.y },
          data: { record: { ...node.data.record, parentId: promotion.parentId } },
        };
      });

    const newParentIds = Array.from(
      new Set(
        promotions
          .map((promotion) => promotion.parentId)
          .filter((id): id is number => id !== null),
      ),
    );
    let growthUpdates = new Map<number, { width: number; height: number }>();
    if (newParentIds.length > 0) {
      const growth = applyGrowth(remaining, newParentIds);
      remaining = growth.nodes;
      growthUpdates = growth.updates;
    }
    commitNodes(remaining);

    if (removeConnectedEdges) {
      const removedEdgeIds = new Set<string>();
      const nextEdges = edgesRef.current.filter((edge) => {
        const touchesDeleted =
          deletedIds.has(Number(edge.source)) || deletedIds.has(Number(edge.target));
        if (touchesDeleted) removedEdgeIds.add(edge.id);
        return !touchesDeleted;
      });
      edgesRef.current = nextEdges;
      setEdges(nextEdges);
      if (editingEdgeId && removedEdgeIds.has(editingEdgeId)) setEditingEdgeId(null);
    }

    for (const promotion of promotions) {
      try {
        await updateNodeParent(db, promotion.id, promotion.parentId, promotion.x, promotion.y);
      } catch (error) {
        toast.push(`提升子节点失败：${String(error)}`, 'error');
      }
    }
    for (const node of deleted) {
      try {
        await deleteNode(db, node.data.record.id);
      } catch (error) {
        toast.push(`删除节点失败：${String(error)}`, 'error');
      }
    }
    persistParentSizes(db, growthUpdates);
    setEditingNodeId((currentId) =>
      currentId && deletedIds.has(Number(currentId)) ? null : currentId,
    );
    setRenamingNodeId((currentId) =>
      currentId && deletedIds.has(Number(currentId)) ? null : currentId,
    );
    if (projectRef.current) void touchProject(db, projectRef.current.id, Date.now());
  }

  async function handleEdgesDelete(deleted: LinkFlowEdge[]) {
    const db = dbRef.current;
    if (!db) return;
    try {
      for (const edge of deleted) await deleteEdge(db, Number(edge.id));
    } catch (error) {
      toast.push(`删除连线失败：${String(error)}`, 'error');
    }
    if (projectRef.current) void touchProject(db, projectRef.current.id, Date.now());
    if (editingEdgeId && deleted.some((edge) => edge.id === editingEdgeId)) {
      setEditingEdgeId(null);
    }
  }

  function removeNode(nodeId: string) {
    const node = nodesRef.current.find((item) => item.id === nodeId);
    if (!node) return;
    void deleteNodesFromCanvas([node], true);
  }

  function removeEdge(edgeId: string) {
    const db = dbRef.current;
    if (!db) return;
    const nextEdges = edgesRef.current.filter((edge) => edge.id !== edgeId);
    edgesRef.current = nextEdges;
    setEdges(nextEdges);
    setEditingEdgeId((current) => (current === edgeId ? null : current));
    void deleteEdge(db, Number(edgeId)).catch((error: unknown) => {
      toast.push(`删除连线失败：${String(error)}`, 'error');
    });
    if (projectRef.current) void touchProject(db, projectRef.current.id, Date.now());
  }

  // ------------------------------------------------------------- dragging

  async function finishNodeDrag(dragged: FileFlowNode[]) {
    const db = dbRef.current;
    const currentProject = projectRef.current;
    if (!db || !currentProject || dragged.length === 0) return;

    const draggedById = new Map(dragged.map((node) => [node.id, node]));
    let working = nodesRef.current.map((node) => {
      const moved = draggedById.get(node.id);
      return moved ? { ...node, position: moved.position } : node;
    });

    const initialGeometry = geometryOfNodes(working);
    const absolute = absolutePositions(initialGeometry);
    const draggedIds = new Set(dragged.map((node) => Number(node.id)));
    const topLevel = dragged.filter((node) => {
      const parentId = node.data.record.parentId;
      return parentId === null || !draggedIds.has(parentId);
    });
    const exclude = new Set<number>();
    for (const node of topLevel) {
      for (const id of subtreeIds(initialGeometry, Number(node.id))) exclude.add(id);
    }

    const reparented: Array<{ id: number; parentId: number | null; x: number; y: number }> = [];
    const targetParents: number[] = [];

    for (const node of topLevel) {
      const record = node.data.record;
      const geometryNode = initialGeometry.find((item) => item.id === record.id);
      if (!geometryNode) continue;
      const nodeAbsolute = absolute.get(record.id) ?? {
        x: geometryNode.x,
        y: geometryNode.y,
      };
      const center = {
        x: nodeAbsolute.x + geometryNode.width / 2,
        y: nodeAbsolute.y + geometryNode.height / 2,
      };
      const targetParentId = findDeepestParentAtPoint(initialGeometry, center, exclude);
      if (targetParentId === record.parentId) continue;
      const targetAbsolute =
        targetParentId !== null ? absolute.get(targetParentId) ?? { x: 0, y: 0 } : { x: 0, y: 0 };
      const clamped =
        targetParentId !== null
          ? clampChildPosition(nodeAbsolute.x - targetAbsolute.x, nodeAbsolute.y - targetAbsolute.y)
          : { x: nodeAbsolute.x, y: nodeAbsolute.y };
      reparented.push({ id: record.id, parentId: targetParentId, x: clamped.x, y: clamped.y });
      if (targetParentId !== null) targetParents.push(targetParentId);
    }

    if (reparented.length > 0) {
      const reparentedById = new Map(reparented.map((item) => [item.id, item]));
      working = working.map((node) => {
        const change = reparentedById.get(node.data.record.id);
        if (!change) return node;
        return {
          ...node,
          position: { x: change.x, y: change.y },
          data: { record: { ...node.data.record, parentId: change.parentId } },
        };
      });
    }

    const growth = applyGrowth(working, targetParents);
    working = growth.nodes;
    commitNodes(working);

    for (const node of dragged) {
      const final = working.find((item) => item.id === node.id);
      if (!final) continue;
      const change = reparented.find((item) => item.id === Number(node.id));
      try {
        if (change) {
          await updateNodeParent(db, Number(node.id), change.parentId, final.position.x, final.position.y);
        } else {
          await updateNodePosition(db, Number(node.id), final.position.x, final.position.y);
        }
      } catch (error) {
        toast.push(`保存位置失败：${String(error)}`, 'error');
      }
    }
    persistParentSizes(db, growth.updates);
    void touchProject(db, currentProject.id, Date.now());
  }

  // ------------------------------------------------------------- preview/open

  async function previewNode(nodeId: string) {
    const node = nodesRef.current.find((item) => item.id === nodeId);
    if (!node) return;
    const record = node.data.record;
    if (record.nodeType === 'parent') return;
    if (record.missing) {
      toast.push('文件缺失，无法预览', 'error');
      return;
    }
    if (isImageExtension(record.extension)) {
      try {
        const src = await invoke<string>('image_data_url', {
          path: record.path,
          size: 1600,
        });
        setLightbox({ src, name: record.name });
      } catch (error) {
        toast.push(`图片预览失败：${String(error)}`, 'error');
      }
      return;
    }
    try {
      const usedQuickLook = await invoke<boolean>('preview_file', {
        path: record.path,
      });
      if (!usedQuickLook) await invoke('open_path', { path: record.path });
    } catch (error) {
      toast.push(`无法预览：${String(error)}`, 'error');
    }
  }

  async function openFile(nodeId: string) {
    const node = nodesRef.current.find((item) => item.id === nodeId);
    if (!node || node.data.record.nodeType === 'parent') return;
    if (node.data.record.missing) {
      toast.push('文件缺失，无法打开', 'error');
      return;
    }
    try {
      await invoke('open_path', { path: node.data.record.path });
    } catch (error) {
      toast.push(`无法打开文件：${String(error)}`, 'error');
    }
  }

  async function revealFile(nodeId: string) {
    const node = nodesRef.current.find((item) => item.id === nodeId);
    if (!node || node.data.record.nodeType === 'parent') return;
    try {
      await invoke('reveal_path', { path: node.data.record.path });
    } catch (error) {
      toast.push(`无法在访达中显示：${String(error)}`, 'error');
    }
  }

  // ------------------------------------------------------------- editing states

  function startEditingDescription(nodeId: string) {
    setRenamingNodeId(null);
    setEditingEdgeId(null);
    setEditingNodeId(nodeId);
  }

  function startRenamingNode(nodeId: string) {
    setEditingNodeId(null);
    setEditingEdgeId(null);
    setRenamingNodeId(nodeId);
  }

  function startEditingEdgeLabel(edgeId: string) {
    setRenamingNodeId(null);
    setEditingNodeId(null);
    setEditingEdgeId(edgeId);
  }

  function openAddDialog(tab: AddFilesTab, dropPoint?: XYPosition) {
    setMenu(null);
    setAddDialog({ tab, anchor: dropPoint ?? viewportCenterFlow() });
  }

  function goToNextMatch() {
    const matches = nodesRef.current.filter((node) =>
      nodeMatchesQuery(node.data.record, query),
    );
    if (matches.length === 0) {
      toast.push('没有匹配的节点');
      return;
    }
    const nextIndex = (searchCursorRef.current + 1) % matches.length;
    searchCursorRef.current = nextIndex;
    const node = matches[nextIndex];
    const geometry = geometryOfNodes(nodesRef.current);
    const absolute = absolutePositions(geometry);
    const geometryNode = geometry.find((item) => item.id === node.data.record.id);
    const nodeAbsolute = absolute.get(node.data.record.id) ?? node.position;
    const width = geometryNode?.width ?? FILE_NODE_WIDTH;
    const height = geometryNode?.height ?? FILE_NODE_HEIGHT_ESTIMATE;
    void setCenter(nodeAbsolute.x + width / 2, nodeAbsolute.y + height / 2, {
      zoom: 1,
      duration: 300,
    });
  }

  function startRename() {
    renameCancelledRef.current = false;
    setNameDraft(projectRef.current?.name ?? '');
    setRenamingProject(true);
  }

  async function commitProjectRename() {
    if (renameCancelledRef.current) {
      renameCancelledRef.current = false;
      return;
    }
    const db = dbRef.current;
    const currentProject = projectRef.current;
    if (!db || !currentProject) return;
    const name = nameDraft.trim() || currentProject.name;
    setRenamingProject(false);
    if (name === currentProject.name) {
      setNameDraft(currentProject.name);
      return;
    }
    try {
      await renameProject(db, currentProject.id, name, Date.now());
      const updated = { ...currentProject, name };
      projectRef.current = updated;
      setProject(updated);
      setNameDraft(name);
    } catch (error) {
      toast.push(`重命名失败：${String(error)}`, 'error');
      setNameDraft(currentProject.name);
    }
  }

  function buildMenuItems(current: MenuState): ContextMenuItem[] {
    if (current.kind === 'node') {
      const node = nodesRef.current.find((item) => item.id === current.nodeId);
      if (node?.data.record.nodeType === 'parent') {
        return [
          {
            label: '重命名',
            icon: <Pencil size={15} />,
            onSelect: () => startRenamingNode(current.nodeId),
          },
          {
            label: '编辑说明',
            icon: <Pencil size={15} />,
            onSelect: () => startEditingDescription(current.nodeId),
          },
          {
            label: '移除父节点',
            icon: <Trash2 size={15} />,
            danger: true,
            onSelect: () => removeNode(current.nodeId),
          },
        ];
      }
      return [
        {
          label: '打开',
          icon: <ExternalLink size={15} />,
          onSelect: () => void openFile(current.nodeId),
        },
        {
          label: '在访达 / 资源管理器中显示',
          icon: <FolderOpen size={15} />,
          onSelect: () => void revealFile(current.nodeId),
        },
        {
          label: '编辑说明',
          icon: <Pencil size={15} />,
          onSelect: () => startEditingDescription(current.nodeId),
        },
        {
          label: '移除节点',
          icon: <Trash2 size={15} />,
          danger: true,
          onSelect: () => removeNode(current.nodeId),
        },
      ];
    }
    if (current.kind === 'edge') {
      return [
        {
          label: '编辑连线说明',
          icon: <Pencil size={15} />,
          onSelect: () => startEditingEdgeLabel(current.edgeId),
        },
        {
          label: '删除连线',
          icon: <Trash2 size={15} />,
          danger: true,
          onSelect: () => removeEdge(current.edgeId),
        },
      ];
    }
    return [
      {
        label: '新建父节点',
        icon: <FolderPlus size={15} />,
        onSelect: () => void createManualParent(current.position),
      },
      {
        label: '添加项目文件…',
        icon: <FileSearch size={15} />,
        onSelect: () => openAddDialog('project', current.position),
      },
      {
        label: '添加外部文件…',
        icon: <FolderOpen size={15} />,
        onSelect: () => openAddDialog('external', current.position),
      },
      {
        label: '适应画布',
        icon: <Maximize2 size={15} />,
        onSelect: () => void fitView({ padding: 0.25, maxZoom: 1 }),
      },
    ];
  }

  if (loading) {
    return (
      <div className="editor-state">
        <LoaderCircle size={22} className="spin" />
        <span>正在打开项目…</span>
      </div>
    );
  }

  if (!project) {
    return (
      <div className="editor-state">
        <CircleAlert size={20} />
        <span>项目不存在</span>
        <button className="ghost-btn" onClick={onBack}>
          返回项目列表
        </button>
      </div>
    );
  }

  const boardActions: BoardActions = {
    query,
    editingNodeId,
    editingEdgeId,
    renamingNodeId,
    startEditingDescription,
    stopEditingDescription: () => setEditingNodeId(null),
    updateDescription,
    startRenamingNode,
    stopRenamingNode: () => setRenamingNodeId(null),
    updateNodeName: updateName,
    resizeImageNode,
    startEditingEdgeLabel,
    stopEditingEdgeLabel: () => setEditingEdgeId(null),
    updateEdgeLabel: updateLabel,
    previewNode: (nodeId) => void previewNode(nodeId),
    openNodeMenu: (nodeId, clientX, clientY) =>
      setMenu({ kind: 'node', nodeId, x: clientX, y: clientY }),
    openEdgeMenu: (edgeId, clientX, clientY) =>
      setMenu({ kind: 'edge', edgeId, x: clientX, y: clientY }),
    openPaneMenu: (clientX, clientY) => {
      const position = screenToFlowPosition({ x: clientX, y: clientY });
      setMenu({ kind: 'pane', x: clientX, y: clientY, position });
    },
  };

  const matchCount = query.trim()
    ? nodes.filter((node) => nodeMatchesQuery(node.data.record, query)).length
    : 0;

  return (
    <BoardContext.Provider value={boardActions}>
      <div className="editor">
        <header className="editor-toolbar">
          <button className="icon-btn" onClick={onBack} title="返回项目列表">
            <ArrowLeft size={18} />
          </button>

          {renamingProject ? (
            <input
              autoFocus
              className="project-name-input"
              value={nameDraft}
              onChange={(event) => setNameDraft(event.target.value)}
              onBlur={() => void commitProjectRename()}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  void commitProjectRename();
                } else if (event.key === 'Escape') {
                  renameCancelledRef.current = true;
                  setRenamingProject(false);
                  setNameDraft(projectRef.current?.name ?? '');
                }
              }}
            />
          ) : (
            <button className="project-name" onClick={startRename} title="点击重命名项目">
              {project.name}
              <Pencil size={13} />
            </button>
          )}

          <div className="toolbar-spacer" />

          <div className="search-box" title="按文件名或说明搜索，回车定位下一个">
            <Search size={15} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  goToNextMatch();
                } else if (event.key === 'Escape') {
                  setQuery('');
                }
              }}
              placeholder="搜索文件名或说明…"
            />
            {query && (
              <>
                <span className="search-count">{matchCount}</span>
                <button
                  className="icon-btn tiny"
                  onClick={() => setQuery('')}
                  title="清除搜索"
                >
                  <X size={13} />
                </button>
              </>
            )}
          </div>

          <button
            className="ghost-btn"
            onClick={() => void createManualParent()}
            title="新建一个可容纳文件和其他父节点的容器"
          >
            <FolderPlus size={15} />
            新建父节点
          </button>

          <button
            className="ghost-btn"
            onClick={() => void refresh(false)}
            disabled={refreshing}
            title="重新扫描项目文件夹"
          >
            <RefreshCw size={15} className={refreshing ? 'spin' : ''} />
            刷新
          </button>
          <button
            className="primary-btn"
            onClick={() => openAddDialog('project')}
            title="把文件添加到画布"
          >
            <Plus size={16} />
            添加文件
          </button>
        </header>

        <div className="editor-body">
          <FileTreePanel
            tree={filteredTree}
            forceExpanded={query.trim().length > 0}
            onItemDragStart={beginTreeDrag}
          />
          <div className="canvas-area" ref={canvasAreaRef}>
            {scanError && (
              <div className="scan-banner" role="alert">
                <CircleAlert size={15} />
                无法扫描项目文件夹：{scanError}
              </div>
            )}
            <CanvasBoard
              nodes={nodes}
              edges={edges}
              onNodesChange={(changes) => {
                const dimensionChanges = changes.getByType('dimensions');
                for (const change of dimensionChanges) {
                  if (change.dimensions) {
                    measuredSizesRef.current.set(change.id, {
                      width: change.dimensions.width,
                      height: change.dimensions.height,
                    });
                  }
                }
                setNodes((previous) => {
                  const next = changes.applyTo(previous);
                  nodesRef.current = next;
                  return next;
                });
                scheduleParentGrowth(
                  dimensionChanges
                    .filter((change) => change.dimensions)
                    .map((change) => change.id),
                );
              }}
              onEdgesChange={(changes) => {
                setEdges((previous) => {
                  const next = changes.applyTo(previous);
                  edgesRef.current = next;
                  return next;
                });
              }}
              onConnect={(connection) => void handleConnect(connection)}
              onNodeDragStop={(_event, _node, dragged) => void finishNodeDrag(dragged)}
              onSelectionDragStop={(_event, dragged) => void finishNodeDrag(dragged)}
              onNodesDelete={(deleted) => void deleteNodesFromCanvas(deleted, false)}
              onEdgesDelete={(deleted) => void handleEdgesDelete(deleted)}
              isValidConnection={isValidConnection}
              onAddPaths={(paths, position) => void addPaths(paths, position)}
            />
          </div>
        </div>

        {menu && (
          <ContextMenu
            x={menu.x}
            y={menu.y}
            items={buildMenuItems(menu)}
            onClose={() => setMenu(null)}
          />
        )}

        {lightbox && (
          <Lightbox
            src={lightbox.src}
            name={lightbox.name}
            onClose={() => setLightbox(null)}
          />
        )}

        {addDialog && (
          <AddFilesDialog
            projectFiles={projectFiles}
            initialTab={addDialog.tab}
            onClose={() => setAddDialog(null)}
            onAddProjectFiles={(paths) => void addPaths(paths, addDialog.anchor)}
            onAddExternalFiles={(paths) => void addPaths(paths, addDialog.anchor)}
          />
        )}

        {dragGhost && (
          <div
            className="drag-ghost"
            style={{ left: dragGhost.x + 14, top: dragGhost.y + 12 }}
          >
            {dragGhost.name}
          </div>
        )}
      </div>
    </BoardContext.Provider>
  );
}
