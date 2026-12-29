import { ChevronDown, ChevronRight, Folder, FolderOpen } from 'lucide-react';
import { useState, type PointerEvent as ReactPointerEvent } from 'react';
import { extensionOf } from '../lib/paths';
import type { TreeNode } from '../lib/types';
import { FileKindIcon } from './FileKindIcon';

interface FileTreePanelProps {
  tree: TreeNode[];
  forceExpanded?: boolean;
  onFileDragStart(
    path: string,
    name: string,
    event: ReactPointerEvent<HTMLDivElement>,
  ): void;
}

interface TreeItemProps {
  node: TreeNode;
  depth: number;
  expanded: Set<string>;
  forceExpanded: boolean;
  onToggle(path: string): void;
  onFileDragStart(
    path: string,
    name: string,
    event: ReactPointerEvent<HTMLDivElement>,
  ): void;
}

function TreeItem({
  node,
  depth,
  expanded,
  forceExpanded,
  onToggle,
  onFileDragStart,
}: TreeItemProps) {
  if (node.isDir) {
    const open = forceExpanded || expanded.has(node.path);
    return (
      <li>
        <button
          className="tree-row tree-dir"
          style={{ paddingLeft: 8 + depth * 14 }}
          onClick={() => onToggle(node.path)}
          title={node.path}
          type="button"
        >
          {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          {open ? <FolderOpen size={15} /> : <Folder size={15} />}
          <span className="tree-name">{node.name}</span>
        </button>
        {open && node.children.length > 0 && (
          <ul>
            {node.children.map((child) => (
              <TreeItem
                key={child.path}
                node={child}
                depth={depth + 1}
                expanded={expanded}
                forceExpanded={forceExpanded}
                onToggle={onToggle}
                onFileDragStart={onFileDragStart}
              />
            ))}
          </ul>
        )}
      </li>
    );
  }

  return (
    <li>
      <div
        className="tree-row tree-file"
        style={{ paddingLeft: 8 + depth * 14 + 16 }}
        onPointerDown={(event) => onFileDragStart(node.path, node.name, event)}
        title={node.path}
      >
        <FileKindIcon extension={extensionOf(node.path)} size={15} />
        <span className="tree-name">{node.name}</span>
      </div>
    </li>
  );
}

export function FileTreePanel({
  tree,
  forceExpanded = false,
  onFileDragStart,
}: FileTreePanelProps) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const toggle = (path: string) => {
    setExpanded((previous) => {
      const next = new Set(previous);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  return (
    <aside className="file-tree-panel">
      <div className="panel-header">
        <span>项目文件</span>
        <span className="panel-hint">拖到画布</span>
      </div>
      {tree.length === 0 ? (
        <div className="tree-empty">这个文件夹里没有可显示的文件</div>
      ) : (
        <div className="tree-scroll">
          <ul className="tree-list">
            {tree.map((node) => (
              <TreeItem
                key={node.path}
                node={node}
                depth={0}
                expanded={expanded}
                forceExpanded={forceExpanded}
                onToggle={toggle}
                onFileDragStart={onFileDragStart}
              />
            ))}
          </ul>
        </div>
      )}
    </aside>
  );
}
