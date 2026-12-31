import { diffLines } from 'diff';

export interface DiffLine {
  kind: 'same' | 'added' | 'removed';
  text: string;
  oldLine: number | null;
  newLine: number | null;
}

function linesInChunk(value: string): string[] {
  const lines = value.split(/\r?\n/);
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

/** Convert jsdiff's line chunks into per-line records for a code diff view. */
export function computeLineDiff(oldText: string, newText: string): DiffLine[] {
  const result: DiffLine[] = [];
  let oldLine = 1;
  let newLine = 1;
  for (const chunk of diffLines(oldText, newText)) {
    for (const text of linesInChunk(chunk.value)) {
      if (chunk.added) {
        result.push({ kind: 'added', text, oldLine: null, newLine: newLine++ });
      } else if (chunk.removed) {
        result.push({ kind: 'removed', text, oldLine: oldLine++, newLine: null });
      } else {
        result.push({ kind: 'same', text, oldLine: oldLine++, newLine: newLine++ });
      }
    }
  }
  return result;
}
