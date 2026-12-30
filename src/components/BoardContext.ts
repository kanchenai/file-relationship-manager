import { createContext, useContext } from 'react';

export interface BoardActions {
  /** Current search query, used to highlight matching nodes. */
  query: string;
  editingNodeId: string | null;
  editingContentNodeId: string | null;
  editingEdgeId: string | null;
  renamingNodeId: string | null;
  selectedNoteId: number | null;
  startEditingDescription(nodeId: string): void;
  stopEditingDescription(): void;
  updateDescription(nodeId: string, description: string): void;
  startEditingContent(nodeId: string): void;
  stopEditingContent(): void;
  updateContent(nodeId: string, content: string): void;
  startRenamingNode(nodeId: string): void;
  stopRenamingNode(): void;
  updateNodeName(nodeId: string, name: string): void;
  resizeImageNode(nodeId: string, width: number): void;
  hasChildren(nodeId: string): boolean;
  descendantCount(nodeId: string): number;
  toggleCollapsed(nodeId: string): void;
  noteCount(nodeId: string): number;
  openNoteEditor(nodeId: string | null, noteId?: number): void;
  removeNote(noteId: number): void;
  startEditingEdgeLabel(edgeId: string): void;
  stopEditingEdgeLabel(): void;
  updateEdgeLabel(edgeId: string, label: string): void;
  clearSelection(): void;
  selectNote(noteId: number | null): void;
  previewNode(nodeId: string): void;
  openNodeMenu(nodeId: string, clientX: number, clientY: number): void;
  openNoteMenu(noteId: number, clientX: number, clientY: number): void;
  openEdgeMenu(edgeId: string, clientX: number, clientY: number): void;
  openPaneMenu(clientX: number, clientY: number): void;
}

export const BoardContext = createContext<BoardActions | null>(null);

export function useBoard(): BoardActions {
  const context = useContext(BoardContext);
  if (!context) throw new Error('useBoard 必须在 BoardContext.Provider 内使用');
  return context;
}
