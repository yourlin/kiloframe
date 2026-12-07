// In-memory S3 for tests: Head / Get / Put / Copy / Delete / ListObjectsV2 on one bucket, with ETags, LastModified,
// Content-Type and tags.
// Bodies may be Buffers, strings or streams (read in full). Missing keys fail like S3 does (NotFound / NoSuchKey, 404).
import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';

export interface FakeObject {
  body: Buffer;
  etag: string;
  lastModified: Date;
  contentType?: string;
  tagging?: string;
}

const missing = (name: string) => Object.assign(new Error(name), { name, $metadata: { httpStatusCode: 404 } });

async function bytes(body: unknown): Promise<Buffer> {
  if (Buffer.isBuffer(body)) return body;
  if (typeof body === 'string') return Buffer.from(body);
  if (body instanceof Uint8Array) return Buffer.from(body);
  const chunks: Buffer[] = [];
  for await (const c of body as AsyncIterable<Buffer>) chunks.push(Buffer.from(c));
  return Buffer.concat(chunks);
}

export class FakeS3 {
  readonly objects = new Map<string, FakeObject>();
  readonly calls: { op: string; key: string }[] = [];
  /** Keys per ListObjectsV2 page (S3 returns up to 1000; tests lower it to page) */
  pageSize = 1000;
  private clock = Date.now();
  constructor(readonly bucket = 'test-bucket') {}

  /** Store an object as if a browser had PUT it */
  putRaw(key: string, body: Buffer | string, contentType?: string) {
    const b = Buffer.from(body);
    this.clock += 1000;
    this.objects.set(key, {
      body: b,
      etag: `"${createHash('md5').update(b).digest('hex')}"`,
      lastModified: new Date(this.clock),
      contentType,
    });
  }

  async send(cmd: { constructor: { name: string }; input: any }): Promise<any> {
    const { Bucket, Key } = cmd.input;
    if (Bucket !== this.bucket) throw Object.assign(new Error('NoSuchBucket'), { name: 'NoSuchBucket' });
    const op = cmd.constructor.name.replace(/Command$/, '');
    this.calls.push({ op, key: Key });
    const o = this.objects.get(Key);
    switch (op) {
      case 'HeadObject':
        if (!o) throw missing('NotFound');
        return { ContentLength: o.body.length, LastModified: o.lastModified, ETag: o.etag, ContentType: o.contentType };
      case 'GetObject': {
        if (!o) throw missing('NoSuchKey');
        if (cmd.input.IfMatch && cmd.input.IfMatch !== o.etag)
          throw Object.assign(new Error('PreconditionFailed'), { name: 'PreconditionFailed', $metadata: { httpStatusCode: 412 } });
        const body = Readable.from([o.body]) as Readable & { transformToString(enc?: string): Promise<string> };
        body.transformToString = async (enc = 'utf-8') => o.body.toString(enc as BufferEncoding);
        return { Body: body, ETag: o.etag, ContentLength: o.body.length };
      }
      case 'PutObject': {
        this.putRaw(Key, await bytes(cmd.input.Body), cmd.input.ContentType);
        const put = this.objects.get(Key)!;
        put.tagging = cmd.input.Tagging;
        if (cmd.input.ContentLength !== undefined && cmd.input.ContentLength !== put.body.length)
          throw new Error(`ContentLength ${cmd.input.ContentLength} != ${put.body.length}`);
        return { ETag: put.etag };
      }
      case 'CopyObject': {
        // CopySource is "<bucket>/<url-encoded key>"
        const [srcBucket, ...rest] = String(cmd.input.CopySource).split('/');
        const from = this.objects.get(decodeURIComponent(rest.join('/')));
        if (srcBucket !== this.bucket || !from) throw missing('NoSuchKey');
        this.putRaw(Key, from.body, cmd.input.MetadataDirective === 'REPLACE' ? cmd.input.ContentType : from.contentType);
        const copy = this.objects.get(Key)!;
        copy.tagging = cmd.input.TaggingDirective === 'REPLACE' ? cmd.input.Tagging : from.tagging;
        return { CopyObjectResult: { ETag: copy.etag } };
      }
      case 'ListObjectsV2': {
        const prefix = String(cmd.input.Prefix ?? '');
        const keys = [...this.objects.keys()].filter((k) => k.startsWith(prefix)).sort();
        const start = cmd.input.ContinuationToken ? Number(cmd.input.ContinuationToken) : 0;
        const page = keys.slice(start, start + this.pageSize);
        const more = start + page.length < keys.length;
        return {
          Contents: page.map((k) => ({ Key: k, Size: this.objects.get(k)!.body.length, LastModified: this.objects.get(k)!.lastModified })),
          IsTruncated: more,
          NextContinuationToken: more ? String(start + page.length) : undefined,
        };
      }
      case 'DeleteObject':
        this.objects.delete(Key);
        return {};
      default:
        throw new Error(`fake S3 has no ${op}`);
    }
  }
}
