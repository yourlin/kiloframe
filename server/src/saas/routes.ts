// HTTP routes for external generation services (registered only when this module is present). All behind login; the
// server binds 127.0.0.1 by default (config.ts HOST). Keys are never returned, only whether one is set and its last 4.
import type { FastifyInstance } from 'fastify';
import { requireAdmin, requireUser } from '../auth.ts';
import { setNodeEstimator } from '../cost.ts';
import { CATALOG, estimateNode, sourcesFor, vendorStatus, type GenKind } from './index.ts';

export function registerSaasRoutes(app: FastifyInstance) {
  setNodeEstimator(estimateNode);
  /** Sources a node of this kind can use (models whose vendor has a key) */
  app.get('/api/gen-sources', { preHandler: requireUser }, async (req) => {
    const kind = String((req.query as { kind?: string }).kind ?? '') as GenKind;
    return { sources: ['image', 'video', 'music'].includes(kind) ? await sourcesFor(kind) : [] };
  });
  /** Deploy page "External services": vendors, key status and the full catalog */
  app.get('/api/saas/status', { preHandler: requireAdmin }, async () => ({
    vendors: await vendorStatus(),
    models: Object.entries(CATALOG).map(([id, m]) => ({
      id,
      kind: m.kind,
      label: m.label,
      provider: m.provider,
      vendor: m.vendor,
      price: m.price,
      notes: m.notes ?? '',
    })),
  }));
}
