import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Pencil, Trash2 } from 'lucide-react';
import type { NoteFlowNode } from '../lib/flow';
import { useBoard } from './BoardContext';

/**
 * A note node rendered as its own draggable canvas object. It is a
 * special node rather than a file or ordinary node, and uses handles so it can
 * be linked to ordinary nodes and other note nodes. Ownership is
 * shown by a generated solid edge to the owner node.
 */
export function NoteNode({ data }: NodeProps<NoteFlowNode>) {
  const board = useBoard();
  const note = data.note;
  const ownerNodeId = note.nodeId === null ? null : String(note.nodeId);
  const selected = board.selectedNoteId === note.id;

  return (
    <div
      className={`note-card node-note-card ${selected ? 'is-selected' : ''}`}
      data-note-id={note.id}
      onDoubleClick={(event) => {
        event.stopPropagation();
        board.openNoteEditor(ownerNodeId, note.id);
      }}
    >
      <Handle id="left" type="source" position={Position.Left} className="node-handle" />
      <Handle id="right" type="source" position={Position.Right} className="node-handle" />
      <div className="note-card-head">
        <span className="note-card-label">说明节点</span>
        {note.title && <span className="note-card-title">{note.title}</span>}
        <span className="note-card-actions">
          <button
            type="button"
            className="icon-btn tiny nodrag"
            title="编辑说明节点"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              board.openNoteEditor(ownerNodeId, note.id);
            }}
            onDoubleClick={(event) => event.stopPropagation()}
          >
            <Pencil size={12} />
          </button>
          <button
            type="button"
            className="icon-btn tiny danger nodrag"
            title="删除说明节点"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              board.removeNote(note.id);
            }}
            onDoubleClick={(event) => event.stopPropagation()}
          >
            <Trash2 size={12} />
          </button>
        </span>
      </div>
      {note.content.kind === 'text' ? (
        <div className="note-card-text">{note.content.text}</div>
      ) : (
        <ol className="note-card-steps">
          {note.content.steps.map((step) => (
            <li key={step.id}>{step.text}</li>
          ))}
        </ol>
      )}
    </div>
  );
}
