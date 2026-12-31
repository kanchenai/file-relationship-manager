import type { NoteStep } from './types';

export function moveNoteStepBy(
  steps: NoteStep[],
  stepId: string,
  offset: number,
): NoteStep[] {
  const from = steps.findIndex((step) => step.id === stepId);
  const to = from + offset;
  if (from < 0 || to < 0 || to >= steps.length) return steps;
  const next = [...steps];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

/** Insert a dragged step immediately before or after the drop target. */
export function moveNoteStepForDrop(
  steps: NoteStep[],
  sourceId: string,
  targetId: string,
  after = false,
): NoteStep[] {
  const from = steps.findIndex((step) => step.id === sourceId);
  const to = steps.findIndex((step) => step.id === targetId);
  if (from < 0 || to < 0 || from === to) return steps;
  const next = [...steps];
  const [moved] = next.splice(from, 1);
  const targetIndex = next.findIndex((step) => step.id === targetId);
  if (targetIndex < 0) return steps;
  next.splice(after ? targetIndex + 1 : targetIndex, 0, moved);
  return next;
}
