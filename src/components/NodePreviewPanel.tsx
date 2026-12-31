import { invoke } from '@tauri-apps/api/core';
import { Button } from '@blueprintjs/core';
import {
  Box,
  Copy,
  ExternalLink,
  FileText,
  Layers,
  Link2,
  Pencil,
  Plus,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useImageDataUrl } from '../hooks/useImageDataUrl';
import { isImageExtension, isTextPreviewExtension } from '../lib/fileKind';
import type { FileFlowNode, LinkFlowEdge } from '../lib/flow';
import type { NoteEdgeRecord, NoteRecord, NodeVersionRecord } from '../lib/types';
import { useBoard } from './BoardContext';
import { FileKindIcon } from './FileKindIcon';

interface NodePreviewPanelProps {
  node: FileFlowNode;
  nodes: FileFlowNode[];
  edges: LinkFlowEdge[];
  noteEdges: NoteEdgeRecord[];
  notes: NoteRecord[];
  versions: NodeVersionRecord[];
  onOpenVersionManager(): void;
}

interface TextFilePreview {
  content: string;
  truncated: boolean;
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
  onOpenVersionManager,
}: NodePreviewPanelProps) {
  const board = useBoard();
  const record = node.data.record;
  const isTextContent = record.isText;
  const isLink = record.isLink;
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
  const meta = isLink
    ? '链接节点'
    : isTextContent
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
            {isLink ? (
              <Link2 size={17} />
            ) : isTextContent ? (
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
        {isDiskFile && (
          <div className="node-preview-version-bar">
            <Button
              variant="outlined"
              size="small"
              className="node-preview-version-manage"
              icon={<Layers size={13} />}
              onClick={onOpenVersionManager}
              aria-haspopup="dialog"
              title="管理版本文件"
            >
              版本管理
            </Button>
            <span className="node-preview-version-count">
              {versions.length} 个版本文件
            </span>
          </div>
        )}
        {isDiskFile && (
          <div className="node-preview-file-actions">
            <button
              type="button"
              className="ghost-btn node-preview-action-btn"
              onClick={() => board.openNodeExternally(node.id)}
              title="使用系统默认应用打开"
            >
              <ExternalLink size={12} />
              默认应用
            </button>
            <button
              type="button"
              className="ghost-btn node-preview-action-btn"
              onClick={() => board.openNodeInTerminal(node.id)}
              title="在文件所在目录打开终端"
            >
              <Terminal size={12} />
              终端
            </button>
            <button
              type="button"
              className="ghost-btn node-preview-action-btn"
              onClick={() => board.copyText(record.path, '路径')}
              title="复制绝对路径"
            >
              <Copy size={12} />
              复制路径
            </button>
          </div>
        )}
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
        <CodePreview path={record.path} content={textPreview.content} />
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

function CodePreview({ path, content }: { path: string; content: string }) {
  const board = useBoard();
  if (!content) {
    return <div className="node-preview-code-empty">（空文件）</div>;
  }
  const lines = content.split(/\r?\n/);
  return (
    <div className="node-preview-code" aria-label="代码预览">
      {lines.map((line, index) => {
        const lineNumber = index + 1;
        return (
          <div className="node-preview-code-line" key={lineNumber}>
            <button
              type="button"
              className="node-preview-code-line-number"
              title={`复制 ${path}:${lineNumber}`}
              aria-label={`复制第 ${lineNumber} 行路径`}
              onClick={() => board.copyText(`${path}:${lineNumber}`, '行号')}
            >
              {lineNumber}
            </button>
            <span className="node-preview-code-text">{line || ' '}</span>
          </div>
        );
      })}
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
  const isLink = node.data.record.isLink;
  return (
    <div className="node-preview-text-content">
      {content || (
        <span className="description-placeholder">
          {isLink
            ? '暂无链接地址。双击画布上的链接节点可编辑地址。'
            : '暂无内容。双击画布上的文本节点可编辑内容。'}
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
