import {
  ReactFlowProvider,
  useReactFlow,
  type Connection,
  type Edge,
  type XYPosition,
} from '@xyflow/react';
import { invoke } from '@tauri-apps/api/core';
import {
  ArrowLeft,
  CircleAlert,
  ExternalLink,
  FileSearch,
  FolderOpen,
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
  updateNodePosition,
} from '../db/repositories';
import type { SqlDb } from '../db/types';
import { edgePairKey } from '../lib/edges';
import { buildFileTree, filterTree } from '../lib/fileTree';
import { isImageExtension } from '../lib/fileKind';
import { toFlowEdge, toFlowNode, type FileFlowNode, type LinkFlowEdge } from '../lib/flow';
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

/** Roughly half a node card: where a new node's top-left goes for a drop. */
const CARD_OFFSET = { x: 110, y: 80 };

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
        (node) => node.data.record.origin === 'external' || entries === null,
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

  async function addPaths(paths: string[], position: XYPosition) {
    const db = dbRef.current;
    const currentProject = projectRef.current;
    if (!db || !currentProject || paths.length === 0) return;

    const existing = new Set(nodesRef.current.map((node) => node.data.record.path));
    const unique = Array.from(new Set(paths)).filter((path) => !existing.has(path));
    if (unique.length === 0) {
      toast.push('这些文件已经在画布上了');
      return;
    }

    let stats: PathStat[] = [];
    try {
      stats = await invoke<PathStat[]>('stat_paths', { paths: unique });
    } catch (error) {
      toast.push(`读取文件信息失败：${String(error)}`, 'error');
      return;
    }
    const statByPath = new Map(stats.map((stat) => [stat.path, stat]));
    const positions = gridPositions(position, unique.length);
    const created: NodeRecord[] = [];

    for (const [index, path] of unique.entries()) {
      const stat = statByPath.get(path);
      const origin = isPathInside(currentProject.rootPath, path) ? 'project' : 'external';
      try {
        const record = await insertNode(db, {
          projectId: currentProject.id,
          path,
          origin,
          name: basename(path),
          extension: extensionOf(path),
          size: stat?.size ?? null,
          mtime: stat?.mtime ?? null,
          x: positions[index].x,
          y: positions[index].y,
          missing: !stat?.exists,
        });
        created.push(record);
      } catch (error) {
        toast.push(`添加 ${basename(path)} 失败：${String(error)}`, 'error');
      }
    }

    if (created.length > 0) {
      const next = [...nodesRef.current, ...created.map(toFlowNode)];
      nodesRef.current = next;
      setNodes(next);
      void touchProject(db, currentProject.id, Date.now());
    }
    const skipped = paths.length - unique.length;
    if (skipped > 0) toast.push(`已跳过 ${skipped} 个重复文件`);
  }

  function beginTreeDrag(path: string, name: string, event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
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
      void addPaths([path], {
        x: position.x - CARD_OFFSET.x,
        y: position.y - CARD_OFFSET.y,
      });
    };

    const onCancel = () => cleanup();

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  }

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

  async function handleNodesDelete(deleted: FileFlowNode[]) {
    const db = dbRef.current;
    if (!db) return;
    try {
      for (const node of deleted) await deleteNode(db, node.data.record.id);
    } catch (error) {
      toast.push(`删除节点失败：${String(error)}`, 'error');
    }
    if (projectRef.current) void touchProject(db, projectRef.current.id, Date.now());
    if (editingNodeId && deleted.some((node) => node.id === editingNodeId)) {
      setEditingNodeId(null);
    }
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

  function removeNode(nodeId: string) {
    const db = dbRef.current;
    if (!db) return;
    const nextNodes = nodesRef.current.filter((node) => node.id !== nodeId);
    nodesRef.current = nextNodes;
    setNodes(nextNodes);
    const nextEdges = edgesRef.current.filter(
      (edge) => edge.source !== nodeId && edge.target !== nodeId,
    );
    edgesRef.current = nextEdges;
    setEdges(nextEdges);
    setEditingNodeId((current) => (current === nodeId ? null : current));
    void deleteNode(db, Number(nodeId)).catch((error: unknown) => {
      toast.push(`移除节点失败：${String(error)}`, 'error');
    });
    if (projectRef.current) void touchProject(db, projectRef.current.id, Date.now());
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

  async function previewNode(nodeId: string) {
    const node = nodesRef.current.find((item) => item.id === nodeId);
    if (!node) return;
    const record = node.data.record;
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
    if (!node) return;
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
    if (!node) return;
    try {
      await invoke('reveal_path', { path: node.data.record.path });
    } catch (error) {
      toast.push(`无法在访达中显示：${String(error)}`, 'error');
    }
  }

  function startEditingDescription(nodeId: string) {
    setEditingEdgeId(null);
    setEditingNodeId(nodeId);
  }

  function startEditingEdgeLabel(edgeId: string) {
    setEditingNodeId(null);
    setEditingEdgeId(edgeId);
  }

  function openAddDialog(tab: AddFilesTab, anchor?: XYPosition) {
    let topLeft = anchor;
    if (!topLeft) {
      const rect = canvasAreaRef.current?.getBoundingClientRect();
      const clientX = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
      const clientY = rect ? rect.top + rect.height / 2 : window.innerHeight / 2;
      const center = screenToFlowPosition({ x: clientX, y: clientY });
      topLeft = { x: center.x - CARD_OFFSET.x, y: center.y - CARD_OFFSET.y };
    }
    setMenu(null);
    setAddDialog({ tab, anchor: topLeft });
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
    const width = node.width ?? 220;
    const height = node.height ?? 150;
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
        label: '添加项目文件…',
        icon: <FileSearch size={15} />,
        onSelect: () =>
          openAddDialog('project', {
            x: current.position.x - CARD_OFFSET.x,
            y: current.position.y - CARD_OFFSET.y,
          }),
      },
      {
        label: '添加外部文件…',
        icon: <FolderOpen size={15} />,
        onSelect: () =>
          openAddDialog('external', {
            x: current.position.x - CARD_OFFSET.x,
            y: current.position.y - CARD_OFFSET.y,
          }),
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
    startEditingDescription,
    stopEditingDescription: () => setEditingNodeId(null),
    updateDescription,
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
            onFileDragStart={beginTreeDrag}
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
                setNodes((previous) => changes.applyTo(previous));
              }}
              onEdgesChange={(changes) => {
                setEdges((previous) => changes.applyTo(previous));
              }}
              onConnect={(connection) => void handleConnect(connection)}
              onNodeDragStop={(_event, _node, dragged) => void persistPositions(dragged)}
              onSelectionDragStop={(_event, dragged) => void persistPositions(dragged)}
              onNodesDelete={(deleted) => void handleNodesDelete(deleted)}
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
