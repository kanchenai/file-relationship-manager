import { GripVertical, Plus, X } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { moveNoteStepBy, moveNoteStepForDrop } from '../lib/noteSteps';
import type { NoteContent, NoteRecord, NoteStep } from '../lib/types';

interface NoteEditorDialogProps {
  nodeName: string;
  note: NoteRecord | null;
  onSave(title: string, content: NoteContent): Promise<void>;
  onClose(): void;
}

function newStepId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `step-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function initialSteps(note: NoteRecord | null): NoteStep[] {
  if (note?.content.kind === 'steps' && note.content.steps.length > 0) {
    return note.content.steps;
  }
  return [{ id: newStepId(), text: '' }];
}

export function NoteEditorDialog({ nodeName, note, onSave, onClose }: NoteEditorDialogProps) {
  const [title, setTitle] = useState(note?.title ?? '');
  const [kind, setKind] = useState<'text' | 'steps'>(
    note?.content.kind === 'steps' ? 'steps' : 'text',
  );
  const [text, setText] = useState(note?.content.kind === 'text' ? note.content.text : '');
  const [steps, setSteps] = useState<NoteStep[]>(() => initialSteps(note));
  const [saving, setSaving] = useState(false);
  const dragStepIdRef = useRef<string | null>(null);
  const [dragStepId, setDragStepId] = useState<string | null>(null);
  const [dragOverStepId, setDragOverStepId] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, saving]);

  const filledSteps = steps.filter((step) => step.text.trim().length > 0);
  const canSave =
    title.trim().length > 0 ||
    (kind === 'text' ? text.trim().length > 0 : filledSteps.length > 0);

  const save = async () => {
    if (!canSave || saving) return;
    setSaving(true);
    try {
      const content: NoteContent =
        kind === 'text'
          ? { version: 1, kind: 'text', text }
          : {
              version: 1,
              kind: 'steps',
              steps: filledSteps.map((step) => ({ id: step.id, text: step.text.trim() })),
            };
      await onSave(title.trim(), content);
      onClose();
    } catch {
      // The caller already surfaced the error; keep the dialog open for retry.
    } finally {
      setSaving(false);
    }
  };

  const removeStep = (stepId: string) => {
    setSteps((current) => current.filter((step) => step.id !== stepId));
  };

  const reorderSteps = (sourceId: string, targetId: string, after: boolean) => {
    setSteps((current) => moveNoteStepForDrop(current, sourceId, targetId, after));
  };

  const moveStepBy = (stepId: string, offset: -1 | 1) => {
    setSteps((current) => moveNoteStepBy(current, stepId, offset));
  };

  const clearStepDrag = () => {
    dragStepIdRef.current = null;
    setDragStepId(null);
    setDragOverStepId(null);
  };

  const getDropPosition = (
    clientY: number,
    editor: HTMLElement,
  ): { id: string; after: boolean } | null => {
    const rows = Array.from(
      editor.querySelectorAll<HTMLElement>('[data-step-id]'),
    );
    const sourceId = dragStepIdRef.current;
    const sourceIndex =
      sourceId === null
        ? -1
        : steps.findIndex((step) => step.id === sourceId);
    for (const row of rows) {
      const id = row.dataset.stepId;
      if (!id) continue;
      const rect = row.getBoundingClientRect();
      if (clientY >= rect.top && clientY <= rect.bottom) {
        const targetIndex = steps.findIndex((step) => step.id === id);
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
        const id = row.dataset.stepId;
        if (id) return { id, after: false };
      }
    }
    const last = rows[rows.length - 1];
    if (!last?.dataset.stepId) return null;
    return { id: last.dataset.stepId, after: true };
  };

  const handleStepPointerDown = (
    event: ReactPointerEvent<HTMLDivElement>,
  ) => {
    if (saving || event.button !== 0) return;
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    if (
      !target.closest('.note-step-drag-handle') &&
      target.closest('input, button')
    ) {
      return;
    }
    const row = target.closest<HTMLElement>('[data-step-id]');
    if (!row || !event.currentTarget.contains(row)) return;
    const id = row.dataset.stepId;
    if (!id) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStepIdRef.current = id;
    setDragStepId(id);
    setDragOverStepId(null);
  };

  const handleStepPointerMove = (
    event: ReactPointerEvent<HTMLDivElement>,
  ) => {
    if (dragStepIdRef.current === null) return;
    event.preventDefault();
    const target = getDropPosition(event.clientY, event.currentTarget);
    setDragOverStepId(target?.id ?? null);
  };

  const finishStepPointerDrag = (
    event: ReactPointerEvent<HTMLDivElement>,
    commit: boolean,
  ) => {
    const sourceId = dragStepIdRef.current;
    if (sourceId === null) return;
    event.preventDefault();
    if (commit) {
      const target = getDropPosition(event.clientY, event.currentTarget);
      if (target) reorderSteps(sourceId, target.id, target.after);
    }
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    clearStepDrag();
  };

  return createPortal(
    <div className="modal-backdrop" onMouseDown={() => !saving && onClose()}>
      <div
        className="modal note-editor-modal"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="modal-header">
          <h2>
            {note ? '编辑说明节点' : '添加说明节点'}
            {nodeName ? ` · ${nodeName}` : ''}
          </h2>
          <button
            className="icon-btn"
            onClick={onClose}
            title="关闭"
            type="button"
            disabled={saving}
          >
            <X size={18} />
          </button>
        </div>

        <div className="note-editor-body">
          <label className="note-field">
            <span>标题（可选）</span>
            <input
              autoFocus
              className="note-title-input"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="例如：设计说明、操作步骤"
            />
          </label>

          <div className="note-kind-tabs" role="tablist" aria-label="说明内容类型">
            <button
              type="button"
              className={`note-kind-tab ${kind === 'text' ? 'is-active' : ''}`}
              onClick={() => setKind('text')}
            >
              文本
            </button>
            <button
              type="button"
              className={`note-kind-tab ${kind === 'steps' ? 'is-active' : ''}`}
              onClick={() => setKind('steps')}
            >
              步骤
            </button>
          </div>

          {kind === 'text' ? (
            <label className="note-field">
              <span>说明内容</span>
              <textarea
                className="note-text-input"
                rows={7}
                value={text}
                onChange={(event) => setText(event.target.value)}
                placeholder="写下说明、注意事项……"
              />
            </label>
          ) : (
            <div
              className="note-steps-editor"
              onPointerDown={handleStepPointerDown}
              onPointerMove={handleStepPointerMove}
              onPointerUp={(event) => finishStepPointerDrag(event, true)}
              onPointerCancel={(event) => finishStepPointerDrag(event, false)}
              onLostPointerCapture={clearStepDrag}
            >
              {steps.map((step, index) => (
                <div
                  className={`note-step-row ${
                    dragStepId === step.id ? 'is-dragging' : ''
                  } ${
                    dragOverStepId === step.id && dragStepId !== step.id
                      ? 'is-drop-target'
                      : ''
                  }`}
                  data-step-id={step.id}
                  key={step.id}
                >
                  <button
                    type="button"
                    className="note-step-drag-handle"
                    title="拖动调整步骤顺序（也可按 ↑/↓）"
                    aria-label={`拖动调整第 ${index + 1} 步的顺序`}
                    onKeyDown={(event) => {
                      if (event.key === 'ArrowUp') {
                        event.preventDefault();
                        moveStepBy(step.id, -1);
                      } else if (event.key === 'ArrowDown') {
                        event.preventDefault();
                        moveStepBy(step.id, 1);
                      }
                    }}
                  >
                    <GripVertical size={14} />
                  </button>
                  <span className="note-step-index">{index + 1}</span>
                  <input
                    value={step.text}
                    onChange={(event) =>
                      setSteps((current) =>
                        current.map((item) =>
                          item.id === step.id ? { ...item, text: event.target.value } : item,
                        ),
                      )
                    }
                    placeholder="这一步做什么？"
                  />
                  <button
                    className="icon-btn tiny"
                    type="button"
                    title="删除步骤"
                    onClick={() => removeStep(step.id)}
                  >
                    <X size={13} />
                  </button>
                </div>
              ))}
              <button
                className="ghost-btn note-add-step"
                type="button"
                onClick={() => setSteps((current) => [...current, { id: newStepId(), text: '' }])}
              >
                <Plus size={14} />
                添加步骤
              </button>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button
            className="ghost-btn"
            type="button"
            onClick={onClose}
            disabled={saving}
          >
            取消
          </button>
          <button
            className="primary-btn"
            type="button"
            onClick={() => void save()}
            disabled={!canSave || saving}
          >
            {saving ? '保存中…' : '保存'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
