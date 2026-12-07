// CloudFront signed cookies and URLs for /media/* in the cloud. CloudFront (trusted key group, deploy/cdk/lib/edge.ts)
// serves media only with a valid signature, so the API hands one out after it has checked access, per key prefix:
//   /media/p/<projectId>/   a project (owner and admins), when the project is opened
//   /media/u/<userId>/      the user's own files (covers, character images, style previews)
//   /media/admin/           admins only
// Each prefix gets its own cookie set (Path=<prefix>), so several projects' cookies sit side by side and a request only
// ever carries the set of its own prefix. Uploads get a signed URL for exactly one object (PUT).
// Format (CloudFront developer guide, "Set signed cookies using a custom policy" / "Create a signed URL using a canned
// policy"): the policy JSON without spaces, RSA-SHA256 signed, both base64 with + = / replaced by - _ ~, and
// CloudFront-Hash-Algorithm=SHA256 (Hash-Algorithm=SHA256 on a URL); without it CloudFront assumes SHA-1.
// On this machine there are no cookies: the studio serves /media/* itself and checks the session.
import crypto from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { envVar } from './config.ts';
import { MODE, cloudSetting } from './mode.ts';
import { SecretsManagerStore, type SecretStore } from './secrets.ts';
import type { User } from './auth.ts';

/** base64 with the three characters CloudFront wants replaced (+ -> -, = -> _, / -> ~) */
export const cloudFrontBase64 = (b: Buffer | string) =>
  Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/=/g, '_').replace(/\//g, '~');

/** The one-statement policy CloudFront checks: `resource` (wildcards allowed) until `expiresAt` (epoch seconds) */
export const mediaPolicy = (resource: string, expiresAt: number) =>
  JSON.stringify({ Statement: [{ Resource: resource, Condition: { DateLessThan: { 'AWS:EpochTime': expiresAt } } }] });

export const sign = (text: string, privateKeyPem: string) => cloudFrontBase64(crypto.sign('sha256', Buffer.from(text), privateKeyPem));

export interface SignerKey {
  keyPairId: string;
  privateKeyPem: string;
}

/** The four cookie values of a custom-policy signed cookie for `resource` */
export function signedCookieValues(resource: string, expiresAt: number, key: SignerKey) {
  const policy = mediaPolicy(resource, expiresAt);
  return {
    'CloudFront-Policy': cloudFrontBase64(policy),
    'CloudFront-Signature': sign(policy, key.privateKeyPem),
    'CloudFront-Key-Pair-Id': key.keyPairId,
    'CloudFront-Hash-Algorithm': 'SHA256',
  };
}

/** A canned-policy signed URL for exactly `url` (no query string of its own) until `expiresAt` */
export function signedUrl(url: string, expiresAt: number, key: SignerKey) {
  // A literal * or ? in the path would be a wildcard in the policy (our keys never have one; encode them anyway)
  const base = url.replace(/\*/g, '%2A').replace(/\?/g, '%3F');
  const signature = sign(mediaPolicy(base, expiresAt), key.privateKeyPem);
  return `${base}?Expires=${expiresAt}&Signature=${signature}&Key-Pair-Id=${encodeURIComponent(key.keyPairId)}&Hash-Algorithm=SHA256`;
}

export interface MediaSignerOptions {
  /** CloudFront public key ID (KILOFRAME_MEDIA_KEY_PAIR_ID; deploy/cdk passes the MediaPublicKey's ID) */
  keyPairId: string;
  /** Secret holding the PEM private key (KILOFRAME_MEDIA_PRIVATE_KEY_SECRET) */
  secretName: string;
  secrets: SecretStore;
  /** How long cookies are valid (KILOFRAME_MEDIA_COOKIE_HOURS, default 4) */
  cookieTtlSec?: number;
  /** How long an upload URL is valid (default 30 minutes: a 300 MB PUT on a slow line) */
  uploadTtlSec?: number;
  now?: () => number;
}

export class MediaSigner {
  readonly cookieTtlSec: number;
  readonly uploadTtlSec: number;
  private readonly now: () => number;
  constructor(private readonly o: MediaSignerOptions) {
    this.cookieTtlSec = o.cookieTtlSec ?? 4 * 3600;
    this.uploadTtlSec = o.uploadTtlSec ?? 30 * 60;
    this.now = o.now ?? Date.now;
  }

  private async key(): Promise<SignerKey> {
    const pem = (await this.o.secrets.get(this.o.secretName))?.replace(/\\n/g, '\n');
    if (!pem) throw new Error(`the media signing key (secret ${this.o.secretName}) is not set`);
    return { keyPairId: this.o.keyPairId, privateKeyPem: pem };
  }

  /** The key prefixes a user may read now: their own files, admin/ for admins, and `projectIds` (already checked) */
  static prefixes(user: Pick<User, 'id' | 'role'>, projectIds: string[] = []) {
    return [`u/${user.id}/`, ...(user.role === 'admin' ? ['admin/'] : []), ...projectIds.map((p) => `p/${p}/`)];
  }

  /** Set the cookie set of each prefix on `reply`; returns when they expire (epoch ms) */
  async setCookies(reply: FastifyReply, origin: string, prefixes: string[]) {
    const key = await this.key();
    const expiresAt = Math.floor(this.now() / 1000) + this.cookieTtlSec;
    for (const prefix of prefixes) {
      const values = signedCookieValues(`${origin}/media/${prefix}*`, expiresAt, key);
      // No Max-Age (CloudFront's advice): the browser drops them when it closes; the policy itself expires
      for (const [name, value] of Object.entries(values))
        reply.setCookie(name, value, { path: `/media/${prefix}`, secure: true, httpOnly: true, sameSite: 'strict' });
    }
    return expiresAt * 1000;
  }

  /** Signed PUT URL of one object key, and when it expires (epoch ms) */
  async uploadUrl(origin: string, key: string) {
    const expiresAt = Math.floor(this.now() / 1000) + this.uploadTtlSec;
    const path = key.split('/').map(encodeURIComponent).join('/');
    return { url: signedUrl(`${origin}/media/${path}`, expiresAt, await this.key()), expiresAt: expiresAt * 1000 };
  }
}

/** The origin browsers reach the studio on (the Host CloudFront forwards; app.ts has checked it against the allowed hosts) */
export const publicOrigin = (req: FastifyRequest) => `https://${req.headers.host}`;

function fromEnv(): MediaSigner | null {
  if (MODE !== 'cloud') return null;
  const hours = Number(envVar('MEDIA_COOKIE_HOURS'));
  return new MediaSigner({
    keyPairId: cloudSetting('MEDIA_KEY_PAIR_ID'),
    secretName: envVar('MEDIA_PRIVATE_KEY_SECRET') ?? 'kiloframe/media/cloudfront-private-key',
    // The secret's full name (no SaaS prefix)
    secrets: new SecretsManagerStore({ prefix: '' }),
    cookieTtlSec: hours > 0 ? Math.round(hours * 3600) : undefined,
  });
}

let signer: MediaSigner | null | undefined;
/** This mode's signer: null on this machine (no cookies, /media/* checks the session) */
export const mediaSigner = () => (signer === undefined ? (signer = fromEnv()) : signer);
/** For tests */
export function setMediaSigner(s: MediaSigner | null) {
  signer = s;
}
