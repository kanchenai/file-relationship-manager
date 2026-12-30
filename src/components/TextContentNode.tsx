import { Handle, Position, type NodeProps } from '@xyflow/react';
import { FileText } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useAutoFocusInput } from '../hooks/useAutoFocusInput';
import type { FileFlowNode } from '../lib/flow';
import { nodeMatchesQuery } from '../lib/search';
import { useBoard } from './BoardContext';

/**
 * A content-bearing text node. It is file-like: it can be a child of an
 * ordinary node, but cannot own children. Its name is the title and its
 * description field is displayed as the content.
 */
export function TextContentNode({ id, data, selected }: NodeProps<FileFlowNode>) {
  const board = useBoard();
  const record = data.record;
  const editingName = board.renamingNodeId === id;
  const editingContent = board.editingNodeId === id;
  const [nameDraft, setNameDraft] = useState(record.name);
  const [contentDraft, setContentDraft] = useState(record.description);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const matched = nodeMatchesQuery(record, board.query);

  useEffect(() => {
    if (editingName) setNameDraft(record.name);
  }, [editingName, record.name]);

  useEffect(() => {
    if (editingContent) setContentDraft(record.description);
  }, [editingContent, record.description]);

  useAutoFocusInput(nameInputRef, editingName);

  const commitName = () => {
    const name = nameDraft.trim() || record.name;
    board.updateNodeName(id, name);
    board.stopRenamingNode();
  };
  const cancelName = () => {
    setNameDraft(record.name);
    board.stopRenamingNode();
  };
  const commitContent = () => {
    board.updateDescription(id, contentDraft);
    board.stopEditingDescription();
  };
  const cancelContent = () => {
    setContentDraft(record.description);
    board.stopEditingDescription();
  };

  return (
    <div className="node-shell">
      <div
        className={`file-node text-content-node ${selected ? 'is-selected' : ''} ${
          matched ? 'is-match' : ''
        }`}
      >
        <Handle id="left" type="source" position={Position.Left} className="node-handle" />
        <Handle id="right" type="source" position={Position.Right} className="node-handle" />

        <div className="file-node-body">
          <div className="file-node-name-row">
            <span className="file-node-kind">
              <FileText size={14} />
            </span>
            {editingName ? (
              <input
                ref={nameInputRef}
                className="node-name-input nodrag nokey"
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
          </div>

          <div
            className={`text-content-node-content nowheel nokey ${
              editingContent ? 'is-editing' : ''
            } ${editingContent ? 'nodrag' : ''}`}
            title={editingContent ? undefined : '双击编辑内容'}
            onDoubleClick={(event) => {
              event.stopPropagation();
              if (!editingContent) board.startEditingDescription(id);
            }}
          >
            {editingContent ? (
              <textarea
                autoFocus
                className="nodrag nowheel nokey"
                rows={6}
                value={contentDraft}
                placeholder="输入内容……"
                onChange={(event) => setContentDraft(event.target.value)}
                onBlur={commitContent}
                onClick={(event) => event.stopPropagation()}
                onDoubleClick={(event) => event.stopPropagation()}
                onKeyDown={(event) => {
                  event.stopPropagation();
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault();
                    commitContent();
                  } else if (event.key === 'Escape') {
                    event.preventDefault();
                    cancelContent();
                  }
                }}
              />
            ) : record.description ? (
              record.description
            ) : (
              <span className="description-placeholder">双击编辑内容……</span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
