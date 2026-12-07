// File uploads, the same calls on this machine and in the cloud (the server says which in /api/system uploadMode):
//   multipart  POST the file to the API route, as before
//   direct     register it (POST /api/uploads), PUT it to the signed /media/... URL (S3 through CloudFront), then hand
//              the upload id to the route that uses it; an asset is made by the server's ingest, which is polled
import { api, type SystemInfo } from './api';

export type UploadPurpose = 'asset' | 'poster' | 'cover' | 'muser';
type Target = { projectId?: string; assetId?: string; taskId?: string; coverKind?: string; coverId?: string };

let mode: Promise<'multipart' | 'direct'> | null = null;
/** How this server takes uploads (asked once per page load) */
export function uploadMode() {
  mode ??= api<SystemInfo>('/api/system')
    .then((s) => (s.uploadMode === 'direct' ? ('direct' as const) : ('multipart' as const)))
    .catch(() => {
      mode = null;
      return 'multipart' as const;
    });
  return mode;
}

/** XHR (fetch has no upload progress); resolves with the parsed JSON answer */
function send(method: string, url: string, body: FormData | File, onProgress?: (p: number) => void) {
  return new Promise<any>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url);
    xhr.withCredentials = true;
    if (onProgress) xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => {
      let d: { error?: string } = {};
      try {
        d = JSON.parse(xhr.responseText || '{}');
      } catch {
        /* S3 answers XML, or nothing */
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(d);
      else reject(new Error(d.error || `HTTP ${xhr.status}`));
    };
    xhr.onerror = () => reject(new Error('network error'));
    xhr.send(body);
  });
}

/** Direct upload: register, then PUT the bytes. Resolves with the upload id the using route takes */
export async function putUpload(purpose: UploadPurpose, file: File, target: Target, onProgress?: (p: number) => void) {
  const r = await api<{ uploadId: string; url: string }>('/api/uploads', {
    body: { purpose, filename: file.name, size: file.size, ...target },
  });
  await send('PUT', r.url, file, onProgress);
  return r.uploadId;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Wait for the server's ingest of an asset upload (checks the file, makes the thumbnail) */
async function ingested(uploadId: string): Promise<string> {
  for (let i = 0; ; i++) {
    const s = await api<{ status: string; assetId?: string; error?: string }>(`/api/uploads/status?id=${encodeURIComponent(uploadId)}`);
    if (s.status === 'done' && s.assetId) return s.assetId;
    if (s.status === 'failed') throw new Error(s.error || 'upload failed');
    await sleep(i < 10 ? 1000 : 3000);
  }
}

/** Upload a file as a project asset; resolves with its asset id. `onProgress` covers the transfer (0..1) */
export async function uploadAsset(projectId: string, file: File, onProgress?: (p: number) => void): Promise<string> {
  if ((await uploadMode()) === 'direct') return ingested(await putUpload('asset', file, { projectId }, onProgress));
  const form = new FormData();
  form.append('file', file);
  const d = await send('POST', `/api/projects/${projectId}/assets/upload`, form, onProgress);
  if (!d.assetId) throw new Error(d.error || 'upload failed');
  return d.assetId as string;
}

/** Upload a custom video cover; resolves with the route's answer ({ posterV, thumbUrl }) */
export async function uploadPoster(assetId: string, file: File) {
  if ((await uploadMode()) === 'direct')
    return api(`/api/assets/${assetId}/poster`, { body: { uploadId: await putUpload('poster', file, { assetId }) } });
  const form = new FormData();
  form.append('file', file);
  return send('POST', `/api/assets/${assetId}/poster`, form);
}

/** Upload a workflow / template cover image */
export async function uploadCover(kind: string, id: string, file: File) {
  const url = `/api/workflow-covers/${kind}/${encodeURIComponent(id)}`;
  if ((await uploadMode()) === 'direct')
    return api(url, { method: 'PUT', body: { uploadId: await putUpload('cover', file, { coverKind: kind, coverId: id }) } });
  const form = new FormData();
  form.append('image', file);
  return api(url, { method: 'PUT', form });
}

/** The JSON body that hands an edited muser project to its route: the text here, an upload id in the cloud */
export async function muserBody(taskId: string, file: File): Promise<{ text: string } | { uploadId: string }> {
  if ((await uploadMode()) === 'direct') return { uploadId: await putUpload('muser', file, { taskId }) };
  return { text: await file.text() };
}
