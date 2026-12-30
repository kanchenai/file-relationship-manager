import { useEffect } from 'react';
import { createPortal } from 'react-dom';

export type RemoveNodesChoice = 'all' | 'selected' | 'cancel';

interface RemoveNodesDialogProps {
  selectedCount: number;
  nodesWithDescendants: number;
  descendantCount: number;
  onChoose(choice: RemoveNodesChoice): void;
}

export function RemoveNodesDialog({
  selectedCount,
  nodesWithDescendants,
  descendantCount,
  onChoose,
}: RemoveNodesDialogProps) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onChoose('cancel');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onChoose]);

  return createPortal(
    <div className="modal-backdrop" onMouseDown={() => onChoose('cancel')}>
      <div
        className="modal remove-nodes-modal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="remove-nodes-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="remove-nodes-title">移除节点</h2>
        </div>
        <div className="remove-nodes-body">
          <p>
            {selectedCount === 1
              ? '选中的节点下有后代节点。'
              : `选中的 ${selectedCount} 个节点中，有 ${nodesWithDescendants} 个拥有后代节点。`}
            {' '}共有 {descendantCount} 个后代节点。
          </p>
          <p>是否连同这些后代节点及其详细说明节点、关系连线一起移除？</p>
          <p className="remove-nodes-note">
            “否”只会移除明确选中的节点；画布操作不会修改或删除硬盘上的实际文件。
          </p>
        </div>
        <div className="modal-footer remove-nodes-actions">
          <button
            className="ghost-btn"
            type="button"
            onClick={() => onChoose('cancel')}
          >
            取消
          </button>
          <button
            className="primary-btn remove-no-btn"
            type="button"
            autoFocus
            onClick={() => onChoose('selected')}
          >
            否，仅移除选中节点
          </button>
          <button
            className="danger-btn"
            type="button"
            onClick={() => onChoose('all')}
          >
            是，全部移除
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
