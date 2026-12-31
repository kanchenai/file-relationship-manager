import { Eye, GripVertical, Plus, Trash2, X } from 'lucide-react';
import { useEffect, useState, type DragEvent as ReactDragEvent } from 'react';
import { createPortal } from 'react-dom';
import type { NodeVersionRecord } from '../lib/types';
import { reorderVersionIdsForDrop } from '../lib/versions';

interface VersionManagerDialogProps {
  nodeName: string;
  versions: NodeVersionRecord[];
  onClose(): void;
  onAddVersion(): void;
  onPreviewVersion(versionId: number): void;
  onReorderVersions(orderedIds: number[]): void;
  onRemoveVersion(versionId: number): void;
  onUpdateVersionDate(versionId: number, date: string): void;
}

export function VersionManagerDialog({
  nodeName,
  versions,
  onClose,
  onAddVersion,
  onPreviewVersion,
  onReorderVersions,
  onRemoveVersion,
  onUpdateVersionDate,
}: VersionManagerDialogProps) {
  const [draggingId, setDraggingId] = useState<number | null>(null);
  const [dropTarget, setDropTarget] = useState<{ id: number; after: boolean } | null>(
    null,
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // A file picker or image lightbox opened from the version manager is a
      // nested overlay; Escape should close only that overlay first.
      if (
        document.querySelector('.lightbox') ||
        document.querySelectorAll('.modal-backdrop').length > 1
      ) {
        return;
      }
      onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const clearDrag = () => {
    setDraggingId(null);
    setDropTarget(null);
  };

  const handleDragStart = (
    event: ReactDragEvent<HTMLLIElement>,
    version: NodeVersionRecord,
  ) => {
    const target = event.target as HTMLElement;
    if (target.closest('input, button')) {
      event.preventDefault();
      return;
    }
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', String(version.id));
    setDraggingId(version.id);
    setDropTarget(null);
  };

  const handleDragOver = (
    event: ReactDragEvent<HTMLLIElement>,
    version: NodeVersionRecord,
  ) => {
    if (draggingId === null || draggingId === version.id) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    const from = versions.findIndex((item) => item.id === draggingId);
    const to = versions.findIndex((item) => item.id === version.id);
    if (from < 0 || to < 0) return;
    setDropTarget({ id: version.id, after: from < to });
  };

  const handleDrop = (
    event: ReactDragEvent<HTMLLIElement>,
    version: NodeVersionRecord,
  ) => {
    event.preventDefault();
    const draggedId =
      Number(event.dataTransfer.getData('text/plain')) || draggingId;
    if (draggedId === null) {
      clearDrag();
      return;
    }
    const orderedIds = reorderVersionIdsForDrop(versions, draggedId, version.id);
    const currentIds = versions.map((item) => item.id);
    if (orderedIds.join(',') !== currentIds.join(',')) {
      onReorderVersions(orderedIds);
    }
    clearDrag();
  };

  return createPortal(
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        className="modal version-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="version-manager-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <h2 id="version-manager-title">版本管理</h2>
            <div className="version-modal-subtitle">{nodeName}</div>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            title="关闭"
            aria-label="关闭版本管理"
          >
            <X size={18} />
          </button>
        </div>
        <div className="version-modal-body">
          <div className="version-modal-toolbar">
            <span className="version-modal-hint">
              拖动版本项调整顺序；最后一项为当前版本；日期不参与排序
            </span>
            <button type="button" className="primary-btn" onClick={onAddVersion}>
              <Plus size={13} />
              添加版本
            </button>
          </div>
          {versions.length === 0 ? (
            <div className="node-preview-version-empty">暂无可管理的版本。</div>
          ) : (
            <ol className="node-version-list">
              {versions.map((version, index) => {
                const isLatest = index === versions.length - 1;
                const dropClass =
                  dropTarget?.id === version.id
                    ? dropTarget.after
                      ? 'is-drop-after'
                      : 'is-drop-before'
                    : '';
                return (
                  <li
                    key={version.id}
                    className={`node-version-row version-manager-row ${
                      isLatest ? 'is-latest' : ''
                    } ${draggingId === version.id ? 'is-dragging' : ''} ${dropClass}`}
                    draggable
                    onDragStart={(event) => handleDragStart(event, version)}
                    onDragOver={(event) => handleDragOver(event, version)}
                    onDrop={(event) => handleDrop(event, version)}
                    onDragEnd={clearDrag}
                  >
                    <span
                      className="node-version-drag-handle"
                      title="拖动调整版本顺序"
                      aria-hidden="true"
                    >
                      <GripVertical size={14} />
                    </span>
                    <div className="version-manager-name">
                      <span className="node-version-name" title={version.path}>
                        {version.name}
                      </span>
                      {isLatest && <span className="node-version-latest">最新</span>}
                      {version.missing && (
                        <span className="node-version-missing">缺失</span>
                      )}
                    </div>
                    <input
                      type="date"
                      className="node-version-date"
                      value={version.versionDate ?? ''}
                      aria-label={`${version.name} 的版本日期`}
                      title="可选日期，不参与版本排序"
                      onChange={(event) =>
                        onUpdateVersionDate(version.id, event.target.value)
                      }
                    />
                    <div className="version-manager-actions">
                      <button
                        type="button"
                        className="node-version-view is-icon-only"
                        disabled={version.missing}
                        onClick={() => onPreviewVersion(version.id)}
                        title={version.missing ? '版本文件缺失' : '查看实际文件'}
                        aria-label={`查看版本 ${version.name}`}
                      >
                        <Eye size={14} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn tiny danger"
                        disabled={versions.length <= 1}
                        onClick={() => onRemoveVersion(version.id)}
                        title={
                          versions.length <= 1 ? '至少保留一个版本' : '移除版本'
                        }
                        aria-label={`移除版本 ${version.name}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
        <div className="modal-footer">
          <button type="button" className="ghost-btn" onClick={onClose}>
            关闭
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
