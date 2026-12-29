import {
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  type EdgeProps,
} from '@xyflow/react';
import { useEffect, useState } from 'react';
import type { LinkFlowEdge } from '../lib/flow';
import { useBoard } from './BoardContext';

export function LinkEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  selected,
  data,
}: EdgeProps<LinkFlowEdge>) {
  const board = useBoard();
  const isHierarchy = data?.kind === 'hierarchy';
  const editing = board.editingEdgeId === id;
  const label = data?.label ?? '';
  const [draft, setDraft] = useState(label);

  useEffect(() => {
    if (editing) setDraft(label);
  }, [editing, label]);

  const [edgePath, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  });

  const commit = () => {
    board.updateEdgeLabel(id, draft);
    board.stopEditingEdgeLabel();
  };
  const cancel = () => {
    setDraft(label);
    board.stopEditingEdgeLabel();
  };

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        interactionWidth={isHierarchy ? 0 : 24}
        style={{
          stroke: selected || editing ? '#38bdf8' : isHierarchy ? '#8fb3d9' : '#5f7896',
          strokeWidth: selected || editing ? 2 : isHierarchy ? 1.8 : 1.5,
          strokeDasharray: isHierarchy ? undefined : '6 5',
        }}
      />
      {!isHierarchy && (editing || label) && (
        <EdgeLabelRenderer>
          <div
            className="edge-label"
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
              pointerEvents: 'all',
            }}
            onDoubleClick={(event) => {
              event.stopPropagation();
              board.startEditingEdgeLabel(id);
            }}
          >
            {editing ? (
              <input
                autoFocus
                className="edge-label-input nodrag nokey"
                value={draft}
                placeholder="写点关联说明…"
                onChange={(event) => setDraft(event.target.value)}
                onBlur={commit}
                onClick={(event) => event.stopPropagation()}
                onDoubleClick={(event) => event.stopPropagation()}
                onKeyDown={(event) => {
                  event.stopPropagation();
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    commit();
                  } else if (event.key === 'Escape') {
                    event.preventDefault();
                    cancel();
                  }
                }}
              />
            ) : (
              <span className="edge-label-text">{label}</span>
            )}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}
