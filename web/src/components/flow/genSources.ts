import { useQuery } from '@tanstack/react-query';
import type { ParamSpec } from '@kiloframe/shared';
import { api } from '../../lib/api';

export interface GenSource {
  id: string;
  label: string;
  vendor: string;
  price: { unit: string; usd: number };
  notes: string;
}

export const kindOf = (spec: ParamSpec) => spec.optionsFrom?.split(':')[1] ?? '';

/** Other sources for a generation node (external services, when that optional module is installed); [] otherwise */
export function useGenSources(kind: string) {
  return useQuery({
    queryKey: ['gen-sources', kind],
    queryFn: () =>
      api<{ sources: GenSource[] }>(`/api/gen-sources?kind=${kind}`)
        .then((r) => r.sources)
        .catch(() => [] as GenSource[]),
    enabled: !!kind,
    retry: false,
    staleTime: 60_000,
  });
}

/** Hide the "source" param when there is nothing to choose besides the studio's own endpoint */
export function useHiddenParam() {
  const image = useGenSources('image').data ?? [];
  const video = useGenSources('video').data ?? [];
  const music = useGenSources('music').data ?? [];
  const has: Record<string, boolean> = { image: image.length > 0, video: video.length > 0, music: music.length > 0 };
  return (spec: ParamSpec) => !!spec.optionsFrom?.startsWith('gen-sources:') && !has[kindOf(spec)];
}
