import type { ModuleKind } from '@kiloframe/shared';
import { getSettings } from '../settings.ts';
import { mockProvider } from './mock.ts';
import { sagemakerProvider } from './sagemaker.ts';
import type { GenerationProvider } from './types.ts';
import { semaphore } from '../semaphore.ts';

export function providerFor(module: ModuleKind, override?: string): GenerationProvider {
  const kind = override ?? getSettings().modules[module].provider;
  return kind === 'sagemaker' ? sagemakerProvider : mockProvider;
}

/** One FIFO semaphore per (module x provider) so the Endpoint queue is not flooded. */
const limit = (key: string) => (key.endsWith(':mock') ? 3 : Math.max(1, getSettings().aws.maxConcurrentInvocations));

export function acquireSlot(module: ModuleKind, p: GenerationProvider, signal: AbortSignal): Promise<() => void> {
  const key = `endpoint:${module}:${p.kind}`; // one namespace with the SaaS caps (saas:...)
  return semaphore.acquire(key, limit(key), signal);
}
