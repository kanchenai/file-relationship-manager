import {
  ReactFlowProvider,
  useReactFlow,
  type Connection,
  type Edge,
  type FinalConnectionState,
  type NodeChangeset,
  type XYPosition,
} from '@xyflow/react';
import { invoke } from '@tauri-apps/api/core';
import { confirm, open as openDialog } from '@tauri-apps/plugin-dialog';
import {
  ArrowLeft,
  Box,
  CircleAlert,
  ExternalLink,
  FileSearch,
  FolderOpen,
  Link2,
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
  updateNodeWidth,
} from '../db/repositories';
import type { SqlDb } from '../db/types';
import { edgePairKey } from '../lib/edges';
import { buildFileTree, filterTree } from '../lib/fileTree';
import { isImageExtension } from '../lib/fileKind';
import { toFlowEdge, toFlowNode, type FileFlowNode, type LinkFlowEdge } from '../lib/flow';
import { buildFolderTree, countFolderNodes, layoutFolderTree } from '../lib/folderLayout';
import {
  FILE_NODE_HEIGHT_ESTIMATE,
  FILE_NODE_WIDTH,
  PARENT_NODE_HEIGHT_ESTIMATE,
} from '../lib/layout';
import { migrateLegacyContainment } from '../lib/legacyContainment';
import { SYNTHETIC_NODE_PATH_PREFIX } from '../lib/nodeKind';
import { basename, extensionOf, isPathInside } from '../lib/paths';
import { gridPositions } from '../lib/placement';
import { computeRefreshPatches } from '../lib/refresh';
import { nodeMatchesQuery } from '../lib/search';
import {
  getSnapResult,
  SNAP_THRESHOLD_PX,
  type SnapGuides,
  type SnapRect,
} from '../lib/snapping';
import type { NodeRecord, PathStat, ProjectRecord, ScanEntry } from '../lib/types';
import { AddFilesDialog, type AddFilesTab } from './AddFilesDialog';
import { BoardContext, type BoardActions } from './BoardContext';
import { CanvasBoard } from './CanvasBoard';
import { ContextMenu, type ContextMenuItem } from './ContextMenu';
import { FileTreePanel } from './FileTreePanel';
import { Lightbox } from './Lightbox';
import { NodePickerDialog } from './NodePickerDialog';
import { useToast } from './Toast';

/** Where a dropped file card's top-left lands relative to the cursor. */
const FILE_DROP_OFFSET = { x: FILE_NODE_WIDTH / 2, y: 44 };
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

interface ConnectionDraftState {
  /** Screen coordinates for the popup menu. */
  x: number;
  y: number;
  /** Flow coordinates of the release point (where a new node would go). */
  flowPosition: XYPosition;
  sourceId: string;
  sourceHandleId: string | null;
}

interface EditorPageProps {
  projectId: number;
  onBack(): void;
}

function snapRectForNode(
  node: FileFlowNode,
  sizes: Map<string, { width: number; height: number }>,
): SnapRect {
  const measured = sizes.get(node.id);
  const record = node.data.record;
  const width =
    measured?.width ??
    (record.nodeType === 'file' ? record.width ?? FILE_NODE_WIDTH : FILE_NODE_WIDTH);
  const height =
    measured?.height ??
    (record.nodeType === 'parent' ? PARENT_NODE_HEIGHT_ESTIMATE : FILE_NODE_HEIGHT_ESTIMATE);
  return { x: node.position.x, y: node.position.y, width, height };
}

function unionRect(rects: SnapRect[]): SnapRect {
  const left = Math.min(...rects.map((rect) => rect.x));
  const top = Math.min(...rects.map((rect) => rect.y));
  const right = Math.max(...rects.map((rect) => rect.x + rect.width));
  const bottom = Math.max(...rects.map((rect) => rect.y + rect.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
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
  const { screenToFlowPosition, setCenter, fitView, getZoom } = useReactFlow();

  const dbRef = useRef<SqlDb | null>(null);
  const projectRef = useRef<ProjectRecord | null>(null);
  const nodesRef = useRef<FileFlowNode[]>([]);
  const edgesRef = useRef<LinkFlowEdge[]>([]);
  const canvasAreaRef = useRef<HTMLDivElement>(null);
  const searchCursorRef = useRef(-1);
  const renameCancelledRef = useRef(false);
  const connectionMadeRef = useRef(false);
  const measuredSizesRef = useRef(new Map<string, { width: number; height: number }>());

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
  const [connectionMenu, setConnectionMenu] = useState<ConnectionDraftState | null>(null);
  const [nodePicker, setNodePicker] = useState<ConnectionDraftState | null>(null);
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);
  const [addDialog, setAddDialog] = useState<AddDialogState | null>(null);
  const [renamingProject, setRenamingProject] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [dragGhost, setDragGhost] = useState<DragGhostState | null>(null);
  const [snapGuides, setSnapGuides] = useState<SnapGuides | null>(null);

  const tree = useMemo(() => buildFileTree(scanEntries), [scanEntries]);
  const filteredTree = useMemo(() => filterTree(tree, query), [tree, query]);
  const projectFiles = useMemo(
    () => scanEntries.filter((entry) => !entry.isDir),
    [scanEntries],
  );
  const pickableNodes = useMemo(() => {
    if (!nodePicker) return [];
    const sourceId = nodePicker.sourceId;
    return nodes.filter(
      (node) =>
        node.id !== sourceId &&
        !edges.some(
          (edge) =>
            edgePairKey(Number(edge.source), Number(edge.target)) ===
            edgePairKey(Number(node.id), Number(sourceId)),
        ),
    );
  }, [nodePicker, nodes, edges]);

  useEffect(() => {
    nodesRef.current = nodes;
  }, [nodes]);

  useEffect(() => {
    edgesRef.current = edges;
  }, [edges]);

  useEffect(() => {
    searchCursorRef.current = -1;
  }, [query]);

  useEffect(() => {
    setSnapGuides(null);
  }, [projectId]);

  function commitNodes(next: FileFlowNode[]) {
    nodesRef.current = next;
    setNodes(next);
  }

  function handleNodesChange(changes: NodeChangeset<FileFlowNode>) {
    for (const change of changes.getByType('dimensions')) {
      if (change.dimensions) measuredSizesRef.current.set(change.id, change.dimensions);
    }

    const positionChanges = changes.getByType('position');
    const draggedIds = new Set<string>();
    let hasDraggingChange = false;
    for (const change of positionChanges) {
      if (change.dragging === true) {
        hasDraggingChange = true;
        draggedIds.add(change.id);
      }
    }

    if (!hasDraggingChange) {
      if (positionChanges.some((change) => change.dragging === false)) {
        setSnapGuides(null);
      }
      commitNodes(changes.applyTo(nodesRef.current));
      return;
    }

    const nextBase = changes.applyTo(nodesRef.current);
    const draggedNodes = nextBase.filter((node) => draggedIds.has(node.id));
    const otherNodes = nextBase.filter((node) => !draggedIds.has(node.id));
    if (draggedNodes.length === 0 || otherNodes.length === 0) {
      commitNodes(nextBase);
      setSnapGuides(null);
      return;
    }

    const moving = unionRect(
      draggedNodes.map((node) => snapRectForNode(node, measuredSizesRef.current)),
    );
    const result = getSnapResult(
      moving,
      otherNodes.map((node) => snapRectForNode(node, measuredSizesRef.current)),
      SNAP_THRESHOLD_PX / Math.max(getZoom(), 0.05),
    );
    const snapped =
      result.offsetX !== 0 || result.offsetY !== 0
        ? nextBase.map((node) =>
            draggedIds.has(node.id)
              ? {
                  ...node,
                  position: {
                    x: node.position.x + result.offsetX,
                    y: node.position.y + result.offsetY,
                  },
                }
              : node,
          )
        : nextBase;
    commitNodes(snapped);

    const nextGuides: SnapGuides | null =
      result.guides.vertical === undefined && result.guides.horizontal === undefined
        ? null
        : { vertical: result.guides.vertical, horizontal: result.guides.horizontal };
    setSnapGuides((current) => {
      if (!current && !nextGuides) return current;
      if (
        current &&
        nextGuides &&
        current.vertical === nextGuides.vertical &&
        current.horizontal === nextGuides.horizontal
      ) {
        return current;
      }
      return nextGuides;
    });
  }

  function finishNodeDrag(dragged: FileFlowNode[]) {
    setSnapGuides(null);
    if (dragged.length === 0) return;
    const ids = new Set(dragged.map((node) => node.id));
    void persistPositions(nodesRef.current.filter((node) => ids.has(node.id)));
  }

  function newNodePath(): string {
    return `${SYNTHETIC_NODE_PATH_PREFIX}${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }

  function viewportCenterFlow(): XYPosition {
    const rect = canvasAreaRef.current?.getBoundingClientRect();
    const clientX = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
    const clientY = rect ? rect.top + rect.height / 2 : window.innerHeight / 2;
    return screenToFlowPosition({ x: clientX, y: clientY });
  }

  /** Convert a pointer event (mouse or touch) to client/screen coordinates. */
  function clientPoint(event: MouseEvent | TouchEvent): { x: number; y: number } | null {
    if ('clientX' in event) {
      return { x: event.clientX, y: event.clientY };
    }
    const touch = event.changedTouches[0] ?? event.touches[0];
    return touch ? { x: touch.clientX, y: touch.clientY } : null;
  }

  // ------------------------------------------------------------- refresh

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

  // ------------------------------------------------------------- load

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const db = await openDatabase();
        dbRef.current = db;
        measuredSizesRef.current.clear();
        const loadedProject = await getProject(db, projectId);
        if (!loadedProject) {
          toast.push('项目不存在或已被删除', 'error');
          onBack();
          return;
        }

        const [storedNodes, storedEdges] = await Promise.all([
          listNodes(db, projectId),
          listEdges(db, projectId),
        ]);
        let nodeRecords = storedNodes;
        let edgeRecords = storedEdges;

        // Older builds represented parent/child by containment (parent_id +
        // relative coordinates). Convert those links to edges once.
        if (nodeRecords.some((record) => record.parentId !== null)) {
          const migration = migrateLegacyContainment(nodeRecords);
          const updates = new Map(migration.nodes.map((update) => [update.id, update]));
          nodeRecords = nodeRecords.map((record) => {
            const update = updates.get(record.id);
            if (!update) return record;
            return { ...record, x: update.x, y: update.y, parentId: null };
          });
          for (const update of migration.nodes) {
            await updateNodeParent(db, update.id, null, update.x, update.y);
          }
          const pairs = new Set(edgeRecords.map((edge) => edgePairKey(edge.source, edge.target)));
          for (const link of migration.edges) {
            const key = edgePairKey(link.parentId, link.childId);
            if (pairs.has(key)) continue;
            pairs.add(key);
            try {
              const record = await insertEdge(db, {
                projectId,
                source: link.parentId,
                target: link.childId,
                sourceHandle: 'right',
                targetHandle: 'left',
              });
              edgeRecords = [...edgeRecords, record];
            } catch (error) {
              toast.push(`迁移连线失败：${String(error)}`, 'error');
            }
          }
        }

        if (cancelled) return;

        projectRef.current = loadedProject;
        setProject(loadedProject);
        setNameDraft(loadedProject.name);

        const flowNodes = nodeRecords.map(toFlowNode);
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

  // ------------------------------------------------------------- adding nodes

  async function addFileNodes(
    paths: string[],
    dropPoint: XYPosition,
    statsByPath: Map<string, PathStat>,
  ): Promise<NodeRecord[]> {
    const db = dbRef.current;
    const currentProject = projectRef.current;
    if (!db || !currentProject || paths.length === 0) return [];

    const existing = new Set(nodesRef.current.map((node) => node.data.record.path));
    const unique = paths.filter(
      (path, index) => paths.indexOf(path) === index && !existing.has(path),
    );
    if (unique.length === 0) {
      toast.push('这些文件已经在画布上了');
      return [];
    }

    const baseAbsolute = {
      x: dropPoint.x - FILE_DROP_OFFSET.x,
      y: dropPoint.y - FILE_DROP_OFFSET.y,
    };
    const positions = gridPositions(baseAbsolute, unique.length, 3, FILE_NODE_WIDTH + 20, 220);
    const created: NodeRecord[] = [];

    for (const [index, path] of unique.entries()) {
      const stat = statsByPath.get(path);
      const position = positions[index];
      const origin = isPathInside(currentProject.rootPath, path) ? 'project' : 'external';
      try {
        const record = await insertNode(db, {
          projectId: currentProject.id,
          nodeType: 'file',
          path,
          origin,
          name: basename(path),
          extension: extensionOf(path),
          size: stat?.size ?? null,
          mtime: stat?.mtime ?? null,
          x: position.x,
          y: position.y,
          missing: !stat?.exists,
        });
        existing.add(path);
        created.push(record);
      } catch (error) {
        toast.push(`添加 ${basename(path)} 失败：${String(error)}`, 'error');
      }
    }

    if (created.length > 0) {
      commitNodes([...nodesRef.current, ...created.map(toFlowNode)]);
      void touchProject(db, currentProject.id, Date.now());
    }
    const skipped = paths.length - unique.length;
    if (skipped > 0) toast.push(`已跳过 ${skipped} 个重复文件`);
    return created;
  }

  /**
   * Create parent nodes for every folder and file nodes for every file under
   * `folderPath`, then connect each folder parent to its direct children with
   * edges. Nodes are laid out as a left-to-right tree around the drop point.
   */
  async function expandFolder(folderPath: string, folderName: string, dropPoint: XYPosition) {
    const db = dbRef.current;
    const currentProject = projectRef.current;
    if (!db || !currentProject) return;

    const existingPaths = new Set(nodesRef.current.map((node) => node.data.record.path));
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

    const layout = layoutFolderTree(tree);
    const rootNode = layout.nodes[0];
    const shiftX = dropPoint.x - (rootNode.x + FILE_NODE_WIDTH / 2);
    const shiftY = dropPoint.y - (rootNode.y + PARENT_NODE_HEIGHT_ESTIMATE / 2);

    const knownPaths = new Set(existingPaths);
    const blockedPaths = new Set<string>();
    const createdByPath = new Map<string, number>();
    const createdNodes: NodeRecord[] = [];
    const createdEdges: LinkFlowEdge[] = [];

    for (const placed of layout.nodes) {
      if (placed.parentPath !== null) {
        if (blockedPaths.has(placed.parentPath) || !createdByPath.has(placed.parentPath)) {
          blockedPaths.add(placed.path);
          continue;
        }
      }
      if (knownPaths.has(placed.path)) {
        blockedPaths.add(placed.path);
        continue;
      }
      const origin = isPathInside(currentProject.rootPath, placed.path) ? 'project' : 'external';
      try {
        const record = await insertNode(db, {
          projectId: currentProject.id,
          nodeType: placed.kind === 'parent' ? 'parent' : 'file',
          path: placed.path,
          origin,
          name: placed.name,
          extension: placed.extension,
          size: placed.size,
          mtime: placed.mtime,
          x: placed.x + shiftX,
          y: placed.y + shiftY,
          missing: false,
        });
        knownPaths.add(placed.path);
        createdByPath.set(placed.path, record.id);
        createdNodes.push(record);

        if (placed.parentPath !== null) {
          const parentId = createdByPath.get(placed.parentPath);
          if (parentId === undefined) {
            blockedPaths.add(placed.path);
            continue;
          }
          try {
            const edge = await insertEdge(db, {
              projectId: currentProject.id,
              source: parentId,
              target: record.id,
              sourceHandle: 'right',
              targetHandle: 'left',
              label: '',
            });
            createdEdges.push(toFlowEdge(edge));
          } catch (error) {
            toast.push(`创建连线失败：${String(error)}`, 'error');
          }
        }
      } catch (error) {
        blockedPaths.add(placed.path);
        toast.push(`展开 ${placed.name} 失败：${String(error)}`, 'error');
      }
    }

    if (createdNodes.length > 0) {
      commitNodes([...nodesRef.current, ...createdNodes.map(toFlowNode)]);
    }
    if (createdEdges.length > 0) {
      const nextEdges = [...edgesRef.current, ...createdEdges];
      edgesRef.current = nextEdges;
      setEdges(nextEdges);
    }
    if (createdNodes.length > 0 || createdEdges.length > 0) {
      void touchProject(db, currentProject.id, Date.now());
    }
    const skipped = total - createdNodes.length;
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

  async function createManualNode(point?: XYPosition) {
    const db = dbRef.current;
    const currentProject = projectRef.current;
    if (!db || !currentProject) return;
    const dropPoint = point ?? viewportCenterFlow();
    try {
      const record = await insertNode(db, {
        projectId: currentProject.id,
        nodeType: 'parent',
        path: newNodePath(),
        origin: 'project',
        name: '新建节点',
        extension: '',
        size: null,
        mtime: null,
        x: dropPoint.x - FILE_NODE_WIDTH / 2,
        y: dropPoint.y - PARENT_NODE_HEIGHT_ESTIMATE / 2,
      });
      commitNodes([...nodesRef.current, toFlowNode(record)]);
      setEditingNodeId(null);
      setEditingEdgeId(null);
      setRenamingNodeId(String(record.id));
      void touchProject(db, currentProject.id, Date.now());
    } catch (error) {
      toast.push(`新建节点失败：${String(error)}`, 'error');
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

  // ------------------------------------------------------------- connections

  async function addEdgeToCanvas(
    sourceId: string,
    targetId: string,
    sourceHandleId: string | null,
    targetHandleId: string | null,
  ): Promise<boolean> {
    const db = dbRef.current;
    const currentProject = projectRef.current;
    if (!db || !currentProject) return false;
    if (sourceId === targetId) {
      toast.push('不能连接节点自身', 'error');
      return false;
    }
    const duplicate = edgesRef.current.some(
      (edge) =>
        edgePairKey(Number(edge.source), Number(edge.target)) ===
        edgePairKey(Number(sourceId), Number(targetId)),
    );
    if (duplicate) {
      toast.push('这两个节点之间已经有一条连线了');
      return false;
    }
    const sourceNode = nodesRef.current.find((node) => node.id === sourceId);
    const targetNode = nodesRef.current.find((node) => node.id === targetId);
    if (!sourceNode || !targetNode) return false;

    const targetToRight = targetNode.position.x >= sourceNode.position.x;
    const sourceHandle = sourceHandleId ?? (targetToRight ? 'right' : 'left');
    const targetHandle = targetHandleId ?? (targetToRight ? 'left' : 'right');
    try {
      const record = await insertEdge(db, {
        projectId: currentProject.id,
        source: Number(sourceId),
        target: Number(targetId),
        sourceHandle,
        targetHandle,
      });
      const next = [...edgesRef.current, toFlowEdge(record)];
      edgesRef.current = next;
      setEdges(next);
      void touchProject(db, currentProject.id, Date.now());
      return true;
    } catch (error) {
      toast.push(`创建连线失败：${String(error)}`, 'error');
      return false;
    }
  }

  async function handleConnect(connection: Connection) {
    if (!connection.source || !connection.target) return;
    await addEdgeToCanvas(
      connection.source,
      connection.target,
      connection.sourceHandle ?? null,
      connection.targetHandle ?? null,
    );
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

  function handleConnectionEnd(
    event: MouseEvent | TouchEvent,
    state: FinalConnectionState,
  ) {
    const made = connectionMadeRef.current;
    connectionMadeRef.current = false;
    if (made) return;

    const fromNode = state.fromNode;
    if (!fromNode || !state.fromHandle) return;
    // Releasing on a handle (even an invalid one) is a targeted drop.
    if (state.toHandle) return;
    if (
      state.from &&
      state.to &&
      Math.hypot(state.to.x - state.from.x, state.to.y - state.from.y) < 8
    ) {
      return;
    }
    const point = clientPoint(event);
    if (!point) return;
    const flowPosition = screenToFlowPosition({ x: point.x, y: point.y });
    setMenu(null);
    setConnectionMenu({
      x: point.x,
      y: point.y,
      flowPosition,
      sourceId: fromNode.id,
      sourceHandleId: state.fromHandle.id ?? null,
    });
  }

  async function createNodeFromConnection(draft: ConnectionDraftState) {
    const db = dbRef.current;
    const currentProject = projectRef.current;
    if (!db || !currentProject) return;
    try {
      const record = await insertNode(db, {
        projectId: currentProject.id,
        nodeType: 'parent',
        path: newNodePath(),
        origin: 'project',
        name: '新建节点',
        extension: '',
        size: null,
        mtime: null,
        x: draft.flowPosition.x - FILE_NODE_WIDTH / 2,
        y: draft.flowPosition.y - PARENT_NODE_HEIGHT_ESTIMATE / 2,
      });
      commitNodes([...nodesRef.current, toFlowNode(record)]);
      setEditingNodeId(null);
      setEditingEdgeId(null);
      setRenamingNodeId(String(record.id));
      await addEdgeToCanvas(draft.sourceId, String(record.id), draft.sourceHandleId, null);
      void touchProject(db, currentProject.id, Date.now());
    } catch (error) {
      toast.push(`新建节点失败：${String(error)}`, 'error');
    }
  }

  async function createFileFromConnection(draft: ConnectionDraftState) {
    const db = dbRef.current;
    const currentProject = projectRef.current;
    if (!db || !currentProject) return;
    let selected: string | null = null;
    try {
      const result = await openDialog({
        multiple: false,
        title: '选择文件并新建节点',
      });
      if (typeof result === 'string') selected = result;
    } catch (error) {
      toast.push(`选择文件失败：${String(error)}`, 'error');
      return;
    }
    if (!selected) return;

    let stats: PathStat[] = [];
    try {
      stats = await invoke<PathStat[]>('stat_paths', { paths: [selected] });
    } catch (error) {
      toast.push(`读取文件信息失败：${String(error)}`, 'error');
      return;
    }
    const statByPath = new Map(stats.map((stat) => [stat.path, stat]));
    const created = await addFileNodes([selected], draft.flowPosition, statByPath);
    if (created[0]) {
      await addEdgeToCanvas(
        draft.sourceId,
        String(created[0].id),
        draft.sourceHandleId,
        null,
      );
    }
    await refresh(false);
  }

  function openNodePicker(draft: ConnectionDraftState) {
    setConnectionMenu(null);
    setMenu(null);
    setNodePicker(draft);
  }

  // ------------------------------------------------------------- deleting

  async function deleteNodesFromCanvas(deleted: FileFlowNode[]) {
    const db = dbRef.current;
    if (!db) return;
    const deletedIds = new Set(deleted.map((node) => node.data.record.id));
    const nextNodes = nodesRef.current.filter(
      (node) => !deletedIds.has(node.data.record.id),
    );
    nodesRef.current = nextNodes;
    setNodes(nextNodes);

    const nextEdges = edgesRef.current.filter(
      (edge) =>
        !deletedIds.has(Number(edge.source)) && !deletedIds.has(Number(edge.target)),
    );
    edgesRef.current = nextEdges;
    setEdges(nextEdges);

    for (const node of deleted) {
      try {
        await deleteNode(db, node.data.record.id);
      } catch (error) {
        toast.push(`删除节点失败：${String(error)}`, 'error');
      }
    }
    setEditingNodeId((current) =>
      current && deletedIds.has(Number(current)) ? null : current,
    );
    setRenamingNodeId((current) =>
      current && deletedIds.has(Number(current)) ? null : current,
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
    void deleteNodesFromCanvas([node]);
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

  async function persistPositions(list: FileFlowNode[]) {
    const db = dbRef.current;
    if (!db) return;
    try {
      for (const node of list) {
        await updateNodePosition(db, Number(node.id), node.position.x, node.position.y);
      }
      if (projectRef.current) void touchProject(db, projectRef.current.id, Date.now());
    } catch (error) {
      toast.push(`保存位置失败：${String(error)}`, 'error');
    }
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
    setConnectionMenu(null);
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
    const record = node.data.record;
    const width =
      record.nodeType === 'file' ? record.width ?? FILE_NODE_WIDTH : FILE_NODE_WIDTH;
    const height =
      record.nodeType === 'parent' ? PARENT_NODE_HEIGHT_ESTIMATE : FILE_NODE_HEIGHT_ESTIMATE;
    void setCenter(node.position.x + width / 2, node.position.y + height / 2, {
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
            label: '移除节点',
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
        label: '新建节点',
        icon: <Box size={15} />,
        onSelect: () => void createManualNode(current.position),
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

  function buildConnectionMenuItems(draft: ConnectionDraftState): ContextMenuItem[] {
    return [
      {
        label: '新建节点',
        icon: <Box size={15} />,
        onSelect: () => void createNodeFromConnection(draft),
      },
      {
        label: '新建文件节点…',
        icon: <Plus size={15} />,
        onSelect: () => void createFileFromConnection(draft),
      },
      {
        label: '连接到已有节点…',
        icon: <Link2 size={15} />,
        onSelect: () => openNodePicker(draft),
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
    openNodeMenu: (nodeId, clientX, clientY) => {
      setConnectionMenu(null);
      setMenu({ kind: 'node', nodeId, x: clientX, y: clientY });
    },
    openEdgeMenu: (edgeId, clientX, clientY) => {
      setConnectionMenu(null);
      setMenu({ kind: 'edge', edgeId, x: clientX, y: clientY });
    },
    openPaneMenu: (clientX, clientY) => {
      setConnectionMenu(null);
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
            onClick={() => void createManualNode()}
            title="新建一个节点（不需要关联文件）"
          >
            <Box size={15} />
            新建节点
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
            <div className="canvas-hint">
              左键拖动平移 · Shift 拖动框选 · 节点拖动自动吸附对齐 · 滚轮缩放
            </div>
            {scanError && (
              <div className="scan-banner" role="alert">
                <CircleAlert size={15} />
                无法扫描项目文件夹：{scanError}
              </div>
            )}
            <CanvasBoard
              nodes={nodes}
              edges={edges}
              snapGuides={snapGuides}
              onNodesChange={handleNodesChange}
              onEdgesChange={(changes) => {
                setEdges((previous) => {
                  const next = changes.applyTo(previous);
                  edgesRef.current = next;
                  return next;
                });
              }}
              onConnect={(connection) => {
                connectionMadeRef.current = true;
                void handleConnect(connection);
              }}
              onConnectStart={() => {
                connectionMadeRef.current = false;
                setMenu(null);
                setConnectionMenu(null);
              }}
              onConnectEnd={(event, state) => handleConnectionEnd(event, state)}
              onNodeDragStop={(_event, _node, dragged) => finishNodeDrag(dragged)}
              onSelectionDragStop={(_event, dragged) => finishNodeDrag(dragged)}
              onNodesDelete={(deleted) => void deleteNodesFromCanvas(deleted)}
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

        {connectionMenu && (
          <ContextMenu
            x={connectionMenu.x}
            y={connectionMenu.y}
            items={buildConnectionMenuItems(connectionMenu)}
            onClose={() => setConnectionMenu(null)}
          />
        )}

        {nodePicker && (
          <NodePickerDialog
            nodes={pickableNodes}
            onPick={(nodeId) => {
              const draft = nodePicker;
              setNodePicker(null);
              if (draft) void addEdgeToCanvas(draft.sourceId, nodeId, draft.sourceHandleId, null);
            }}
            onClose={() => setNodePicker(null)}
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
