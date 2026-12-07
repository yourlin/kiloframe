// Media URLs for JSON that names assets only by id (a node's MediaRef outputs, an input node's chosen asset, a project
// cover, a film version): returned next to it as `mediaUrls: { [assetId]: { url, downloadUrl, thumbUrl } }`, so the web
// app loads /media/... (CloudFront in the cloud) instead of asking the API for the file. Only assets of the given project.
import { repo } from './repo/index.ts';
import { assetMediaUrls } from './media.ts';

export type MediaUrls = Record<string, { url: string | null; downloadUrl: string | null; thumbUrl: string | null }>;

/** Keys that hold an asset id: assetId (MediaRef, input node params), filmAssetId, coverAssetId */
const ID_KEY = /^(assetId|[a-z]+AssetId)$/;

/** The asset ids a JSON value names (any depth) */
export function assetIdsIn(value: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(value)) for (const v of value) assetIdsIn(v, out);
  else if (value && typeof value === 'object')
    for (const [k, v] of Object.entries(value)) {
      if (typeof v === 'string' && v && ID_KEY.test(k)) out.add(v);
      else if (v && typeof v === 'object') assetIdsIn(v, out);
    }
  return out;
}

/** Media URLs of the project's assets among `ids` (others are left out) */
export async function mediaUrlsFor(projectId: string, ids: Iterable<string>): Promise<MediaUrls> {
  const list = [...ids];
  if (!list.length) return {};
  const out: MediaUrls = {};
  for (const a of await repo.assets.getMany(projectId, list)) {
    const u = assetMediaUrls(a);
    if (u.url || u.thumbUrl) out[a.id] = { url: u.url, downloadUrl: u.downloadUrl, thumbUrl: u.thumbUrl };
  }
  return out;
}

/** Media URLs of every asset of the project a JSON value names */
export const mediaUrlsIn = (projectId: string, value: unknown) => mediaUrlsFor(projectId, assetIdsIn(value));
