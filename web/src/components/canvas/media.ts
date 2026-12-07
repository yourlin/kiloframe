import type { MediaRef, NodeRunState } from '@kiloframe/shared';

/** MediaRef in run outputs (image / video / audio) */
export const isMedia = (x: unknown): x is MediaRef =>
  !!x && typeof x === 'object' && typeof (x as MediaRef).assetId === 'string' && typeof (x as MediaRef).kind === 'string';

/** All media in a node's outputs (de-duplicated; e.g. an images array + a single image) */
export function outputMedia(outputs?: Record<string, unknown>): MediaRef[] {
  const seen = new Set<string>();
  const out: MediaRef[] = [];
  const push = (m: unknown) => {
    if (isMedia(m) && !seen.has(m.assetId)) {
      seen.add(m.assetId);
      out.push(m);
    }
  };
  for (const v of Object.values(outputs ?? {})) {
    if (Array.isArray(v)) v.forEach(push);
    else push(v);
  }
  return out;
}

/** Text in a node's outputs (prefers the non-JSON part, e.g. a storyboard node's shot list) */
export function outputText(outputs?: Record<string, unknown>): string | undefined {
  const texts = Object.values(outputs ?? {}).filter((v): v is string => typeof v === 'string' && v.trim() !== '');
  return texts.find((s) => !/^\s*[[{]/.test(s)) ?? texts[0];
}

const INPUT_KIND: Record<string, MediaRef['kind']> = { 'input.image': 'image', 'input.video': 'video', 'input.audio': 'audio' };

/** Media to show for a node: run outputs first; an asset node that has not run shows its selected asset */
export function nodeMedia(type: string, params: Record<string, unknown>, run?: NodeRunState): MediaRef[] {
  const m = outputMedia(run?.outputs);
  if (m.length) return m;
  const kind = INPUT_KIND[type];
  if (kind && typeof params.assetId === 'string' && params.assetId) return [{ assetId: params.assetId, kind, name: '' }];
  return [];
}

/** Output port for a media item (the output with the same value, else the first port of that type) */
export function portOfMedia(outputs: Record<string, unknown> | undefined, m: MediaRef): string | undefined {
  for (const [k, v] of Object.entries(outputs ?? {})) if (isMedia(v) && v.assetId === m.assetId) return k;
  return undefined;
}

export interface Mark {
  x: number;
  y: number;
}

/** Position of a marker within the frame (3×3 grid) */
export function markPos(m: Mark) {
  const r = m.y < 33.4 ? 't' : m.y < 66.7 ? 'm' : 'b';
  const c = m.x < 33.4 ? 'l' : m.x < 66.7 ? 'c' : 'r';
  return `${r}${c}`;
}
