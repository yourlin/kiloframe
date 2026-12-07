// Optional copy of a session's workspace to S3 when the session closes (the container's disk goes away with the
// microVM). The client is injected: S3Client in the container, a fake in tests.
import fs from 'node:fs';
import path from 'node:path';
import { PutObjectCommand, type S3Client } from '@aws-sdk/client-s3';

export interface WorkspaceSync {
  /** Copy the files of `dir` for runtime session `sessionKey` */
  save(sessionKey: string, dir: string): Promise<number>;
}

export type S3Send = Pick<S3Client, 'send'>;

/** Files at s3://<bucket>/<prefix>/<sessionKey>/<path in the workspace> */
export class S3WorkspaceSync implements WorkspaceSync {
  private readonly client: S3Send;
  private readonly bucket: string;
  private readonly prefix: string;
  constructor(client: S3Send, bucket: string, prefix = 'agent-workspaces') {
    this.client = client;
    this.bucket = bucket;
    this.prefix = prefix;
  }

  async save(sessionKey: string, dir: string) {
    let n = 0;
    // shortcut: sequential single PUTs, fine for an agent workspace of text files; use multipart / a pool for big media
    for (const rel of listFiles(dir)) {
      await this.client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: `${this.prefix}/${sessionKey}/${rel}`,
          Body: fs.readFileSync(path.join(dir, ...rel.split('/'))),
        }),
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
