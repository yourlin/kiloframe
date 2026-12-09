import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useStudioEvent } from './events';
import { api } from './api';
import type { ModuleKind } from '@kiloframe/shared';

export interface CloudJob {
  id: string;
  kind: 'prepare' | 'deploy' | 'delete' | 'adopt';
  module?: ModuleKind;
  status: 'running' | 'succeeded' | 'failed';
  steps: { key: string; status: string }[];
  logs: string[];
  params?: Record<string, any>;
  error?: string;
  hint?: string;
  logUrl?: string;
  startedAt: number;
  finishedAt?: number;
}
export interface DeploymentStatus {
  state: 'none' | 'ok' | 'error' | 'found';
  name?: string;
  status?: string;
  instances?: number;
  failureReason?: string;
  error?: string;
  /** Cloud: every Kiloframe Endpoint of the module that is not connected yet, each adoptable */
  candidates?: { name: string; status: string }[];
}

export function useCloudJobs() {
  const qc = useQueryClient();
  const jobs = useQuery({
    queryKey: ['deployJobs'],
    queryFn: () => api<{ jobs: CloudJob[] }>('/api/deploy/jobs').then((result) => result.jobs),
    refetchInterval: (query) => (query.state.data?.some((job) => job.status === 'running') ? 5000 : false),
  });
  const runningIds = (jobs.data ?? [])
    .filter((job) => job.status === 'running')
    .map((job) => job.id)
    .join(',');
  useEffect(() => {
    qc.invalidateQueries({ queryKey: ['settings'] });
    qc.invalidateQueries({ queryKey: ['deployStatus'] });
    qc.invalidateQueries({ queryKey: ['system'] });
  }, [runningIds, qc]);
  useStudioEvent(
    'deploy',
    (job: CloudJob) => {
      qc.setQueryData<CloudJob[]>(['deployJobs'], (list = []) => [job, ...list.filter((item) => item.id !== job.id)]);
      if (job.status !== 'running') {
        qc.invalidateQueries({ queryKey: ['settings'] });
        qc.invalidateQueries({ queryKey: ['deployStatus'] });
        qc.invalidateQueries({ queryKey: ['system'] });
      }
    },
    [],
  );
  return jobs;
}
