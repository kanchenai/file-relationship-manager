export interface GitChange {
  path: string;
  status: string;
}

export interface GitStatus {
  branch: string | null;
  changes: GitChange[];
  repoRoot: string;
}

/** One-character badge for a porcelain v1 status code. */
export function gitStatusBadge(status: string): string {
  const code = status.trim();
  if (!code) return '';
  if (code === '??') return 'U';
  if (
    code.includes('U') ||
    code === 'AA' ||
    code === 'DD'
  ) {
    return '!';
  }
  return code[0];
}

export function gitStatusLabel(status: string): string {
  const code = status.trim();
  if (code === '??') return '未跟踪';
  if (code === '!!') return '已忽略';
  if (code.includes('U') || code === 'AA' || code === 'DD') return '冲突';
  switch (code[0]) {
    case 'A':
      return '新增';
    case 'D':
      return '删除';
    case 'R':
      return '重命名';
    case 'C':
      return '复制';
    case 'M':
      return '已修改';
    default:
      return code;
  }
}
