import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';

export interface SaasStatus {
  vendors: { id: string; label: string; env: string; configured: boolean; hint: string | null; baseUrl: string | null; models: number }[];
  models: {
    id: string;
    kind: 'image' | 'video' | 'music';
    label: string;
    provider: string;
    vendor: string;
    price: { unit: string; usd: number };
    notes: string;
  }[];
}

/** External generation services (optional module): null when not installed */
export function useSaasStatus() {
  return useQuery({
    queryKey: ['saas-status'],
    queryFn: () => api<SaasStatus>('/api/saas/status').catch(() => null),
    retry: false,
    staleTime: 60_000,
  });
}
