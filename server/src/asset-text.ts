// Text of text assets (scripts, lyrics, subtitles, agent output). Up to TEXT_INLINE_MAX bytes it stays in the row
// (text_content). Longer, the whole text is a blob of the project (p/<projectId>/texts/<assetId>/text.txt, served
// under /media like other files) and the row keeps only the first TEXT_SUMMARY_CHARS characters plus meta.textBlob:
// lists stay small (an API response is at most 1 MB behind the ALB; a DynamoDB item 400 KB). Rows from before keep
// their text inline whatever its size and read as before.
import fs from 'node:fs';
import { blobs, parseProjectKey } from './blob.ts';
import { json } from './repo/index.ts';

export const TEXT_INLINE_MAX = 4096;
export const TEXT_SUMMARY_CHARS = 200;

export const assetTextKey = (projectId: string, assetId: string) => `p/${projectId}/texts/${assetId}/text.txt`;

/** What to store for a new asset's text: the row's text_content and the meta keys to add ({} when it stays inline) */
export async function storeAssetText(
  projectId: string,
  assetId: string,
  text: string,
): Promise<{ text_content: string; meta: Record<string, unknown> }> {
  if (Buffer.byteLength(text) <= TEXT_INLINE_MAX) return { text_content: text, meta: {} };
  const key = assetTextKey(projectId, assetId);
  await blobs.put(key, text);
  return { text_content: [...text].slice(0, TEXT_SUMMARY_CHARS).join(''), meta: { textBlob: key, textLength: text.length } };
}

type TextRow = { project_id: string; text_content: string | null; meta_json: string | null };

/** The blob key of a row's full text, when it is one of this project's blobs */
function blobKeyOf(a: Pick<TextRow, 'project_id' | 'meta_json'>): string | null {
  const key = json<{ textBlob?: unknown }>(a.meta_json, {}).textBlob;
  return typeof key === 'string' && parseProjectKey(key)?.projectId === a.project_id ? key : null;
}

/** The whole text of an asset (blob or inline); the inline summary when the blob is missing */
export async function assetText(a: TextRow): Promise<string | null> {
  const key = blobKeyOf(a);
  if (!key) return a.text_content;
  try {
    // The local store returns the file itself; the S3 store downloads it into its cache first
    return await fs.promises.readFile(await blobs.localPath(key), 'utf8');
  } catch {
    return a.text_content;
  }
}

/** For asset JSON: `text` (all of it, or the summary) and, when the full text is a blob, its media URL */
export function assetTextView(a: TextRow): { text: string | null; textUrl: string | null } {
  const key = blobKeyOf(a);
  return { text: a.text_content, textUrl: key ? blobs.url(key) : null };
}

/** Remove an asset's text blob (deleting the asset) */
export async function removeAssetText(a: Pick<TextRow, 'project_id' | 'meta_json'>) {
  const key = blobKeyOf(a);
  if (key) await blobs.delete(key);
}
