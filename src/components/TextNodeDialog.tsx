import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { normalizeHttpUrl } from '../lib/urls';

interface TextNodeDialogProps {
  mode?: 'text' | 'link';
  onSave(title: string, content: string): Promise<void>;
  onClose(): void;
}

export function TextNodeDialog({ mode = 'text', onSave, onClose }: TextNodeDialogProps) {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [saving, setSaving] = useState(false);
  const isLink = mode === 'link';

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, saving]);

  const normalizedUrl = isLink ? normalizeHttpUrl(content) : null;
  const canSave = title.trim().length > 0 && (!isLink || normalizedUrl !== null);

  const save = async () => {
    if (!canSave || saving) return;
    setSaving(true);
    try {
      await onSave(title.trim(), isLink ? normalizedUrl ?? content : content);
      onClose();
    } catch {
      // The caller already surfaced the error; keep the dialog open for retry.
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div className="modal-backdrop" onMouseDown={() => !saving && onClose()}>
      <div
        className="modal text-node-modal"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="modal-header">
          <h2>{isLink ? '新建链接节点' : '新建文本节点'}</h2>
          <button
            className="icon-btn"
            onClick={onClose}
            title="关闭"
            type="button"
            disabled={saving}
          >
            <X size={18} />
          </button>
        </div>

        <div className="note-editor-body">
          <label className="note-field">
            <span>标题</span>
            <input
              autoFocus
              className="text-node-title-input"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="例如：会议纪要、设计要点"
            />
          </label>

          <label className="note-field">
            <span>{isLink ? '链接地址' : '内容'}</span>
            {isLink ? (
              <input
                className="text-node-title-input"
                value={content}
                onChange={(event) => setContent(event.target.value)}
                placeholder="https://example.com"
              />
            ) : (
              <textarea
                className="text-node-content-input"
                rows={9}
                value={content}
                onChange={(event) => setContent(event.target.value)}
                placeholder="写下这个文本节点的实际内容……"
              />
            )}
          </label>
          <p className="text-node-dialog-hint">
            {isLink
              ? '标题和链接地址会直接显示在画布节点上；右键菜单可跳转。'
              : '标题和内容会直接显示在画布节点上。'}
          </p>
        </div>

        <div className="modal-footer">
          <button className="ghost-btn" type="button" onClick={onClose} disabled={saving}>
            取消
          </button>
          <button
            className="primary-btn text-node-dialog-save"
            type="button"
            onClick={() => void save()}
            disabled={!canSave || saving}
          >
            {saving ? '创建中…' : isLink ? '创建链接节点' : '创建文本节点'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
