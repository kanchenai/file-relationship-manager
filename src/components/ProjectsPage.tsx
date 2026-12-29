import { confirm, open } from '@tauri-apps/plugin-dialog';
import { FolderOpen, FolderPlus, LoaderCircle, Pencil, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { openDatabase } from '../db/database';
import { createProject, deleteProject, listProjects, renameProject } from '../db/repositories';
import { basename } from '../lib/paths';
import type { ProjectSummary } from '../lib/types';
import { useToast } from './Toast';

const timeFormatter = new Intl.DateTimeFormat('zh-CN', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

function formatTime(timestamp: number): string {
  return timeFormatter.format(new Date(timestamp));
}

interface ProjectsPageProps {
  onOpen(projectId: number): void;
}

export function ProjectsPage({ onOpen }: ProjectsPageProps) {
  const toast = useToast();
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [nameDraft, setNameDraft] = useState('');
  const cancelRenameRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const db = await openDatabase();
        const rows = await listProjects(db);
        if (!cancelled) setProjects(rows);
      } catch (error) {
        if (!cancelled) toast.push(`读取项目列表失败：${String(error)}`, 'error');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function addProject() {
    if (adding) return;
    setAdding(true);
    try {
      const folder = await open({
        directory: true,
        multiple: false,
        title: '选择一个项目文件夹',
      });
      if (typeof folder !== 'string') return;
      const db = await openDatabase();
      const created = await createProject(
        db,
        basename(folder) || '未命名项目',
        folder,
        Date.now(),
      );
      onOpen(created.id);
    } catch (error) {
      toast.push(`添加项目失败：${String(error)}`, 'error');
    } finally {
      setAdding(false);
    }
  }

  function startRename(project: ProjectSummary) {
    cancelRenameRef.current = false;
    setEditingId(project.id);
    setNameDraft(project.name);
  }

  async function commitRename(project: ProjectSummary) {
    if (cancelRenameRef.current) {
      cancelRenameRef.current = false;
      return;
    }
    const name = nameDraft.trim() || project.name;
    setEditingId(null);
    if (name === project.name) return;
    try {
      const db = await openDatabase();
      await renameProject(db, project.id, name, Date.now());
      setProjects((previous) =>
        previous.map((item) => (item.id === project.id ? { ...item, name } : item)),
      );
    } catch (error) {
      toast.push(`重命名失败：${String(error)}`, 'error');
      setNameDraft(project.name);
    }
  }

  async function removeProject(project: ProjectSummary) {
    const confirmed = await confirm(
      `确定删除项目「${project.name}」吗？\n只删除应用内的画布与记录，不会删除磁盘上的文件。`,
      { title: '删除项目', kind: 'warning', okLabel: '删除', cancelLabel: '取消' },
    );
    if (!confirmed) return;
    try {
      const db = await openDatabase();
      await deleteProject(db, project.id);
      setProjects((previous) => previous.filter((item) => item.id !== project.id));
    } catch (error) {
      toast.push(`删除项目失败：${String(error)}`, 'error');
    }
  }

  return (
    <div className="projects-page">
      <header className="projects-header">
        <div>
          <h1>项目画板</h1>
          <p className="subtitle">把项目文件放到一张画布上，用说明和连线记录它们之间的关系</p>
        </div>
        <button
          className="primary-btn"
          onClick={() => void addProject()}
          disabled={adding}
          title="选择一个文件夹创建项目"
        >
          {adding ? <LoaderCircle size={16} className="spin" /> : <FolderPlus size={16} />}
          添加项目
        </button>
      </header>

      {loading ? (
        <div className="editor-state">
          <LoaderCircle size={20} className="spin" />
          <span>正在加载项目…</span>
        </div>
      ) : projects.length === 0 ? (
        <div className="empty-state">
          <FolderOpen size={34} />
          <p className="empty-title">还没有项目</p>
          <p className="empty-hint">
            选择一个文件夹开始。同一个文件夹可以添加多次，每次都是一个独立的项目。
          </p>
          <button className="primary-btn" onClick={() => void addProject()} disabled={adding}>
            <FolderPlus size={16} />
            选择文件夹
          </button>
        </div>
      ) : (
        <div className="project-grid">
          {projects.map((project) => (
            <article
              key={project.id}
              className="project-card"
              onClick={() => {
                if (editingId !== project.id) onOpen(project.id);
              }}
            >
              <div className="project-card-head">
                <FolderOpen size={18} />
                {editingId === project.id ? (
                  <input
                    autoFocus
                    className="card-name-input"
                    value={nameDraft}
                    onClick={(event) => event.stopPropagation()}
                    onChange={(event) => setNameDraft(event.target.value)}
                    onBlur={() => void commitRename(project)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        void commitRename(project);
                      } else if (event.key === 'Escape') {
                        cancelRenameRef.current = true;
                        setEditingId(null);
                        setNameDraft(project.name);
                      }
                    }}
                  />
                ) : (
                  <h2 className="project-card-name" title={project.name}>
                    {project.name}
                  </h2>
                )}
                <div className="card-actions">
                  <button
                    className="icon-btn"
                    title="重命名"
                    onClick={(event) => {
                      event.stopPropagation();
                      startRename(project);
                    }}
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    className="icon-btn"
                    title="删除项目（只删应用记录）"
                    onClick={(event) => {
                      event.stopPropagation();
                      void removeProject(project);
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
              <div className="project-card-path" title={project.rootPath}>
                {project.rootPath}
              </div>
              <div className="project-card-meta">
                <span>{project.nodeCount} 个节点</span>
                <span>更新于 {formatTime(project.updatedAt)}</span>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
