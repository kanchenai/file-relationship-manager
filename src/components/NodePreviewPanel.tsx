import { invoke } from '@tauri-apps/api/core';
import {
  Box,
  ChevronDown,
  ChevronUp,
  Eye,
  FileText,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useImageDataUrl } from '../hooks/useImageDataUrl';
import { isImageExtension, isTextPreviewExtension } from '../lib/fileKind';
import type { FileFlowNode, LinkFlowEdge } from '../lib/flow';
import type { NoteEdgeRecord, NoteRecord, NodeVersionRecord } from '../lib/types';
import { isValidVersionDate } from '../lib/versions';
import { useBoard } from './BoardContext';
import { FileKindIcon } from './FileKindIcon';

interface NodePreviewPanelProps {
  node: FileFlowNode;
  nodes: FileFlowNode[];
  edges: LinkFlowEdge[];
  noteEdges: NoteEdgeRecord[];
  notes: NoteRecord[];
  versions: NodeVersionRecord[];
  onAddVersion(): void;
  onPreviewVersion(versionId: number): void;
  onMoveVersion(versionId: number, direction: -1 | 1): void;
  onRemoveVersion(versionId: number): void;
  onUpdateVersionDate(versionId: number, date: string): void;
}

interface TextFilePreview {
  content: string;
  truncated: boolean;
}

function VersionDateInput({
  value,
  name,
  onCommit,
}: {
  value: string | null;
  name: string;
  onCommit(date: string): void;
}) {
  const [draft, setDraft] = useState(value ?? '');

  useEffect(() => {
    setDraft(value ?? '');
  }, [value]);

  return (
    <input
      type="text"
      className="node-version-date"
      value={draft}
      maxLength={10}
      inputMode="numeric"
      placeholder="YYYY-MM-DD"
      aria-label={`${name} 的版本日期`}
      title="可选日期，格式 YYYY-MM-DD，不参与版本排序"
      onChange={(event) => {
        const next = event.target.value;
        setDraft(next);
        if (next.trim() === '' || isValidVersionDate(next.trim())) onCommit(next.trim());
      }}
      onBlur={() => {
        if (draft.trim() !== '' && !isValidVersionDate(draft.trim())) {
          setDraft(value ?? '');
        }
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur();
      }}
    />
  );
}

/**
 * Right-side inspector for the selected node. Disk files preview their content,
 * content text nodes show their title/content, and ordinary nodes show a
 * compact summary; all expose note nodes.
 */
export function NodePreviewPanel({
  node,
  nodes,
  edges,
  noteEdges,
  notes,
  versions,
  onAddVersion,
  onPreviewVersion,
  onMoveVersion,
  onRemoveVersion,
  onUpdateVersionDate,
}: NodePreviewPanelProps) {
  const board = useBoard();
  const record = node.data.record;
  const isTextContent = record.isText;
  const isDiskFile = record.nodeType === 'file' && !isTextContent;
  const isImage = isDiskFile && isImageExtension(record.extension);
  const isText = isDiskFile && isTextPreviewExtension(record.extension);
  const { src: imageSrc, error: imageError } = useImageDataUrl(
    record.path,
    1600,
    isImage && !record.missing,
  );
  const [textPreview, setTextPreview] = useState<TextFilePreview | null>(null);
  const [textError, setTextError] = useState<string | null>(null);
  const [textLoading, setTextLoading] = useState(false);

  useEffect(() => {
    if (!isText || record.missing) {
      setTextPreview(null);
      setTextError(null);
      setTextLoading(false);
      return;
    }
    let cancelled = false;
    setTextPreview(null);
    setTextError(null);
    setTextLoading(true);
    invoke<TextFilePreview>('read_text_file', { path: record.path })
      .then((preview) => {
        if (!cancelled) setTextPreview(preview);
      })
      .catch((error: unknown) => {
        if (!cancelled) setTextError(String(error));
      })
      .finally(() => {
        if (!cancelled) setTextLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isText, record.missing, record.path]);

  const childCount = nodes.filter(
    (candidate) => candidate.data.record.parentId === record.id,
  ).length;
  const relationCount =
    edges.filter(
      (edge) => Number(edge.source) === record.id || Number(edge.target) === record.id,
    ).length +
    noteEdges.filter(
      (edge) =>
        (edge.sourceKind === 'node' && edge.sourceId === record.id) ||
        (edge.targetKind === 'node' && edge.targetId === record.id),
    ).length;
  const parent =
    record.parentId === null
      ? null
      : nodes.find((candidate) => candidate.data.record.id === record.parentId)?.data.record ??
        null;
  const meta = isTextContent
    ? '文本节点'
    : isDiskFile
      ? [
          record.extension ? record.extension.toUpperCase() : '文件',
          record.origin === 'external' ? '外部' : null,
        ]
          .filter(Boolean)
          .join(' · ')
      : '普通节点';

  return (
    <aside className="node-preview-panel" aria-label="节点预览" data-node-id={node.id}>
      <section className="node-preview-content" aria-label="内容">
        <div className="node-preview-head">
          <span className="node-preview-kind">
            {isTextContent ? (
              <FileText size={17} />
            ) : isDiskFile ? (
              <FileKindIcon extension={record.extension} size={17} />
            ) : (
              <Box size={17} />
            )}
          </span>
          <div className="node-preview-title-group">
            <div className="node-preview-title" title={isDiskFile ? record.path : record.name}>
              {record.name}
            </div>
            <div className="node-preview-meta">{meta}</div>
          </div>
          <button
            type="button"
            className="node-preview-close"
            onClick={() => board.clearSelection()}
            title="关闭预览"
            aria-label="关闭预览"
          >
            <X size={16} />
          </button>
        </div>
        <div className="node-preview-content-body">
          <NodeRelationshipSummary
            childCount={childCount}
            relationCount={relationCount}
            parentName={parent?.name ?? null}
          />
          {isTextContent ? (
            <TextContentPreview node={node} />
          ) : isDiskFile ? (
            <FilePreviewContent
              node={node}
              isImage={isImage}
              isText={isText}
              imageSrc={imageSrc}
              imageError={imageError}
              textLoading={textLoading}
              textPreview={textPreview}
              textError={textError}
            />
          ) : null}
        </div>
      </section>

      <section className="node-preview-details" aria-label="说明">
        {isDiskFile && (
          <div className="node-preview-block node-preview-versions">
            <div className="node-preview-block-head">
              <h3>版本{versions.length > 1 ? ` (${versions.length})` : ''}</h3>
              <button
                type="button"
                className="node-preview-add-note"
                onClick={onAddVersion}
              >
                <Plus size={13} />
                添加版本
              </button>
            </div>
            {versions.length === 0 ? (
              <div className="node-preview-version-empty">
                暂无文件版本，点击「添加版本」关联文件。
              </div>
            ) : (
              <ol className="node-version-list">
                {versions.map((version, index) => {
                  const isLatest = index === versions.length - 1;
                  return (
                    <li
                      key={version.id}
                      className={`node-version-row ${isLatest ? 'is-latest' : ''}`}
                    >
                      <div className="node-version-main">
                        <span className="node-version-name" title={version.path}>
                          {version.name}
                        </span>
                        <VersionDateInput
                          value={version.versionDate}
                          name={version.name}
                          onCommit={(date) => onUpdateVersionDate(version.id, date)}
                        />
                        {isLatest && <span className="node-version-latest">最新</span>}
                        {version.missing && (
                          <span className="node-version-missing">缺失</span>
                        )}
                      </div>
                      <div className="node-version-actions">
                        <button
                          type="button"
                          className="icon-btn tiny"
                          disabled={index === 0}
                          onClick={() => onMoveVersion(version.id, -1)}
                          title="上移版本"
                          aria-label={`上移版本 ${version.name}`}
                        >
                          <ChevronUp size={13} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn tiny"
                          disabled={index === versions.length - 1}
                          onClick={() => onMoveVersion(version.id, 1)}
                          title="下移版本"
                          aria-label={`下移版本 ${version.name}`}
                        >
                          <ChevronDown size={13} />
                        </button>
                        <button
                          type="button"
                          className="node-version-view"
                          disabled={version.missing}
                          onClick={() => onPreviewVersion(version.id)}
                          title={version.missing ? '版本文件缺失' : '查看实际文件'}
                          aria-label={`查看版本 ${version.name}`}
                        >
                          <Eye size={13} />
                          查看
                        </button>
                        <button
                          type="button"
                          className="icon-btn tiny danger"
                          disabled={versions.length <= 1}
                          onClick={() => onRemoveVersion(version.id)}
                          title={
                            versions.length <= 1
                              ? '至少保留一个版本'
                              : '移除版本'
                          }
                          aria-label={`移除版本 ${version.name}`}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        )}
        <div className="node-preview-block">
          <div className="node-preview-block-head">
            <h3>说明</h3>
            <span className="node-preview-hint">双击编辑</span>
          </div>
          <PreviewShortDescription node={node} />
        </div>

        <div className="node-preview-block">
          <div className="node-preview-block-head">
            <h3>说明节点</h3>
            <button
              type="button"
              className="node-preview-add-note"
              onClick={() => board.openNoteEditor(node.id)}
            >
              <Plus size={13} />
              新增说明节点
            </button>
          </div>
          <div className="node-preview-notes">
            {notes.length === 0 ? (
              <button
                type="button"
                className="node-preview-note-empty"
                onClick={() => board.openNoteEditor(node.id)}
              >
                <span className="note-card-label">说明节点</span>
                <span className="node-preview-note-empty-text">暂无说明节点，点击新增</span>
              </button>
            ) : (
              notes.map((note) => (
                <PreviewNoteCard key={note.id} nodeId={node.id} note={note} />
              ))
            )}
          </div>
        </div>
      </section>
    </aside>
  );
}

function FilePreviewContent({
  node,
  isImage,
  isText,
  imageSrc,
  imageError,
  textLoading,
  textPreview,
  textError,
}: {
  node: FileFlowNode;
  isImage: boolean;
  isText: boolean;
  imageSrc: string | null;
  imageError: string | null;
  textLoading: boolean;
  textPreview: TextFilePreview | null;
  textError: string | null;
}) {
  const board = useBoard();
  const record = node.data.record;

  if (record.missing) {
    return (
      <div className="node-preview-empty-state">
        <FileKindIcon extension={record.extension} size={38} />
        <p>文件不在原路径，暂时无法预览。</p>
      </div>
    );
  }

  if (isImage) {
    if (imageError) {
      return (
        <div className="node-preview-empty-state">
          <FileKindIcon extension={record.extension} size={38} />
          <p>图片预览失败。</p>
        </div>
      );
    }
    if (!imageSrc) {
      return <div className="node-preview-loading">正在加载图片…</div>;
    }
    return (
      <div className="node-preview-image-wrap">
        <img src={imageSrc} alt={record.name} draggable={false} />
      </div>
    );
  }

  if (isText) {
    if (textError) {
      return (
        <div className="node-preview-empty-state">
          <FileKindIcon extension={record.extension} size={38} />
          <p>无法读取这个文本文件。</p>
        </div>
      );
    }
    if (textLoading || !textPreview) {
      return <div className="node-preview-loading">正在读取内容…</div>;
    }
    return (
      <>
        <pre className="node-preview-text">{textPreview.content || '（空文件）'}</pre>
        {textPreview.truncated && (
          <div className="node-preview-truncated">内容过长，仅显示前 200 KB。</div>
        )}
      </>
    );
  }

  return (
    <div className="node-preview-empty-state">
      <FileKindIcon extension={record.extension} size={38} />
      <p>暂不支持在侧栏内预览此类型。</p>
      <button
        type="button"
        className="ghost-btn node-preview-action-btn"
        onClick={() => board.previewNode(node.id)}
      >
        用系统预览打开
      </button>
    </div>
  );
}

function NodeRelationshipSummary({
  childCount,
  relationCount,
  parentName,
}: {
  childCount: number;
  relationCount: number;
  parentName: string | null;
}) {
  return (
    <div className="node-preview-relations" aria-label="归属与关联">
      <div className="node-preview-relation">
        <span>父节点</span>
        <strong title={parentName ?? '无'}>{parentName ?? '无'}</strong>
      </div>
      <div className="node-preview-relation">
        <span>子节点</span>
        <strong>{childCount}</strong>
      </div>
      <div className="node-preview-relation">
        <span>关联关系</span>
        <strong>{relationCount}</strong>
      </div>
    </div>
  );
}

function TextContentPreview({ node }: { node: FileFlowNode }) {
  const content = node.data.record.content;
  return (
    <div className="node-preview-text-content">
      {content || (
        <span className="description-placeholder">
          暂无内容。双击画布上的文本节点可编辑内容。
        </span>
      )}
    </div>
  );
}

function PreviewShortDescription({ node }: { node: FileFlowNode }) {
  const board = useBoard();
  const record = node.data.record;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(record.description);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!editing) setDraft(record.description);
  }, [editing, record.description]);

  useEffect(() => {
    if (!editing) return;
    const frame = window.requestAnimationFrame(() => textareaRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [editing]);

  const commit = () => {
    board.updateDescription(node.id, draft);
    setEditing(false);
  };

  const cancel = () => {
    setDraft(record.description);
    setEditing(false);
  };

  return (
    <div
      className={`file-node-description node-preview-description ${
        editing ? 'is-editing' : ''
      }`}
      onDoubleClick={(event) => {
        event.stopPropagation();
        if (!editing) {
          setDraft(record.description);
          setEditing(true);
        }
      }}
    >
      {editing ? (
        <textarea
          ref={textareaRef}
          rows={3}
          value={draft}
          placeholder="写点说明……"
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onClick={(event) => event.stopPropagation()}
          onDoubleClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              commit();
            } else if (event.key === 'Escape') {
              event.preventDefault();
              cancel();
            }
          }}
        />
      ) : record.description ? (
        record.description
      ) : (
        <span className="description-placeholder">双击添加说明…</span>
      )}
    </div>
  );
}

function PreviewNoteCard({ nodeId, note }: { nodeId: string; note: NoteRecord }) {
  const board = useBoard();
  return (
    <article
      className="note-card node-preview-note-card"
      onDoubleClick={(event) => {
        event.stopPropagation();
        board.openNoteEditor(nodeId, note.id);
      }}
    >
      <div className="note-card-head">
        <span className="note-card-label">说明节点</span>
        {note.title && <span className="note-card-title">{note.title}</span>}
        <span className="note-card-actions">
          <button
            type="button"
            className="icon-btn tiny"
            title="编辑说明节点"
            onClick={(event) => {
              event.stopPropagation();
              board.openNoteEditor(nodeId, note.id);
            }}
          >
            <Pencil size={12} />
          </button>
          <button
            type="button"
            className="icon-btn tiny danger"
            title="删除说明节点"
            onClick={(event) => {
              event.stopPropagation();
              board.removeNote(note.id);
            }}
          >
            <Trash2 size={12} />
          </button>
        </span>
      </div>
      {note.content.kind === 'text' ? (
        <div className="note-card-text">{note.content.text}</div>
      ) : (
        <ol className="note-card-steps">
          {note.content.steps.map((step) => (
            <li key={step.id}>{step.text}</li>
          ))}
        </ol>
      )}
    </article>
  );
}
