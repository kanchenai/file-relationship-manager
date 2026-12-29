export function normalizeSlashes(path: string): string {
  return path.replace(/\\/g, '/');
}

export function basename(path: string): string {
  const normalized = normalizeSlashes(path).replace(/\/+$/, '');
  const index = normalized.lastIndexOf('/');
  return index >= 0 ? normalized.slice(index + 1) : normalized;
}

export function dirname(path: string): string {
  const normalized = normalizeSlashes(path).replace(/\/+$/, '');
  const index = normalized.lastIndexOf('/');
  if (index < 0) return '';
  if (index === 0) return '/';
  return normalized.slice(0, index);
}

export function extensionOf(path: string): string {
  const base = basename(path);
  const index = base.lastIndexOf('.');
  if (index <= 0) return '';
  return base.slice(index + 1).toLowerCase();
}

/**
 * True when `child` is `root` itself or sits somewhere under it.
 * Both platforms are treated as case-insensitive; separators are normalized.
 */
export function isPathInside(root: string, child: string): boolean {
  const normalizedRoot = normalizeSlashes(root).replace(/\/+$/, '').toLowerCase();
  const normalizedChild = normalizeSlashes(child).toLowerCase();
  if (normalizedChild === normalizedRoot) return true;
  return normalizedChild.startsWith(`${normalizedRoot}/`);
}
