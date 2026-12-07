import { useQuery } from '@tanstack/react-query';
import { api } from './api';

export interface CharImage {
  id: string;
  role: 'main' | 'turnaround' | 'expressions' | 'other';
  width?: number;
  height?: number;
  /** Media URL of the image (/media/u/<userId>/characters/...), sent by the server */
  url: string | null;
}
export interface Character {
  id: string;
  name: string;
  appearance: string;
  persona: string;
  voice: string | null;
  hasVoiceSample?: boolean;
  voiceText?: string;
  images: CharImage[];
  createdAt: number;
  updatedAt: number;
}
export const charImageUrl = (im: CharImage) => im.url ?? undefined;
export const mainOf = (c: Character) => c.images.find((i) => i.role === 'main') ?? c.images[0];
export function useCharacters() {
  return useQuery({
    queryKey: ['characters'],
    queryFn: () => api<{ characters: Character[] }>('/api/characters').then((r) => r.characters),
  });
}
