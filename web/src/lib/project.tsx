import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, type Project } from './api';

interface Ctx {
  projectId: string | null;
  project: Project | null;
  projects: Project[];
  setProjectId(id: string): void;
}
const ProjectCtx = createContext<Ctx>({ projectId: null, project: null, projects: [], setProjectId: () => {} });

export function ProjectProvider({ children }: { children: ReactNode }) {
  const { data: projects = [] } = useQuery({
    queryKey: ['projects'],
    queryFn: () => api<{ projects: Project[] }>('/api/projects').then((r) => r.projects),
  });
  const [projectId, setId] = useState<string | null>(() => localStorage.getItem('kiloframe.project'));
  const value = useMemo<Ctx>(
    () => ({
      projectId: projects.some((p) => p.id === projectId) ? projectId : (projects[0]?.id ?? null),
      project: projects.find((p) => p.id === projectId) ?? projects[0] ?? null,
      projects,
      setProjectId: (id) => {
        localStorage.setItem('kiloframe.project', id);
        setId(id);
      },
    }),
    [projects, projectId],
  );
  return <ProjectCtx.Provider value={value}>{children}</ProjectCtx.Provider>;
}
export const useProject = () => useContext(ProjectCtx);
