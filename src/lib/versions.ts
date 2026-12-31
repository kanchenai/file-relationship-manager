import { fileKindFromExtension } from './fileKind';
import type { NodeVersionRecord } from './types';

export function compareNodeVersions(
  a: Pick<NodeVersionRecord, 'sortOrder' | 'id'>,
  b: Pick<NodeVersionRecord, 'sortOrder' | 'id'>,
): number {
  return a.sortOrder - b.sortOrder || a.id - b.id;
}

export function sortNodeVersions(versions: NodeVersionRecord[]): NodeVersionRecord[] {
  return [...versions].sort(compareNodeVersions);
}

export function versionsForNode(
  versions: NodeVersionRecord[],
  nodeId: number,
): NodeVersionRecord[] {
  return versions.filter((version) => version.nodeId === nodeId).sort(compareNodeVersions);
}

/** The last manually ordered version is the one used by the canvas node. */
export function latestVersionForNode(
  versions: NodeVersionRecord[],
  nodeId: number,
): NodeVersionRecord | null {
  const sorted = versionsForNode(versions, nodeId);
  return sorted[sorted.length - 1] ?? null;
}

export function isSameFileKind(extensionA: string, extensionB: string): boolean {
  return fileKindFromExtension(extensionA) === fileKindFromExtension(extensionB);
}

/** Accept only a real calendar date in the app's stored YYYY-MM-DD format. */
export function isValidVersionDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/**
 * Move a dragged version across a target version. Dropping below the original
 * position inserts after the target; dropping above inserts before it.
 */
export function reorderVersionIdsForDrop(
  versions: NodeVersionRecord[],
  draggedId: number,
  targetId: number,
): number[] {
  const ids = sortNodeVersions(versions).map((version) => version.id);
  const from = ids.indexOf(draggedId);
  const to = ids.indexOf(targetId);
  if (from < 0 || to < 0 || from === to) return ids;

  const next = [...ids];
  next.splice(from, 1);
  const targetIndex = next.indexOf(targetId);
  next.splice(from < to ? targetIndex + 1 : targetIndex, 0, draggedId);
  return next;
}
