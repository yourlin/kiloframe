import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';

export interface MotionStyleInfo {
  id: string;
  name: string;
  cat?: string;
  summary?: string;
  fit?: string;
  kit: string;
  demos: { id: string; title: string; seconds: number }[];
}

export function useMotionStyles() {
  return useQuery({
    queryKey: ['motion-styles'],
    queryFn: () => api<{ styles: MotionStyleInfo[] }>('/api/motion/styles').then((r) => r.styles),
    staleTime: 600_000,
    retry: false,
  });
}
