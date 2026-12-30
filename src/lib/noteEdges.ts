import type { NoteEndpointKind } from './types';

export interface NoteEndpointRef {
  kind: NoteEndpointKind;
  id: number;
}

/** Stable order for unordered note endpoints: nodes before notes, then id. */
export function compareNoteEndpoints(a: NoteEndpointRef, b: NoteEndpointRef): number {
  if (a.kind !== b.kind) return a.kind === 'node' ? -1 : 1;
  return a.id - b.id;
}

export function noteEdgePairKey(a: NoteEndpointRef, b: NoteEndpointRef): string {
  const [first, second] = compareNoteEndpoints(a, b) <= 0 ? [a, b] : [b, a];
  return `${first.kind}:${first.id}|${second.kind}:${second.id}`;
}
