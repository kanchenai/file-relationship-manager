import type { NoteRecord } from './types';

export const NOTE_TOP_GAP = 10;
export const NOTE_STACK_GAP = 8;
export const NOTE_HEIGHT_ESTIMATE = 64;

export interface NoteOwnerLayout {
  x: number;
  y: number;
  height: number;
}

export interface NotePosition {
  x: number;
  y: number;
}

/**
 * Notes that have never been moved auto-stack below their owner. Once a note
 * has saved coordinates (after a drag or after detaching) those coordinates
 * win and the note is independent.
 */
export function computeNotePositions(
  notes: NoteRecord[],
  owners: Map<number, NoteOwnerLayout>,
  noteHeights: Map<number, number>,
): Map<number, NotePosition> {
  const positions = new Map<number, NotePosition>();
  const autoGroups = new Map<number, NoteRecord[]>();

  for (const note of notes) {
    if (note.x !== null && note.y !== null) {
      positions.set(note.id, { x: note.x, y: note.y });
    } else if (note.nodeId === null) {
      positions.set(note.id, { x: note.x ?? 0, y: note.y ?? 0 });
    } else {
      const list = autoGroups.get(note.nodeId);
      if (list) list.push(note);
      else autoGroups.set(note.nodeId, [note]);
    }
  }

  for (const [ownerId, group] of autoGroups) {
    group.sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
    const owner = owners.get(ownerId);
    if (!owner) {
      for (const note of group) positions.set(note.id, { x: note.x ?? 0, y: note.y ?? 0 });
      continue;
    }
    let y = owner.y + owner.height + NOTE_TOP_GAP;
    for (const note of group) {
      positions.set(note.id, { x: owner.x, y });
      y += (noteHeights.get(note.id) ?? NOTE_HEIGHT_ESTIMATE) + NOTE_STACK_GAP;
    }
  }

  return positions;
}
