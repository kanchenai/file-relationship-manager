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
  onSave(title: string, content: NoteContent, noteId: number | null): Promise<NoteRecord>;
  onClose(): void;
}

interface NoteDraft {
  title: string;
  kind: 'text' | 'steps';
  text: string;
  steps: NoteStep[];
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

function hasMeaningfulContent(draft: NoteDraft): boolean {
  if (draft.title.trim().length > 0) return true;
  if (draft.kind === 'text') return draft.text.trim().length > 0;
  return draft.steps.some((step) => step.text.trim().length > 0);
}

function contentFromDraft(draft: NoteDraft): NoteContent {
  if (draft.kind === 'text') {
    return { version: 1, kind: 'text', text: draft.text };
  }
  return {
    version: 1,
    kind: 'steps',
    // Empty steps are real steps in the list and must be preserved.
    steps: draft.steps.map((step) => ({ id: step.id, text: step.text.trim() })),
  };
}

export function NoteEditorDialog({ nodeName, note, onSave, onClose }: NoteEditorDialogProps) {
  const [title, setTitle] = useState(note?.title ?? '');
  const [kind, setKind] = useState<'text' | 'steps'>(
    note?.content.kind === 'steps' ? 'steps' : 'text',
  );
  const [text, setText] = useState(note?.content.kind === 'text' ? note.content.text : '');
  const [steps, setSteps] = useState<NoteStep[]>(() => initialSteps(note));
  const dragStepIdRef = useRef<string | null>(null);
  const [dragStepId, setDragStepId] = useState<string | null>(null);
  const [dragOverStepId, setDragOverStepId] = useState<string | null>(null);

  const savedNoteIdRef = useRef<number | null>(note?.id ?? null);
  const draftRef = useRef<NoteDraft>({ title, kind, text, steps });
  const draftVersionRef = useRef(0);
  const dirtyRef = useRef(false);
  const initialRenderRef = useRef(true);
  const autoSaveTimerRef = useRef<number | null>(null);
  const savePromiseRef = useRef<Promise<boolean> | null>(null);
  const closeRequestedRef = useRef(false);
  const closeInFlightRef = useRef(false);
  const onSaveRef = useRef(onSave);
  const onCloseRef = useRef(onClose);
  const requestCloseRef = useRef<() => void>(() => {});

  draftRef.current = { title, kind, text, steps };
  onSaveRef.current = onSave;
  onCloseRef.current = onClose;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        requestCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  function scheduleAutoSave(delay = 300) {
    if (closeRequestedRef.current) return;
    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
    }
    autoSaveTimerRef.current = window.setTimeout(() => {
      autoSaveTimerRef.current = null;
      void saveDraftNow();
    }, delay);
  }

  async function saveDraftNow(): Promise<boolean> {
    if (savePromiseRef.current) return savePromiseRef.current;
    const draft = draftRef.current;
    if (savedNoteIdRef.current === null && !hasMeaningfulContent(draft)) {
      dirtyRef.current = false;
      return true;
    }

    const version = draftVersionRef.current;
    let succeeded = false;
    const promise = (async () => {
      try {
        const saved = await onSaveRef.current(
          draft.title.trim(),
          contentFromDraft(draft),
          savedNoteIdRef.current,
        );
        savedNoteIdRef.current = saved.id;
        if (draftVersionRef.current === version) dirtyRef.current = false;
        succeeded = true;
        return true;
      } catch {
        dirtyRef.current = true;
        return false;
      } finally {
        savePromiseRef.current = null;
        if (succeeded && dirtyRef.current && !closeRequestedRef.current) {
          scheduleAutoSave(0);
        }
      }
    })();
    savePromiseRef.current = promise;
    return promise;
  }

  async function requestClose() {
    if (closeInFlightRef.current) return;
    closeInFlightRef.current = true;
    closeRequestedRef.current = true;
    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }

    let ok = true;
    if (savePromiseRef.current) ok = await savePromiseRef.current;
    while (ok && dirtyRef.current) {
      ok = await saveDraftNow();
    }
    if (ok) {
      onCloseRef.current();
      return;
    }
    closeInFlightRef.current = false;
    closeRequestedRef.current = false;
  }

  requestCloseRef.current = () => {
    void requestClose();
  };

  useEffect(() => {
    if (initialRenderRef.current) {
      initialRenderRef.current = false;
      return;
    }
    dirtyRef.current = true;
    draftVersionRef.current += 1;
    scheduleAutoSave();
    return () => {
      if (autoSaveTimerRef.current !== null) {
        window.clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
    };
  }, [title, kind, text, steps]);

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
    if (event.button !== 0) return;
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
    <div className="modal-backdrop" onMouseDown={() => void requestClose()}>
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
            onClick={() => void requestClose()}
            title="关闭"
            type="button"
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
      </div>
    </div>,
    document.body,
  );
}
