import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';

/** Third-party instruments / effects muser may use on this machine (none when plugins are off or the music module is absent) */
export function useMusicPlugins() {
  const { data } = useQuery({
    queryKey: ['music-plugins'],
    queryFn: () => api<{ enabled: boolean; instruments: number; effects: number }>('/api/motion/music/plugins'),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const instruments = data?.enabled ? data.instruments : 0;
  const effects = data?.enabled ? data.effects : 0;
  return { instruments, effects, any: instruments + effects > 0 };
}
