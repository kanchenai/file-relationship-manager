import { Box, Folder, Search, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { FileFlowNode } from '../lib/flow';
import { isFolderNode } from '../lib/nodeKind';
import { FileKindIcon } from './FileKindIcon';

interface NodePickerDialogProps {
  nodes: FileFlowNode[];
  title?: string;
  emptyText?: string;
  onPick(nodeId: string): void;
  onClose(): void;
}

export function NodePickerDialog({
  nodes,
  title = '连接到已有节点',
  emptyText = '没有可连接的节点',
  onPick,
  onClose,
}: NodePickerDialogProps) {
  const [filter, setFilter] = useState('');

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const filtered = useMemo(() => {
    const query = filter.trim().toLowerCase();
    if (!query) return nodes;
    return nodes.filter((node) => node.data.record.name.toLowerCase().includes(query));
  }, [filter, nodes]);

  return createPortal(
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        className="modal node-picker-modal"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="modal-header">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} title="关闭" type="button">
            <X size={18} />
          </button>
        </div>
        <div className="modal-search">
          <Search size={15} />
          <input
            autoFocus
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            placeholder="按节点名称过滤…"
          />
        </div>
        <div className="node-pick-list">
          {filtered.length === 0 ? (
            <div className="file-pick-empty">{emptyText}</div>
          ) : (
            filtered.map((node) => (
              <button
                key={node.id}
                className="node-pick-row"
                type="button"
                onClick={() => onPick(node.id)}
              >
                <span className="node-pick-icon">
                  {node.data.record.nodeType === 'parent' ? (
                    isFolderNode(node.data.record) ? (
                      <Folder size={15} />
                    ) : (
                      <Box size={15} />
                    )
                  ) : (
                    <FileKindIcon extension={node.data.record.extension} size={15} />
                  )}
                </span>
                <span className="node-pick-name">{node.data.record.name}</span>
                <span className="node-pick-type">
                  {node.data.record.nodeType === 'parent'
                    ? isFolderNode(node.data.record)
                      ? '文件夹'
                      : '节点'
                    : node.data.record.origin === 'external'
                      ? '外部文件'
                      : '文件'}
                </span>
              </button>
            ))
          )}
        </div>
        <div className="modal-footer">
          <button className="ghost-btn" onClick={onClose} type="button">
            取消
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
