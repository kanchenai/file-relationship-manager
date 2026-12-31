import { FileSearch, FolderOpen, Search, X } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { open } from '@tauri-apps/plugin-dialog';
import { extensionOf } from '../lib/paths';
import type { ScanEntry } from '../lib/types';
import { FileKindIcon } from './FileKindIcon';

export type AddFilesTab = 'project' | 'external';

interface AddFilesDialogProps {
  projectFiles: ScanEntry[];
  initialTab: AddFilesTab;
  onClose(): void;
  onAddProjectFiles(paths: string[]): void;
  onAddExternalFiles(paths: string[]): void;
  title?: string;
  single?: boolean;
  confirmLabel?: string;
}

const MAX_VISIBLE = 200;

function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose(): void }) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return createPortal(
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal" onMouseDown={(event) => event.stopPropagation()}>
        <div className="modal-header">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} title="关闭" type="button">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function AddFilesDialog({
  projectFiles,
  initialTab,
  onClose,
  onAddProjectFiles,
  onAddExternalFiles,
  title = '添加文件到画布',
  single = false,
  confirmLabel,
}: AddFilesDialogProps) {
  const [tab, setTab] = useState<AddFilesTab>(initialTab);
  const [filter, setFilter] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [externalPaths, setExternalPaths] = useState<string[]>([]);

  const filtered = useMemo(() => {
    const query = filter.trim().toLowerCase();
    if (!query) return projectFiles;
    return projectFiles.filter(
      (file) =>
        file.name.toLowerCase().includes(query) || file.path.toLowerCase().includes(query),
    );
  }, [filter, projectFiles]);

  const visible = filtered.slice(0, MAX_VISIBLE);

  const togglePath = (path: string) => {
    setSelected((previous) => {
      if (single) return new Set([path]);
      const next = new Set(previous);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const pickExternal = async () => {
    const result = await open({
      multiple: !single,
      title: single ? '选择版本文件' : '选择外部文件',
    });
    if (single) {
      if (typeof result === 'string') setExternalPaths([result]);
    } else if (Array.isArray(result)) {
      setExternalPaths((previous) => Array.from(new Set([...previous, ...result])));
    }
  };

  const confirm = () => {
    if (tab === 'project') {
      if (selected.size === 0) return;
      onAddProjectFiles(Array.from(selected));
    } else {
      if (externalPaths.length === 0) return;
      onAddExternalFiles(externalPaths);
    }
    onClose();
  };

  return (
    <Modal title={title} onClose={onClose}>
      <div className="modal-tabs">
        <button
          className={tab === 'project' ? 'active' : ''}
          onClick={() => setTab('project')}
          type="button"
        >
          <FileSearch size={15} /> 项目内文件
        </button>
        <button
          className={tab === 'external' ? 'active' : ''}
          onClick={() => setTab('external')}
          type="button"
        >
          <FolderOpen size={15} /> 外部文件
        </button>
      </div>

      {tab === 'project' ? (
        <>
          <div className="modal-search">
            <Search size={15} />
            <input
              autoFocus
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              placeholder="按文件名过滤…"
            />
          </div>
          <div className="file-pick-list">
            {visible.length === 0 ? (
              <div className="file-pick-empty">没有匹配的文件</div>
            ) : (
              visible.map((file) => (
                <label key={file.path} className="file-pick-row" title={file.path}>
                  <input
                    type={single ? 'radio' : 'checkbox'}
                    name={single ? 'file-pick-single' : undefined}
                    checked={selected.has(file.path)}
                    onChange={() => togglePath(file.path)}
                  />
                  <FileKindIcon extension={extensionOf(file.path)} size={15} />
                  <span className="file-pick-name">{file.name}</span>
                  <span className="file-pick-path">{file.path}</span>
                </label>
              ))
            )}
            {filtered.length > MAX_VISIBLE && (
              <div className="file-pick-more">
                只显示前 {MAX_VISIBLE} 个匹配项，继续输入以缩小范围
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="external-pane">
          <p className="external-hint">
            {single
              ? '外部文件只记录绝对路径，不会复制到项目里。添加版本时只能选择同一文件类型的文件。'
              : '外部文件只记录绝对路径，不会复制到项目里。也可以直接把文件从访达/资源管理器拖进画布。'}
          </p>
          <button className="ghost-btn" onClick={pickExternal} type="button">
            <FolderOpen size={16} /> 选择文件…
          </button>
          {externalPaths.length === 0 ? (
            <div className="file-pick-empty">尚未选择文件</div>
          ) : (
            <ul className="external-list">
              {externalPaths.map((path) => (
                <li key={path}>
                  <FileKindIcon extension={extensionOf(path)} size={15} />
                  <span title={path}>{path}</span>
                  <button
                    className="icon-btn"
                    onClick={() =>
                      setExternalPaths((previous) => previous.filter((item) => item !== path))
                    }
                    title="移除"
                    type="button"
                  >
                    <X size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="modal-footer">
        <button className="ghost-btn" onClick={onClose} type="button">
          取消
        </button>
        <button
          className="primary-btn"
          onClick={confirm}
          disabled={tab === 'project' ? selected.size === 0 : externalPaths.length === 0}
          type="button"
        >
          {confirmLabel ??
            (tab === 'project'
              ? `添加 ${selected.size} 个文件`
              : `添加 ${externalPaths.length} 个文件`)}
        </button>
      </div>
    </Modal>
  );
}
