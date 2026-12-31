import {
  NodeChangeset,
  ReactFlowProvider,
  useReactFlow,
  type Connection,
  type Edge,
  type FinalConnectionState,
  type NodeChange,
  type XYPosition,
} from '@xyflow/react';
import { invoke } from '@tauri-apps/api/core';
import { confirm } from '@tauri-apps/plugin-dialog';
import {
  ArrowLeft,
  Box,
  CircleAlert,
  Copy,
  ExternalLink,
  FileSearch,
  FileText,
  GitBranch,
  Link2,
  LayoutGrid,
  LoaderCircle,
  Maximize2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  StickyNote,
  Terminal,
  Trash2,
  Unlink,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { openDatabase } from '../db/database';
import {
  deleteEdge,
  deleteNode,
  deleteNodeNote,
  deleteNodeVersion,
  deleteNoteEdge,
  findNodeVersionByPath,
  getProject,
  insertEdge,
  insertNode,
  insertNodeNote,
  insertNoteEdge,
  insertNodeVersion,
  listEdges,
  listNoteEdges,
  listNodes,
  listNotes,
  listNodeVersions,
  renameProject,
  touchProject,
  updateEdgeLabel as persistEdgeLabel,
  clearNoteOwner,
  updateNoteEdgeLabel,
  updateNoteOwner,
  updateNoteOwnerLabel,
  updateNotePosition,
  updateNodeCollapsed,
  updateNodeContent,
  updateNodeDescription,
  updateNodeMetrics,
  updateNodeName as persistNodeName,
  updateNodeNote,
  updateNodeActiveFile,
  updateNodeParentId,
  updateNodeParentLabel,
  updateNodePosition,
  updateNodeVersionDate,
  updateNodeVersionMetrics,
  updateNodeVersionOrders,
  updateNodeWidth,
} from '../db/repositories';
import type { SqlDb } from '../db/types';
import { edgePairKey } from '../lib/edges';
import type { GitStatus } from '../lib/git';
import type { FileSearchHit } from '../lib/fileSearch';
import { buildFileTree, filterTree } from '../lib/fileTree';
import {
  fileKindFromExtension,
  isImageExtension,
  isTextFileExtension,
  isTextPreviewExtension,
} from '../lib/fileKind';
import {
  toFlowEdge,
  toFlowNode,
  toHierarchyEdge,
  toNoteFlowNode,
  toNoteOwnerEdge,
  toNoteRelationEdge,
  parseHierarchyEdgeId,
  parseNoteNodeId,
  parseNoteOwnerEdgeId,
  parseNoteRelationEdgeId,
  noteNodeId,
  type CanvasFlowNode,
  type FileFlowNode,
  type LinkFlowEdge,
  type NoteFlowNode,
} from '../lib/flow';
import {
  layoutArrangeForest,
  type ArrangeLayoutItem,
  type ArrangeLayoutSide,
  type ArrangeLayoutTree,
} from '../lib/arrangeLayout';
import { buildFolderTree, layoutFolderTree } from '../lib/folderLayout';
import {
  canNodeBeParent,
  getAncestorIds,
  getDescendantIds,
  getHiddenNodeIds,
  wouldCreateCycle,
} from '../lib/hierarchy';
import {
  FILE_NODE_HEIGHT_ESTIMATE,
  FILE_NODE_WIDTH,
  PARENT_NODE_HEIGHT_ESTIMATE,
  TEXT_CONTENT_NODE_HEIGHT_ESTIMATE,
} from '../lib/layout';
import {
  isFileLikeNode,
  isSyntheticNodePath,
  SYNTHETIC_NODE_PATH_PREFIX,
} from '../lib/nodeKind';
import { computeNotePositions, NOTE_HEIGHT_ESTIMATE } from '../lib/noteLayout';
import { noteEdgePairKey } from '../lib/noteEdges';
import { basename, extensionOf, isPathInside } from '../lib/paths';
import {
  gridPositions,
  handleAlignedPosition,
  targetHandleForSource,
  type ConnectionHandleSide,
} from '../lib/placement';
import {
  computeNodeVersionRefreshPatches,
  computeRefreshPatches,
} from '../lib/refresh';
import { defaultsToOwnership, getOwnershipCandidates } from '../lib/relationships';
import { nodeMatchesQuery } from '../lib/search';
import { normalizeHttpUrl } from '../lib/urls';
import {
  compareNodeVersions,
  isSameFileKind,
  isValidVersionDate,
  sortNodeVersions,
  versionsForNode,
} from '../lib/versions';
import {
  getSnapResult,
  SNAP_THRESHOLD_PX,
  type SnapGuides,
  type SnapRect,
} from '../lib/snapping';
import type {
  EdgeRecord,
  NoteContent,
  NoteEdgeRecord,
  NoteRecord,
  NodeRecord,
  NodeVersionRecord,
  PathStat,
  ProjectRecord,
  ScanEntry,
} from '../lib/types';
import { AddFilesDialog, type AddFilesTab } from './AddFilesDialog';
import { BoardContext, type BoardActions } from './BoardContext';
import { CanvasBoard } from './CanvasBoard';
import { ContextMenu, type ContextMenuItem } from './ContextMenu';
import { FileTreePanel } from './FileTreePanel';
import { FileContentSearchDialog } from './FileContentSearchDialog';
import { Lightbox } from './Lightbox';
import { NoteEditorDialog } from './NoteEditorDialog';
import { NodePickerDialog } from './NodePickerDialog';
import { NodePreviewPanel } from './NodePreviewPanel';
import { RemoveNodesDialog, type RemoveNodesChoice } from './RemoveNodesDialog';
import { TextNodeDialog } from './TextNodeDialog';
import { useToast } from './Toast';
import { VersionManagerDialog } from './VersionManagerDialog';
import { VersionDiffDialog } from './VersionDiffDialog';

const LARGE_EXPANSION_THRESHOLD = 150;
const EMPTY_FILE_CARD_HEIGHT_ESTIMATE = 39;
const PENDING_PLACEMENT_SETTLE_MS = 10_000;

type PendingNodePlacement =
  | { kind: 'center'; point: XYPosition }
  | { kind: 'handle'; point: XYPosition; handle: ConnectionHandleSide };

type MenuState =
  | { kind: 'node'; x: number; y: number; nodeId: string }
  | { kind: 'note'; x: number; y: number; noteId: number }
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
  connection: ConnectionDraftState | null;
  versionNodeId: number | null;
}

interface ArrangeNetwork {
  roots: ArrangeLayoutTree[];
  nodeTrees: Map<number, ArrangeLayoutTree>;
  items: Map<string, ArrangeLayoutItem>;
}

interface TextNodeDialogState {
  anchor: XYPosition;
  connection: ConnectionDraftState | null;
  mode: 'text' | 'link';
}

interface DragGhostState {
  name: string;
  x: number;
  y: number;
}

interface VersionDiffState {
  nodeName: string;
  currentName: string;
  currentText: string;
  comparedName: string;
  comparedText: string;
  truncated: boolean;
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

interface DeletePromptState {
  selectedCount: number;
  nodesWithDescendants: number;
  descendantCount: number;
}

interface EditorPageProps {
  projectId: number;
  onBack(): void;
}

function snapRectForNode(
  node: FileFlowNode,
  sizes: Map<string, { width: number; height: number }>,
): SnapRect {
  // React Flow measures the node's layout box (offsetWidth/offsetHeight).
  // Selection and search rings are box-shadows, so they never alter these
  // dimensions or the magnetic-snap anchors.
  const measured = sizes.get(node.id);
  const record = node.data.record;
  const width =
    measured?.width ??
    (record.nodeType === 'file' ? record.width ?? FILE_NODE_WIDTH : FILE_NODE_WIDTH);
  const height =
    measured?.height ??
    (record.nodeType === 'parent'
      ? PARENT_NODE_HEIGHT_ESTIMATE
      : record.isText
        ? TEXT_CONTENT_NODE_HEIGHT_ESTIMATE
        : FILE_NODE_HEIGHT_ESTIMATE);
  return { x: node.position.x, y: node.position.y, width, height };
}

function snapRectForNote(
  noteId: number,
  position: XYPosition,
  sizes: Map<number, { width: number; height: number }>,
): SnapRect {
  const measured = sizes.get(noteId);
  return {
    x: position.x,
    y: position.y,
    width: measured?.width ?? FILE_NODE_WIDTH,
    height: measured?.height ?? NOTE_HEIGHT_ESTIMATE,
  };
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
  const noteEdgesRef = useRef<NoteEdgeRecord[]>([]);
  const notesRef = useRef<NoteRecord[]>([]);
  const versionsRef = useRef<NodeVersionRecord[]>([]);
  const canvasAreaRef = useRef<HTMLDivElement>(null);
  const searchCursorRef = useRef(-1);
  const renameCancelledRef = useRef(false);
  const connectionMadeRef = useRef(false);
  const measuredSizesRef = useRef(new Map<string, { width: number; height: number }>());
  const pendingNodePlacementsRef = useRef(new Map<string, PendingNodePlacement>());
  const pendingNoteHandlesRef = useRef(
    new Map<number, { point: XYPosition; handle: ConnectionHandleSide }>(),
  );
  const activeDragIdsRef = useRef<Set<string>>(new Set());
  const activeNoteDragIdsRef = useRef<Set<number>>(new Set());
  const deletePromptResolverRef = useRef<((choice: RemoveNodesChoice) => void) | null>(null);

  const [project, setProject] = useState<ProjectRecord | null>(null);
  const [nodes, setNodes] = useState<FileFlowNode[]>([]);
  const [edges, setEdges] = useState<LinkFlowEdge[]>([]);
  const [noteEdges, setNoteEdges] = useState<NoteEdgeRecord[]>([]);
  const [notes, setNotes] = useState<NoteRecord[]>([]);
  const [versions, setVersions] = useState<NodeVersionRecord[]>([]);
  const [noteMeasurements, setNoteMeasurements] = useState<
    Map<number, { width: number; height: number }>
  >(() => new Map());
  const [scanEntries, setScanEntries] = useState<ScanEntry[]>([]);
  const [gitStatus, setGitStatus] = useState<GitStatus | null>(null);
  const [fileSearchOpen, setFileSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [treeCollapsed, setTreeCollapsed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [editingContentNodeId, setEditingContentNodeId] = useState<string | null>(null);
  const [editingEdgeId, setEditingEdgeId] = useState<string | null>(null);
  const [renamingNodeId, setRenamingNodeId] = useState<string | null>(null);
  const [selectedHierarchyEdgeIds, setSelectedHierarchyEdgeIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [selectedNoteOwnerEdgeIds, setSelectedNoteOwnerEdgeIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [selectedNoteRelationEdgeIds, setSelectedNoteRelationEdgeIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [selectedNoteIds, setSelectedNoteIds] = useState<Set<number>>(() => new Set());
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [connectionMenu, setConnectionMenu] = useState<ConnectionDraftState | null>(null);
  const [parentPickerNodeId, setParentPickerNodeId] = useState<string | null>(null);
  const [childPickerParentId, setChildPickerParentId] = useState<string | null>(null);
  const [noteOwnerPickerNoteId, setNoteOwnerPickerNoteId] = useState<number | null>(null);
  const [noteDialog, setNoteDialog] = useState<{
    nodeId: string | null;
    noteId: number | null;
    anchor: XYPosition | null;
    targetHandle: ConnectionHandleSide | null;
  } | null>(null);
  const [deletePrompt, setDeletePrompt] = useState<DeletePromptState | null>(null);
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);
  const [addDialog, setAddDialog] = useState<AddDialogState | null>(null);
  const [versionManagerNodeId, setVersionManagerNodeId] = useState<number | null>(null);
  const [versionDiff, setVersionDiff] = useState<VersionDiffState | null>(null);
  const [textNodeDialog, setTextNodeDialog] = useState<TextNodeDialogState | null>(null);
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
  const nodeRecords = useMemo(() => nodes.map((node) => node.data.record), [nodes]);
  const gitChanges = useMemo(
    () =>
      Object.fromEntries(
        (gitStatus?.changes ?? []).map((change) => [change.path, change.status]),
      ) as Record<string, string>,
    [gitStatus],
  );
  const hiddenNodeIds = useMemo(() => getHiddenNodeIds(nodeRecords), [nodeRecords]);
  const nodeById = useMemo(
    () => new Map(nodes.map((node) => [node.data.record.id, node])),
    [nodes],
  );
  const hierarchyEdges = useMemo(() => {
    const result: LinkFlowEdge[] = [];
    for (const node of nodes) {
      const record = node.data.record;
      if (record.parentId === null) continue;
      if (hiddenNodeIds.has(record.id)) continue;
      const parent = nodeById.get(record.parentId);
      if (!parent || !canNodeBeParent(parent.data.record)) continue;
      if (hiddenNodeIds.has(parent.data.record.id)) continue;
      const edge = toHierarchyEdge(parent, node);
      if (selectedHierarchyEdgeIds.has(edge.id)) edge.selected = true;
      result.push(edge);
    }
    return result;
  }, [nodes, nodeById, hiddenNodeIds, selectedHierarchyEdgeIds]);

  useEffect(() => {
    const validIds = new Set(hierarchyEdges.map((edge) => edge.id));
    setSelectedHierarchyEdgeIds((previous) => {
      if (previous.size === 0) return previous;
      const next = new Set<string>();
      for (const edgeId of previous) {
        if (validIds.has(edgeId)) next.add(edgeId);
      }
      return next.size === previous.size ? previous : next;
    });
  }, [hierarchyEdges]);

  const displayNodes = useMemo(
    () => nodes.filter((node) => !hiddenNodeIds.has(node.data.record.id)),
    [nodes, hiddenNodeIds],
  );

  const noteFlowNodes = useMemo<NoteFlowNode[]>(() => {
    const owners = new Map<number, { x: number; y: number; height: number }>();
    for (const node of nodes) {
      const rect = snapRectForNode(node, measuredSizesRef.current);
      owners.set(node.data.record.id, { x: rect.x, y: rect.y, height: rect.height });
    }
    const noteHeights = new Map<number, number>();
    for (const note of notes) {
      const measured = noteMeasurements.get(note.id);
      if (measured) noteHeights.set(note.id, measured.height);
    }
    const positions = computeNotePositions(notes, owners, noteHeights);
    return notes.map((note) => {
      const hidden = note.nodeId !== null && hiddenNodeIds.has(note.nodeId);
      const node = toNoteFlowNode(
        note,
        positions.get(note.id) ?? { x: 0, y: 0 },
        hidden,
        selectedNoteIds.has(note.id),
      );
      const measured = noteMeasurements.get(note.id);
      return measured ? { ...node, measured } : node;
    });
  }, [nodes, notes, hiddenNodeIds, noteMeasurements, selectedNoteIds]);

  const visibleNoteFlowNodes = useMemo(
    () => noteFlowNodes.filter((node) => !node.hidden),
    [noteFlowNodes],
  );

  const canvasNodes = useMemo<CanvasFlowNode[]>(
    () => [...displayNodes, ...visibleNoteFlowNodes],
    [displayNodes, visibleNoteFlowNodes],
  );

  const noteOwnerEdges = useMemo(() => {
    const noteNodeById = new Map(
      visibleNoteFlowNodes.map((node) => [node.data.note.id, node]),
    );
    const result: LinkFlowEdge[] = [];
    for (const note of notes) {
      if (note.nodeId === null) continue;
      const noteNode = noteNodeById.get(note.id);
      const owner = nodeById.get(note.nodeId);
      if (!noteNode || !owner || hiddenNodeIds.has(note.nodeId)) continue;
      const edge = toNoteOwnerEdge(owner, noteNode);
      if (selectedNoteOwnerEdgeIds.has(edge.id)) edge.selected = true;
      result.push(edge);
    }
    return result;
  }, [notes, visibleNoteFlowNodes, nodeById, hiddenNodeIds, selectedNoteOwnerEdgeIds]);

  const noteRelationEdges = useMemo(() => {
    const visibleIds = new Set<string>([
      ...displayNodes.map((node) => node.id),
      ...visibleNoteFlowNodes.map((node) => node.id),
    ]);
    const result: LinkFlowEdge[] = [];
    for (const record of noteEdges) {
      const edge = toNoteRelationEdge(record);
      if (!visibleIds.has(edge.source) || !visibleIds.has(edge.target)) continue;
      if (selectedNoteRelationEdgeIds.has(edge.id)) edge.selected = true;
      result.push(edge);
    }
    return result;
  }, [
    noteEdges,
    displayNodes,
    visibleNoteFlowNodes,
    selectedNoteRelationEdgeIds,
  ]);

  const displayEdges = useMemo(() => {
    const parentById = new Map(nodeRecords.map((record) => [record.id, record.parentId]));
    const ordinary = edges.filter((edge) => {
      const source = Number(edge.source);
      const target = Number(edge.target);
      if (hiddenNodeIds.has(source) || hiddenNodeIds.has(target)) return false;
      if (parentById.get(source) === target || parentById.get(target) === source) return false;
      return true;
    });
    return [...hierarchyEdges, ...ordinary, ...noteOwnerEdges, ...noteRelationEdges];
  }, [
    edges,
    hierarchyEdges,
    hiddenNodeIds,
    nodeRecords,
    noteOwnerEdges,
    noteRelationEdges,
  ]);

  useEffect(() => {
    const validIds = new Set(displayEdges.map((edge) => edge.id));
    const prune = (previous: Set<string>) => {
      if (previous.size === 0) return previous;
      const next = new Set<string>();
      for (const edgeId of previous) {
        if (validIds.has(edgeId)) next.add(edgeId);
      }
      return next.size === previous.size ? previous : next;
    };
    setSelectedNoteOwnerEdgeIds(prune);
    setSelectedNoteRelationEdgeIds(prune);
  }, [displayEdges]);

  const selectedPreviewNode = useMemo(() => {
    if (selectedNoteIds.size > 0) return null;
    const selected = displayNodes.filter((node) => node.selected);
    return selected.length === 1 ? selected[0] : null;
  }, [displayNodes, selectedNoteIds]);

  const selectedPreviewNotes = useMemo(
    () =>
      selectedPreviewNode
        ? notes.filter((note) => note.nodeId === Number(selectedPreviewNode.id))
        : [],
    [notes, selectedPreviewNode],
  );

  const selectedPreviewVersions = useMemo(
    () =>
      selectedPreviewNode
        ? versionsForNode(versions, Number(selectedPreviewNode.id))
        : [],
    [versions, selectedPreviewNode],
  );

  const versionDialogProjectFiles = useMemo(() => {
    if (addDialog?.versionNodeId === null || addDialog?.versionNodeId === undefined) {
      return projectFiles;
    }
    const node = nodeById.get(addDialog.versionNodeId);
    const record = node?.data.record;
    if (!record || record.nodeType !== 'file' || record.isText) return [];
    const kind = fileKindFromExtension(record.extension);
    const knownPaths = new Set(versions.map((version) => version.path));
    return projectFiles.filter(
      (file) =>
        fileKindFromExtension(extensionOf(file.path)) === kind &&
        !knownPaths.has(file.path),
    );
  }, [addDialog?.versionNodeId, nodeById, projectFiles, versions]);

  const versionManagerNode =
    versionManagerNodeId === null
      ? null
      : nodeById.get(versionManagerNodeId) ?? null;

  useEffect(() => {
    setSelectedNoteIds((previous) => {
      if (previous.size === 0) return previous;
      const visible = new Set(
        notes
          .filter((note) => note.nodeId === null || !hiddenNodeIds.has(note.nodeId))
          .map((note) => note.id),
      );
      let changed = false;
      const next = new Set<number>();
      for (const noteId of previous) {
        if (visible.has(noteId)) next.add(noteId);
        else changed = true;
      }
      return changed ? next : previous;
    });
  }, [notes, hiddenNodeIds]);

  useEffect(() => {
    const pending = pendingNodePlacementsRef.current;
    if (pending.size === 0) return;
    const zoom = getZoom() || 1;
    let changed = false;
    const centered: FileFlowNode[] = [];
    const next = nodesRef.current.map((node) => {
      const target = pending.get(node.id);
      if (!target) return node;
      let x: number;
      let y: number;
      if (target.kind === 'center') {
        const card = document.querySelector<HTMLElement>(
          `.react-flow__node[data-id="${node.id}"] .file-node`,
        );
        const measured = card?.getBoundingClientRect() ?? null;
        if (!measured) return node;
        x = target.point.x - measured.width / zoom / 2;
        y = target.point.y - measured.height / zoom / 2;
      } else {
        const nodeElement = document.querySelector<HTMLElement>(
          `.react-flow__node[data-id="${node.id}"]`,
        );
        const handleElement = nodeElement?.querySelector<HTMLElement>(
          `.react-flow__handle-${target.handle}`,
        );
        if (!nodeElement || !handleElement) return node;
        const nodeRect = nodeElement.getBoundingClientRect();
        const handleRect = handleElement.getBoundingClientRect();
        x = target.point.x - (handleRect.left - nodeRect.left) / zoom;
        y = target.point.y - (handleRect.top - nodeRect.top) / zoom;
      }
      if (
        Math.abs(node.position.x - x) < 0.5 &&
        Math.abs(node.position.y - y) < 0.5
      ) {
        return node;
      }
      changed = true;
      const adjusted = { ...node, position: { x, y } };
      centered.push(adjusted);
      return adjusted;
    });
    if (!changed) return;
    commitNodes(next);
    void persistPositions(centered);
  }, [nodes]);

  useEffect(() => {
    const pending = pendingNoteHandlesRef.current;
    if (pending.size === 0) return;
    const zoom = getZoom() || 1;
    let changed = false;
    const adjusted: NoteRecord[] = [];
    const next = notesRef.current.map((note) => {
      const target = pending.get(note.id);
      if (!target) return note;
      const nodeElement = document.querySelector<HTMLElement>(
        `.react-flow__node[data-id="note:${note.id}"]`,
      );
      const handleElement = nodeElement?.querySelector<HTMLElement>(
        `.react-flow__handle-${target.handle}`,
      );
      if (!nodeElement || !handleElement) return note;
      const nodeRect = nodeElement.getBoundingClientRect();
      const handleRect = handleElement.getBoundingClientRect();
      const x = target.point.x - (handleRect.left - nodeRect.left) / zoom;
      const y = target.point.y - (handleRect.top - nodeRect.top) / zoom;
      if (
        Math.abs((note.x ?? 0) - x) < 0.5 &&
        Math.abs((note.y ?? 0) - y) < 0.5
      ) {
        return note;
      }
      changed = true;
      const adjustedNote = { ...note, x, y };
      adjusted.push(adjustedNote);
      return adjustedNote;
    });
    if (!changed) return;
    commitNotes(next);
    void persistNotePositions(adjusted.map((note) => note.id));
  }, [notes, noteMeasurements]);

  const parentPickerCandidates = useMemo(() => {
    if (!parentPickerNodeId) return [];
    const childId = Number(parentPickerNodeId);
    const child = nodeById.get(childId)?.data.record;
    if (!child) return [];
    return nodes.filter((node) => {
      const record = node.data.record;
      if (record.id === childId) return false;
      if (!canNodeBeParent(record)) return false;
      if (hiddenNodeIds.has(record.id)) return false;
      if (record.id === child.parentId) return false;
      return !wouldCreateCycle(nodeRecords, childId, record.id);
    });
  }, [parentPickerNodeId, nodes, nodeById, nodeRecords, hiddenNodeIds]);

  const childPickerCandidates = useMemo(() => {
    if (!childPickerParentId) return [];
    const parentId = Number(childPickerParentId);
    return nodes.filter((node) => {
      const record = node.data.record;
      if (record.id === parentId) return false;
      if (hiddenNodeIds.has(record.id)) return false;
      if (record.parentId !== null) return false;
      return !wouldCreateCycle(nodeRecords, record.id, parentId);
    });
  }, [childPickerParentId, nodes, nodeRecords, hiddenNodeIds]);

  useEffect(() => {
    nodesRef.current = nodes;
  }, [nodes]);

  useEffect(() => {
    edgesRef.current = edges;
  }, [edges]);

  useEffect(() => {
    noteEdgesRef.current = noteEdges;
  }, [noteEdges]);

  useEffect(() => {
    notesRef.current = notes;
  }, [notes]);

  useEffect(() => {
    versionsRef.current = versions;
  }, [versions]);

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

  function handleNodesChange(changes: NodeChangeset<CanvasFlowNode>) {
    const allChanges = changes.toArray();
    const noteChanges = allChanges.filter((change) => parseNoteNodeId(change.id) !== null);
    if (noteChanges.length > 0) {
      const noteSelectChanges = noteChanges.filter((change) => change.type === 'select');
      if (noteSelectChanges.length > 0) {
        setSelectedNoteIds((previous) => {
          let next: Set<number> | null = null;
          for (const change of noteSelectChanges) {
            const noteId = parseNoteNodeId(change.id);
            if (noteId === null) continue;
            if (change.selected) {
              if (!previous.has(noteId)) {
                next ??= new Set(previous);
                next.add(noteId);
              }
            } else if (previous.has(noteId)) {
              next ??= new Set(previous);
              next.delete(noteId);
            }
          }
          return next ?? previous;
        });
      }
      const dimensionsToSet = new Map<number, { width: number; height: number }>();
      const dragPositionUpdates = new Map<number, XYPosition>();
      const otherPositionUpdates = new Map<number, XYPosition>();
      const finalizedNoteIds = new Set<number>();
      let hasDraggingNoteChange = false;
      for (const change of noteChanges) {
        const noteId = parseNoteNodeId(change.id);
        if (noteId === null) continue;
        if (change.type === 'dimensions' && change.dimensions) {
          dimensionsToSet.set(noteId, change.dimensions);
        } else if (change.type === 'position' && change.position) {
          if (change.dragging === true) {
            hasDraggingNoteChange = true;
            pendingNoteHandlesRef.current.delete(noteId);
            dragPositionUpdates.set(noteId, change.position);
            activeNoteDragIdsRef.current.add(noteId);
          } else if (
            change.dragging === false &&
            activeNoteDragIdsRef.current.has(noteId)
          ) {
            // Keep the last snapped position instead of applying React Flow's
            // raw final pointer position.
            finalizedNoteIds.add(noteId);
            activeNoteDragIdsRef.current.delete(noteId);
          } else {
            otherPositionUpdates.set(noteId, change.position);
          }
        }
      }
      if (dimensionsToSet.size > 0) {
        setNoteMeasurements((previous) => {
          const next = new Map(previous);
          for (const [noteId, dimensions] of dimensionsToSet) next.set(noteId, dimensions);
          return next;
        });
      }
      if (hasDraggingNoteChange && dragPositionUpdates.size > 0) {
        const moving = unionRect(
          [...dragPositionUpdates].map(([noteId, position]) =>
            snapRectForNote(noteId, position, noteMeasurements),
          ),
        );
        const targets = [
          ...displayNodes.map((node) => snapRectForNode(node, measuredSizesRef.current)),
          ...noteFlowNodes
            .filter(
              (noteNode) =>
                !noteNode.hidden &&
                !activeNoteDragIdsRef.current.has(noteNode.data.note.id),
            )
            .map((noteNode) =>
              snapRectForNote(
                noteNode.data.note.id,
                noteNode.position,
                noteMeasurements,
              ),
            ),
        ];
        if (targets.length > 0) {
          const result = getSnapResult(
            moving,
            targets,
            SNAP_THRESHOLD_PX / Math.max(getZoom(), 0.05),
          );
          if (result.offsetX !== 0 || result.offsetY !== 0) {
            for (const [noteId, position] of dragPositionUpdates) {
              dragPositionUpdates.set(noteId, {
                x: position.x + result.offsetX,
                y: position.y + result.offsetY,
              });
            }
          }
          const nextGuides: SnapGuides | null =
            result.guides.vertical === undefined && result.guides.horizontal === undefined
              ? null
              : {
                  vertical: result.guides.vertical,
                  horizontal: result.guides.horizontal,
                };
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
        } else {
          setSnapGuides(null);
        }
      } else if (finalizedNoteIds.size > 0) {
        setSnapGuides(null);
      }
      const positionUpdates = new Map([...otherPositionUpdates, ...dragPositionUpdates]);
      if (positionUpdates.size > 0) {
        const nextNotes = notesRef.current.map((note) => {
          const position = positionUpdates.get(note.id);
          return position ? { ...note, x: position.x, y: position.y } : note;
        });
        notesRef.current = nextNotes;
        setNotes(nextNotes);
      }
    }

    const nodeChanges = new NodeChangeset<FileFlowNode>(
      allChanges.filter((change) => parseNoteNodeId(change.id) === null) as NodeChange<FileFlowNode>[],
    );

    for (const change of nodeChanges.getByType('dimensions')) {
      if (change.dimensions) measuredSizesRef.current.set(change.id, change.dimensions);
    }

    const positionChanges = nodeChanges.getByType('position');
    const draggedIds = new Set<string>();
    let hasDraggingChange = false;
    for (const change of positionChanges) {
      if (change.dragging === true) {
        hasDraggingChange = true;
        draggedIds.add(change.id);
        pendingNodePlacementsRef.current.delete(change.id);
        activeDragIdsRef.current.add(change.id);
      }
    }

    if (!hasDraggingChange) {
      const finalizedIds = new Set(
        positionChanges
          .filter(
            (change) =>
              change.dragging === false && activeDragIdsRef.current.has(change.id),
          )
          .map((change) => change.id),
      );
      if (finalizedIds.size > 0) {
        // React Flow emits one last position change with `dragging: false`.
        // Its internal drag items contain the raw pointer positions, so
        // applying that change would drop the magnetic snap offset. Keep the
        // last snapped positions that were committed while dragging.
        const previousPositions = new Map<string, XYPosition>();
        for (const node of nodesRef.current) {
          if (finalizedIds.has(node.id)) {
            previousPositions.set(node.id, { ...node.position });
          }
        }
        const next = nodeChanges.applyTo(nodesRef.current).map((node) => {
          const previousPosition = previousPositions.get(node.id);
          return previousPosition ? { ...node, position: previousPosition } : node;
        });
        for (const id of finalizedIds) activeDragIdsRef.current.delete(id);
        setSnapGuides(null);
        commitNodes(next);
        return;
      }
      if (positionChanges.some((change) => change.dragging === false)) {
        setSnapGuides(null);
      }
      commitNodes(nodeChanges.applyTo(nodesRef.current));
      return;
    }

    const nextBase = nodeChanges.applyTo(nodesRef.current);
    const draggedNodes = nextBase.filter((node) => draggedIds.has(node.id));
    const hiddenIds = getHiddenNodeIds(nextBase.map((node) => node.data.record));
    const otherNodes = nextBase.filter(
      (node) => !draggedIds.has(node.id) && !hiddenIds.has(node.data.record.id),
    );
    const noteTargets = noteFlowNodes
      .filter(
        (noteNode) =>
          !noteNode.hidden &&
          (noteNode.data.note.nodeId === null ||
            !draggedIds.has(String(noteNode.data.note.nodeId))),
      )
      .map((noteNode) =>
        snapRectForNote(noteNode.data.note.id, noteNode.position, noteMeasurements),
      );
    const otherRects = [
      ...otherNodes.map((node) => snapRectForNode(node, measuredSizesRef.current)),
      ...noteTargets,
    ];
    if (draggedNodes.length === 0 || otherRects.length === 0) {
      commitNodes(nextBase);
      setSnapGuides(null);
      return;
    }

    const moving = unionRect(
      draggedNodes.map((node) => snapRectForNode(node, measuredSizesRef.current)),
    );
    const result = getSnapResult(
      moving,
      otherRects,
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

  function finishNodeDrag(dragged: CanvasFlowNode[]) {
    setSnapGuides(null);
    activeDragIdsRef.current.clear();
    activeNoteDragIdsRef.current.clear();
    if (dragged.length === 0) return;
    const nodeIds = new Set(
      dragged
        .filter((node) => parseNoteNodeId(node.id) === null)
        .map((node) => node.id),
    );
    if (nodeIds.size > 0) {
      void persistPositions(nodesRef.current.filter((node) => nodeIds.has(node.id)));
    }
    const noteIds = dragged
      .map((node) => parseNoteNodeId(node.id))
      .filter((id): id is number => id !== null);
    if (noteIds.length > 0) void persistNotePositions(noteIds);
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
    try {
      const status = await invoke<GitStatus | null>('git_status', {
        root: currentProject.rootPath,
      });
      setGitStatus(status);
    } catch {
      setGitStatus(null);
    }

    const currentNodes = nodesRef.current;
    const currentVersions = versionsRef.current;
    const versionedNodeIds = new Set(currentVersions.map((version) => version.nodeId));
    const nodesWithoutVersions = currentNodes.filter(
      (node) =>
        node.data.record.nodeType === 'file' &&
        !node.data.record.isText &&
        !versionedNodeIds.has(node.data.record.id),
    );
    const pathsToStat = Array.from(
      new Set([
        ...currentVersions
          .filter(
            (version) =>
              (version.origin === 'external' || entries === null) &&
              version.path,
          )
          .map((version) => version.path),
        ...nodesWithoutVersions
          .filter(
            (node) =>
              node.data.record.origin === 'external' || entries === null,
          )
          .map((node) => node.data.record.path),
      ]),
    );

    let stats: PathStat[] = [];
    if (pathsToStat.length > 0) {
      try {
        stats = await invoke<PathStat[]>('stat_paths', { paths: pathsToStat });
      } catch (error) {
        if (!errorMessage) errorMessage = String(error);
      }
    }

    const versionPatches = computeNodeVersionRefreshPatches(
      currentVersions,
      entries,
      stats,
    );
    const versionById = new Map(currentVersions.map((version) => [version.id, version]));
    const changedVersions = versionPatches.filter((patch) => {
      const version = versionById.get(patch.id);
      return (
        version &&
        (version.missing !== patch.missing ||
          version.size !== patch.size ||
          version.mtime !== patch.mtime)
      );
    });

    for (const patch of changedVersions) {
      try {
        await updateNodeVersionMetrics(db, patch.id, patch);
      } catch (error) {
        toast.push(`更新版本状态失败：${String(error)}`, 'error');
      }
    }
    const versionPatchById = new Map(versionPatches.map((patch) => [patch.id, patch]));
    const nextVersions = currentVersions.map((version) => {
      const patch = versionPatchById.get(version.id);
      if (
        !patch ||
        (version.missing === patch.missing &&
          version.size === patch.size &&
          version.mtime === patch.mtime)
      ) {
        return version;
      }
      return {
        ...version,
        missing: patch.missing,
        size: patch.size,
        mtime: patch.mtime,
      };
    });
    commitVersions(nextVersions);
    let nextNodes = syncNodesToLatestVersions(nextVersions);

    // Fallback for old or externally created file nodes that predate the
    // version backfill and therefore have no version rows yet.
    const fallbackRecords = nodesWithoutVersions.map((node) => node.data.record);
    const fallbackPatches = computeRefreshPatches(fallbackRecords, entries, stats);
    const fallbackById = new Map(fallbackPatches.map((patch) => [patch.id, patch]));
    const fallbackRecordById = new Map(
      fallbackRecords.map((record) => [record.id, record]),
    );
    const changedFallback = fallbackPatches.filter((patch) => {
      const record = fallbackRecordById.get(patch.id);
      return (
        record &&
        (record.missing !== patch.missing ||
          record.size !== patch.size ||
          record.mtime !== patch.mtime)
      );
    });
    for (const patch of changedFallback) {
      try {
        await updateNodeMetrics(db, patch.id, patch);
      } catch (error) {
        toast.push(`更新节点状态失败：${String(error)}`, 'error');
      }
    }
    if (changedFallback.length > 0) {
      nextNodes = nextNodes.map((node) => {
        const patch = fallbackById.get(node.data.record.id);
        if (!patch) return node;
        const record = node.data.record;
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
    }

    if (!silent) {
      try {
        await touchProject(db, currentProject.id, Date.now());
      } catch {
        // A stale timestamp is not worth interrupting the user for.
      }
    }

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
        pendingNodePlacementsRef.current.clear();
        pendingNoteHandlesRef.current.clear();
        setNoteMeasurements(new Map());
        const loadedProject = await getProject(db, projectId);
        if (!loadedProject) {
          toast.push('项目不存在或已被删除', 'error');
          onBack();
          return;
        }

        const [storedNodes, storedEdges, storedNotes, storedNoteEdges, storedVersions] =
          await Promise.all([
            listNodes(db, projectId),
            listEdges(db, projectId),
            listNotes(db, projectId),
            listNoteEdges(db, projectId),
            listNodeVersions(db, projectId),
          ]);

        if (cancelled) return;

        projectRef.current = loadedProject;
        setProject(loadedProject);
        setNameDraft(loadedProject.name);

        const flowNodes = storedNodes.map(toFlowNode);
        nodesRef.current = flowNodes;
        setNodes(flowNodes);
        const flowEdges = storedEdges.map(toFlowEdge);
        edgesRef.current = flowEdges;
        setEdges(flowEdges);
        noteEdgesRef.current = storedNoteEdges;
        setNoteEdges(storedNoteEdges);
        notesRef.current = storedNotes;
        setNotes(storedNotes);
        versionsRef.current = storedVersions;
        setVersions(storedVersions);
        syncNodesToLatestVersions(storedVersions);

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
    pendingNodePlacementsRef.current.delete(nodeId);
    const db = dbRef.current;
    if (!db) return;
    const target = nodesRef.current.find((node) => node.id === nodeId);
    const next = nodesRef.current.map((node) =>
      node.id === nodeId
        ? { ...node, data: { record: { ...node.data.record, description } } }
        : node,
    );
    nodesRef.current = next;
    setNodes(next);
    void updateNodeDescription(db, Number(nodeId), description).catch((error: unknown) => {
      toast.push(
        `${target?.data.record.isText ? '保存内容' : '保存说明'}失败：${String(error)}`,
        'error',
      );
    });
    if (projectRef.current) void touchProject(db, projectRef.current.id, Date.now());
  }

  function updateContent(nodeId: string, content: string) {
    pendingNodePlacementsRef.current.delete(nodeId);
    const db = dbRef.current;
    if (!db) return;
    const next = nodesRef.current.map((node) =>
      node.id === nodeId
        ? { ...node, data: { record: { ...node.data.record, content } } }
        : node,
    );
    nodesRef.current = next;
    setNodes(next);
    void updateNodeContent(db, Number(nodeId), content).catch((error: unknown) => {
      toast.push(`保存内容失败：${String(error)}`, 'error');
    });
    if (projectRef.current) void touchProject(db, projectRef.current.id, Date.now());
  }

  function updateName(nodeId: string, name: string) {
    pendingNodePlacementsRef.current.delete(nodeId);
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

  function toggleCollapsed(nodeId: string) {
    const db = dbRef.current;
    const current = nodesRef.current;
    const node = current.find((item) => item.id === nodeId);
    if (!db || !node || !canNodeBeParent(node.data.record)) return;
    const records = current.map((item) => item.data.record);
    const hasDescendants = records.some((record) => record.parentId === node.data.record.id);
    if (!hasDescendants) return;
    const collapsed = !node.data.record.collapsed;
    const descendantIds = collapsed
      ? new Set(getDescendantIds(records, node.data.record.id))
      : new Set<number>();
    const next = current.map((item) => {
      if (item.id === nodeId) {
        return {
          ...item,
          data: { record: { ...item.data.record, collapsed } },
        };
      }
      if (descendantIds.has(item.data.record.id)) return { ...item, selected: false };
      return item;
    });
    nodesRef.current = next;
    setNodes(next);
    void updateNodeCollapsed(db, node.data.record.id, collapsed).catch((error: unknown) => {
      toast.push(`保存收起状态失败：${String(error)}`, 'error');
    });
    if (projectRef.current) void touchProject(db, projectRef.current.id, Date.now());
  }

  async function assignParent(childId: string, parentId: number) {
    const db = dbRef.current;
    if (!db) return;
    const current = nodesRef.current;
    const child = current.find((item) => item.id === childId);
    const parent = current.find((item) => item.data.record.id === parentId);
    if (!child || !parent) return;
    if (child.data.record.parentId === parentId) {
      setParentPickerNodeId(null);
      return;
    }
    const records = current.map((item) => item.data.record);
    if (!canNodeBeParent(parent.data.record)) {
      toast.push('文件节点和文本节点不能作为父节点', 'error');
      return;
    }
    if (wouldCreateCycle(records, child.data.record.id, parentId)) {
      toast.push('不能把节点归属于它自己的后代', 'error');
      return;
    }

    const pairKey = edgePairKey(child.data.record.id, parentId);
    const relations = edgesRef.current.filter(
      (edge) =>
        edgePairKey(Number(edge.source), Number(edge.target)) === pairKey,
    );
    const relationLabel = relations[0]?.data?.label ?? '';
    try {
      for (const edge of relations) await deleteEdge(db, Number(edge.id));
      if (relations.length > 0) {
        const nextEdges = edgesRef.current.filter(
          (edge) => !relations.some((removed) => removed.id === edge.id),
        );
        edgesRef.current = nextEdges;
        setEdges(nextEdges);
        setEditingEdgeId((currentEdgeId) =>
          currentEdgeId && relations.some((edge) => edge.id === currentEdgeId)
            ? null
            : currentEdgeId,
        );
      }
      await updateNodeParentId(db, child.data.record.id, parentId, relationLabel);
      const parentWasCollapsed = parent.data.record.collapsed;
      if (parentWasCollapsed) await updateNodeCollapsed(db, parentId, false);
      const next = nodesRef.current.map((item) => {
        if (item.id === childId) {
          return {
            ...item,
            data: {
              record: { ...item.data.record, parentId, parentLabel: relationLabel },
            },
          };
        }
        if (item.data.record.id === parentId && parentWasCollapsed) {
          return {
            ...item,
            data: { record: { ...item.data.record, collapsed: false } },
          };
        }
        return item;
      });
      nodesRef.current = next;
      setNodes(next);
      if (projectRef.current) void touchProject(db, projectRef.current.id, Date.now());
    } catch (error) {
      toast.push(`保存归属失败：${String(error)}`, 'error');
    } finally {
      setParentPickerNodeId(null);
    }
  }

  function clearParent(childId: string) {
    const db = dbRef.current;
    if (!db) return;
    const child = nodesRef.current.find((item) => item.id === childId);
    if (!child || child.data.record.parentId === null) return;
    const next = nodesRef.current.map((item) =>
      item.id === childId
        ? {
            ...item,
            data: { record: { ...item.data.record, parentId: null, parentLabel: '' } },
          }
        : item,
    );
    nodesRef.current = next;
    setNodes(next);
    void updateNodeParentId(db, child.data.record.id, null).catch((error: unknown) => {
      toast.push(`解除归属失败：${String(error)}`, 'error');
    });
    if (projectRef.current) void touchProject(db, projectRef.current.id, Date.now());
  }

  function getHierarchyEdgeNodes(edgeId: string) {
    const parsed = parseHierarchyEdgeId(edgeId);
    if (!parsed) return null;
    const parent = nodesRef.current.find(
      (node) => node.data.record.id === parsed.parentId,
    );
    const child = nodesRef.current.find(
      (node) => node.data.record.id === parsed.childId,
    );
    if (!parent || !child || child.data.record.parentId !== parsed.parentId) {
      return null;
    }
    return { parent, child };
  }

  function shortNodeName(name: string): string {
    return name.length > 16 ? `${name.slice(0, 15)}…` : name;
  }

  function updateLabel(edgeId: string, label: string) {
    const db = dbRef.current;
    if (!db) return;
    const noteOwnerId = parseNoteOwnerEdgeId(edgeId);
    if (noteOwnerId !== null) {
      const note = notesRef.current.find((item) => item.id === noteOwnerId);
      if (!note || note.nodeId === null) return;
      commitNotes(
        notesRef.current.map((item) =>
          item.id === noteOwnerId ? { ...item, ownerLabel: label } : item,
        ),
      );
      void updateNoteOwnerLabel(db, noteOwnerId, label).catch((error: unknown) => {
        toast.push(`保存连线说明失败：${String(error)}`, 'error');
      });
      if (projectRef.current) void touchProject(db, projectRef.current.id, Date.now());
      return;
    }
    const noteRelationId = parseNoteRelationEdgeId(edgeId);
    if (noteRelationId !== null) {
      const existing = noteEdgesRef.current.find((edge) => edge.id === noteRelationId);
      if (!existing) return;
      commitNoteEdges(
        noteEdgesRef.current.map((edge) =>
          edge.id === noteRelationId ? { ...edge, label } : edge,
        ),
      );
      void updateNoteEdgeLabel(db, noteRelationId, label).catch((error: unknown) => {
        toast.push(`保存连线说明失败：${String(error)}`, 'error');
      });
      if (projectRef.current) void touchProject(db, projectRef.current.id, Date.now());
      return;
    }
    const hierarchy = getHierarchyEdgeNodes(edgeId);
    if (hierarchy) {
      const childId = hierarchy.child.data.record.id;
      const next = nodesRef.current.map((node) =>
        node.data.record.id === childId
          ? {
              ...node,
              data: { record: { ...node.data.record, parentLabel: label } },
            }
          : node,
      );
      commitNodes(next);
      void updateNodeParentLabel(db, childId, label).catch((error: unknown) => {
        toast.push(`保存连线说明失败：${String(error)}`, 'error');
      });
      if (projectRef.current) void touchProject(db, projectRef.current.id, Date.now());
      return;
    }
    const next = edgesRef.current.map((edge) =>
      edge.id === edgeId
        ? { ...edge, data: { label, kind: edge.data?.kind ?? 'relation' } }
        : edge,
    );
    edgesRef.current = next;
    setEdges(next);
    void persistEdgeLabel(db, Number(edgeId), label).catch((error: unknown) => {
      toast.push(`保存连线说明失败：${String(error)}`, 'error');
    });
    if (projectRef.current) void touchProject(db, projectRef.current.id, Date.now());
  }

  function resizeImageNode(nodeId: string, width: number) {
    pendingNodePlacementsRef.current.delete(nodeId);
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

  function commitNotes(next: NoteRecord[]) {
    notesRef.current = next;
    setNotes(next);
  }

  function commitNoteEdges(next: NoteEdgeRecord[]) {
    noteEdgesRef.current = next;
    setNoteEdges(next);
  }

  function commitVersions(next: NodeVersionRecord[]) {
    versionsRef.current = next;
    setVersions(next);
  }

  function syncNodesToLatestVersions(
    nextVersions: NodeVersionRecord[] = versionsRef.current,
  ): FileFlowNode[] {
    const latestByNode = new Map<number, NodeVersionRecord>();
    for (const version of nextVersions) {
      const current = latestByNode.get(version.nodeId);
      if (!current || compareNodeVersions(version, current) > 0) {
        latestByNode.set(version.nodeId, version);
      }
    }

    const changed: { node: FileFlowNode; version: NodeVersionRecord }[] = [];
    const nextNodes = nodesRef.current.map((node) => {
      const record = node.data.record;
      if (record.nodeType !== 'file' || record.isText) return node;
      const version = latestByNode.get(record.id);
      if (!version) return node;
      if (
        record.path === version.path &&
        record.origin === version.origin &&
        record.extension === version.extension &&
        record.size === version.size &&
        record.mtime === version.mtime &&
        record.missing === version.missing
      ) {
        return node;
      }
      const updated: FileFlowNode = {
        ...node,
        data: {
          record: {
            ...record,
            path: version.path,
            origin: version.origin,
            extension: version.extension,
            size: version.size,
            mtime: version.mtime,
            missing: version.missing,
          },
        },
      };
      changed.push({ node: updated, version });
      return updated;
    });

    if (changed.length > 0) {
      nodesRef.current = nextNodes;
      setNodes(nextNodes);
      const db = dbRef.current;
      if (db) {
        for (const item of changed) {
          void updateNodeActiveFile(db, Number(item.node.id), item.version).catch(
            (error: unknown) => {
              toast.push(`保存最新版本状态失败：${String(error)}`, 'error');
            },
          );
        }
      }
    }
    return nextNodes;
  }

  async function addNodeVersion(nodeId: number, path: string) {
    const db = dbRef.current;
    const currentProject = projectRef.current;
    const node = nodesRef.current.find((item) => item.data.record.id === nodeId);
    if (!db || !currentProject || !node) return;
    const record = node.data.record;
    if (record.nodeType !== 'file' || record.isText) {
      toast.push('只有文件节点可以添加版本', 'error');
      return;
    }
    const extension = extensionOf(path);
    if (!isSameFileKind(record.extension, extension)) {
      toast.push('只能关联同一文件类型的版本', 'error');
      return;
    }

    try {
      const existing = await findNodeVersionByPath(db, currentProject.id, path);
      if (existing) {
        if (existing.nodeId === nodeId) {
          toast.push('该文件已经是这个节点的一个版本');
        } else {
          const owner = nodesRef.current.find(
            (item) => item.data.record.id === existing.nodeId,
          )?.data.record;
          toast.push(`该文件已属于「${owner?.name ?? '其他文件节点'}」的版本`, 'error');
        }
        return;
      }

      const stats = await invoke<PathStat[]>('stat_paths', { paths: [path] });
      const stat = stats[0];
      if (stat?.isDir) {
        toast.push('版本只能是文件，不能是文件夹', 'error');
        return;
      }
      const origin = isPathInside(currentProject.rootPath, path) ? 'project' : 'external';
      const version = await insertNodeVersion(db, {
        projectId: currentProject.id,
        nodeId,
        path,
        name: basename(path),
        extension,
        origin,
        size: stat?.size ?? null,
        mtime: stat?.mtime ?? null,
        missing: !stat?.exists,
        versionDate: null,
      });
      const nextVersions = sortNodeVersions([...versionsRef.current, version]);
      commitVersions(nextVersions);
      syncNodesToLatestVersions(nextVersions);
      toast.push(`已添加版本：${version.name}`);
      void touchProject(db, currentProject.id, Date.now());
    } catch (error) {
      toast.push(`添加版本失败：${String(error)}`, 'error');
    }
  }

  async function reorderNodeVersions(nodeId: number, orderedIds: number[]) {
    const db = dbRef.current;
    if (!db) return;
    const versions = versionsForNode(versionsRef.current, nodeId);
    const currentIds = versions.map((item) => item.id);
    if (
      orderedIds.length !== versions.length ||
      new Set(orderedIds).size !== versions.length ||
      orderedIds.some((id) => !currentIds.includes(id)) ||
      orderedIds.every((id, index) => id === currentIds[index])
    ) {
      return;
    }
    const sortOrderById = new Map(
      orderedIds.map((id, order) => [id, order] as const),
    );
    const nextVersions = versionsRef.current.map((item) =>
      item.nodeId === nodeId && sortOrderById.has(item.id)
        ? { ...item, sortOrder: sortOrderById.get(item.id) ?? item.sortOrder }
        : item,
    );
    try {
      await updateNodeVersionOrders(db, nodeId, orderedIds);
      commitVersions(nextVersions);
      syncNodesToLatestVersions(nextVersions);
      if (projectRef.current) void touchProject(db, projectRef.current.id, Date.now());
    } catch (error) {
      toast.push(`调整版本顺序失败：${String(error)}`, 'error');
    }
  }

  async function removeNodeVersion(versionId: number) {
    const db = dbRef.current;
    const version = versionsRef.current.find((item) => item.id === versionId);
    if (!db || !version) return;
    const versions = versionsForNode(versionsRef.current, version.nodeId);
    if (versions.length <= 1) {
      toast.push('至少保留一个版本；移除整个节点请使用节点右键的「移除」');
      return;
    }
    const remaining = versions
      .filter((item) => item.id !== versionId)
      .map((item, order) => ({ ...item, sortOrder: order }));
    const sortOrderById = new Map(
      remaining.map((item) => [item.id, item.sortOrder] as const),
    );
    const nextVersions = versionsRef.current
      .filter((item) => item.id !== versionId)
      .map((item) =>
        sortOrderById.has(item.id)
          ? { ...item, sortOrder: sortOrderById.get(item.id) ?? item.sortOrder }
          : item,
      );
    try {
      await deleteNodeVersion(db, versionId);
      await updateNodeVersionOrders(
        db,
        version.nodeId,
        remaining.map((item) => item.id),
      );
      commitVersions(nextVersions);
      syncNodesToLatestVersions(nextVersions);
      if (projectRef.current) void touchProject(db, projectRef.current.id, Date.now());
    } catch (error) {
      toast.push(`移除版本失败：${String(error)}`, 'error');
    }
  }

  async function changeNodeVersionDate(versionId: number, rawDate: string) {
    const db = dbRef.current;
    const version = versionsRef.current.find((item) => item.id === versionId);
    if (!db || !version) return;
    const versionDate = rawDate.trim() || null;
    if (versionDate !== null && !isValidVersionDate(versionDate)) return;
    try {
      await updateNodeVersionDate(db, versionId, versionDate);
      commitVersions(
        versionsRef.current.map((item) =>
          item.id === versionId ? { ...item, versionDate } : item,
        ),
      );
      if (projectRef.current) void touchProject(db, projectRef.current.id, Date.now());
    } catch (error) {
      toast.push(`保存版本日期失败：${String(error)}`, 'error');
    }
  }

  async function previewNodeVersion(versionId: number) {
    const version = versionsRef.current.find((item) => item.id === versionId);
    if (!version) return;
    if (version.missing) {
      toast.push('版本文件缺失，无法查看', 'error');
      return;
    }
    if (isImageExtension(version.extension)) {
      try {
        const src = await invoke<string>('image_data_url', {
          path: version.path,
          size: 1600,
        });
        setLightbox({ src, name: version.name });
      } catch (error) {
        toast.push(`图片版本预览失败：${String(error)}`, 'error');
      }
      return;
    }
    try {
      const usedQuickLook = await invoke<boolean>('preview_file', {
        path: version.path,
      });
      if (!usedQuickLook) await invoke('open_path', { path: version.path });
    } catch (error) {
      toast.push(`无法查看版本文件：${String(error)}`, 'error');
    }
  }

  async function openVersionDiff(versionId: number) {
    const compared = versionsRef.current.find((item) => item.id === versionId);
    if (!compared) return;
    const versions = versionsForNode(versionsRef.current, compared.nodeId);
    const current = versions[versions.length - 1];
    if (!current || current.id === compared.id) return;
    if (!isTextPreviewExtension(compared.extension) || !isTextPreviewExtension(current.extension)) {
      toast.push('仅支持文本文件对比', 'error');
      return;
    }
    if (compared.missing || current.missing) {
      toast.push('版本文件缺失，无法对比', 'error');
      return;
    }
    try {
      const [comparedFile, currentFile] = await Promise.all([
        invoke<{ content: string; truncated: boolean }>('read_text_file', {
          path: compared.path,
        }),
        invoke<{ content: string; truncated: boolean }>('read_text_file', {
          path: current.path,
        }),
      ]);
      const node = nodesRef.current.find(
        (item) => item.data.record.id === compared.nodeId,
      );
      setVersionDiff({
        nodeName: node?.data.record.name ?? '',
        currentName: current.name,
        currentText: currentFile.content,
        comparedName: compared.name,
        comparedText: comparedFile.content,
        truncated: comparedFile.truncated || currentFile.truncated,
      });
    } catch (error) {
      toast.push(`读取版本内容失败：${String(error)}`, 'error');
    }
  }

  function openNoteEditor(nodeId: string | null, noteId?: number) {
    if (noteId === undefined) {
      if (!nodeId || !nodesRef.current.some((item) => item.id === nodeId)) return;
      setMenu(null);
      setNoteDialog({ nodeId, noteId: null, anchor: null, targetHandle: null });
      return;
    }
    const note = notesRef.current.find((item) => item.id === noteId);
    if (!note) return;
    setMenu(null);
    setNoteDialog({
      nodeId: note.nodeId === null ? null : String(note.nodeId),
      noteId,
      anchor: null,
      targetHandle: null,
    });
  }

  function openStandaloneNoteEditor(point: XYPosition) {
    setMenu(null);
    setConnectionMenu(null);
    setNoteDialog({ nodeId: null, noteId: null, anchor: point, targetHandle: null });
  }

  function openConnectionNoteEditor(draft: ConnectionDraftState) {
    setMenu(null);
    setConnectionMenu(null);
    if (!nodesRef.current.some((item) => item.id === draft.sourceId)) return;
    setNoteDialog({
      nodeId: draft.sourceId,
      noteId: null,
      anchor: draft.flowPosition,
      targetHandle: targetHandleForSource(draft.sourceHandleId),
    });
  }

  function noteHasRelationToNode(noteId: number, nodeId: number): boolean {
    const pairKey = noteEdgePairKey(
      { kind: 'note', id: noteId },
      { kind: 'node', id: nodeId },
    );
    return noteEdgesRef.current.some(
      (edge) =>
        noteEdgePairKey(
          { kind: edge.sourceKind, id: edge.sourceId },
          { kind: edge.targetKind, id: edge.targetId },
        ) === pairKey,
    );
  }

  function noteCardPosition(noteId: number): XYPosition | null {
    const node = noteFlowNodes.find((item) => item.data.note.id === noteId);
    return node ? { x: node.position.x, y: node.position.y } : null;
  }

  async function assignNoteOwner(noteId: number, ownerNodeId: number) {
    const db = dbRef.current;
    const currentProject = projectRef.current;
    const note = notesRef.current.find((item) => item.id === noteId);
    const owner = nodesRef.current.find((node) => node.data.record.id === ownerNodeId);
    if (!db || !currentProject || !note || !owner) return;
    if (note.nodeId === ownerNodeId) return;
    if (noteHasRelationToNode(noteId, ownerNodeId)) {
      toast.push('这张说明与该节点之间已有虚线关联，请先删除虚线', 'error');
      return;
    }

    const materialized =
      note.x === null || note.y === null ? noteCardPosition(noteId) : null;
    try {
      await updateNoteOwner(db, noteId, ownerNodeId);
      if (materialized) await updateNotePosition(db, noteId, materialized.x, materialized.y);
    } catch (error) {
      toast.push(`更改说明所属节点失败：${String(error)}`, 'error');
      return;
    }
    const nextNotes = notesRef.current.map((item) =>
      item.id === noteId
        ? {
            ...item,
            nodeId: ownerNodeId,
            x: materialized ? materialized.x : item.x,
            y: materialized ? materialized.y : item.y,
          }
        : item,
    );
    commitNotes(nextNotes);
    setNoteOwnerPickerNoteId(null);
    setMenu(null);
    void touchProject(db, currentProject.id, Date.now());
  }

  async function detachNoteOwner(noteId: number) {
    const db = dbRef.current;
    const currentProject = projectRef.current;
    const note = notesRef.current.find((item) => item.id === noteId);
    if (!db || !currentProject || !note || note.nodeId === null) return;
    const materialized =
      note.x === null || note.y === null ? noteCardPosition(noteId) : null;
    try {
      await clearNoteOwner(db, noteId);
      if (materialized) await updateNotePosition(db, noteId, materialized.x, materialized.y);
    } catch (error) {
      toast.push(`解除说明所属节点失败：${String(error)}`, 'error');
      return;
    }
    const nextNotes = notesRef.current.map((item) =>
      item.id === noteId
        ? {
            ...item,
            nodeId: null,
            ownerLabel: '',
            x: materialized ? materialized.x : item.x,
            y: materialized ? materialized.y : item.y,
          }
        : item,
    );
    commitNotes(nextNotes);
    setMenu(null);
    void touchProject(db, currentProject.id, Date.now());
  }

  async function convertNoteOwnerToRelation(noteId: number): Promise<boolean> {
    const db = dbRef.current;
    const currentProject = projectRef.current;
    const note = notesRef.current.find((item) => item.id === noteId);
    if (!db || !currentProject || !note || note.nodeId === null) return false;
    const ownerNode = nodesRef.current.find(
      (item) => item.data.record.id === note.nodeId,
    );
    if (!ownerNode) return false;

    const materialized =
      note.x === null || note.y === null ? noteCardPosition(noteId) : null;
    const notePosition = materialized ?? { x: note.x ?? 0, y: note.y ?? 0 };
    const noteToRight = notePosition.x >= ownerNode.position.x;
    const pairKey = noteEdgePairKey(
      { kind: 'node', id: note.nodeId },
      { kind: 'note', id: noteId },
    );
    const existingRelation = noteEdgesRef.current.find(
      (edge) =>
        noteEdgePairKey(
          { kind: edge.sourceKind, id: edge.sourceId },
          { kind: edge.targetKind, id: edge.targetId },
        ) === pairKey,
    );
    const relationLabel = note.ownerLabel || existingRelation?.label || '';
    let createdRelation: NoteEdgeRecord | null = null;
    let previousLabel: string | null = null;
    try {
      if (existingRelation) {
        if (existingRelation.label !== relationLabel) {
          await updateNoteEdgeLabel(db, existingRelation.id, relationLabel);
          previousLabel = existingRelation.label;
        }
      } else {
        createdRelation = await insertNoteEdge(db, {
          projectId: currentProject.id,
          sourceKind: 'node',
          sourceId: note.nodeId,
          targetKind: 'note',
          targetId: noteId,
          sourceHandle: noteToRight ? 'right' : 'left',
          targetHandle: noteToRight ? 'left' : 'right',
          label: relationLabel,
        });
      }
      if (materialized) {
        await updateNotePosition(db, noteId, materialized.x, materialized.y);
      }
      await clearNoteOwner(db, noteId);
    } catch (error) {
      if (createdRelation) {
        await deleteNoteEdge(db, createdRelation.id).catch(() => undefined);
      } else if (previousLabel !== null && existingRelation) {
        await updateNoteEdgeLabel(db, existingRelation.id, previousLabel).catch(
          () => undefined,
        );
      }
      toast.push(`改为虚线失败：${String(error)}`, 'error');
      return false;
    }

    const nextNoteEdges = existingRelation
      ? noteEdgesRef.current.map((edge) =>
          edge.id === existingRelation.id ? { ...edge, label: relationLabel } : edge,
        )
      : [...noteEdgesRef.current, createdRelation as NoteEdgeRecord];
    commitNoteEdges(nextNoteEdges);
    commitNotes(
      notesRef.current.map((item) =>
        item.id === noteId
          ? {
              ...item,
              nodeId: null,
              ownerLabel: '',
              x: materialized ? materialized.x : item.x,
              y: materialized ? materialized.y : item.y,
            }
          : item,
      ),
    );
    setMenu(null);
    void touchProject(db, currentProject.id, Date.now());
    return true;
  }

  function openNoteOwnerPicker(noteId: number) {
    if (!notesRef.current.some((note) => note.id === noteId)) return;
    setMenu(null);
    setNoteOwnerPickerNoteId(noteId);
  }

  async function saveNote(
    title: string,
    content: NoteContent,
    noteId: number | null,
  ): Promise<NoteRecord> {
    const db = dbRef.current;
    if (!db || !noteDialog) throw new Error('说明编辑窗口已失效');
    const now = Date.now();
    try {
      if (noteId !== null) {
        const updated = await updateNodeNote(db, noteId, title, content, now);
        commitNotes(
          notesRef.current.map((note) => (note.id === updated.id ? updated : note)),
        );
        if (projectRef.current) void touchProject(db, projectRef.current.id, now);
        return updated;
      }
      const currentProject = projectRef.current;
      if (!currentProject) throw new Error('说明编辑窗口已失效');
      const nodeId = noteDialog.nodeId === null ? null : Number(noteDialog.nodeId);
      const position = noteDialog.anchor
        ? noteDialog.targetHandle
          ? handleAlignedPosition(
              noteDialog.anchor,
              noteDialog.targetHandle,
              FILE_NODE_WIDTH,
              NOTE_HEIGHT_ESTIMATE,
            )
          : {
              x: noteDialog.anchor.x - FILE_NODE_WIDTH / 2,
              y: noteDialog.anchor.y - NOTE_HEIGHT_ESTIMATE / 2,
            }
        : null;
      if (nodeId === null && !position) {
        throw new Error('说明创建位置已失效');
      }
      const created = await insertNodeNote(db, {
        projectId: currentProject.id,
        nodeId,
        title,
        content,
        now,
        x: position?.x ?? null,
        y: position?.y ?? null,
      });
      commitNotes([...notesRef.current, created]);
      setNoteDialog((current) =>
        current && current.noteId === null
          ? { ...current, noteId: created.id }
          : current,
      );
      if (noteDialog.anchor && noteDialog.targetHandle) {
        pendingNoteHandlesRef.current.set(created.id, {
          point: noteDialog.anchor,
          handle: noteDialog.targetHandle,
        });
        window.setTimeout(() => {
          pendingNoteHandlesRef.current.delete(created.id);
        }, PENDING_PLACEMENT_SETTLE_MS);
      }
      if (projectRef.current) void touchProject(db, projectRef.current.id, now);
      return created;
    } catch (error) {
      toast.push(`保存说明节点失败：${String(error)}`, 'error');
      throw error;
    }
  }

  function removeNote(noteId: number) {
    const db = dbRef.current;
    if (!db) return;
    pendingNoteHandlesRef.current.delete(noteId);
    commitNotes(notesRef.current.filter((note) => note.id !== noteId));
    commitNoteEdges(
      noteEdgesRef.current.filter(
        (edge) =>
          !(
            (edge.sourceKind === 'note' && edge.sourceId === noteId) ||
            (edge.targetKind === 'note' && edge.targetId === noteId)
          ),
      ),
    );
    if (noteDialog?.noteId === noteId) setNoteDialog(null);
    if (noteOwnerPickerNoteId === noteId) setNoteOwnerPickerNoteId(null);
    void deleteNodeNote(db, noteId).catch((error: unknown) => {
      toast.push(`删除说明节点失败：${String(error)}`, 'error');
    });
    if (projectRef.current) void touchProject(db, projectRef.current.id, Date.now());
  }

  // ------------------------------------------------------------- adding nodes

  async function addFileNodes(
    paths: string[],
    dropPoint: XYPosition,
    statsByPath: Map<string, PathStat>,
    convertTextFiles = false,
    handlePlacement: { point: XYPosition; handle: ConnectionHandleSide } | null = null,
  ): Promise<NodeRecord[]> {
    const db = dbRef.current;
    const currentProject = projectRef.current;
    if (!db || !currentProject || paths.length === 0) return [];

    const existing = new Set([
      ...nodesRef.current.map((node) => node.data.record.path),
      ...versionsRef.current.map((version) => version.path),
    ]);
    const unique = paths.filter(
      (path, index) => paths.indexOf(path) === index && !existing.has(path),
    );
    if (unique.length === 0) {
      toast.push('这些文件已经在画布上了');
      return [];
    }

    // Without a connection handle placement, the first dropped file is
    // centered on the pointer; additional files continue the grid.
    const placement = handlePlacement;
    const baseCenter = placement
      ? {
          x:
            placement.point.x +
            (placement.handle === 'left' ? FILE_NODE_WIDTH / 2 : -FILE_NODE_WIDTH / 2),
          y: placement.point.y,
        }
      : dropPoint;
    const targetCenters = gridPositions(
      baseCenter,
      unique.length,
      3,
      FILE_NODE_WIDTH + 20,
      220,
    );
    const created: NodeRecord[] = [];

    for (const [index, path] of unique.entries()) {
      const stat = statsByPath.get(path);
      const targetCenter = targetCenters[index];
      const origin = isPathInside(currentProject.rootPath, path) ? 'project' : 'external';
      const extension = extensionOf(path);
      let textContent: string | null = null;
      let textTruncated = false;
      if (convertTextFiles && isTextFileExtension(extension) && stat?.exists) {
        try {
          const preview = await invoke<{ content: string; truncated: boolean }>(
            'read_text_file',
            { path },
          );
          textContent = preview.content;
          textTruncated = preview.truncated;
        } catch (error) {
          toast.push(
            `无法将 ${basename(path)} 转为文本节点，已作为文件节点添加：${String(error)}`,
            'error',
          );
        }
      }
      const initialHeight =
        textContent !== null
          ? TEXT_CONTENT_NODE_HEIGHT_ESTIMATE - 20
          : isImageExtension(extension)
            ? FILE_NODE_HEIGHT_ESTIMATE - 20
            : EMPTY_FILE_CARD_HEIGHT_ESTIMATE;
      const nodePlacement = placement && index === 0 ? placement : null;
      const position = nodePlacement
        ? handleAlignedPosition(
            nodePlacement.point,
            nodePlacement.handle,
            FILE_NODE_WIDTH,
            initialHeight,
          )
        : {
            x: targetCenter.x - FILE_NODE_WIDTH / 2,
            y: targetCenter.y - initialHeight / 2,
          };
      const isConvertedText = textContent !== null;
      try {
        const record = await insertNode(db, {
          projectId: currentProject.id,
          nodeType: 'file',
          isText: isConvertedText,
          path: isConvertedText ? newNodePath() : path,
          origin: isConvertedText ? 'project' : origin,
          name: basename(path),
          extension,
          size: isConvertedText ? null : (stat?.size ?? null),
          mtime: isConvertedText ? null : (stat?.mtime ?? null),
          x: position.x,
          y: position.y,
          content: textContent ?? '',
          missing: isConvertedText ? false : !stat?.exists,
        });
        existing.add(path);
        created.push(record);
        pendingNodePlacementsRef.current.set(
          String(record.id),
          nodePlacement
            ? { kind: 'handle', point: nodePlacement.point, handle: nodePlacement.handle }
            : { kind: 'center', point: targetCenter },
        );
        window.setTimeout(() => {
          pendingNodePlacementsRef.current.delete(String(record.id));
        }, PENDING_PLACEMENT_SETTLE_MS);
        if (textTruncated) {
          toast.push(`${basename(path)} 超过 200 KB，文本节点仅保留前 200 KB 内容`);
        }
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
   * `folderPath` and make each folder the single ownership parent of its direct
   * contents. The solid parent/child lines are derived from those parent ids.
   * Nodes are laid out as a left-to-right tree around the drop point.
   */
  async function expandFolder(folderPath: string, folderName: string, dropPoint: XYPosition) {
    const db = dbRef.current;
    const currentProject = projectRef.current;
    if (!db || !currentProject) return;

    let entries: ScanEntry[];
    try {
      entries = await invoke<ScanEntry[]>('scan_folder', { root: folderPath });
    } catch (error) {
      toast.push(`读取文件夹失败：${String(error)}`, 'error');
      return;
    }

    const tree = buildFolderTree(entries, folderPath, folderName);
    const layout = layoutFolderTree(tree);
    const existingByPath = new Map<string, NodeRecord>();
    for (const node of nodesRef.current) existingByPath.set(node.data.record.path, node.data.record);
    const versionPaths = new Set(
      versionsRef.current.map((version) => version.path),
    );

    const missingCount = layout.nodes.filter(
      (placed) =>
        !existingByPath.has(placed.path) && !versionPaths.has(placed.path),
    ).length;
    if (missingCount > LARGE_EXPANSION_THRESHOLD) {
      const proceed = await confirm(
        `这个文件夹会新建约 ${missingCount} 个节点，并复用画布上已有的节点。确定继续展开吗？`,
        { title: '展开文件夹', kind: 'warning', okLabel: '继续', cancelLabel: '取消' },
      );
      if (!proceed) return;
    }

    const rootNode = layout.nodes[0];
    const existingRoot = existingByPath.get(folderPath);
    const anchorX = existingRoot ? existingRoot.x + FILE_NODE_WIDTH / 2 : dropPoint.x;
    const anchorY = existingRoot
      ? existingRoot.y + PARENT_NODE_HEIGHT_ESTIMATE / 2
      : dropPoint.y;
    const shiftX = anchorX - (rootNode.x + FILE_NODE_WIDTH / 2);
    const shiftY = anchorY - (rootNode.y + PARENT_NODE_HEIGHT_ESTIMATE / 2);

    const blockedPaths = new Set<string>();
    const nodeIdByPath = new Map<string, number>();
    const recordsById = new Map<number, NodeRecord>(
      nodesRef.current.map((node) => [node.data.record.id, node.data.record]),
    );
    const createdNodes: NodeRecord[] = [];
    const parentChanges = new Map<number, number>();
    const parentLabelChanges = new Map<number, string>();
    const relationIdsToRemove = new Set<string>();
    let blockedCount = 0;

    for (const placed of layout.nodes) {
      const isRoot = placed.parentPath === null;
      let parentId: number | null = null;
      if (placed.parentPath !== null) {
        const candidateParentId = nodeIdByPath.get(placed.parentPath);
        if (
          blockedPaths.has(placed.parentPath) ||
          candidateParentId === undefined
        ) {
          blockedPaths.add(placed.path);
          blockedCount++;
          continue;
        }
        const candidateParent = recordsById.get(candidateParentId);
        if (!candidateParent || !canNodeBeParent(candidateParent)) {
          blockedPaths.add(placed.path);
          blockedCount++;
          continue;
        }
        parentId = candidateParentId;
      }

      const existing = existingByPath.get(placed.path);
      if (existing) {
        nodeIdByPath.set(placed.path, existing.id);
        recordsById.set(existing.id, existing);
        if (placed.kind === 'parent' && existing.nodeType !== 'parent') {
          // An existing file node cannot become a parent. Keep it visible,
          // but do not attach children to it.
          blockedPaths.add(placed.path);
        }
        if (!isRoot && parentId !== null) {
          const changingParent = existing.parentId !== parentId;
          if (
            changingParent &&
            wouldCreateCycle([...recordsById.values()], existing.id, parentId)
          ) {
            blockedPaths.add(placed.path);
            blockedCount++;
            continue;
          }
          const pairKey = edgePairKey(existing.id, parentId);
          let relationLabel: string | null = null;
          for (const edge of edgesRef.current) {
            if (
              edgePairKey(Number(edge.source), Number(edge.target)) === pairKey
            ) {
              relationIdsToRemove.add(edge.id);
              if (relationLabel === null) relationLabel = edge.data?.label ?? '';
            }
          }
          if (changingParent) {
            const nextLabel = relationLabel ?? '';
            recordsById.set(existing.id, {
              ...existing,
              parentId,
              parentLabel: nextLabel,
            });
            parentChanges.set(existing.id, parentId);
            parentLabelChanges.set(existing.id, nextLabel);
          } else if (
            relationLabel !== null &&
            relationLabel !== '' &&
            existing.parentLabel !== relationLabel
          ) {
            recordsById.set(existing.id, { ...existing, parentLabel: relationLabel });
            parentLabelChanges.set(existing.id, relationLabel);
          }
        }
        continue;
      }
      if (versionPaths.has(placed.path)) continue;

      const origin = isPathInside(currentProject.rootPath, placed.path) ? 'project' : 'external';
      try {
        const record = await insertNode(db, {
          projectId: currentProject.id,
          nodeType: placed.kind === 'parent' ? 'parent' : 'file',
          path: placed.path,
          origin,
          parentId,
          name: placed.name,
          extension: placed.extension,
          size: placed.size,
          mtime: placed.mtime,
          x: placed.x + shiftX,
          y: placed.y + shiftY,
          missing: false,
        });
        nodeIdByPath.set(placed.path, record.id);
        recordsById.set(record.id, record);
        createdNodes.push(record);
      } catch (error) {
        blockedPaths.add(placed.path);
        blockedCount++;
        toast.push(`展开 ${placed.name} 失败：${String(error)}`, 'error');
      }
    }

    if (relationIdsToRemove.size > 0) {
      const nextEdges = edgesRef.current.filter(
        (edge) => !relationIdsToRemove.has(edge.id),
      );
      edgesRef.current = nextEdges;
      setEdges(nextEdges);
      setEditingEdgeId((currentId) =>
        currentId && relationIdsToRemove.has(currentId) ? null : currentId,
      );
      for (const edgeId of relationIdsToRemove) {
        try {
          await deleteEdge(db, Number(edgeId));
        } catch (error) {
          toast.push(`移除父子普通连线失败：${String(error)}`, 'error');
        }
      }
    }

    if (
      createdNodes.length > 0 ||
      parentChanges.size > 0 ||
      parentLabelChanges.size > 0
    ) {
      const next = nodesRef.current.map((node) => {
        const nextParentId = parentChanges.get(node.data.record.id);
        const nextParentLabel = parentLabelChanges.get(node.data.record.id);
        if (nextParentId === undefined && nextParentLabel === undefined) return node;
        return {
          ...node,
          data: {
            record: {
              ...node.data.record,
              ...(nextParentId === undefined ? {} : { parentId: nextParentId }),
              ...(nextParentLabel === undefined ? {} : { parentLabel: nextParentLabel }),
            },
          },
        };
      });
      commitNodes([...next, ...createdNodes.map(toFlowNode)]);
    }
    for (const [nodeId, parentId] of parentChanges) {
      try {
        await updateNodeParentId(
          db,
          nodeId,
          parentId,
          parentLabelChanges.get(nodeId) ?? '',
        );
      } catch (error) {
        toast.push(`更新文件夹归属失败：${String(error)}`, 'error');
      }
    }
    for (const [nodeId, label] of parentLabelChanges) {
      if (parentChanges.has(nodeId)) continue;
      try {
        await updateNodeParentLabel(db, nodeId, label);
      } catch (error) {
        toast.push(`更新从属连线说明失败：${String(error)}`, 'error');
      }
    }
    if (
      createdNodes.length > 0 ||
      parentChanges.size > 0 ||
      parentLabelChanges.size > 0 ||
      relationIdsToRemove.size > 0
    ) {
      void touchProject(db, currentProject.id, Date.now());
    }
    if (createdNodes.length > 0) toast.push(`已导入 ${createdNodes.length} 个节点`);
    if (parentChanges.size > 0) {
      toast.push(`已将 ${parentChanges.size} 个已有节点归入文件夹`);
    }
    if (blockedCount > 0) toast.push(`已跳过 ${blockedCount} 个节点`);
    if (createdNodes.length === 0 && parentChanges.size === 0 && blockedCount === 0) {
      toast.push('文件夹内容已经全部在画布上了');
    }
  }

  async function addPaths(
    paths: string[],
    dropPoint: XYPosition,
    convertTextFiles = false,
    connection: ConnectionDraftState | null = null,
  ) {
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
    let createdFiles: NodeRecord[] = [];
    if (files.length > 0) {
      createdFiles = await addFileNodes(
        files,
        dropPoint,
        statByPath,
        convertTextFiles,
        connection
          ? { point: dropPoint, handle: targetHandleForSource(connection.sourceHandleId) }
          : null,
      );
    }
    if (connection) {
      for (const record of createdFiles) {
        await assignParent(String(record.id), Number(connection.sourceId));
      }
    }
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
        name: '新建普通节点',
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
      toast.push(`新建普通节点失败：${String(error)}`, 'error');
    }
  }

  function openTextNodeDialog(
    anchor: XYPosition,
    connection: ConnectionDraftState | null = null,
    mode: 'text' | 'link' = 'text',
  ) {
    setMenu(null);
    setConnectionMenu(null);
    setTextNodeDialog({ anchor, connection, mode });
  }

  async function createTextNode(title: string, content: string) {
    const dialog = textNodeDialog;
    const db = dbRef.current;
    const currentProject = projectRef.current;
    if (!dialog) return;
    if (!db || !currentProject) throw new Error('项目已关闭');
    try {
      const isLink = dialog.mode === 'link';
      const linkUrl = isLink ? normalizeHttpUrl(content) : null;
      if (isLink && !linkUrl) throw new Error('链接地址无效');
      const targetHandle = dialog.connection
        ? targetHandleForSource(dialog.connection.sourceHandleId)
        : null;
      const position = targetHandle
        ? handleAlignedPosition(
            dialog.anchor,
            targetHandle,
            FILE_NODE_WIDTH,
            TEXT_CONTENT_NODE_HEIGHT_ESTIMATE - 20,
          )
        : {
            x: dialog.anchor.x - FILE_NODE_WIDTH / 2,
            y: dialog.anchor.y - TEXT_CONTENT_NODE_HEIGHT_ESTIMATE / 2,
          };
      const record = await insertNode(db, {
        projectId: currentProject.id,
        nodeType: 'file',
        isText: true,
        isLink,
        path: newNodePath(),
        origin: 'project',
        name: title,
        extension: '',
        size: null,
        mtime: null,
        content: isLink ? linkUrl! : content,
        x: position.x,
        y: position.y,
      });
      commitNodes([...nodesRef.current, toFlowNode(record)]);
      setEditingNodeId(null);
      setEditingEdgeId(null);
      setRenamingNodeId(null);
      if (dialog.connection) {
        pendingNodePlacementsRef.current.set(String(record.id), {
          kind: 'handle',
          point: dialog.anchor,
          handle: targetHandleForSource(dialog.connection.sourceHandleId),
        });
        window.setTimeout(() => {
          pendingNodePlacementsRef.current.delete(String(record.id));
        }, PENDING_PLACEMENT_SETTLE_MS);
        await assignParent(String(record.id), Number(dialog.connection.sourceId));
      }
      void touchProject(db, currentProject.id, Date.now());
    } catch (error) {
      toast.push(
        `新建${dialog.mode === 'link' ? '链接' : '文本'}节点失败：${String(error)}`,
        'error',
      );
      throw error;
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
      void addPaths([path], position, true);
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
    if (parseNoteNodeId(sourceId) !== null || parseNoteNodeId(targetId) !== null) return false;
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
    if (
      sourceNode.data.record.parentId === targetNode.data.record.id ||
      targetNode.data.record.parentId === sourceNode.data.record.id
    ) {
      toast.push('父子节点之间已经由实线连接，不能再添加普通连线');
      return false;
    }

    if (defaultsToOwnership(sourceNode.data.record, targetNode.data.record)) {
      const parentId = sourceNode.data.record.id;
      const childId = targetNode.data.record.id;
      const parentWasCollapsed = sourceNode.data.record.collapsed;
      try {
        await updateNodeParentId(db, childId, parentId);
      } catch (error) {
        toast.push(`创建从属关系失败：${String(error)}`, 'error');
        return false;
      }
      if (parentWasCollapsed) {
        await updateNodeCollapsed(db, parentId, false).catch((error: unknown) => {
          toast.push(`展开节点失败：${String(error)}`, 'error');
        });
      }
      const next = nodesRef.current.map((node) => {
        if (node.id === targetId) {
          return {
            ...node,
            data: {
              record: { ...node.data.record, parentId, parentLabel: '' },
            },
          };
        }
        if (node.id === sourceId && parentWasCollapsed) {
          return {
            ...node,
            data: { record: { ...node.data.record, collapsed: false } },
          };
        }
        return node;
      });
      commitNodes(next);
      void touchProject(db, currentProject.id, Date.now());
      return true;
    }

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

  function findFlowEndpoint(
    flowId: string,
  ): { kind: 'node' | 'note'; id: number } | null {
    const noteId = parseNoteNodeId(flowId);
    if (noteId !== null) {
      return notesRef.current.some((note) => note.id === noteId)
        ? { kind: 'note', id: noteId }
        : null;
    }
    const node = nodesRef.current.find((item) => item.id === flowId);
    return node ? { kind: 'node', id: node.data.record.id } : null;
  }

  function noteRelationIsAllowed(
    source: { kind: 'node' | 'note'; id: number },
    target: { kind: 'node' | 'note'; id: number },
  ): boolean {
    if (source.kind === target.kind && source.id === target.id) return false;
    if (source.kind === 'node' && target.kind === 'node') return false;
    if (source.kind === 'note' && target.kind === 'node') {
      const note = notesRef.current.find((item) => item.id === source.id);
      if (note?.nodeId === target.id) return false;
    }
    if (source.kind === 'node' && target.kind === 'note') {
      const note = notesRef.current.find((item) => item.id === target.id);
      if (note?.nodeId === source.id) return false;
    }
    const pairKey = noteEdgePairKey(source, target);
    return !noteEdgesRef.current.some(
      (edge) =>
        noteEdgePairKey(
          { kind: edge.sourceKind, id: edge.sourceId },
          { kind: edge.targetKind, id: edge.targetId },
        ) === pairKey,
    );
  }

  async function addNoteEdgeToCanvas(
    sourceId: string,
    targetId: string,
    sourceHandleId: string | null,
    targetHandleId: string | null,
  ): Promise<boolean> {
    const db = dbRef.current;
    const currentProject = projectRef.current;
    const source = findFlowEndpoint(sourceId);
    const target = findFlowEndpoint(targetId);
    if (!db || !currentProject || !source || !target) return false;
    if (source.kind === target.kind && source.id === target.id) {
      toast.push('不能连接自身', 'error');
      return false;
    }
    if (source.kind === 'node' && target.kind === 'node') return false;
    const sourceNote =
      source.kind === 'note' ? notesRef.current.find((note) => note.id === source.id) : null;
    const targetNote =
      target.kind === 'note' ? notesRef.current.find((note) => note.id === target.id) : null;
    if (
      (sourceNote && target.kind === 'node' && sourceNote.nodeId === target.id) ||
      (targetNote && source.kind === 'node' && targetNote.nodeId === source.id)
    ) {
      toast.push('说明与所属节点之间已经由实线连接，不能再添加普通连线', 'error');
      return false;
    }
    const nodeEndpoint =
      source.kind === 'node'
        ? source
        : target.kind === 'node'
          ? target
          : null;
    const noteEndpoint = sourceNote ?? targetNote;
    if (noteEndpoint && nodeEndpoint && nodeEndpoint.kind === 'node') {
      if (noteEndpoint.nodeId !== null) {
        const downgraded = await convertNoteOwnerToRelation(noteEndpoint.id);
        if (!downgraded) return false;
      }
      await assignNoteOwner(noteEndpoint.id, nodeEndpoint.id);
      return (
        notesRef.current.find((note) => note.id === noteEndpoint.id)?.nodeId ===
        nodeEndpoint.id
      );
    }
    if (!noteRelationIsAllowed(source, target)) {
      toast.push('这条说明连线已经存在', 'error');
      return false;
    }
    try {
      const record = await insertNoteEdge(db, {
        projectId: currentProject.id,
        sourceKind: source.kind,
        sourceId: source.id,
        targetKind: target.kind,
        targetId: target.id,
        sourceHandle: sourceHandleId,
        targetHandle: targetHandleId,
      });
      commitNoteEdges([...noteEdgesRef.current, record]);
      void touchProject(db, currentProject.id, Date.now());
      return true;
    } catch (error) {
      toast.push(`创建说明连线失败：${String(error)}`, 'error');
      return false;
    }
  }

  async function convertRelationToOwnership(
    edge: LinkFlowEdge,
    parentId: number,
    childId: number,
  ) {
    const db = dbRef.current;
    const currentProject = projectRef.current;
    if (
      !db ||
      !currentProject ||
      !edgesRef.current.some((item) => item.id === edge.id)
    ) {
      return;
    }
    const parent = nodesRef.current.find((node) => node.data.record.id === parentId);
    const child = nodesRef.current.find((node) => node.data.record.id === childId);
    if (!parent || !child) return;
    if (!canNodeBeParent(parent.data.record)) {
      toast.push('这两个节点目前不能改为从属关系', 'error');
      return;
    }
    const previousParentId = child.data.record.parentId;
    const previousParentLabel = child.data.record.parentLabel;
    if (previousParentId === parentId) return;
    const records = nodesRef.current.map((node) => node.data.record);
    if (wouldCreateCycle(records, childId, parentId)) {
      toast.push('不能创建循环的从属关系', 'error');
      return;
    }

    const label = edge.data?.label ?? '';
    const previousParent =
      previousParentId === null
        ? null
        : nodesRef.current.find((node) => node.data.record.id === previousParentId) ??
          null;
    const previousPairKey =
      previousParentId === null ? null : edgePairKey(previousParentId, childId);
    const existingPreviousRelation =
      previousPairKey === null
        ? undefined
        : edgesRef.current.find(
            (item) =>
              item.id !== edge.id &&
              edgePairKey(Number(item.source), Number(item.target)) === previousPairKey,
          );
    const oldRelationLabel =
      previousParentLabel || existingPreviousRelation?.data?.label || '';
    const parentWasCollapsed = parent.data.record.collapsed;
    let createdPreviousRelation: EdgeRecord | null = null;
    let previousRelationLabelBeforeUpdate: string | null = null;
    let parentUpdated = false;
    try {
      if (previousParent) {
        if (existingPreviousRelation) {
          const existingLabel = existingPreviousRelation.data?.label ?? '';
          if (oldRelationLabel !== existingLabel) {
            await persistEdgeLabel(db, Number(existingPreviousRelation.id), oldRelationLabel);
            previousRelationLabelBeforeUpdate = existingLabel;
          }
        } else {
          const childToRight = child.position.x >= previousParent.position.x;
          createdPreviousRelation = await insertEdge(db, {
            projectId: currentProject.id,
            source: previousParentId as number,
            target: childId,
            sourceHandle: childToRight ? 'right' : 'left',
            targetHandle: childToRight ? 'left' : 'right',
            label: oldRelationLabel,
          });
        }
      }
      await updateNodeParentId(db, childId, parentId, label);
      parentUpdated = true;
      try {
        await deleteEdge(db, Number(edge.id));
      } catch (error) {
        await updateNodeParentId(
          db,
          childId,
          previousParentId,
          previousParentLabel,
        ).catch(() => undefined);
        parentUpdated = false;
        throw error;
      }
    } catch (error) {
      if (parentUpdated) {
        await updateNodeParentId(
          db,
          childId,
          previousParentId,
          previousParentLabel,
        ).catch(() => undefined);
      }
      if (createdPreviousRelation) {
        await deleteEdge(db, Number(createdPreviousRelation.id)).catch(() => undefined);
      } else if (
        previousRelationLabelBeforeUpdate !== null &&
        existingPreviousRelation
      ) {
        await persistEdgeLabel(
          db,
          Number(existingPreviousRelation.id),
          previousRelationLabelBeforeUpdate,
        ).catch(() => undefined);
      }
      toast.push(`改为从属关系失败：${String(error)}`, 'error');
      return;
    }
    if (parentWasCollapsed) {
      await updateNodeCollapsed(db, parentId, false).catch((error: unknown) => {
        toast.push(`展开节点失败：${String(error)}`, 'error');
      });
    }

    let nextEdges = edgesRef.current.filter((item) => item.id !== edge.id);
    if (existingPreviousRelation) {
      nextEdges = nextEdges.map((item) =>
        item.id === existingPreviousRelation.id
          ? {
              ...item,
              data: { label: oldRelationLabel, kind: item.data?.kind ?? 'relation' },
            }
          : item,
      );
    } else if (createdPreviousRelation) {
      nextEdges = [...nextEdges, toFlowEdge(createdPreviousRelation)];
    }
    const nextNodes = nodesRef.current.map((node) => {
      if (node.id === child.id) {
        return {
          ...node,
          data: {
            record: { ...node.data.record, parentId, parentLabel: label },
          },
        };
      }
      if (node.id === parent.id && parentWasCollapsed) {
        return {
          ...node,
          data: { record: { ...node.data.record, collapsed: false } },
        };
      }
      return node;
    });
    edgesRef.current = nextEdges;
    setEdges(nextEdges);
    commitNodes(nextNodes);
    setEditingEdgeId((currentId) => (currentId === edge.id ? null : currentId));
    if (projectRef.current) void touchProject(db, projectRef.current.id, Date.now());
  }

  async function convertOwnershipToRelation(parentId: number, childId: number) {
    const db = dbRef.current;
    const currentProject = projectRef.current;
    if (!db || !currentProject) return;
    const parent = nodesRef.current.find((node) => node.data.record.id === parentId);
    const child = nodesRef.current.find((node) => node.data.record.id === childId);
    if (!parent || !child || child.data.record.parentId !== parentId) return;

    const label = child.data.record.parentLabel;
    const pairKey = edgePairKey(parentId, childId);
    const existingEdge = edgesRef.current.find(
      (edge) =>
        edgePairKey(Number(edge.source), Number(edge.target)) === pairKey,
    );
    let createdEdge: EdgeRecord | null = null;
    const nextLabel = label || existingEdge?.data?.label || '';

    try {
      if (!existingEdge) {
        const childToRight = child.position.x >= parent.position.x;
        createdEdge = await insertEdge(db, {
          projectId: currentProject.id,
          source: parentId,
          target: childId,
          sourceHandle: childToRight ? 'right' : 'left',
          targetHandle: childToRight ? 'left' : 'right',
          label: nextLabel,
        });
      } else if (nextLabel !== (existingEdge.data?.label ?? '')) {
        await persistEdgeLabel(db, Number(existingEdge.id), nextLabel);
      }
      try {
        await updateNodeParentId(db, childId, null);
      } catch (error) {
        if (createdEdge) {
          await deleteEdge(db, Number(createdEdge.id)).catch(() => undefined);
        } else if (existingEdge && nextLabel !== (existingEdge.data?.label ?? '')) {
          await persistEdgeLabel(
            db,
            Number(existingEdge.id),
            existingEdge.data?.label ?? '',
          ).catch(() => undefined);
        }
        throw error;
      }
    } catch (error) {
      toast.push(`改为关联关系失败：${String(error)}`, 'error');
      return;
    }

    const nextNodes = nodesRef.current.map((node) =>
      node.id === child.id
        ? {
            ...node,
            data: { record: { ...node.data.record, parentId: null, parentLabel: '' } },
          }
        : node,
    );
    const nextEdges = createdEdge
      ? [...edgesRef.current, toFlowEdge(createdEdge)]
      : existingEdge
        ? edgesRef.current.map((edge) =>
            edge.id === existingEdge.id
              ? {
                  ...edge,
                  data: { label: nextLabel, kind: edge.data?.kind ?? 'relation' },
                }
              : edge,
          )
        : edgesRef.current;
    edgesRef.current = nextEdges;
    setEdges(nextEdges);
    commitNodes(nextNodes);
    setEditingEdgeId((currentId) =>
      currentId && parseHierarchyEdgeId(currentId)?.childId === childId
        ? null
        : currentId,
    );
    if (projectRef.current) void touchProject(db, currentProject.id, Date.now());
  }

  async function handleConnect(connection: Connection) {
    if (!connection.source || !connection.target) return;
    if (
      parseNoteNodeId(connection.source) !== null ||
      parseNoteNodeId(connection.target) !== null
    ) {
      await addNoteEdgeToCanvas(
        connection.source,
        connection.target,
        connection.sourceHandle ?? null,
        connection.targetHandle ?? null,
      );
    } else {
      await addEdgeToCanvas(
        connection.source,
        connection.target,
        connection.sourceHandle ?? null,
        connection.targetHandle ?? null,
      );
    }
  }

  function isValidConnection(connection: Edge | Connection): boolean {
    if (!connection.source || !connection.target) return false;
    if (connection.source === connection.target) return false;
    if (
      parseNoteNodeId(connection.source) !== null ||
      parseNoteNodeId(connection.target) !== null
    ) {
      const source = findFlowEndpoint(connection.source);
      const target = findFlowEndpoint(connection.target);
      return source !== null && target !== null && noteRelationIsAllowed(source, target);
    }
    const sourceNode = nodesRef.current.find((node) => node.id === connection.source);
    const targetNode = nodesRef.current.find((node) => node.id === connection.target);
    if (!sourceNode || !targetNode) return false;
    if (
      sourceNode.data.record.parentId === targetNode.data.record.id ||
      targetNode.data.record.parentId === sourceNode.data.record.id
    ) {
      return false;
    }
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
    if (parseNoteNodeId(fromNode.id) !== null) return;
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
    const sourceRecord = nodesRef.current.find(
      (node) => node.id === fromNode.id,
    )?.data.record;
    if (!sourceRecord) return;
    if (!canNodeBeParent(sourceRecord) && isFileLikeNode(sourceRecord)) {
      openConnectionNoteEditor({
        x: point.x,
        y: point.y,
        flowPosition,
        sourceId: fromNode.id,
        sourceHandleId: state.fromHandle.id ?? null,
      });
      return;
    }
    if (!canNodeBeParent(sourceRecord)) return;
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
      const targetHandle = targetHandleForSource(draft.sourceHandleId);
      const position = handleAlignedPosition(
        draft.flowPosition,
        targetHandle,
        FILE_NODE_WIDTH,
        EMPTY_FILE_CARD_HEIGHT_ESTIMATE,
      );
      const record = await insertNode(db, {
        projectId: currentProject.id,
        nodeType: 'parent',
        path: newNodePath(),
        origin: 'project',
        name: '新建普通节点',
        extension: '',
        size: null,
        mtime: null,
        x: position.x,
        y: position.y,
      });
      commitNodes([...nodesRef.current, toFlowNode(record)]);
      setEditingNodeId(null);
      setEditingEdgeId(null);
      setRenamingNodeId(String(record.id));
      pendingNodePlacementsRef.current.set(String(record.id), {
        kind: 'handle',
        point: draft.flowPosition,
        handle: targetHandle,
      });
      window.setTimeout(() => {
        pendingNodePlacementsRef.current.delete(String(record.id));
      }, PENDING_PLACEMENT_SETTLE_MS);
      await assignParent(String(record.id), Number(draft.sourceId));
      void touchProject(db, currentProject.id, Date.now());
    } catch (error) {
      toast.push(`新建普通节点失败：${String(error)}`, 'error');
    }
  }

  // ------------------------------------------------------------- deleting

  function requestRemoveChoice(selected: FileFlowNode[]): Promise<RemoveNodesChoice> {
    const records = nodesRef.current.map((node) => node.data.record);
    const selectedIds = new Set(selected.map((node) => node.data.record.id));
    const extraDescendants = new Set<number>();
    for (const node of selected) {
      for (const id of getDescendantIds(records, node.data.record.id)) {
        if (!selectedIds.has(id)) extraDescendants.add(id);
      }
    }
    if (extraDescendants.size === 0) return Promise.resolve('selected');
    if (deletePromptResolverRef.current) return Promise.resolve('cancel');

    const nodesWithDescendants = selected.filter((node) =>
      getDescendantIds(records, node.data.record.id).some((id) => !selectedIds.has(id)),
    ).length;
    return new Promise((resolve) => {
      deletePromptResolverRef.current = resolve;
      setDeletePrompt({
        selectedCount: selected.length,
        nodesWithDescendants,
        descendantCount: extraDescendants.size,
      });
    });
  }

  function resolveRemoveChoice(choice: RemoveNodesChoice) {
    const resolve = deletePromptResolverRef.current;
    deletePromptResolverRef.current = null;
    setDeletePrompt(null);
    resolve?.(choice);
  }

  async function deleteNodesWithChoice(
    selected: FileFlowNode[],
    choice: Exclude<RemoveNodesChoice, 'cancel'>,
  ): Promise<void> {
    const db = dbRef.current;
    if (!db || selected.length === 0) return;
    const current = nodesRef.current;
    const records = current.map((node) => node.data.record);
    const deleteIds = new Set(selected.map((node) => node.data.record.id));
    if (choice === 'all') {
      for (const node of selected) {
        for (const id of getDescendantIds(records, node.data.record.id)) deleteIds.add(id);
      }
    }
    for (const id of deleteIds) {
      pendingNodePlacementsRef.current.delete(String(id));
    }

    const survivors = current
      .filter((node) => !deleteIds.has(node.data.record.id))
      .map((node) => {
        const parentId = node.data.record.parentId;
        if (parentId === null || !deleteIds.has(parentId)) return node;
        return {
          ...node,
          data: { record: { ...node.data.record, parentId: null, parentLabel: '' } },
        };
      });
    const nextEdges = edgesRef.current.filter(
      (edge) => !deleteIds.has(Number(edge.source)) && !deleteIds.has(Number(edge.target)),
    );
    nodesRef.current = survivors;
    setNodes(survivors);
    edgesRef.current = nextEdges;
    setEdges(nextEdges);
    const deletedNotes = notesRef.current.filter(
      (note) => note.nodeId !== null && deleteIds.has(note.nodeId),
    );
    const deletedNoteIds = new Set(deletedNotes.map((note) => note.id));
    commitNotes(notesRef.current.filter((note) => !deletedNoteIds.has(note.id)));
    commitNoteEdges(
      noteEdgesRef.current.filter(
        (edge) =>
          !(
            (edge.sourceKind === 'node' && deleteIds.has(edge.sourceId)) ||
            (edge.targetKind === 'node' && deleteIds.has(edge.targetId)) ||
            (edge.sourceKind === 'note' && deletedNoteIds.has(edge.sourceId)) ||
            (edge.targetKind === 'note' && deletedNoteIds.has(edge.targetId))
          ),
      ),
    );
    setEditingNodeId((currentId) =>
      currentId && deleteIds.has(Number(currentId)) ? null : currentId,
    );
    setRenamingNodeId((currentId) =>
      currentId && deleteIds.has(Number(currentId)) ? null : currentId,
    );
    setEditingEdgeId((currentId) =>
      currentId && !nextEdges.some((edge) => edge.id === currentId) ? null : currentId,
    );
    if (parentPickerNodeId && deleteIds.has(Number(parentPickerNodeId))) {
      setParentPickerNodeId(null);
    }
    if (
      noteDialog &&
      ((noteDialog.nodeId !== null && deleteIds.has(Number(noteDialog.nodeId))) ||
        (noteDialog.noteId !== null && deletedNoteIds.has(noteDialog.noteId)))
    ) {
      setNoteDialog(null);
    }
    if (noteOwnerPickerNoteId !== null && deletedNoteIds.has(noteOwnerPickerNoteId)) {
      setNoteOwnerPickerNoteId(null);
    }
    commitVersions(
      versionsRef.current.filter((version) => !deleteIds.has(version.nodeId)),
    );
    if (
      addDialog?.versionNodeId !== null &&
      addDialog?.versionNodeId !== undefined &&
      deleteIds.has(addDialog.versionNodeId)
    ) {
      setAddDialog(null);
    }
    if (versionManagerNodeId !== null && deleteIds.has(versionManagerNodeId)) {
      setVersionManagerNodeId(null);
    }

    for (const id of deleteIds) {
      try {
        await deleteNode(db, id);
      } catch (error) {
        toast.push(`删除节点失败：${String(error)}`, 'error');
      }
    }
    if (projectRef.current) void touchProject(db, projectRef.current.id, Date.now());
  }

  async function removeNodesWithPrompt(selected: FileFlowNode[]) {
    const choice = await requestRemoveChoice(selected);
    if (choice === 'cancel') return;
    await deleteNodesWithChoice(selected, choice);
  }

  function removeNode(nodeId: string) {
    const node = nodesRef.current.find((item) => item.id === nodeId);
    if (!node) return;
    void removeNodesWithPrompt([node]);
  }

  async function deleteEdgeNow(edgeId: string) {
    const db = dbRef.current;
    if (!db) return;
    if (!edgesRef.current.some((edge) => edge.id === edgeId)) return;
    const nextEdges = edgesRef.current.filter((edge) => edge.id !== edgeId);
    edgesRef.current = nextEdges;
    setEdges(nextEdges);
    setEditingEdgeId((current) => (current === edgeId ? null : current));
    try {
      await deleteEdge(db, Number(edgeId));
    } catch (error) {
      toast.push(`删除连线失败：${String(error)}`, 'error');
    }
    if (projectRef.current) void touchProject(db, projectRef.current.id, Date.now());
  }

  async function deleteNoteEdgeNow(edgeId: string) {
    const db = dbRef.current;
    const noteEdgeId = parseNoteRelationEdgeId(edgeId);
    if (!db || noteEdgeId === null) return;
    if (!noteEdgesRef.current.some((edge) => edge.id === noteEdgeId)) return;
    commitNoteEdges(noteEdgesRef.current.filter((edge) => edge.id !== noteEdgeId));
    setEditingEdgeId((current) => (current === edgeId ? null : current));
    try {
      await deleteNoteEdge(db, noteEdgeId);
    } catch (error) {
      toast.push(`删除连线失败：${String(error)}`, 'error');
    }
    if (projectRef.current) void touchProject(db, projectRef.current.id, Date.now());
  }

  function removeEdge(edgeId: string) {
    void deleteEdgeNow(edgeId);
  }

  async function handleBeforeDelete({
    nodes: selectedNodes,
    edges: selectedEdges,
  }: {
    nodes: CanvasFlowNode[];
    edges: LinkFlowEdge[];
  }): Promise<boolean> {
    if (deletePromptResolverRef.current) return false;
    if (
      noteDialog ||
      noteOwnerPickerNoteId !== null ||
      parentPickerNodeId ||
      childPickerParentId ||
      addDialog ||
      versionManagerNodeId !== null ||
      textNodeDialog ||
      fileSearchOpen ||
      lightbox ||
      connectionMenu ||
      menu ||
      renamingProject
    ) {
      return false;
    }
    const active = document.activeElement;
    if (
      active instanceof HTMLElement &&
      active.closest('input, textarea, select, [contenteditable="true"]')
    ) {
      return false;
    }

    const hierarchyEdgesSelected = selectedEdges.filter(
      (edge) => parseHierarchyEdgeId(edge.id) !== null,
    );
    const noteOwnerEdgesSelected = selectedEdges.filter(
      (edge) => parseNoteOwnerEdgeId(edge.id) !== null,
    );
    const noteRelationEdgesSelected = selectedEdges.filter(
      (edge) => parseNoteRelationEdgeId(edge.id) !== null,
    );
    const ordinaryEdges = selectedEdges.filter(
      (edge) =>
        parseHierarchyEdgeId(edge.id) === null &&
        parseNoteOwnerEdgeId(edge.id) === null &&
        parseNoteRelationEdgeId(edge.id) === null,
    );
    const realSelectedNodes = selectedNodes.filter(
      (node): node is FileFlowNode => parseNoteNodeId(node.id) === null,
    );
    if (realSelectedNodes.length > 0) {
      const choice = await requestRemoveChoice(realSelectedNodes);
      if (choice === 'cancel') return false;
      await deleteNodesWithChoice(realSelectedNodes, choice);
      for (const edge of ordinaryEdges) await deleteEdgeNow(edge.id);
    } else if (ordinaryEdges.length > 0) {
      for (const edge of ordinaryEdges) await deleteEdgeNow(edge.id);
    }
    for (const edge of hierarchyEdgesSelected) {
      const hierarchy = getHierarchyEdgeNodes(edge.id);
      if (hierarchy) clearParent(hierarchy.child.id);
    }
    for (const edge of noteOwnerEdgesSelected) {
      const noteId = parseNoteOwnerEdgeId(edge.id);
      if (noteId !== null) await detachNoteOwner(noteId);
    }
    for (const edge of noteRelationEdgesSelected) {
      await deleteNoteEdgeNow(edge.id);
    }
    return false;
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

  async function persistNotePositions(noteIds: number[]) {
    const db = dbRef.current;
    if (!db || noteIds.length === 0) return;
    try {
      for (const noteId of noteIds) {
        const note = notesRef.current.find((item) => item.id === noteId);
        if (!note || note.x === null || note.y === null) continue;
        await updateNotePosition(db, noteId, note.x, note.y);
      }
      if (projectRef.current) void touchProject(db, projectRef.current.id, Date.now());
    } catch (error) {
      toast.push(`保存说明位置失败：${String(error)}`, 'error');
    }
  }

  function arrangeNodeItem(node: FileFlowNode): ArrangeLayoutItem {
    const record = node.data.record;
    const measured = measuredSizesRef.current.get(node.id);
    const width =
      measured?.width ??
      (record.nodeType === 'file' ? record.width ?? FILE_NODE_WIDTH : FILE_NODE_WIDTH);
    const height =
      measured?.height ??
      (record.nodeType === 'parent'
        ? PARENT_NODE_HEIGHT_ESTIMATE
        : record.isText
          ? TEXT_CONTENT_NODE_HEIGHT_ESTIMATE
          : FILE_NODE_HEIGHT_ESTIMATE);
    const preview =
      record.isText ||
      (record.nodeType === 'file' && isImageExtension(record.extension));
    return {
      id: node.id,
      kind: record.isText
        ? 'text'
        : record.nodeType === 'parent'
          ? 'ordinary'
          : 'file',
      preview,
      width,
      height,
      x: node.position.x,
      y: node.position.y,
    };
  }

  function arrangeNoteItem(note: NoteRecord, position: XYPosition): ArrangeLayoutItem {
    const measured = noteMeasurements.get(note.id);
    return {
      id: noteNodeId(note.id),
      kind: 'note',
      preview: true,
      width: measured?.width ?? FILE_NODE_WIDTH,
      height: measured?.height ?? NOTE_HEIGHT_ESTIMATE,
      x: position.x,
      y: position.y,
    };
  }

  function buildArrangeNetwork(): ArrangeNetwork {
    const nodeTrees = new Map<number, ArrangeLayoutTree>();
    const items = new Map<string, ArrangeLayoutItem>();
    const notePositions = new Map<number, XYPosition>();
    for (const noteNode of noteFlowNodes) {
      notePositions.set(noteNode.data.note.id, noteNode.position);
    }
    const nodeFlowById = new Map(
      nodesRef.current.map((node) => [node.data.record.id, node]),
    );

    for (const node of nodesRef.current) {
      const item = arrangeNodeItem(node);
      items.set(item.id, item);
      nodeTrees.set(node.data.record.id, { item, children: [] });
    }
    const noteTrees = new Map<number, ArrangeLayoutTree>();
    for (const note of notesRef.current) {
      const position = notePositions.get(note.id) ?? {
        x: note.x ?? 0,
        y: note.y ?? 0,
      };
      const item = arrangeNoteItem(note, position);
      items.set(item.id, item);
      noteTrees.set(note.id, { item, children: [] });
    }

    const roots: ArrangeLayoutTree[] = [];
    for (const node of nodesRef.current) {
      const record = node.data.record;
      const tree = nodeTrees.get(record.id);
      if (!tree) continue;
      const parent =
        record.parentId === null
          ? undefined
          : nodeFlowById.get(record.parentId)?.data.record;
      if (parent && canNodeBeParent(parent)) {
        const parentNode = nodeFlowById.get(parent.id);
        if (parentNode) {
          tree.side =
            node.position.x >= parentNode.position.x ? 'right' : 'left';
        }
        nodeTrees.get(parent.id)?.children.push(tree);
      } else {
        roots.push(tree);
      }
    }
    for (const note of notesRef.current) {
      const tree = noteTrees.get(note.id);
      if (!tree) continue;
      if (note.nodeId !== null && nodeTrees.has(note.nodeId)) {
        const ownerNode = nodeFlowById.get(note.nodeId);
        const position = notePositions.get(note.id) ?? {
          x: note.x ?? 0,
          y: note.y ?? 0,
        };
        if (ownerNode) {
          tree.side = position.x >= ownerNode.position.x ? 'right' : 'left';
        }
        nodeTrees.get(note.nodeId)?.children.push(tree);
      } else {
        roots.push(tree);
      }
    }
    return { roots, nodeTrees, items };
  }

  function arrangementBounds(items: Iterable<ArrangeLayoutItem>): SnapRect {
    const list = [...items].map((item) => ({
      x: item.x,
      y: item.y,
      width: item.width,
      height: item.height,
    }));
    if (list.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
    return unionRect(list);
  }

  function applyArrangedPositions(
    positions: Map<string, XYPosition>,
    skipNodeIds: Set<string> = new Set(),
  ) {
    const changedNodes: FileFlowNode[] = [];
    const nextNodes = nodesRef.current.map((node) => {
      if (skipNodeIds.has(node.id)) return node;
      const position = positions.get(node.id);
      if (!position) return node;
      if (
        Math.abs(node.position.x - position.x) < 0.05 &&
        Math.abs(node.position.y - position.y) < 0.05
      ) {
        return node;
      }
      const changed = { ...node, position: { x: position.x, y: position.y } };
      changedNodes.push(changed);
      return changed;
    });

    const changedNoteIds: number[] = [];
    const nextNotes = notesRef.current.map((note) => {
      const position = positions.get(noteNodeId(note.id));
      if (!position) return note;
      if (
        note.x !== null &&
        note.y !== null &&
        Math.abs(note.x - position.x) < 0.05 &&
        Math.abs(note.y - position.y) < 0.05
      ) {
        return note;
      }
      changedNoteIds.push(note.id);
      return { ...note, x: position.x, y: position.y };
    });

    for (const node of changedNodes) {
      pendingNodePlacementsRef.current.delete(node.id);
    }
    for (const noteId of changedNoteIds) {
      pendingNoteHandlesRef.current.delete(noteId);
    }
    if (changedNodes.length > 0) commitNodes(nextNodes);
    if (changedNoteIds.length > 0) commitNotes(nextNotes);
    if (changedNodes.length > 0) void persistPositions(changedNodes);
    if (changedNoteIds.length > 0) void persistNotePositions(changedNoteIds);
  }

  function arrangeRectsOverlap(a: SnapRect, b: SnapRect): boolean {
    return (
      a.x < b.x + b.width &&
      a.x + a.width > b.x &&
      a.y < b.y + b.height &&
      a.y + a.height > b.y
    );
  }

  function findArrangeOffset(
    positions: Map<string, XYPosition>,
    movedIds: Set<string>,
    items: Map<string, ArrangeLayoutItem>,
    rootNodeId: string,
    sideConstraints: { id: string; side: ArrangeLayoutSide }[],
  ): { x: number; y: number } {
    const movedRects: SnapRect[] = [];
    for (const id of movedIds) {
      const position = positions.get(id);
      const item = items.get(id);
      if (!position || !item) continue;
      movedRects.push({
        x: position.x,
        y: position.y,
        width: item.width,
        height: item.height,
      });
    }
    if (movedRects.length === 0) return { x: 0, y: 0 };
    const group = unionRect(movedRects);
    const obstacles = [...items.values()]
      .filter((item) => !movedIds.has(item.id))
      .map((item) => ({
        x: item.x,
        y: item.y,
        width: item.width,
        height: item.height,
      }));
    if (!obstacles.some((obstacle) => arrangeRectsOverlap(group, obstacle))) {
      return { x: 0, y: 0 };
    }

    const gap = 24;
    const candidates: { x: number; y: number }[] = [];
    for (const obstacle of obstacles) {
      candidates.push(
        { x: 0, y: obstacle.y + obstacle.height + gap - group.y },
        { x: 0, y: obstacle.y - gap - (group.y + group.height) },
        { x: obstacle.x + obstacle.width + gap - group.x, y: 0 },
        { x: obstacle.x - gap - (group.x + group.width), y: 0 },
      );
    }
    if (obstacles.length > 0) {
      const all = unionRect(obstacles);
      candidates.push(
        { x: 0, y: all.y + all.height + gap - group.y },
        { x: 0, y: all.y - gap - (group.y + group.height) },
        { x: all.x + all.width + gap - group.x, y: 0 },
        { x: all.x - gap - (group.x + group.width), y: 0 },
      );
    }

    let best: { x: number; y: number } | null = null;
    const rootItem = items.get(rootNodeId);
    for (const candidate of candidates) {
      const rect = { ...group, x: group.x + candidate.x, y: group.y + candidate.y };
      if (obstacles.some((obstacle) => arrangeRectsOverlap(rect, obstacle))) {
        continue;
      }
      if (rootItem) {
        const flipsParentSide = sideConstraints.some(({ id, side }) => {
          const position = positions.get(id);
          if (!position) return false;
          const actualSide = position.x + candidate.x >= rootItem.x ? 'right' : 'left';
          return actualSide !== side;
        });
        if (flipsParentSide) continue;
      }
      if (
        !best ||
        Math.hypot(candidate.x, candidate.y) < Math.hypot(best.x, best.y)
      ) {
        best = candidate;
      }
    }
    return best ?? { x: 0, y: 0 };
  }

  function arrangeCanvas() {
    const network = buildArrangeNetwork();
    const result = layoutArrangeForest(network.roots);
    if (result.positions.size === 0) {
      toast.push('画布上没有可整理的节点');
      return;
    }
    const currentBounds = arrangementBounds(network.items.values());
    const dx =
      currentBounds.x +
      currentBounds.width / 2 -
      (result.bounds.x + result.bounds.width / 2);
    const dy =
      currentBounds.y +
      currentBounds.height / 2 -
      (result.bounds.y + result.bounds.height / 2);
    const positions = new Map<string, XYPosition>();
    for (const [id, position] of result.positions) {
      positions.set(id, { x: position.x + dx, y: position.y + dy });
    }
    applyArrangedPositions(positions);
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        void fitView({ padding: 0.25, maxZoom: 1 });
      });
    });
  }

  function arrangeSubtree(nodeId: string) {
    const network = buildArrangeNetwork();
    const tree = network.nodeTrees.get(Number(nodeId));
    const root = nodesRef.current.find((node) => node.id === nodeId);
    if (!tree || !root) return;
    const result = layoutArrangeForest([tree]);
    const rootPosition = result.positions.get(nodeId);
    if (!rootPosition) return;
    const dx = root.position.x - rootPosition.x;
    const dy = root.position.y - rootPosition.y;
    const positions = new Map<string, XYPosition>();
    for (const [id, position] of result.positions) {
      positions.set(id, { x: position.x + dx, y: position.y + dy });
    }

    const movedIds = new Set(positions.keys());
    movedIds.delete(nodeId);
    if (movedIds.size === 0) return;
    const sideConstraints = tree.children.flatMap((child) =>
      child.side ? [{ id: child.item.id, side: child.side }] : [],
    );
    const offset = findArrangeOffset(
      positions,
      movedIds,
      network.items,
      nodeId,
      sideConstraints,
    );
    if (offset.x !== 0 || offset.y !== 0) {
      for (const id of movedIds) {
        const position = positions.get(id);
        if (position) {
          positions.set(id, {
            x: position.x + offset.x,
            y: position.y + offset.y,
          });
        }
      }
      toast.push('已平移下级区域，避免与其它节点重叠');
    }
    applyArrangedPositions(positions, new Set([nodeId]));
  }

  // ------------------------------------------------------------- preview/open

  async function previewNode(nodeId: string) {
    const node = nodesRef.current.find((item) => item.id === nodeId);
    if (!node) return;
    const record = node.data.record;
    if (record.nodeType === 'parent' || record.isText) return;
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

  function diskPathForNode(nodeId: string): string | null {
    const record = nodesRef.current.find((item) => item.id === nodeId)?.data.record;
    if (!record || record.isText || record.isLink || isSyntheticNodePath(record.path)) {
      toast.push('节点没有磁盘路径', 'error');
      return null;
    }
    return record.path;
  }

  async function openNodeExternally(nodeId: string) {
    const path = diskPathForNode(nodeId);
    if (!path) return;
    try {
      await invoke('open_path', { path });
    } catch (error) {
      toast.push(`无法打开：${String(error)}`, 'error');
    }
  }

  async function openNodeInTerminal(nodeId: string) {
    const path = diskPathForNode(nodeId);
    if (!path) return;
    try {
      await invoke('open_terminal', { path });
    } catch (error) {
      toast.push(`无法在终端中打开：${String(error)}`, 'error');
    }
  }

  async function copyText(text: string, label = '内容') {
    try {
      if (!navigator.clipboard) throw new Error('剪贴板不可用');
      await navigator.clipboard.writeText(text);
      toast.push(`${label}已复制`);
    } catch (error) {
      toast.push(`复制失败：${String(error)}`, 'error');
    }
  }

  // ------------------------------------------------------------- editing states

  function startEditingDescription(nodeId: string) {
    pendingNodePlacementsRef.current.delete(nodeId);
    setRenamingNodeId(null);
    setEditingEdgeId(null);
    setEditingContentNodeId(null);
    setEditingNodeId(nodeId);
  }

  function startEditingContent(nodeId: string) {
    pendingNodePlacementsRef.current.delete(nodeId);
    setRenamingNodeId(null);
    setEditingEdgeId(null);
    setEditingNodeId(null);
    setEditingContentNodeId(nodeId);
  }

  function startRenamingNode(nodeId: string) {
    pendingNodePlacementsRef.current.delete(nodeId);
    setEditingNodeId(null);
    setEditingContentNodeId(null);
    setEditingEdgeId(null);
    setRenamingNodeId(nodeId);
  }

  function startEditingEdgeLabel(edgeId: string) {
    const noteOwnerId = parseNoteOwnerEdgeId(edgeId);
    const noteRelationId = parseNoteRelationEdgeId(edgeId);
    if (noteOwnerId !== null) {
      const note = notesRef.current.find((item) => item.id === noteOwnerId);
      if (!note || note.nodeId === null) return;
    } else {
      if (
        !getHierarchyEdgeNodes(edgeId) &&
        !(
          noteRelationId !== null &&
          noteEdgesRef.current.some((edge) => edge.id === noteRelationId)
        ) &&
        !edgesRef.current.some((edge) => edge.id === edgeId)
      ) {
        return;
      }
    }
    setRenamingNodeId(null);
    setEditingNodeId(null);
    setEditingContentNodeId(null);
    setEditingEdgeId(edgeId);
  }

  function clearSelection() {
    const next = nodesRef.current.map((node) =>
      node.selected ? { ...node, selected: false } : node,
    );
    commitNodes(next);
  }

  function openAddDialog(
    tab: AddFilesTab,
    dropPoint?: XYPosition,
    connection: ConnectionDraftState | null = null,
  ) {
    setMenu(null);
    setConnectionMenu(null);
    setAddDialog({
      tab,
      anchor: dropPoint ?? viewportCenterFlow(),
      connection,
      versionNodeId: null,
    });
  }

  function openVersionDialog(nodeId: string) {
    setMenu(null);
    setConnectionMenu(null);
    setAddDialog({
      tab: 'project',
      anchor: viewportCenterFlow(),
      connection: null,
      versionNodeId: Number(nodeId),
    });
  }

  function openVersionManager(nodeId: string) {
    setMenu(null);
    setConnectionMenu(null);
    setVersionManagerNodeId(Number(nodeId));
  }

  async function openLinkNode(nodeId: string) {
    const node = nodesRef.current.find((item) => item.id === nodeId);
    if (!node?.data.record.isLink) return;
    const url = normalizeHttpUrl(node.data.record.content);
    if (!url) {
      toast.push('链接地址无效，请先编辑链接节点的地址', 'error');
      return;
    }
    try {
      await invoke('open_url', { url });
    } catch (error) {
      toast.push(`打开链接失败：${String(error)}`, 'error');
    }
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
    const db = dbRef.current;
    const records = nodesRef.current.map((item) => item.data.record);
    const ancestors = getAncestorIds(records, record.id);
    const collapsedAncestors = ancestors.filter(
      (ancestorId) => records.find((item) => item.id === ancestorId)?.collapsed,
    );
    if (db && collapsedAncestors.length > 0) {
      const collapsedSet = new Set(collapsedAncestors);
      const next = nodesRef.current.map((item) =>
        collapsedSet.has(item.data.record.id)
          ? { ...item, data: { record: { ...item.data.record, collapsed: false } } }
          : item,
      );
      nodesRef.current = next;
      setNodes(next);
      for (const ancestorId of collapsedAncestors) {
        void updateNodeCollapsed(db, ancestorId, false).catch((error: unknown) => {
          toast.push(`展开节点失败：${String(error)}`, 'error');
        });
      }
      if (projectRef.current) void touchProject(db, projectRef.current.id, Date.now());
    }
    const width =
      record.nodeType === 'file' ? record.width ?? FILE_NODE_WIDTH : FILE_NODE_WIDTH;
    const height =
      record.nodeType === 'parent'
        ? PARENT_NODE_HEIGHT_ESTIMATE
        : record.isText
          ? TEXT_CONTENT_NODE_HEIGHT_ESTIMATE
          : FILE_NODE_HEIGHT_ESTIMATE;
    void setCenter(node.position.x + width / 2, node.position.y + height / 2, {
      zoom: 1,
      duration: 300,
    });
  }

  async function expandCollapsedAncestors(nodeId: number) {
    const db = dbRef.current;
    const records = nodesRef.current.map((item) => item.data.record);
    const collapsedAncestors = getAncestorIds(records, nodeId).filter(
      (ancestorId) => records.find((item) => item.id === ancestorId)?.collapsed,
    );
    if (collapsedAncestors.length === 0) return;
    const collapsedSet = new Set(collapsedAncestors);
    const next = nodesRef.current.map((item) =>
      collapsedSet.has(item.data.record.id)
        ? { ...item, data: { record: { ...item.data.record, collapsed: false } } }
        : item,
    );
    commitNodes(next);
    if (!db) return;
    for (const ancestorId of collapsedAncestors) {
      try {
        await updateNodeCollapsed(db, ancestorId, false);
      } catch (error) {
        toast.push(`展开节点失败：${String(error)}`, 'error');
      }
    }
    if (projectRef.current) void touchProject(db, projectRef.current.id, Date.now());
  }

  function selectOnlyNode(nodeId: string) {
    setMenu(null);
    setConnectionMenu(null);
    setEditingNodeId(null);
    setEditingContentNodeId(null);
    setEditingEdgeId(null);
    setRenamingNodeId(null);
    setSelectedNoteIds(new Set());
    setSelectedHierarchyEdgeIds(new Set());
    setSelectedNoteOwnerEdgeIds(new Set());
    setSelectedNoteRelationEdgeIds(new Set());
    const next = nodesRef.current.map((node) => ({
      ...node,
      selected: node.id === nodeId,
    }));
    commitNodes(next);
  }

  async function revealFileSearchHit(hit: FileSearchHit) {
    let node = nodesRef.current.find((item) => item.data.record.path === hit.path);
    if (!node) {
      const version = versionsRef.current.find((item) => item.path === hit.path);
      if (version) {
        node = nodesRef.current.find((item) => item.data.record.id === version.nodeId);
      }
    }
    if (!node) {
      await addPaths([hit.path], viewportCenterFlow(), false);
      node = nodesRef.current.find((item) => item.data.record.path === hit.path);
    }
    if (!node) {
      toast.push('无法在画布上定位这个文件', 'error');
      return;
    }
    await expandCollapsedAncestors(node.data.record.id);
    selectOnlyNode(node.id);
    const record = node.data.record;
    const width =
      record.nodeType === 'file' ? record.width ?? FILE_NODE_WIDTH : FILE_NODE_WIDTH;
    const height =
      record.nodeType === 'parent'
        ? PARENT_NODE_HEIGHT_ESTIMATE
        : record.isText
          ? TEXT_CONTENT_NODE_HEIGHT_ESTIMATE
          : FILE_NODE_HEIGHT_ESTIMATE;
    void setCenter(node.position.x + width / 2, node.position.y + height / 2, {
      zoom: 1,
      duration: 300,
    });
    toast.push(`已定位 ${basename(hit.path)}:${hit.line}`);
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
    if (current.kind === 'note') {
      const note = notesRef.current.find((item) => item.id === current.noteId);
      if (!note) return [];
      return [
        {
          label: '编辑',
          icon: <Pencil size={15} />,
          onSelect: () =>
            openNoteEditor(note.nodeId === null ? null : String(note.nodeId), note.id),
        },
        {
          label: '移除',
          icon: <Trash2 size={15} />,
          danger: true,
          onSelect: () => removeNote(note.id),
        },
      ];
    }
    if (current.kind === 'node') {
      const node = nodesRef.current.find((item) => item.id === current.nodeId);
      if (!node) return [];
      const canArrangeChildren =
        nodesRef.current.some(
          (node) => node.data.record.parentId === Number(current.nodeId),
        ) ||
        notesRef.current.some((note) => note.nodeId === Number(current.nodeId));
      const hasDiskPath =
        !node.data.record.isText &&
        !node.data.record.isLink &&
        !isSyntheticNodePath(node.data.record.path);
      return [
        ...(node.data.record.isLink
          ? [
              {
                label: '跳转',
                icon: <ExternalLink size={15} />,
                onSelect: () => void openLinkNode(current.nodeId),
              },
            ]
          : []),
        ...(hasDiskPath
          ? [
              {
                label: '用默认应用打开',
                icon: <ExternalLink size={15} />,
                onSelect: () => void openNodeExternally(current.nodeId),
              },
              {
                label: '在终端中打开',
                icon: <Terminal size={15} />,
                onSelect: () => void openNodeInTerminal(current.nodeId),
              },
              {
                label: '复制路径',
                icon: <Copy size={15} />,
                onSelect: () => void copyText(node.data.record.path, '路径'),
              },
            ]
          : []),
        {
          label: '重命名',
          icon: <Pencil size={15} />,
          onSelect: () => startRenamingNode(current.nodeId),
        },
        ...(canArrangeChildren
          ? [
              {
                label: '整理',
                icon: <LayoutGrid size={15} />,
                onSelect: () => arrangeSubtree(current.nodeId),
              },
            ]
          : []),
        {
          label: '移除',
          icon: <Trash2 size={15} />,
          danger: true,
          onSelect: () => removeNode(current.nodeId),
        },
      ];
    }
    if (current.kind === 'edge') {
      const noteOwnerId = parseNoteOwnerEdgeId(current.edgeId);
      if (noteOwnerId !== null) {
        if (!notesRef.current.some((note) => note.id === noteOwnerId)) return [];
        return [
          {
            label: '编辑连线说明',
            icon: <Pencil size={15} />,
            onSelect: () => startEditingEdgeLabel(current.edgeId),
          },
          {
            label: '改为虚线',
            icon: <Unlink size={15} />,
            onSelect: () => void convertNoteOwnerToRelation(noteOwnerId),
          },
          {
            label: '更改所属节点…',
            icon: <GitBranch size={15} />,
            onSelect: () => openNoteOwnerPicker(noteOwnerId),
          },
          {
            label: '删除连线',
            icon: <Trash2 size={15} />,
            danger: true,
            onSelect: () => void detachNoteOwner(noteOwnerId),
          },
        ];
      }
      const noteRelationId = parseNoteRelationEdgeId(current.edgeId);
      if (noteRelationId !== null) {
        if (!noteEdgesRef.current.some((edge) => edge.id === noteRelationId)) return [];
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
            onSelect: () => void deleteNoteEdgeNow(current.edgeId),
          },
        ];
      }
      const hierarchy = getHierarchyEdgeNodes(current.edgeId);
      if (hierarchy) {
        return [
          {
            label: '编辑连线说明',
            icon: <Pencil size={15} />,
            onSelect: () => startEditingEdgeLabel(current.edgeId),
          },
          {
            label: '改为虚线',
            icon: <Unlink size={15} />,
            onSelect: () =>
              void convertOwnershipToRelation(
                hierarchy.parent.data.record.id,
                hierarchy.child.data.record.id,
              ),
          },
          {
            label: '删除连线',
            icon: <Trash2 size={15} />,
            danger: true,
            onSelect: () => clearParent(hierarchy.child.id),
          },
        ];
      }
      const edge = edgesRef.current.find((item) => item.id === current.edgeId);
      if (!edge) return [];
      const items: ContextMenuItem[] = [
        {
          label: '编辑连线说明',
          icon: <Pencil size={15} />,
          onSelect: () => startEditingEdgeLabel(current.edgeId),
        },
      ];
      const first = nodesRef.current.find((node) => node.id === edge.source);
      const second = nodesRef.current.find((node) => node.id === edge.target);
      if (first && second) {
        const records = nodesRef.current.map((node) => node.data.record);
        const candidates = getOwnershipCandidates(
          first.data.record,
          second.data.record,
          records,
        );
        const conversionItems = candidates.flatMap((candidate) => {
          const parent = nodesRef.current.find(
            (node) => node.data.record.id === candidate.parentId,
          );
          if (!parent) return [];
          return [
            {
              label:
                candidates.length === 1
                  ? '改为实线'
                  : `「${shortNodeName(parent.data.record.name)}」为父节点`,
              onSelect: () =>
                void convertRelationToOwnership(
                  edge,
                  candidate.parentId,
                  candidate.childId,
                ),
            },
          ];
        });
        if (conversionItems.length === 1) {
          items.push({
            label: '改为实线',
            icon: <Link2 size={15} />,
            onSelect: conversionItems[0].onSelect,
          });
        } else if (conversionItems.length > 1) {
          items.push({
            label: '改为实线',
            icon: <Link2 size={15} />,
            submenu: conversionItems,
          });
        }
      }
      items.push({
        label: '删除连线',
        icon: <Trash2 size={15} />,
        danger: true,
        onSelect: () => removeEdge(current.edgeId),
      });
      return items;
    }
    return [
      {
        label: '新增节点',
        icon: <Plus size={15} />,
        submenu: [
          {
            label: '普通节点',
            icon: <Box size={15} />,
            onSelect: () => void createManualNode(current.position),
          },
          {
            label: '文本节点',
            icon: <FileText size={15} />,
            onSelect: () => openTextNodeDialog(current.position),
          },
          {
            label: '链接节点',
            icon: <Link2 size={15} />,
            onSelect: () => openTextNodeDialog(current.position, null, 'link'),
          },
          {
            label: '文件节点',
            icon: <FileSearch size={15} />,
            onSelect: () => openAddDialog('project', current.position),
          },
          {
            label: '说明节点',
            icon: <StickyNote size={15} />,
            onSelect: () => openStandaloneNoteEditor(current.position),
          },
        ],
      },
      {
        label: '整理画布',
        icon: <LayoutGrid size={15} />,
        onSelect: () => arrangeCanvas(),
      },
      {
        label: '适应画布',
        icon: <Maximize2 size={15} />,
        onSelect: () => void fitView({ padding: 0.25, maxZoom: 1, nodes: displayNodes }),
      },
    ];
  }

  function buildConnectionMenuItems(draft: ConnectionDraftState): ContextMenuItem[] {
    const source = nodeById.get(Number(draft.sourceId))?.data.record;
    if (!source || !canNodeBeParent(source)) return [];
    return [
      {
        label: '普通节点',
        icon: <Box size={15} />,
        onSelect: () => void createNodeFromConnection(draft),
      },
      {
        label: '文件节点…',
        icon: <Plus size={15} />,
        onSelect: () => openAddDialog('project', draft.flowPosition, draft),
      },
      {
        label: '文本节点…',
        icon: <FileText size={15} />,
        onSelect: () => openTextNodeDialog(draft.flowPosition, draft),
      },
      {
        label: '链接节点…',
        icon: <Link2 size={15} />,
        onSelect: () => openTextNodeDialog(draft.flowPosition, draft, 'link'),
      },
      {
        label: '说明节点…',
        icon: <StickyNote size={15} />,
        onSelect: () => openConnectionNoteEditor(draft),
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
    gitChanges,
    editingNodeId,
    editingContentNodeId,
    editingEdgeId,
    renamingNodeId,
    startEditingDescription,
    stopEditingDescription: () => setEditingNodeId(null),
    updateDescription,
    startEditingContent,
    stopEditingContent: () => setEditingContentNodeId(null),
    updateContent,
    startRenamingNode,
    stopRenamingNode: () => setRenamingNodeId(null),
    updateNodeName: updateName,
    resizeImageNode,
    hasChildren: (nodeId) =>
      nodesRef.current.some((node) => node.data.record.parentId === Number(nodeId)),
    descendantCount: (nodeId) =>
      getDescendantIds(
        nodesRef.current.map((node) => node.data.record),
        Number(nodeId),
      ).length,
    toggleCollapsed,
    noteCount: (nodeId) =>
      notesRef.current.filter((note) => note.nodeId === Number(nodeId)).length,
    openNoteEditor,
    removeNote,
    startEditingEdgeLabel,
    stopEditingEdgeLabel: () => setEditingEdgeId(null),
    updateEdgeLabel: updateLabel,
    clearSelection,
    previewNode: (nodeId) => void previewNode(nodeId),
    openNodeExternally: (nodeId) => void openNodeExternally(nodeId),
    openNodeInTerminal: (nodeId) => void openNodeInTerminal(nodeId),
    copyText: (text, label) => void copyText(text, label),
    openNodeMenu: (nodeId, clientX, clientY) => {
      setConnectionMenu(null);
      setMenu({ kind: 'node', nodeId, x: clientX, y: clientY });
    },
    openNoteMenu: (noteId, clientX, clientY) => {
      setConnectionMenu(null);
      setMenu({ kind: 'note', noteId, x: clientX, y: clientY });
    },
    openEdgeMenu: (edgeId, clientX, clientY) => {
      if (
        !getHierarchyEdgeNodes(edgeId) &&
        !(
          parseNoteOwnerEdgeId(edgeId) !== null &&
          notesRef.current.some((note) => note.id === parseNoteOwnerEdgeId(edgeId))
        ) &&
        !(
          parseNoteRelationEdgeId(edgeId) !== null &&
          noteEdgesRef.current.some((edge) => edge.id === parseNoteRelationEdgeId(edgeId))
        ) &&
        !edgesRef.current.some((edge) => edge.id === edgeId)
      ) {
        return;
      }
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
  const noteDialogNode =
    noteDialog && noteDialog.nodeId !== null
      ? nodeById.get(Number(noteDialog.nodeId))
      : null;
  const noteDialogNote =
    noteDialog && noteDialog.noteId !== null
      ? (notes.find((note) => note.id === noteDialog.noteId) ?? null)
      : null;
  const noteOwnerPickerNote =
    noteOwnerPickerNoteId === null
      ? null
      : (notes.find((note) => note.id === noteOwnerPickerNoteId) ?? null);
  const noteOwnerPickerCandidates = noteOwnerPickerNote
    ? displayNodes.filter((node) => node.data.record.id !== noteOwnerPickerNote.nodeId)
    : [];
  const parentPickerNode = parentPickerNodeId
    ? nodeById.get(Number(parentPickerNodeId))
    : null;
  const childPickerParent = childPickerParentId
    ? nodeById.get(Number(childPickerParentId))
    : null;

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

          {gitStatus && (gitStatus.branch || gitStatus.changes.length > 0) && (
            <span
              className="git-status-chip"
              title={`Git 分支：${gitStatus.branch ?? 'detached'}；${
                gitStatus.changes.length
              } 个文件有改动`}
            >
              <GitBranch size={13} />
              <span className="git-status-branch">{gitStatus.branch ?? 'detached'}</span>
              {gitStatus.changes.length > 0 && (
                <span className="git-status-count">{gitStatus.changes.length}</span>
              )}
            </span>
          )}

          <div className="toolbar-spacer" />

          <div className="search-box" title="按名称、说明或文本内容搜索，回车定位下一个">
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
              placeholder="搜索名称、说明或内容…"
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
            onClick={() => setFileSearchOpen(true)}
            title="搜索项目文件内容 (⌘/Ctrl+Shift+F)"
          >
            <FileSearch size={15} />
            内容搜索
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
        </header>

        <div className="editor-body">
          <FileTreePanel
            tree={filteredTree}
            forceExpanded={query.trim().length > 0}
            gitChanges={gitChanges}
            onCollapsedChange={setTreeCollapsed}
            onItemDragStart={beginTreeDrag}
          />
          <div className="canvas-area" ref={canvasAreaRef}>
            <div className={`canvas-hint ${treeCollapsed ? '' : 'is-tree-open'}`}>
              左键拖动平移 · Shift 拖动框选 · 拖动自动吸附对齐（含说明节点） · 滚轮缩放
            </div>
            <div
              className={`canvas-legend ${selectedPreviewNode ? 'is-preview-open' : ''}`}
              aria-label="连线类型说明"
            >
              <div className="canvas-legend-row">
                <span className="canvas-legend-line" />
                实线：归属 / 从属
              </div>
              <div className="canvas-legend-row">
                <span className="canvas-legend-line dashed" />
                虚线：关联
              </div>
            </div>
            {scanError && (
              <div className="scan-banner" role="alert">
                <CircleAlert size={15} />
                无法扫描项目文件夹：{scanError}
              </div>
            )}
            <CanvasBoard
              nodes={canvasNodes}
              edges={displayEdges}
              snapGuides={snapGuides}
              onNodesChange={handleNodesChange}
              onEdgesChange={(changes) => {
                const selectionChanges = changes.getByType('select');
                const hierarchySelectionChanges = selectionChanges.filter(
                  (change) => parseHierarchyEdgeId(change.id) !== null,
                );
                const noteOwnerSelectionChanges = selectionChanges.filter(
                  (change) => parseNoteOwnerEdgeId(change.id) !== null,
                );
                const noteRelationSelectionChanges = selectionChanges.filter(
                  (change) => parseNoteRelationEdgeId(change.id) !== null,
                );
                if (hierarchySelectionChanges.length > 0) {
                  setSelectedHierarchyEdgeIds((previous) => {
                    const next = new Set(previous);
                    for (const change of hierarchySelectionChanges) {
                      if (change.selected) next.add(change.id);
                      else next.delete(change.id);
                    }
                    return next;
                  });
                }
                if (noteOwnerSelectionChanges.length > 0) {
                  setSelectedNoteOwnerEdgeIds((previous) => {
                    const next = new Set(previous);
                    for (const change of noteOwnerSelectionChanges) {
                      if (change.selected) next.add(change.id);
                      else next.delete(change.id);
                    }
                    return next;
                  });
                }
                if (noteRelationSelectionChanges.length > 0) {
                  setSelectedNoteRelationEdgeIds((previous) => {
                    const next = new Set(previous);
                    for (const change of noteRelationSelectionChanges) {
                      if (change.selected) next.add(change.id);
                      else next.delete(change.id);
                    }
                    return next;
                  });
                }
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
              onBeforeDelete={handleBeforeDelete}
              isValidConnection={isValidConnection}
              onAddPaths={(paths, position) => void addPaths(paths, position, true)}
            />
          </div>
          {selectedPreviewNode && (
            <NodePreviewPanel
              key={selectedPreviewNode.id}
              node={selectedPreviewNode}
              nodes={nodes}
              edges={edges}
              noteEdges={noteEdges}
              notes={selectedPreviewNotes}
              versions={selectedPreviewVersions}
              onOpenVersionManager={() =>
                openVersionManager(selectedPreviewNode.id)
              }
            />
          )}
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

        {parentPickerNodeId && (
          <NodePickerDialog
            nodes={parentPickerCandidates}
            title={`为「${parentPickerNode?.data.record.name ?? '节点'}」选择父节点`}
            emptyText="没有可选的父节点，请先创建一个普通节点。"
            onPick={(parentId) => {
              const childId = parentPickerNodeId;
              setParentPickerNodeId(null);
              if (childId) void assignParent(childId, Number(parentId));
            }}
            onClose={() => setParentPickerNodeId(null)}
          />
        )}

        {childPickerParentId && (
          <NodePickerDialog
            nodes={childPickerCandidates}
            title={`为「${childPickerParent?.data.record.name ?? '节点'}」添加子节点`}
            emptyText="没有可添加为子节点的节点。"
            onPick={(childId) => {
              const parentId = childPickerParentId;
              setChildPickerParentId(null);
              if (parentId) void assignParent(childId, Number(parentId));
            }}
            onClose={() => setChildPickerParentId(null)}
          />
        )}

        {noteOwnerPickerNoteId !== null && noteOwnerPickerNote && (
          <NodePickerDialog
            nodes={noteOwnerPickerCandidates}
            title={`为「${noteOwnerPickerNote.title || '说明节点'}」选择所属节点`}
            emptyText="没有可选的节点，请先创建一个节点。"
            onPick={(nodeId) => {
              const noteId = noteOwnerPickerNoteId;
              setNoteOwnerPickerNoteId(null);
              if (noteId !== null) void assignNoteOwner(noteId, Number(nodeId));
            }}
            onClose={() => setNoteOwnerPickerNoteId(null)}
          />
        )}

        {deletePrompt && (
          <RemoveNodesDialog
            selectedCount={deletePrompt.selectedCount}
            nodesWithDescendants={deletePrompt.nodesWithDescendants}
            descendantCount={deletePrompt.descendantCount}
            onChoose={resolveRemoveChoice}
          />
        )}

        {noteDialog && (
          <NoteEditorDialog
            nodeName={noteDialogNode?.data.record.name ?? ''}
            note={noteDialogNote}
            onSave={saveNote}
            onClose={() => setNoteDialog(null)}
          />
        )}

        {textNodeDialog && (
          <TextNodeDialog
            mode={textNodeDialog.mode}
            onSave={createTextNode}
            onClose={() => setTextNodeDialog(null)}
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
            projectFiles={
              addDialog.versionNodeId !== null
                ? versionDialogProjectFiles
                : projectFiles
            }
            initialTab={addDialog.tab}
            title={addDialog.versionNodeId !== null ? '添加文件版本' : undefined}
            single={addDialog.versionNodeId !== null}
            confirmLabel={addDialog.versionNodeId !== null ? '添加版本' : undefined}
            onClose={() => setAddDialog(null)}
            onAddProjectFiles={(paths) => {
              if (addDialog.versionNodeId !== null) {
                void addNodeVersion(addDialog.versionNodeId, paths[0]);
              } else {
                void addPaths(paths, addDialog.anchor, false, addDialog.connection);
              }
            }}
            onAddExternalFiles={(paths) => {
              if (addDialog.versionNodeId !== null) {
                void addNodeVersion(addDialog.versionNodeId, paths[0]);
              } else {
                void addPaths(paths, addDialog.anchor, false, addDialog.connection);
              }
            }}
          />
        )}

        {versionManagerNode && (
          <VersionManagerDialog
            nodeName={versionManagerNode.data.record.name}
            versions={versionsForNode(versions, versionManagerNode.data.record.id)}
            onClose={() => {
              setVersionManagerNodeId(null);
              setVersionDiff(null);
            }}
            onAddVersion={() => openVersionDialog(versionManagerNode.id)}
            onPreviewVersion={(versionId) => void previewNodeVersion(versionId)}
            onDiffVersion={(versionId) => void openVersionDiff(versionId)}
            onReorderVersions={(orderedIds) =>
              void reorderNodeVersions(versionManagerNode.data.record.id, orderedIds)
            }
            onRemoveVersion={(versionId) => void removeNodeVersion(versionId)}
            onUpdateVersionDate={(versionId, date) =>
              void changeNodeVersionDate(versionId, date)
            }
          />
        )}

        {versionDiff && (
          <VersionDiffDialog
            nodeName={versionDiff.nodeName}
            currentName={versionDiff.currentName}
            currentText={versionDiff.currentText}
            comparedName={versionDiff.comparedName}
            comparedText={versionDiff.comparedText}
            truncated={versionDiff.truncated}
            onClose={() => setVersionDiff(null)}
          />
        )}

        {fileSearchOpen && (
          <FileContentSearchDialog
            root={project.rootPath}
            onPick={(hit) => void revealFileSearchHit(hit)}
            onClose={() => setFileSearchOpen(false)}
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
