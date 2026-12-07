import { ApiError } from '../../lib/api';

export const randomSeed = () => Math.floor(Math.random() * 2 ** 31);

export function assistError(e: unknown): string {
  if (e instanceof ApiError) return e.code;
  return (e as Error)?.message ?? 'error';
}
