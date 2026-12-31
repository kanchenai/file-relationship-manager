import { ChevronDown, ChevronLeft, ChevronRight, Folder, FolderOpen } from 'lucide-react';
import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { extensionOf } from '../lib/paths';
import { isPathInside } from '../lib/paths';
import type { TreeNode } from '../lib/types';
import { gitStatusBadge, gitStatusLabel } from '../lib/git';
import { FileKindIcon } from './FileKindIcon';

interface FileTreePanelProps {
  tree: TreeNode[];
  forceExpanded?: boolean;
  gitChanges?: Record<string, string>;
  onCollapsedChange?(collapsed: boolean): void;
  onItemDragStart(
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
  gitChanges?: Record<string, string>;
  onToggle(path: string): void;
  onItemDragStart(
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
  gitChanges,
  onToggle,
  onItemDragStart,
}: TreeItemProps) {
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);

  if (node.isDir) {
    const open = forceExpanded || expanded.has(node.path);
    const hasGitChanges = gitChanges
      ? Object.keys(gitChanges).some(
          (changedPath) =>
            changedPath !== node.path && isPathInside(node.path, changedPath),
        )
      : false;
    return (
      <li>
        <div
          className="tree-row tree-dir"
          style={{ paddingLeft: 8 + depth * 14 }}
          role="button"
          tabIndex={0}
          aria-expanded={open}
          title={node.path}
          onPointerDown={(event) => {
            pointerStartRef.current = { x: event.clientX, y: event.clientY };
            onItemDragStart(node.path, node.name, event);
          }}
          onClick={(event) => {
            const start = pointerStartRef.current;
            pointerStartRef.current = null;
            if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 4) {
              return;
            }
            onToggle(node.path);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              onToggle(node.path);
            }
          }}
        >
          {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          {open ? <FolderOpen size={15} /> : <Folder size={15} />}
          <span className="tree-name">{node.name}</span>
          {hasGitChanges && <span className="tree-git-dot" title="目录内有改动" />}
        </div>
        {open && node.children.length > 0 && (
          <ul>
            {node.children.map((child) => (
              <TreeItem
                key={child.path}
                node={child}
                depth={depth + 1}
                expanded={expanded}
                forceExpanded={forceExpanded}
                gitChanges={gitChanges}
                onToggle={onToggle}
                onItemDragStart={onItemDragStart}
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
        onPointerDown={(event) => onItemDragStart(node.path, node.name, event)}
        title={node.path}
      >
        <FileKindIcon extension={extensionOf(node.path)} size={15} />
        <span className="tree-name">{node.name}</span>
        {gitChanges?.[node.path] && (
          <span
            className="tree-git-status"
            title={`Git：${gitStatusLabel(gitChanges[node.path])}`}
            aria-label={`Git：${gitStatusLabel(gitChanges[node.path])}`}
          >
            {gitStatusBadge(gitChanges[node.path])}
          </span>
        )}
      </div>
    </li>
  );
}

export function FileTreePanel({
  tree,
  forceExpanded = false,
  gitChanges,
  onCollapsedChange,
  onItemDragStart,
}: FileTreePanelProps) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [collapsed, setCollapsed] = useState(false);

  const toggle = (path: string) => {
    setExpanded((previous) => {
      const next = new Set(previous);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const toggleCollapsed = () => {
    const next = !collapsed;
    setCollapsed(next);
    onCollapsedChange?.(next);
  };

  const toggleButton = (
    <button
      type="button"
      className="tree-panel-toggle"
      onClick={toggleCollapsed}
      data-tooltip={collapsed ? '展开文件目录' : '收起文件目录'}
      aria-label={collapsed ? '展开文件目录' : '收起文件目录'}
      aria-expanded={!collapsed}
    >
      {collapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
    </button>
  );

  if (collapsed) {
    return (
      <aside className="file-tree-panel is-collapsed">
        {toggleButton}
      </aside>
    );
  }

  return (
    <aside className="file-tree-panel">
      {toggleButton}
      <div className="panel-header tree-panel-header">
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
                gitChanges={gitChanges}
                onToggle={toggle}
                onItemDragStart={onItemDragStart}
              />
            ))}
          </ul>
        </div>
      )}
    </aside>
  );
}
