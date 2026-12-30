import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Pencil, Trash2 } from 'lucide-react';
import type { NoteFlowNode } from '../lib/flow';
import { useBoard } from './BoardContext';

/**
 * A detailed note rendered as its own draggable canvas card. It is not a real
 * graph node, but it uses handles so notes can be linked to nodes and to each
 * other. Ownership is shown by a generated solid edge to the owner node.
 */
export function NoteNode({ data }: NodeProps<NoteFlowNode>) {
  const board = useBoard();
  const note = data.note;
  const ownerNodeId = note.nodeId === null ? null : String(note.nodeId);

  return (
    <div
      className="note-card node-note-card"
      data-note-id={note.id}
      onDoubleClick={(event) => {
        event.stopPropagation();
        board.openNoteEditor(ownerNodeId, note.id);
      }}
    >
      <Handle id="left" type="source" position={Position.Left} className="node-handle" />
      <Handle id="right" type="source" position={Position.Right} className="node-handle" />
      <div className="note-card-head">
        <span className="note-card-label">说明</span>
        {note.title && <span className="note-card-title">{note.title}</span>}
        <span className="note-card-actions">
          <button
            type="button"
            className="icon-btn tiny nodrag"
            title="编辑说明卡片"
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
            title="删除说明卡片"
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
