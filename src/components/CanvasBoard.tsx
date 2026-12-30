import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  Controls,
  ReactFlow,
  SelectionMode,
  useReactFlow,
  useReactFlowStoreApi,
  ViewportPortal,
  type Connection,
  type Edge,
  type EdgeTypes,
  type NodeTypes,
  type OnConnectEnd,
  type OnConnectStart,
  type OnBeforeDelete,
  type OnEdgesChange,
  type OnNodeDrag,
  type OnNodesChange,
  type SelectionDragHandler,
  type XYPosition,
} from '@xyflow/react';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { useEffect, useMemo, useRef } from 'react';
import { parseNoteNodeId, type CanvasFlowNode, type LinkFlowEdge } from '../lib/flow';
import { normalizeDropPosition, pageContentTopInset } from '../lib/dragDropPosition';
import type { SnapGuides } from '../lib/snapping';
import { useBoard } from './BoardContext';
import { FileNode } from './FileNode';
import { LinkEdge } from './LinkEdge';
import { NoteNode } from './NoteNode';
import { OrdinaryNode } from './OrdinaryNode';
import { TextContentNode } from './TextContentNode';

// "parent" is the persisted legacy type name for ordinary nodes.
const nodeTypes = {
  file: FileNode,
  parent: OrdinaryNode,
  text: TextContentNode,
  note: NoteNode,
} satisfies NodeTypes;
const edgeTypes = { link: LinkEdge } satisfies EdgeTypes;

export interface CanvasBoardProps {
  nodes: CanvasFlowNode[];
  edges: LinkFlowEdge[];
  onNodesChange: OnNodesChange<CanvasFlowNode>;
  onEdgesChange: OnEdgesChange<LinkFlowEdge>;
  onConnect: (connection: Connection) => void;
  onNodeDragStop: OnNodeDrag<CanvasFlowNode>;
  onSelectionDragStop: SelectionDragHandler<CanvasFlowNode>;
  onBeforeDelete: OnBeforeDelete<CanvasFlowNode, LinkFlowEdge>;
  isValidConnection: (connection: Edge | Connection) => boolean;
  onAddPaths: (paths: string[], position: XYPosition) => void;
  onConnectStart: OnConnectStart;
  onConnectEnd: OnConnectEnd;
  snapGuides: SnapGuides | null;
}

export function CanvasBoard({
  nodes,
  edges,
  onNodesChange,
  onEdgesChange,
  onConnect,
  onNodeDragStop,
  onSelectionDragStop,
  onBeforeDelete,
  isValidConnection,
  onAddPaths,
  onConnectStart,
  onConnectEnd,
  snapGuides,
}: CanvasBoardProps) {
  const board = useBoard();
  const { screenToFlowPosition } = useReactFlow();
  const flowStore = useReactFlowStoreApi();
  const addPathsRef = useRef(onAddPaths);
  const fitViewOptions = useMemo(
    () => ({
      padding: 0.25,
      maxZoom: 1,
      nodes: nodes.filter((node) => parseNoteNodeId(node.id) === null),
    }),
    [nodes],
  );
  addPathsRef.current = onAddPaths;
  const screenToFlowRef = useRef(screenToFlowPosition);
  screenToFlowRef.current = screenToFlowPosition;

  // Keep connection handles at a stable screen size while the canvas zooms.
  useEffect(() => {
    const root = document.documentElement;
    const setHandleScale = (zoom: number) => {
      root.style.setProperty('--canvas-handle-scale', String(1 / (zoom || 1)));
    };
    setHandleScale(flowStore.viewportStore.getState().transform[2]);
    const unsubscribe = flowStore.viewportStore.subscribe((state, previous) => {
      if (state.transform[2] !== previous.transform[2]) {
        setHandleScale(state.transform[2]);
      }
    });
    return () => {
      unsubscribe();
      root.style.removeProperty('--canvas-handle-scale');
    };
  }, [flowStore]);

  // Files dragged in from the OS (Finder / Explorer) arrive as Tauri events.
  useEffect(() => {
    let unlisten: (() => void) | null = null;
    let cancelled = false;

    getCurrentWebview()
      .onDragDropEvent(async (event) => {
        if (event.payload.type !== 'drop') return;
        let pageTopInset = 0;
        if (/Mac/i.test(navigator.userAgent)) {
          try {
            const windowHandle = getCurrentWindow();
            const [nativeSize, scaleFactor] = await Promise.all([
              windowHandle.innerSize(),
              windowHandle.scaleFactor(),
            ]);
            pageTopInset = pageContentTopInset(
              window.innerHeight,
              nativeSize.height,
              scaleFactor,
            );
          } catch {
            // Browser-only previews do not expose native window metrics.
          }
        }
        if (cancelled) return;
        const clientPosition = normalizeDropPosition(
          event.payload.position,
          window.devicePixelRatio || 1,
          navigator.userAgent,
          pageTopInset,
        );
        const flowPosition = screenToFlowRef.current(clientPosition);
        addPathsRef.current(event.payload.paths, flowPosition);
      })
      .then((remove) => {
        if (cancelled) remove();
        else unlisten = remove;
      })
      .catch(() => {
        // Drag-and-drop is optional; the add-file dialog still works.
      });

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, []);

  return (
    <div className="canvas-board">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onConnectStart={onConnectStart}
        onConnectEnd={onConnectEnd}
        onNodeDragStop={onNodeDragStop}
        onSelectionDragStop={onSelectionDragStop}
        onBeforeDelete={onBeforeDelete}
        isValidConnection={isValidConnection}
        connectionMode={ConnectionMode.Loose}
        selectionMode={SelectionMode.Partial}
        selectionKeyCode="Shift"
        deleteKeyCode={['Backspace', 'Delete']}
        zoomOnDoubleClick={false}
        fitView
        fitViewOptions={fitViewOptions}
        minZoom={0.2}
        maxZoom={2}
        onNodeContextMenu={(event, node) => {
          event.preventDefault();
          const noteId = parseNoteNodeId(node.id);
          if (noteId === null) {
            board.openNodeMenu(node.id, event.clientX, event.clientY);
          } else {
            board.openNoteMenu(noteId, event.clientX, event.clientY);
          }
        }}
        onEdgeContextMenu={(event, edge) => {
          event.preventDefault();
          board.openEdgeMenu(edge.id, event.clientX, event.clientY);
        }}
        onPaneContextMenu={(event) => {
          event.preventDefault();
          board.openPaneMenu(event.clientX, event.clientY);
        }}
        onEdgeDoubleClick={(_event, edge) => {
          board.startEditingEdgeLabel(edge.id);
        }}
      >
        <Background
          variant={BackgroundVariant.Lines}
          gap={24}
          size={1}
          color="#16223a"
          className="canvas-grid"
        />
        <ViewportPortal>
          {snapGuides?.vertical !== undefined && (
            <div
              className="snap-guide snap-guide-vertical"
              style={{ left: snapGuides.vertical }}
            />
          )}
          {snapGuides?.horizontal !== undefined && (
            <div
              className="snap-guide snap-guide-horizontal"
              style={{ top: snapGuides.horizontal }}
            />
          )}
        </ViewportPortal>
        <Controls
          showInteractive={false}
          position="bottom-right"
          fitViewOptions={fitViewOptions}
        />
      </ReactFlow>
    </div>
  );
}
