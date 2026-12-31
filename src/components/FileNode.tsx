import { Handle, Position, useReactFlow, type NodeProps } from '@xyflow/react';
import { Image as ImageIcon, Maximize2 } from 'lucide-react';
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useAutoFocusInput } from '../hooks/useAutoFocusInput';
import { useImageDataUrl } from '../hooks/useImageDataUrl';
import type { FileFlowNode } from '../lib/flow';
import { isImageExtension } from '../lib/fileKind';
import { gitStatusBadge, gitStatusLabel } from '../lib/git';
import { FILE_NODE_WIDTH } from '../lib/layout';
import { nodeMatchesQuery } from '../lib/search';
import { useBoard } from './BoardContext';
import { FileKindIcon } from './FileKindIcon';

export function FileNode({ id, data, selected }: NodeProps<FileFlowNode>) {
  const board = useBoard();
  const { getZoom } = useReactFlow();
  const record = data.record;
  const gitCode = board.gitChanges[record.path];
  const isImage = isImageExtension(record.extension);
  const containerRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const { src, error } = useImageDataUrl(
    record.path,
    1024,
    isImage && !record.missing && visible,
  );
  const editing = board.editingNodeId === id;
  const editingName = board.renamingNodeId === id;
  const [draft, setDraft] = useState(record.description);
  const [nameDraft, setNameDraft] = useState(record.name);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const [width, setWidth] = useState(record.width ?? FILE_NODE_WIDTH);
  const matched = nodeMatchesQuery(record, board.query);

  useEffect(() => {
    if (editing) setDraft(record.description);
  }, [editing, record.description]);

  useEffect(() => {
    setWidth(record.width ?? FILE_NODE_WIDTH);
  }, [record.width]);

  useEffect(() => {
    if (editingName) setNameDraft(record.name);
  }, [editingName, record.name]);

  useAutoFocusInput(nameInputRef, editingName);

  // Thumbnails are only decoded once the node nears the viewport.
  useEffect(() => {
    if (!isImage || record.missing) return;
    const element = containerRef.current;
    if (!element) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '200px' },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [isImage, record.missing, record.path]);

  const commit = () => {
    board.updateDescription(id, draft);
    board.stopEditingDescription();
  };
  const cancel = () => {
    setDraft(record.description);
    board.stopEditingDescription();
  };

  const commitName = () => {
    const name = nameDraft.trim() || record.name;
    board.updateNodeName(id, name);
    board.stopRenamingNode();
  };
  const cancelName = () => {
    setNameDraft(record.name);
    board.stopRenamingNode();
  };

  const onResizePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const startX = event.clientX;
    const startWidth = width;
    const widthAt = (clientX: number) => {
      const zoom = getZoom() || 1;
      return Math.round(Math.max(80, Math.min(1200, startWidth + (clientX - startX) / zoom)));
    };

    const onMove = (moveEvent: PointerEvent) => {
      setWidth(widthAt(moveEvent.clientX));
    };
    const onUp = (upEvent: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      const finalWidth = widthAt(upEvent.clientX);
      setWidth(finalWidth);
      if (finalWidth !== (record.width ?? FILE_NODE_WIDTH)) {
        board.resizeImageNode(id, finalWidth);
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  return (
    <div
      ref={containerRef}
      style={isImage && !record.missing ? { width } : undefined}
      className="node-shell"
    >
      <div
        className={`file-node ${selected ? 'is-selected' : ''} ${matched ? 'is-match' : ''}`}
        title={record.path}
        onDoubleClick={(event) => {
          if (editing) return;
          event.stopPropagation();
          board.previewNode(id);
        }}
      >
        <Handle id="left" type="source" position={Position.Left} className="node-handle" />
        <Handle id="right" type="source" position={Position.Right} className="node-handle" />

        {isImage && !record.missing && (
          <div className="file-node-image">
            {src ? (
              <img src={src} alt={record.name} draggable={false} />
            ) : (
              <div className="image-placeholder">
                <ImageIcon size={26} />
                {error && <span className="thumb-error">预览失败</span>}
              </div>
            )}
            {!record.missing && (
              <div
                className="image-resize-handle nodrag nopan"
                title="拖动调整图片大小（保持比例）"
                onPointerDown={onResizePointerDown}
              >
                <Maximize2 size={11} />
              </div>
            )}
          </div>
        )}

        <div className="file-node-body">
          <div className="file-node-name-row">
            <span className="file-node-kind">
              <FileKindIcon extension={record.extension} size={14} />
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
            {record.origin === 'external' && (
              <span className="file-node-badge external">外部</span>
            )}
            {gitCode && (
              <span
                className="file-node-git"
                title={`Git：${gitStatusLabel(gitCode)}`}
                aria-label={`Git：${gitStatusLabel(gitCode)}`}
              >
                {gitStatusBadge(gitCode)}
              </span>
            )}
          </div>
        </div>
      </div>

      <div
        className={`file-node-description nodrag nowheel nokey ${
          editing ? 'is-editing' : ''
        }`}
        onDoubleClick={(event) => {
          event.stopPropagation();
          board.startEditingDescription(id);
        }}
      >
        {editing ? (
          <textarea
            autoFocus
            className="nodrag nowheel nokey"
            rows={3}
            value={draft}
            placeholder="写点说明……"
            onChange={(event) => setDraft(event.target.value)}
            onBlur={commit}
            onClick={(event) => event.stopPropagation()}
            onDoubleClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                commit();
              } else if (event.key === 'Escape') {
                event.preventDefault();
                cancel();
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
