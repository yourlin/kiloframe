import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  api,
  apiPages,
  ApiError,
  type Asset,
  type AuthConfig,
  type Project,
  type SystemInfo,
  type Task,
  type User,
  type Workflow,
  type Template,
  type Notice,
} from './api';
import { useProject } from './project';
import { registerModels, type ModelCatalogExtension } from '@kiloframe/shared';

/** Only a 401 counts as signed out; network errors such as a server restart are retried automatically */
export const useMe = () =>
  useQuery({
    queryKey: ['me'],
    queryFn: () => api<{ user: User }>('/api/auth/me').then((r) => r.user),
    staleTime: 60_000,
    retry: (n, e) => !(e instanceof ApiError && e.status === 401) && n < 8,
    retryDelay: (n) => Math.min(500 * 2 ** n, 4000),
  });
/** Sign-in kind; does not change while the page is open */
export const useAuthConfig = () =>
  useQuery({ queryKey: ['auth-config'], queryFn: () => api<AuthConfig>('/api/auth/config'), staleTime: Infinity });
/** Cognito owns accounts (cloud): no password sign-in, password changes or local account management */
export const useCognitoAccounts = () => useAuthConfig().data?.kind === 'cognito';
export const useSystem = () => useQuery({ queryKey: ['system'], queryFn: () => api<SystemInfo>('/api/system'), staleTime: 30_000 });
export const useProjects = () =>
  useQuery({ queryKey: ['projects'], queryFn: () => api<{ projects: Project[] }>('/api/projects').then((r) => r.projects) });
export const useTemplates = () =>
  useQuery({
    queryKey: ['templates'],
    queryFn: () => api<{ templates: Template[] }>('/api/workflow-templates').then((r) => r.templates),
    staleTime: Infinity,
  });

export function useTasks(filter: { module?: string; status?: string; workflowId?: string; withChats?: number; limit?: number } = {}) {
  const { projectId } = useProject();
  const qs = new URLSearchParams(
    Object.entries(filter)
      .filter(([, v]) => v !== undefined && v !== '')
      .map(([k, v]) => [k, String(v)]),
  ).toString();
  return useQuery({
    queryKey: ['tasks', projectId, qs],
    enabled: !!projectId,
    queryFn: () => apiPages<Task>(`/api/projects/${projectId}/tasks?${qs}`, 'tasks') as Promise<{ tasks: Task[] }>,
    select: (d) => d.tasks,
  });
}
export const useTask = (id?: string | null) =>
  useQuery({ queryKey: ['task', id], enabled: !!id, queryFn: () => api<{ task: Task }>(`/api/tasks/${id}`).then((r) => r.task) });

export function useAssets(filter: { kind?: string; favorite?: boolean; q?: string } = {}) {
  const { projectId } = useProject();
  const qs = new URLSearchParams({
    ...(filter.kind ? { kind: filter.kind } : {}),
    ...(filter.favorite ? { favorite: '1' } : {}),
    ...(filter.q ? { q: filter.q } : {}),
  }).toString();
  return useQuery({
    queryKey: ['assets', projectId, qs],
    enabled: !!projectId,
    queryFn: () => apiPages<Asset>(`/api/projects/${projectId}/assets?${qs}`, 'assets').then((r) => r.assets),
  });
}
export const useTaskAssets = (taskId?: string, enabled = true) =>
  useQuery({
    queryKey: ['assets', 'task', taskId],
    enabled: !!taskId && enabled,
    queryFn: () => apiPages<Asset>(`/api/tasks/${taskId}/assets`, 'assets').then((r) => r.assets),
  });

export function useWorkflows() {
  const { projectId } = useProject();
  return useQuery({
    queryKey: ['workflows', projectId],
    enabled: !!projectId,
    queryFn: () => apiPages<Workflow>(`/api/projects/${projectId}/workflows`, 'workflows').then((r) => r.workflows),
  });
}
export const useNotifications = () =>
  useQuery({ queryKey: ['notifications'], queryFn: () => api<{ notifications: Notice[]; unread: number }>('/api/notifications') });

/** Quick generate from a module: POST /api/projects/:pid/generate */
export function useGenerate() {
  const { projectId } = useProject();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown> & { module: 'image' | 'video' | 'music' }) =>
      api<{ taskId: string }>(`/api/projects/${projectId}/generate`, { body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tasks'] }),
  });
}

/** Local Agent writing assist: kind = lyrics | music_style | image_prompt | video_director */
export function useAssist() {
  const { projectId } = useProject();
  return useMutation({
    mutationFn: (body: Record<string, unknown> & { kind: string; input: string }) =>
      api<{ text: string }>(`/api/projects/${projectId}/assist`, { body }).then((r) => r.text),
  });
}

/**
 * Models from the local YAML (config/models.local.yaml): fetched after login and merged into the model catalog.
 * Returns true once merged (or there is no local config), so pages that depend on the model catalog can render.
 */
export function useModelCatalog(enabled: boolean) {
  const q = useQuery({
    queryKey: ['modelCatalog'],
    enabled,
    staleTime: Infinity,
    queryFn: async () => {
      const r = await api<ModelCatalogExtension>('/api/model-catalog');
      registerModels(r);
      return true;
    },
  });
  return q.isSuccess || q.isError;
}

/** The whole text of a text asset: inline, or (long texts) loaded from its textUrl; the summary until it arrives */
export function useAssetText(asset: Pick<Asset, 'text' | 'textUrl'>): string {
  const q = useQuery({
    queryKey: ['asset-text', asset.textUrl],
    queryFn: async () => {
      const r = await fetch(asset.textUrl!, { credentials: 'same-origin' });
      if (!r.ok) throw new ApiError(r.status, `HTTP ${r.status}`);
      return r.text();
    },
    enabled: !!asset.textUrl,
    staleTime: Infinity,
  });
  return q.data ?? asset.text ?? '';
}
