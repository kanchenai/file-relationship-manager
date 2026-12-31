import { describe, expect, it } from 'vitest';
import { gitStatusBadge, gitStatusLabel } from './git';

describe('git status helpers', () => {
  it('maps porcelain status codes to badges and labels', () => {
    expect(gitStatusBadge(' M')).toBe('M');
    expect(gitStatusBadge('M ')).toBe('M');
    expect(gitStatusBadge('A ')).toBe('A');
    expect(gitStatusBadge('??')).toBe('U');
    expect(gitStatusBadge('UU')).toBe('!');
    expect(gitStatusBadge('MM')).toBe('M');
    expect(gitStatusLabel(' M')).toBe('已修改');
    expect(gitStatusLabel('??')).toBe('未跟踪');
    expect(gitStatusLabel('R ')).toBe('重命名');
    expect(gitStatusLabel('UU')).toBe('冲突');
  });
});
