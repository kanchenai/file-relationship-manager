import { invoke } from '@tauri-apps/api/core';
import { FileSearch, LoaderCircle, Search, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { FileSearchHit } from '../lib/fileSearch';

interface FileContentSearchDialogProps {
  root: string;
  onPick(hit: FileSearchHit): void;
  onClose(): void;
}

function highlightMatch(text: string, query: string) {
  const needle = query.trim();
  if (!needle) return text;
  const index = text.toLowerCase().indexOf(needle.toLowerCase());
  if (index < 0) return text;
  return (
    <>
      {text.slice(0, index)}
      <mark>{text.slice(index, index + needle.length)}</mark>
      {text.slice(index + needle.length)}
    </>
  );
}

export function FileContentSearchDialog({
  root,
  onPick,
  onClose,
}: FileContentSearchDialogProps) {
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<FileSearchHit[]>([]);
  const [searched, setSearched] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setHits([]);
      setSearched('');
      setError(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    const timer = window.setTimeout(() => {
      invoke<FileSearchHit[]>('search_file_contents', {
        root,
        query: trimmed,
        limit: 100,
      })
        .then((results) => {
          if (cancelled) return;
          setHits(results);
          setSearched(trimmed);
        })
        .catch((searchError: unknown) => {
          if (cancelled) return;
          setHits([]);
          setSearched(trimmed);
          setError(String(searchError));
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, root]);

  return createPortal(
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        className="modal file-search-modal"
        role="dialog"
        aria-label="搜索文件内容"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="modal-header">
          <h2>
            <FileSearch size={16} />
            搜索文件内容
          </h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            title="关闭"
            aria-label="关闭文件内容搜索"
          >
            <X size={18} />
          </button>
        </div>
        <div className="file-search-bar">
          <Search size={15} />
          <input
            ref={inputRef}
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索项目文件内容，至少 2 个字符…"
          />
        </div>
        <div className="file-search-hint">
          搜索项目目录中的代码和文本文件；点击结果会在画布上定位文件。
        </div>
        <div className="file-search-results">
          {loading ? (
            <div className="file-search-state">
              <LoaderCircle size={16} className="spin" />
              正在搜索…
            </div>
          ) : error ? (
            <div className="file-search-state is-error">搜索失败：{error}</div>
          ) : query.trim().length < 2 ? (
            <div className="file-search-state">输入至少 2 个字符开始搜索。</div>
          ) : hits.length === 0 ? (
            <div className="file-search-state">没有匹配内容。</div>
          ) : (
            <>
              <div className="file-search-count">
                找到 {hits.length} 处匹配
                {hits.length >= 100 ? '（仅显示前 100 条）' : ''}
              </div>
              {hits.map((hit) => (
                <button
                  type="button"
                  className="file-search-hit"
                  key={`${hit.path}:${hit.line}`}
                  onClick={() => {
                    onPick(hit);
                    onClose();
                  }}
                  title={hit.path}
                >
                  <span className="file-search-hit-head">
                    <span className="file-search-hit-name">{hit.name}</span>
                    <span className="file-search-hit-line">:{hit.line}</span>
                    <span className="file-search-hit-path">{hit.relativePath}</span>
                  </span>
                  <span className="file-search-hit-text">
                    {highlightMatch(hit.text, searched)}
                  </span>
                </button>
              ))}
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
