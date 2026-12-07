// SpillStore on S3 (cloud): text fields too big for a DynamoDB item, one object per item field under the repository's
// own keys (repo/<PK>/<SK>/<field>, dynamo-base.ts spillKey), in the main bucket next to media/ but outside it, so no
// CloudFront path reaches them.
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import type { SpillStore } from './dynamo-base.ts';

/** The S3 calls this store makes: the SDK client, or a fake in tests */
export interface SpillS3Client {
  send(cmd: GetObjectCommand | PutObjectCommand | DeleteObjectCommand): Promise<any>;
}

const notFound = (e: any) => e?.name === 'NoSuchKey' || e?.name === 'NotFound' || e?.$metadata?.httpStatusCode === 404;

export class S3SpillStore implements SpillStore {
  private readonly client: SpillS3Client;
  constructor(
    private readonly bucket: string,
    client?: SpillS3Client,
  ) {
    this.client = client ?? new S3Client({});
  }

  private check(key: string) {
    if (!key.startsWith('repo/')) throw new Error(`not a repository spill key: ${key}`);
    return key;
  }

  async put(key: string, text: string) {
    await this.client.send(
      new PutObjectCommand({ Bucket: this.bucket, Key: this.check(key), Body: text, ContentType: 'text/plain; charset=utf-8' }),
    );
  }

  async get(key: string) {
    try {
      const r = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: this.check(key) }));
      return (await r.Body.transformToString('utf-8')) as string;
    } catch (e) {
      if (notFound(e)) return undefined;
      throw e;
    }
  }

  async delete(key: string) {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: this.check(key) }));
  }
}
