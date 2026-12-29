import { useState } from 'react';
import { EditorPage } from './components/EditorPage';
import { ProjectsPage } from './components/ProjectsPage';
import { ToastProvider } from './components/Toast';

type View = { name: 'projects' } | { name: 'editor'; projectId: number };

export default function App() {
  const [view, setView] = useState<View>({ name: 'projects' });

  return (
    <ToastProvider>
      {view.name === 'projects' ? (
        <ProjectsPage
          onOpen={(projectId) => setView({ name: 'editor', projectId })}
        />
      ) : (
        <EditorPage
          projectId={view.projectId}
          onBack={() => setView({ name: 'projects' })}
        />
      )}
    </ToastProvider>
  );
}
