import { Button, Dialog, Icon, Tag } from '@blueprintjs/core';
import { DateInput } from '@blueprintjs/datetime';
import { zhCN } from 'date-fns/locale';
import { Eye, FileDiff, GripVertical, Plus, Trash2 } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { NodeVersionRecord } from '../lib/types';
import { reorderVersionIdsForDrop } from '../lib/versions';

interface VersionManagerDialogProps {
  nodeName: string;
  versions: NodeVersionRecord[];
  onClose(): void;
  onAddVersion(): void;
  onPreviewVersion(versionId: number): void;
  onDiffVersion(versionId: number): void;
  onReorderVersions(orderedIds: number[]): void;
  onRemoveVersion(versionId: number): void;
  onUpdateVersionDate(versionId: number, date: string): void;
}

function VersionDateField({
  version,
  onCommit,
}: {
  version: NodeVersionRecord;
  onCommit(date: string): void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <DateInput
      className="version-date-field"
      value={version.versionDate}
      locale={zhCN}
      dateFnsFormat="yyyy-MM-dd"
      placeholder="YYYY-MM-DD"
      closeOnSelection
      rightElement={
        <Button
          variant="minimal"
          size="small"
          icon={<Icon icon="calendar" size={12} />}
          onClick={() => inputRef.current?.focus()}
          aria-label={`选择 ${version.name} 的版本日期`}
          title="选择日期"
        />
      }
      popoverProps={{
        placement: 'bottom',
        portalClassName: 'version-date-popover',
      }}
      inputProps={{
        inputRef,
        'aria-label': `${version.name} 的版本日期`,
        title: '可选日期，不参与版本排序',
      }}
      onChange={(newDate) => onCommit(newDate ?? '')}
    />
  );
}

export function VersionManagerDialog({
  nodeName,
  versions,
  onClose,
  onAddVersion,
  onPreviewVersion,
  onDiffVersion,
  onReorderVersions,
  onRemoveVersion,
  onUpdateVersionDate,
}: VersionManagerDialogProps) {
  const draggingIdRef = useRef<number | null>(null);
  const [draggingId, setDraggingId] = useState<number | null>(null);
  const [dropTarget, setDropTarget] = useState<{ id: number; after: boolean } | null>(
    null,
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // A file picker, calendar popover, or image lightbox opened from the
      // version dialog is a nested overlay; Escape should close only that
      // overlay first.
      if (
        document.querySelector('.lightbox') ||
        document.querySelector('.modal-backdrop') ||
        document.querySelector('.bp6-popover')
      ) {
        return;
      }
      onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const clearDrag = () => {
    draggingIdRef.current = null;
    setDraggingId(null);
    setDropTarget(null);
  };

  const getDropPosition = (
    clientY: number,
    list: HTMLOListElement,
  ): { id: number; after: boolean } | null => {
    const rows = Array.from(
      list.querySelectorAll<HTMLElement>('[data-version-id]'),
    );
    const sourceId = draggingIdRef.current;
    const sourceIndex =
      sourceId === null
        ? -1
        : versions.findIndex((version) => version.id === sourceId);
    for (const row of rows) {
      const id = Number(row.dataset.versionId);
      if (!Number.isFinite(id)) continue;
      const rect = row.getBoundingClientRect();
      if (clientY >= rect.top && clientY <= rect.bottom) {
        const targetIndex = versions.findIndex((version) => version.id === id);
        return {
          id,
          after:
            sourceIndex >= 0 && targetIndex >= 0
              ? sourceIndex < targetIndex
              : clientY > rect.top + rect.height / 2,
        };
      }
    }
    for (const row of rows) {
      const rect = row.getBoundingClientRect();
      if (clientY < rect.top) {
        const id = Number(row.dataset.versionId);
        if (Number.isFinite(id)) return { id, after: false };
      }
    }
    const last = rows[rows.length - 1];
    if (!last) return null;
    return { id: Number(last.dataset.versionId), after: true };
  };

  const handleListPointerDown = (
    event: ReactPointerEvent<HTMLOListElement>,
  ) => {
    if (event.button !== 0) return;
    const target = event.target instanceof Element ? event.target : null;
    if (!target || target.closest('input, button, .version-date-field')) return;
    const row = target.closest<HTMLElement>('[data-version-id]');
    if (!row || !event.currentTarget.contains(row)) return;
    const id = Number(row.dataset.versionId);
    if (!Number.isFinite(id)) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    draggingIdRef.current = id;
    setDraggingId(id);
    setDropTarget(null);
  };

  const handleListPointerMove = (
    event: ReactPointerEvent<HTMLOListElement>,
  ) => {
    if (draggingIdRef.current === null) return;
    event.preventDefault();
    const target = getDropPosition(event.clientY, event.currentTarget);
    if (!target) return;
    setDropTarget((previous) =>
      previous?.id === target.id && previous.after === target.after
        ? previous
        : target,
    );
  };

  const finishPointerDrag = (
    event: ReactPointerEvent<HTMLOListElement>,
    commit: boolean,
  ) => {
    const draggedId = draggingIdRef.current;
    if (draggedId === null) return;
    event.preventDefault();
    if (commit) {
      const target = getDropPosition(event.clientY, event.currentTarget);
      if (target) {
        const orderedIds = reorderVersionIdsForDrop(
          versions,
          draggedId,
          target.id,
          target.after,
        );
        const currentIds = versions.map((item) => item.id);
        if (orderedIds.join(',') !== currentIds.join(',')) {
          onReorderVersions(orderedIds);
        }
      }
    }
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    clearDrag();
  };

  return (
    <Dialog
      isOpen
      onClose={onClose}
      className="version-dialog"
      portalClassName="version-dialog-portal"
      canEscapeKeyClose={false}
      enforceFocus={false}
      title={
        <div className="version-dialog-heading">
          <div>版本管理</div>
          <div className="version-dialog-subtitle">{nodeName}</div>
        </div>
      }
    >
      <div className="version-dialog-body">
        <div className="version-dialog-toolbar">
          <span className="version-dialog-hint">
            拖动版本项调整顺序；最后一项为当前版本；日期不参与排序
          </span>
          <Button
            intent="primary"
            icon={<Plus size={14} />}
            onClick={onAddVersion}
          >
            添加版本
          </Button>
        </div>
        {versions.length === 0 ? (
          <div className="node-preview-version-empty">暂无可管理的版本。</div>
        ) : (
          <ol
            className="node-version-list"
            onPointerDown={handleListPointerDown}
            onPointerMove={handleListPointerMove}
            onPointerUp={(event) => finishPointerDrag(event, true)}
            onPointerCancel={(event) => finishPointerDrag(event, false)}
            onLostPointerCapture={clearDrag}
          >
            {versions.map((version, index) => {
              const isLatest = index === versions.length - 1;
              const latestMissing = versions[versions.length - 1]?.missing ?? false;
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
                  data-version-id={version.id}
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
                    {isLatest && (
                      <Tag minimal intent="primary" className="version-latest-tag">
                        最新
                      </Tag>
                    )}
                    {version.missing && (
                      <Tag minimal intent="danger" className="version-missing-tag">
                        缺失
                      </Tag>
                    )}
                  </div>
                  <VersionDateField
                    version={version}
                    onCommit={(date) => onUpdateVersionDate(version.id, date)}
                  />
                  <div className="version-manager-actions">
                    <Button
                      variant="minimal"
                      size="small"
                      icon={<FileDiff size={14} />}
                      disabled={isLatest || version.missing || latestMissing}
                      onClick={() => onDiffVersion(version.id)}
                      title={
                        isLatest
                          ? '当前版本无需对比'
                          : version.missing || latestMissing
                            ? '版本文件缺失'
                            : '与当前版本对比'
                      }
                      aria-label={`对比版本 ${version.name} 与当前版本`}
                    />
                    <Button
                      variant="minimal"
                      size="small"
                      icon={<Eye size={14} />}
                      disabled={version.missing}
                      onClick={() => onPreviewVersion(version.id)}
                      title={version.missing ? '版本文件缺失' : '查看实际文件'}
                      aria-label={`查看版本 ${version.name}`}
                    />
                    <Button
                      variant="minimal"
                      size="small"
                      intent="danger"
                      icon={<Trash2 size={14} />}
                      disabled={versions.length <= 1}
                      onClick={() => onRemoveVersion(version.id)}
                      title={versions.length <= 1 ? '至少保留一个版本' : '移除版本'}
                      aria-label={`移除版本 ${version.name}`}
                    />
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </Dialog>
  );
}
