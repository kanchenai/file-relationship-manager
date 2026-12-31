import { FileDiff, X } from 'lucide-react';
import { useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { computeLineDiff } from '../lib/lineDiff';

interface VersionDiffDialogProps {
  nodeName: string;
  currentName: string;
  currentText: string;
  comparedName: string;
  comparedText: string;
  truncated: boolean;
  onClose(): void;
}

export function VersionDiffDialog({
  nodeName,
  currentName,
  currentText,
  comparedName,
  comparedText,
  truncated,
  onClose,
}: VersionDiffDialogProps) {
  const lines = useMemo(
    () => computeLineDiff(comparedText, currentText),
    [comparedText, currentText],
  );
  const added = lines.filter((line) => line.kind === 'added').length;
  const removed = lines.filter((line) => line.kind === 'removed').length;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return createPortal(
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        className="modal version-diff-modal"
        role="dialog"
        aria-label="版本对比"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="modal-header">
          <h2>
            <FileDiff size={16} />
            版本对比
            <span className="version-diff-node">{nodeName}</span>
          </h2>
          <button
            className="icon-btn"
            type="button"
            onClick={onClose}
            title="关闭"
            aria-label="关闭版本对比"
          >
            <X size={18} />
          </button>
        </div>
        <div className="version-diff-summary">
          <span>
            对比 <strong>{comparedName}</strong> 与当前版本{' '}
            <strong>{currentName}</strong>
          </span>
          <span className="version-diff-stats">
            <span className="is-added">+{added}</span>
            <span className="is-removed">-{removed}</span>
          </span>
        </div>
        {truncated && (
          <div className="version-diff-truncated">
            文件过大，仅比较前 200 KB 内容。
          </div>
        )}
        <div className="version-diff-body">
          {added === 0 && removed === 0 ? (
            <div className="version-diff-empty">两个版本内容相同。</div>
          ) : (
            <div className="version-diff-lines">
              {lines.map((line, index) => (
                <div
                  className={`version-diff-line is-${line.kind}`}
                  key={`${index}-${line.kind}-${line.oldLine ?? ''}-${line.newLine ?? ''}`}
                >
                  <span className="version-diff-line-number old">
                    {line.oldLine ?? ''}
                  </span>
                  <span className="version-diff-line-number new">
                    {line.newLine ?? ''}
                  </span>
                  <span className="version-diff-sign">
                    {line.kind === 'added' ? '+' : line.kind === 'removed' ? '-' : ' '}
                  </span>
                  <span className="version-diff-text">{line.text || ' '}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
