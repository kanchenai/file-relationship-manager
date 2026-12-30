import { describe, expect, it } from 'vitest';
import { computeNotePositions, NOTE_STACK_GAP, NOTE_TOP_GAP } from './noteLayout';
import type { NoteRecord } from './types';

function note(patch: Partial<NoteRecord> & { id: number }): NoteRecord {
  return {
    projectId: 1,
    nodeId: 1,
    ownerLabel: '',
    title: '',
    content: { version: 1, kind: 'text', text: '' },
    sortOrder: patch.id,
    createdAt: 1,
    updatedAt: 1,
    x: null,
    y: null,
    ...patch,
  };
}

describe('computeNotePositions', () => {
  it('auto-stacks unmoved notes below their owner and keeps saved positions', () => {
    const notes = [
      note({ id: 1, sortOrder: 1 }),
      note({ id: 2, sortOrder: 0 }),
      note({ id: 3, x: 700, y: 800 }),
      note({ id: 4, nodeId: null, x: 10, y: 20 }),
    ];
    const owners = new Map([[1, { x: 100, y: 50, height: 90 }]]);
    const heights = new Map([
      [1, 40],
      [2, 60],
    ]);
    const positions = computeNotePositions(notes, owners, heights);

    expect(positions.get(2)).toEqual({ x: 100, y: 50 + 90 + NOTE_TOP_GAP });
    expect(positions.get(1)).toEqual({
      x: 100,
      y: 50 + 90 + NOTE_TOP_GAP + 60 + NOTE_STACK_GAP,
    });
    expect(positions.get(3)).toEqual({ x: 700, y: 800 });
    expect(positions.get(4)).toEqual({ x: 10, y: 20 });
  });
});
