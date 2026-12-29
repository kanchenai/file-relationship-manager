import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  Controls,
  ReactFlow,
  SelectionMode,
  useReactFlow,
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
import { useEffect, useMemo, useRef, useState } from 'react';
import type { FileFlowNode, LinkFlowEdge } from '../lib/flow';
import type { SnapGuides } from '../lib/snapping';
import type { NoteRecord } from '../lib/types';
import { useBoard } from './BoardContext';
import { FileNode } from './FileNode';
import { LinkEdge } from './LinkEdge';
import { NoteCardsLayer, type NoteGroup } from './NoteCardsLayer';
import { TextNode } from './TextNode';

// "parent" is the persisted legacy type name for text nodes.
const nodeTypes = { file: FileNode, parent: TextNode } satisfies NodeTypes;
const edgeTypes = { link: LinkEdge } satisfies EdgeTypes;

/** Roughly half a node card, so a file dropped at the cursor lands centered. */
const DROP_OFFSET = { x: 110, y: 80 };

export interface CanvasBoardProps {
  nodes: FileFlowNode[];
  edges: LinkFlowEdge[];
  onNodesChange: OnNodesChange<FileFlowNode>;
  onEdgesChange: OnEdgesChange<LinkFlowEdge>;
  onConnect: (connection: Connection) => void;
  onNodeDragStop: OnNodeDrag<FileFlowNode>;
  onSelectionDragStop: SelectionDragHandler<FileFlowNode>;
  onBeforeDelete: OnBeforeDelete<FileFlowNode, LinkFlowEdge>;
  isValidConnection: (connection: Edge | Connection) => boolean;
  onAddPaths: (paths: string[], position: XYPosition) => void;
  onConnectStart: OnConnectStart;
  onConnectEnd: OnConnectEnd;
  snapGuides: SnapGuides | null;
  notes: NoteRecord[];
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
  notes,
}: CanvasBoardProps) {
  const board = useBoard();
  const { screenToFlowPosition } = useReactFlow();
  const addPathsRef = useRef(onAddPaths);
  const [raisedNoteNodeId, setRaisedNoteNodeId] = useState<string | null>(null);
  const lowerNoteTimerRef = useRef<number | null>(null);
  const noteGroups = useMemo<NoteGroup[]>(() => {
    const groups = new Map<string, NoteRecord[]>();
    for (const note of notes) {
      const list = groups.get(String(note.nodeId));
      if (list) list.push(note);
      else groups.set(String(note.nodeId), [note]);
    }
    return Array.from(groups, ([nodeId, nodeNotes]) => ({ nodeId, notes: nodeNotes }));
  }, [notes]);

  const cancelLowerNotes = () => {
    if (lowerNoteTimerRef.current !== null) {
      window.clearTimeout(lowerNoteTimerRef.current);
      lowerNoteTimerRef.current = null;
    }
  };
  const raiseNoteNode = (nodeId: string) => {
    cancelLowerNotes();
    setRaisedNoteNodeId(nodeId);
  };
  const scheduleLowerNotes = () => {
    cancelLowerNotes();
    lowerNoteTimerRef.current = window.setTimeout(() => {
      setRaisedNoteNodeId(null);
      lowerNoteTimerRef.current = null;
    }, 180);
  };

  useEffect(() => () => cancelLowerNotes(), []);
  addPathsRef.current = onAddPaths;
  const screenToFlowRef = useRef(screenToFlowPosition);
  screenToFlowRef.current = screenToFlowPosition;

  // Files dragged in from the OS (Finder / Explorer) arrive as Tauri events.
  useEffect(() => {
    let unlisten: (() => void) | null = null;
    let cancelled = false;

    getCurrentWebview()
      .onDragDropEvent((event) => {
        if (event.payload.type !== 'drop') return;
        const dpr = window.devicePixelRatio || 1;
        const flowPosition = screenToFlowRef.current({
          x: event.payload.position.x / dpr,
          y: event.payload.position.y / dpr,
        });
        addPathsRef.current(event.payload.paths, {
          x: flowPosition.x - DROP_OFFSET.x,
          y: flowPosition.y - DROP_OFFSET.y,
        });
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
        onNodeMouseEnter={(_event, node) => raiseNoteNode(node.id)}
        onNodeMouseLeave={() => scheduleLowerNotes()}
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
        fitViewOptions={{ padding: 0.25, maxZoom: 1 }}
        minZoom={0.2}
        maxZoom={2}
        onNodeContextMenu={(event, node) => {
          event.preventDefault();
          board.openNodeMenu(node.id, event.clientX, event.clientY);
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
          <NoteCardsLayer
            groups={noteGroups}
            raisedNodeId={raisedNoteNodeId}
            onRaise={raiseNoteNode}
            onScheduleLower={scheduleLowerNotes}
          />
        </ViewportPortal>
        <Controls showInteractive={false} position="bottom-right" />
      </ReactFlow>
    </div>
  );
}
