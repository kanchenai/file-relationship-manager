import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Box, Folder } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { FileFlowNode } from '../lib/flow';
import { isFolderNode } from '../lib/nodeKind';
import { nodeMatchesQuery } from '../lib/search';
import { useBoard } from './BoardContext';

/**
 * A free node is an ordinary canvas node (same compact card as a non-image
 * file) that does not need an associated file. It represents a folder (folder
 * icon) or an arbitrary manual node (generic icon). All relationships are
 * ordinary edges, and any node may connect to any number of other nodes. The
 * persisted node type remains the legacy value "parent".
 */
export function ParentNode({ id, data, selected }: NodeProps<FileFlowNode>) {
  const board = useBoard();
  const record = data.record;
  const editingName = board.renamingNodeId === id;
  const editingDescription = board.editingNodeId === id;
  const [nameDraft, setNameDraft] = useState(record.name);
  const [descriptionDraft, setDescriptionDraft] = useState(record.description);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const matched = nodeMatchesQuery(record, board.query);

  useEffect(() => {
    if (editingName) setNameDraft(record.name);
  }, [editingName, record.name]);

  useEffect(() => {
    if (!editingName) return;
    const frame = window.requestAnimationFrame(() => {
      nameInputRef.current?.focus();
      nameInputRef.current?.select();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [editingName]);

  useEffect(() => {
    if (editingDescription) setDescriptionDraft(record.description);
  }, [editingDescription, record.description]);

  const commitName = () => {
    const name = nameDraft.trim() || record.name;
    board.updateNodeName(id, name);
    board.stopRenamingNode();
  };
  const cancelName = () => {
    setNameDraft(record.name);
    board.stopRenamingNode();
  };
  const commitDescription = () => {
    board.updateDescription(id, descriptionDraft);
    board.stopEditingDescription();
  };
  const cancelDescription = () => {
    setDescriptionDraft(record.description);
    board.stopEditingDescription();
  };

  return (
    <div className="node-shell">
      <div
        className={`file-node parent-node ${selected ? 'is-selected' : ''} ${
          matched ? 'is-match' : ''
        }`}
        title={record.name}
      >
        <Handle id="left" type="source" position={Position.Left} className="node-handle" />
        <Handle id="right" type="source" position={Position.Right} className="node-handle" />

        <div className="file-node-body">
          <div className="file-node-name-row">
          <span className="file-node-kind">
            {isFolderNode(record) ? <Folder size={14} /> : <Box size={14} />}
          </span>
            {editingName ? (
              <input
                ref={nameInputRef}
                className="parent-name-input nodrag nokey"
                value={nameDraft}
                onChange={(event) => setNameDraft(event.target.value)}
                onBlur={commitName}
                onClick={(event) => event.stopPropagation()}
                onDoubleClick={(event) => event.stopPropagation()}
                onKeyDown={(event) => {
                  event.stopPropagation();
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    commitName();
                  } else if (event.key === 'Escape') {
                    event.preventDefault();
                    cancelName();
                  }
                }}
              />
            ) : (
              <span
                className="file-node-name"
                title="双击重命名"
                onDoubleClick={(event) => {
                  event.stopPropagation();
                  board.startRenamingNode(id);
                }}
              >
                {record.name}
              </span>
            )}
            {record.missing && <span className="file-node-badge missing">文件缺失</span>}
            {record.origin === 'external' && (
              <span className="file-node-badge external">外部</span>
            )}
          </div>
        </div>
      </div>

      <div
        className={`file-node-description nodrag nowheel nokey ${
          editingDescription ? 'is-editing' : ''
        }`}
        onDoubleClick={(event) => {
          event.stopPropagation();
          board.startEditingDescription(id);
        }}
      >
        {editingDescription ? (
          <textarea
            autoFocus
            className="nodrag nowheel nokey"
            rows={3}
            value={descriptionDraft}
            placeholder="写点说明……"
            onChange={(event) => setDescriptionDraft(event.target.value)}
            onBlur={commitDescription}
            onClick={(event) => event.stopPropagation()}
            onDoubleClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                commitDescription();
              } else if (event.key === 'Escape') {
                event.preventDefault();
                cancelDescription();
              }
            }}
          />
        ) : record.description ? (
          record.description
        ) : (
          <span className="description-placeholder">双击添加说明…</span>
        )}
      </div>
    </div>
  );
}
