import {
  ChevronDown,
  ChevronUp,
  Eye,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { NodeVersionRecord } from '../lib/types';
import { isValidVersionDate } from '../lib/versions';

interface VersionManagerDialogProps {
  nodeName: string;
  versions: NodeVersionRecord[];
  onClose(): void;
  onAddVersion(): void;
  onPreviewVersion(versionId: number): void;
  onMoveVersion(versionId: number, direction: -1 | 1): void;
  onRemoveVersion(versionId: number): void;
  onUpdateVersionDate(versionId: number, date: string): void;
}

function VersionDateInput({
  value,
  name,
  onCommit,
}: {
  value: string | null;
  name: string;
  onCommit(date: string): void;
}) {
  const [draft, setDraft] = useState(value ?? '');

  useEffect(() => {
    setDraft(value ?? '');
  }, [value]);

  return (
    <input
      type="text"
      className="node-version-date"
      value={draft}
      maxLength={10}
      inputMode="numeric"
      placeholder="YYYY-MM-DD"
      aria-label={`${name} 的版本日期`}
      title="可选日期，格式 YYYY-MM-DD，不参与版本排序"
      onChange={(event) => {
        const next = event.target.value;
        setDraft(next);
        if (next.trim() === '' || isValidVersionDate(next.trim())) onCommit(next.trim());
      }}
      onBlur={() => {
        if (draft.trim() !== '' && !isValidVersionDate(draft.trim())) {
          setDraft(value ?? '');
        }
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur();
      }}
    />
  );
}

export function VersionManagerDialog({
  nodeName,
  versions,
  onClose,
  onAddVersion,
  onPreviewVersion,
  onMoveVersion,
  onRemoveVersion,
  onUpdateVersionDate,
}: VersionManagerDialogProps) {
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
              最后一项为当前版本；日期不参与排序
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
                return (
                  <li
                    key={version.id}
                    className={`node-version-row ${isLatest ? 'is-latest' : ''}`}
                  >
                    <div className="node-version-main">
                      <span className="node-version-name" title={version.path}>
                        {version.name}
                      </span>
                      <VersionDateInput
                        value={version.versionDate}
                        name={version.name}
                        onCommit={(date) => onUpdateVersionDate(version.id, date)}
                      />
                      {isLatest && <span className="node-version-latest">最新</span>}
                      {version.missing && (
                        <span className="node-version-missing">缺失</span>
                      )}
                    </div>
                    <div className="node-version-actions">
                      <button
                        type="button"
                        className="icon-btn tiny"
                        disabled={index === 0}
                        onClick={() => onMoveVersion(version.id, -1)}
                        title="上移版本"
                        aria-label={`上移版本 ${version.name}`}
                      >
                        <ChevronUp size={13} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn tiny"
                        disabled={index === versions.length - 1}
                        onClick={() => onMoveVersion(version.id, 1)}
                        title="下移版本"
                        aria-label={`下移版本 ${version.name}`}
                      >
                        <ChevronDown size={13} />
                      </button>
                      <button
                        type="button"
                        className="node-version-view"
                        disabled={version.missing}
                        onClick={() => onPreviewVersion(version.id)}
                        title={version.missing ? '版本文件缺失' : '查看实际文件'}
                        aria-label={`查看版本 ${version.name}`}
                      >
                        <Eye size={13} />
                        查看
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
                        <Trash2 size={13} />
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
