import { describe, expect, it } from 'vitest';
import { moveNoteStepBy, moveNoteStepForDrop } from './noteSteps';
import type { NoteStep } from './types';

const steps: NoteStep[] = [
  { id: 'a', text: '第一步' },
  { id: 'b', text: '第二步' },
  { id: 'c', text: '第三步' },
];

describe('note step ordering', () => {
  it('moves a step by one position', () => {
    expect(moveNoteStepBy(steps, 'b', 1).map((step) => step.id)).toEqual(['a', 'c', 'b']);
    expect(moveNoteStepBy(steps, 'b', -1).map((step) => step.id)).toEqual(['b', 'a', 'c']);
    expect(moveNoteStepBy(steps, 'a', -1)).toBe(steps);
    expect(moveNoteStepBy(steps, 'c', 1)).toBe(steps);
  });

  it('inserts a step before or after a drop target', () => {
    expect(moveNoteStepForDrop(steps, 'a', 'c', true).map((step) => step.id)).toEqual([
      'b',
      'c',
      'a',
    ]);
    expect(moveNoteStepForDrop(steps, 'c', 'a', false).map((step) => step.id)).toEqual([
      'c',
      'a',
      'b',
    ]);
    expect(moveNoteStepForDrop(steps, 'b', 'c', false).map((step) => step.id)).toEqual([
      'a',
      'b',
      'c',
    ]);
    expect(moveNoteStepForDrop(steps, 'b', 'b', true)).toBe(steps);
  });
});
