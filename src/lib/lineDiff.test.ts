import { describe, expect, it } from 'vitest';
import { computeLineDiff } from './lineDiff';

describe('computeLineDiff', () => {
  it('keeps equal lines and tracks both line numbers', () => {
    const lines = computeLineDiff('a\nb\n', 'a\nb\n');
    expect(lines).toEqual([
      { kind: 'same', text: 'a', oldLine: 1, newLine: 1 },
      { kind: 'same', text: 'b', oldLine: 2, newLine: 2 },
    ]);
  });

  it('marks removed and added lines when content changes', () => {
    const lines = computeLineDiff('a\nb\nc\n', 'a\nB\nc\n');
    expect(lines).toEqual([
      { kind: 'same', text: 'a', oldLine: 1, newLine: 1 },
      { kind: 'removed', text: 'b', oldLine: 2, newLine: null },
      { kind: 'added', text: 'B', oldLine: null, newLine: 2 },
      { kind: 'same', text: 'c', oldLine: 3, newLine: 3 },
    ]);
  });

  it('handles insertion and deletion line numbers', () => {
    expect(computeLineDiff('a\nb\n', 'a\nx\nb\n').filter((l) => l.kind !== 'same')).toEqual([
      { kind: 'added', text: 'x', oldLine: null, newLine: 2 },
    ]);
    expect(computeLineDiff('a\nx\nb\n', 'a\nb\n').filter((l) => l.kind !== 'same')).toEqual([
      { kind: 'removed', text: 'x', oldLine: 2, newLine: null },
    ]);
  });
});
