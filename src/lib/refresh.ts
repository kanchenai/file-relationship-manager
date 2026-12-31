import type { NodeRecord, NodeVersionRecord, PathStat, ScanEntry } from './types';

export interface NodeRefreshPatch {
  id: number;
  missing: boolean;
  size: number | null;
  mtime: number | null;
}

export interface NodeVersionRefreshPatch {
  id: number;
  missing: boolean;
  size: number | null;
  mtime: number | null;
}

/**
 * Compare canvas nodes against a fresh scan (project files) and path stats
 * (external files, or everything when the scan failed). Missing files keep
 * their node and metadata; only the missing flag and file metrics change.
 */
export function computeRefreshPatches(
  nodes: NodeRecord[],
  scanEntries: ScanEntry[] | null,
  stats: PathStat[],
): NodeRefreshPatch[] {
  const scanFiles = new Map<string, ScanEntry>();
  if (scanEntries) {
    for (const entry of scanEntries) {
      if (!entry.isDir) scanFiles.set(entry.path, entry);
    }
  }
  const statMap = new Map(stats.map((stat) => [stat.path, stat]));

  return nodes
    .filter((node) => node.nodeType === 'file' && !node.isText)
    .map((node) => {
      if (node.origin === 'project' && scanEntries) {
        const scanned = scanFiles.get(node.path);
        return {
          id: node.id,
          missing: !scanned,
          size: scanned?.size ?? null,
          mtime: scanned?.mtime ?? null,
        };
      }
      const stat = statMap.get(node.path);
      return {
        id: node.id,
        missing: !stat?.exists,
        size: stat?.size ?? null,
        mtime: stat?.mtime ?? null,
      };
    });
}

/** Refresh each physical version independently from the current scan/stats. */
export function computeNodeVersionRefreshPatches(
  versions: NodeVersionRecord[],
  scanEntries: ScanEntry[] | null,
  stats: PathStat[],
): NodeVersionRefreshPatch[] {
  const scanFiles = new Map<string, ScanEntry>();
  if (scanEntries) {
    for (const entry of scanEntries) {
      if (!entry.isDir) scanFiles.set(entry.path, entry);
    }
  }
  const statMap = new Map(stats.map((stat) => [stat.path, stat]));

  return versions.map((version) => {
    if (version.origin === 'project' && scanEntries) {
      const scanned = scanFiles.get(version.path);
      return {
        id: version.id,
        missing: !scanned,
        size: scanned?.size ?? null,
        mtime: scanned?.mtime ?? null,
      };
    }
    const stat = statMap.get(version.path);
    return {
      id: version.id,
      missing: !stat?.exists,
      size: stat?.size ?? null,
      mtime: stat?.mtime ?? null,
    };
  });
}
