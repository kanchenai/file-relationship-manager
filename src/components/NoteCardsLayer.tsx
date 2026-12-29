import { useInternalNode } from '@xyflow/react';
import { Pencil, Trash2 } from 'lucide-react';
import type { FileFlowNode } from '../lib/flow';
import type { NoteRecord } from '../lib/types';
import { useBoard } from './BoardContext';

export interface NoteGroup {
  nodeId: string;
  notes: NoteRecord[];
}

interface NoteCardsLayerProps {
  groups: NoteGroup[];
  raisedNodeId: string | null;
  onRaise(nodeId: string): void;
  onScheduleLower(): void;
}

const NOTE_GAP = 10;

export function NoteCardsLayer({
  groups,
  raisedNodeId,
  onRaise,
  onScheduleLower,
}: NoteCardsLayerProps) {
  return (
    <>
      {groups.map((group) => (
        <NoteStack
          key={group.nodeId}
          group={group}
          raised={raisedNodeId === group.nodeId}
          onRaise={onRaise}
          onScheduleLower={onScheduleLower}
        />
      ))}
    </>
  );
}

function NoteStack({
  group,
  raised,
  onRaise,
  onScheduleLower,
}: {
  group: NoteGroup;
  raised: boolean;
  onRaise(nodeId: string): void;
  onScheduleLower(): void;
}) {
  const board = useBoard();
  const internal = useInternalNode<FileFlowNode>(group.nodeId);
  if (!internal || internal.hidden) return null;

  const left = internal.internals.positionAbsolute.x;
  const top =
    internal.internals.positionAbsolute.y + (internal.measured.height ?? 0) + NOTE_GAP;

  return (
    <div className="note-stack" style={{ left, top }} data-node-id={group.nodeId}>
      {group.notes.map((note) => (
        <div
          key={note.id}
          data-note-id={note.id}
          data-node-id={group.nodeId}
          className={`note-card ${raised ? 'is-raised' : ''}`}
          onMouseEnter={() => onRaise(group.nodeId)}
          onMouseLeave={onScheduleLower}
          onMouseDown={(event) => event.stopPropagation()}
          onDoubleClick={(event) => {
            event.stopPropagation();
            board.openNoteEditor(group.nodeId, note.id);
          }}
        >
          <div className="note-card-head">
            <span className="note-card-label">说明</span>
            {note.title && <span className="note-card-title">{note.title}</span>}
            <span className="note-card-actions">
              <button
                type="button"
                className="icon-btn tiny"
                title="编辑说明卡片"
                onClick={(event) => {
                  event.stopPropagation();
                  board.openNoteEditor(group.nodeId, note.id);
                }}
                onDoubleClick={(event) => event.stopPropagation()}
              >
                <Pencil size={12} />
              </button>
              <button
                type="button"
                className="icon-btn tiny danger"
                title="删除说明卡片"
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
      ))}
    </div>
  );
}
