import { describe, expect, it } from 'vitest';
import { moveNoteStepBy, moveNoteStepTo } from './noteSteps';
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

  it('moves a step to another row and ignores no-op drops', () => {
    expect(moveNoteStepTo(steps, 'a', 'c').map((step) => step.id)).toEqual(['b', 'c', 'a']);
    expect(moveNoteStepTo(steps, 'c', 'a').map((step) => step.id)).toEqual(['c', 'a', 'b']);
    expect(moveNoteStepTo(steps, 'b', 'b')).toBe(steps);
  });
});
