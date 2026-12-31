import { Handle, Position, type NodeProps } from '@xyflow/react';
import { FileText, Link2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useAutoFocusInput } from '../hooks/useAutoFocusInput';
import type { FileFlowNode } from '../lib/flow';
import { nodeMatchesQuery } from '../lib/search';
import { useBoard } from './BoardContext';

/**
 * A content-bearing text node. It is file-like: it can be a child of an
 * ordinary node, but cannot own children. Its name is the title, `content` is
 * displayed inside the card, and `description` stays below the card like the
 * short description of every other node.
 */
export function TextContentNode({ id, data, selected }: NodeProps<FileFlowNode>) {
  const board = useBoard();
  const record = data.record;
  const isLink = record.isLink;
  const editingName = board.renamingNodeId === id;
  const editingDescription = board.editingNodeId === id;
  const editingContent = board.editingContentNodeId === id;
  const [nameDraft, setNameDraft] = useState(record.name);
  const [contentDraft, setContentDraft] = useState(record.content);
  const [descriptionDraft, setDescriptionDraft] = useState(record.description);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const matched = nodeMatchesQuery(record, board.query);

  useEffect(() => {
    if (editingName) setNameDraft(record.name);
  }, [editingName, record.name]);

  useEffect(() => {
    if (editingContent) setContentDraft(record.content);
  }, [editingContent, record.content]);

  useEffect(() => {
    if (editingDescription) setDescriptionDraft(record.description);
  }, [editingDescription, record.description]);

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
    board.updateContent(id, contentDraft);
    board.stopEditingContent();
  };
  const cancelContent = () => {
    setContentDraft(record.content);
    board.stopEditingContent();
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
        className={`file-node text-content-node ${isLink ? 'link-content-node' : ''} ${
          selected ? 'is-selected' : ''
        } ${
          matched ? 'is-match' : ''
        }`}
      >
        <Handle id="left" type="source" position={Position.Left} className="node-handle" />
        <Handle id="right" type="source" position={Position.Right} className="node-handle" />

        <div className="file-node-body">
          <div className="file-node-name-row">
            <span className="file-node-kind">
              {isLink ? <Link2 size={14} /> : <FileText size={14} />}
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
            title={editingContent ? undefined : isLink ? '双击编辑链接地址' : '双击编辑内容'}
            onDoubleClick={(event) => {
              event.stopPropagation();
              if (!editingContent) board.startEditingContent(id);
            }}
          >
            {editingContent ? (
              <textarea
                autoFocus
                className="nodrag nowheel nokey"
                rows={6}
                value={contentDraft}
                placeholder={isLink ? '输入链接地址……' : '输入内容……'}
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
            ) : record.content ? (
              record.content
            ) : (
              <span className="description-placeholder">
                {isLink ? '双击编辑链接地址……' : '双击编辑内容……'}
              </span>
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
          <span className="description-placeholder">双击添加说明……</span>
        )}
      </div>
    </div>
  );
}
