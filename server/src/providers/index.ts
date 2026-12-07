import type { ModuleKind } from '@kiloframe/shared';
import { getSettings } from '../settings.ts';
import { mockProvider } from './mock.ts';
import { sagemakerProvider } from './sagemaker.ts';
import type { GenerationProvider } from './types.ts';

export function providerFor(module: ModuleKind, override?: string): GenerationProvider {
  const kind = override ?? getSettings().modules[module].provider;
  return kind === 'sagemaker' ? sagemakerProvider : mockProvider;
}

/** One FIFO semaphore per (module x provider) so the Endpoint queue is not flooded. */
const active = new Map<string, number>();
const waiting = new Map<string, (() => void)[]>();
const limit = (key: string) => (key.endsWith(':mock') ? 3 : Math.max(1, getSettings().aws.maxConcurrentInvocations));

export async function acquireSlot(module: ModuleKind, p: GenerationProvider, signal: AbortSignal): Promise<() => void> {
  const key = `${module}:${p.kind}`;
  const take = () => active.set(key, (active.get(key) ?? 0) + 1);
  const release = () => {
    active.set(key, (active.get(key) ?? 1) - 1);
    waiting.get(key)?.shift()?.();
  };
  if ((active.get(key) ?? 0) < limit(key)) {
    take();
    return release;
  }
  await new Promise<void>((resolve, reject) => {
    const q = waiting.get(key) ?? [];
    waiting.set(key, q);
    const go = () => {
      signal.removeEventListener('abort', ab);
      take();
      resolve();
    };
    const ab = () => {
      const i = q.indexOf(go);
      if (i >= 0) q.splice(i, 1);
      reject(new Error('cancelled'));
    };
    q.push(go);
    signal.addEventListener('abort', ab, { once: true });
  });
  return release;
}
