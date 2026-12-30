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

/**
 * Move a step onto another step's row. Dropping downward places the source
 * after the target; dropping upward places it before the target.
 */
export function moveNoteStepTo(
  steps: NoteStep[],
  sourceId: string,
  targetId: string,
): NoteStep[] {
  const from = steps.findIndex((step) => step.id === sourceId);
  const to = steps.findIndex((step) => step.id === targetId);
  if (from < 0 || to < 0 || from === to) return steps;
  const next = [...steps];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}
