// The project's agent workspace in S3: restored into a session's directory when the agent starts (the microVM's disk
// starts empty) and copied back after each turn and when the session closes. The client is injected: S3Client in the
// container, a fake in tests.
//
// Layout: the studio's blob store (server/src/blob.ts), key p/<projectId>/workspace/<path>, stored in S3 as
// <prefix>/<key> with prefix "media" (s3://<bucket>/media/p/<projectId>/workspace/<path>).
import fs from 'node:fs';
import path from 'node:path';
import { GetObjectCommand, ListObjectsV2Command, PutObjectCommand, type S3Client } from '@aws-sdk/client-s3';

export interface WorkspaceSync {
  /** Copy the project's stored workspace into `dir`; returns the number of files */
  restore(projectId: string, dir: string): Promise<number>;
  /** Copy the files of `dir` to the project's stored workspace; returns the number of files */
  save(projectId: string, dir: string): Promise<number>;
}

export type S3Send = Pick<S3Client, 'send'>;

/** Project ids are the studio's uid()s; anything else never becomes part of a key */
export const validProjectId = (id: unknown): id is string => typeof id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(id);

/** A relative path from a key: no empty, '.' or '..' segment, no backslash or NUL (as blob.ts validKey) */
const safeRel = (rel: string) =>
  !!rel && rel.length <= 1024 && !rel.includes('\\') && !rel.includes('\0') && rel.split('/').every((s) => s && s !== '.' && s !== '..');

export class S3WorkspaceSync implements WorkspaceSync {
  private readonly client: S3Send;
  private readonly bucket: string;
  private readonly prefix: string;
  constructor(client: S3Send, bucket: string, prefix = 'media') {
    this.client = client;
    this.bucket = bucket;
    this.prefix = prefix.replace(/\/+$/, '');
  }

  /** S3 key prefix of a project's workspace */
  base(projectId: string) {
    if (!validProjectId(projectId)) throw new Error('invalid project id');
    return `${this.prefix}/p/${projectId}/workspace/`;
  }

  async restore(projectId: string, dir: string) {
    const base = this.base(projectId);
    let n = 0;
    let token: string | undefined;
    // shortcut: sequential single GETs, fine for a workspace of text files (skills, notes); use a pool for many files
    do {
      const page = await this.client.send(new ListObjectsV2Command({ Bucket: this.bucket, Prefix: base, ContinuationToken: token }));
      for (const o of page.Contents ?? []) {
        const rel = o.Key?.slice(base.length) ?? '';
        if (!o.Key?.startsWith(base) || !safeRel(rel)) continue;
        const r = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: o.Key }));
        const file = path.join(dir, ...rel.split('/'));
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, await r.Body!.transformToByteArray());
        n++;
      }
      token = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (token);
    return n;
  }

  async save(projectId: string, dir: string) {
    const base = this.base(projectId);
    let n = 0;
    // shortcut: every file on every save, and files the agent deleted stay in S3 (another chat of the project may have
    // written them meanwhile); compare ETags / mirror deletions when workspaces grow or deletions must stick
    for (const rel of listFiles(dir)) {
      await this.client.send(
        new PutObjectCommand({ Bucket: this.bucket, Key: base + rel, Body: fs.readFileSync(path.join(dir, ...rel.split('/'))) }),
      );
      n++;
    }
    return n;
  }
}

/** Regular files under dir, as '/'-separated relative paths; symlinks are skipped so nothing outside dir is read */
export function listFiles(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string, rel: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(path.join(d, e.name), r);
      else if (e.isFile()) out.push(r);
    }
  };
  if (fs.existsSync(dir)) walk(dir, '');
  return out.sort();
}
