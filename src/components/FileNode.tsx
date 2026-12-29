import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Image as ImageIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useImageDataUrl } from '../hooks/useImageDataUrl';
import type { FileFlowNode } from '../lib/flow';
import { isImageExtension } from '../lib/fileKind';
import { nodeMatchesQuery } from '../lib/search';
import { useBoard } from './BoardContext';
import { FileKindIcon } from './FileKindIcon';

export function FileNode({ id, data, selected }: NodeProps<FileFlowNode>) {
  const board = useBoard();
  const record = data.record;
  const isImage = isImageExtension(record.extension);
  const containerRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const { src, error } = useImageDataUrl(
    record.path,
    320,
    isImage && !record.missing && visible,
  );
  const editing = board.editingNodeId === id;
  const [draft, setDraft] = useState(record.description);
  const matched = nodeMatchesQuery(record, board.query);

  useEffect(() => {
    if (editing) setDraft(record.description);
  }, [editing, record.description]);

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

  return (
    <div
      ref={containerRef}
      className={`file-node ${selected ? 'is-selected' : ''} ${
        record.missing ? 'is-missing' : ''
      } ${matched ? 'is-match' : ''}`}
      title={record.path}
      onDoubleClick={(event) => {
        if (editing) return;
        event.stopPropagation();
        board.previewNode(id);
      }}
    >
      <Handle id="left" type="source" position={Position.Left} className="node-handle" />
      <Handle id="right" type="source" position={Position.Right} className="node-handle" />

      <div className="file-node-thumb">
        {isImage && !record.missing ? (
          src ? (
            <img src={src} alt={record.name} draggable={false} />
          ) : (
            <div className="thumb-placeholder">
              <ImageIcon size={26} />
              {error && <span className="thumb-error">预览失败</span>}
            </div>
          )
        ) : (
          <div className="thumb-placeholder">
            <FileKindIcon extension={record.extension} size={30} />
          </div>
        )}
        {record.missing && <span className="missing-badge">文件缺失</span>}
        {record.origin === 'external' && <span className="external-badge">外部</span>}
      </div>

      <div className="file-node-body">
        <div className="file-node-name">{record.name}</div>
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
    </div>
  );
}
