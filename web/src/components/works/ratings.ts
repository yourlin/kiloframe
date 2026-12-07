/** U12 rating (1–5 stars) data hooks: work (task) / node result (asset) / canvas node (node = workflowId:nodeId) */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { useProject } from '../../lib/project';

export type RatingTarget = 'task' | 'asset' | 'node';

/** Current user's ratings in this project: Map<`${type}:${id}`, stars> */
export function useRatings(projectId?: string | null) {
  const { projectId: current } = useProject();
  const pid = projectId ?? current;
  return useQuery({
    queryKey: ['ratings', pid],
    enabled: !!pid,
    queryFn: () =>
      api<{ ratings: { targetType: RatingTarget; targetId: string; stars: number }[] }>(`/api/projects/${pid}/ratings`).then(
        (r) => new Map(r.ratings.map((x) => [`${x.targetType}:${x.targetId}`, x.stars])),
      ),
  });
}

/** Set a rating; stars = 0 clears it */
export function useSetRating() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ type, id, stars }: { type: RatingTarget; id: string; stars: number }) =>
      api(`/api/ratings/${type}/${encodeURIComponent(id)}`, { method: 'PUT', body: { stars } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ratings'] });
      qc.invalidateQueries({ queryKey: ['asset-history'] });
    },
  });
}
