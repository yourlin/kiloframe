/**
 * Cloud sign-in: the Cognito Hosted UI (managed login), authorization code grant with PKCE and a confidential app client.
 *
 *   GET /api/auth/cognito/login  -> 302 to <domain>/oauth2/authorize; state, PKCE verifier and nonce go into a
 *                                   short-lived __Host- cookie (HttpOnly, Secure, SameSite=Lax: it must come back on the
 *                                   cross-site redirect from Cognito)
 *   GET /api/auth/callback       -> state checked against that cookie, the code exchanged at <domain>/oauth2/token
 *                                   (client secret + code_verifier), the ID token verified, then the studio's own session
 *                                   cookie is set exactly as for a local sign-in, so requireUser does not change
 *
 * ID tokens are verified with jose (already in the lockfile, no dependencies, an injectable key set for tests): RS256
 * signature against the pool's JWKS, iss = the pool, aud = the app client, exp (and nbf / iat), token_use = id, nonce.
 * Users are keyed by the token's issuer + sub; the role follows the admin group on every sign-in.
 * Every URL comes from settings, never from the request's Host.
 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from 'jose';
import { cloudSetting } from './mode.ts';
import { envVar } from './config.ts';
import { SecretsManagerStore } from './secrets.ts';
import { repo, now } from './repo/index.ts';
import type { User } from './auth.ts';

/** Holds state, PKCE verifier and nonce between /api/auth/cognito/login and the callback */
export const OAUTH_COOKIE = '__Host-kf_oauth';
const OAUTH_COOKIE_MAX_AGE = 600; // seconds: time allowed on the Hosted UI
export const DEFAULT_ADMIN_GROUP = 'kiloframe-admin';

export interface CognitoConfig {
  /** e.g. us-east-1_AbCdEf123; the issuer and the Region come from it */
  userPoolId: string;
  clientId: string;
  /** Hosted UI base URL, https://<prefix>.auth.<region>.amazoncognito.com (or a custom domain) */
  domain: string;
  /** Must be one of the app client's callback URLs */
  redirectUri: string;
  /** Must be one of the app client's sign-out URLs */
  logoutUri: string;
  /** Members of this Cognito group are studio admins, everyone else is a user */
  adminGroup: string;
}

/** Why a sign-in failed; the code goes back to the login page (/?auth_error=<code>) */
export class CognitoError extends Error {}

export interface CognitoDeps {
  /** The app client secret (Secrets Manager in the cloud) */
  clientSecret: () => Promise<string>;
  /** Key set the ID token is checked against; default the pool's JWKS URL */
  jwks?: JWTVerifyGetKey;
  /** Token endpoint call; default global fetch */
  fetch?: typeof fetch;
}

export interface IdClaims extends JWTPayload {
  sub: string;
  'cognito:username'?: string;
  'cognito:groups'?: string[];
  email?: string;
  name?: string;
  preferred_username?: string;
  nonce?: string;
}

const b64url = (b: Buffer) => b.toString('base64url');
const random = () => b64url(randomBytes(32));
const sameString = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export class CognitoAuth {
  readonly issuer: string;
  private readonly jwks: JWTVerifyGetKey;
  private readonly fetch: typeof fetch;

  constructor(
    readonly cfg: CognitoConfig,
    private readonly deps: CognitoDeps,
  ) {
    const region = cfg.userPoolId.split('_')[0];
    if (!/^[a-z]{2}(-[a-z]+)+-\d$/.test(region)) throw new Error(`not a Cognito user pool id: ${cfg.userPoolId}`);
    for (const [k, v] of Object.entries({ domain: cfg.domain, redirectUri: cfg.redirectUri, logoutUri: cfg.logoutUri }))
      if (!/^https:\/\/[^/]+/.test(v)) throw new Error(`Cognito ${k} must be an https URL: ${v}`);
    this.issuer = `https://cognito-idp.${region}.amazonaws.com/${cfg.userPoolId}`;
    this.jwks = deps.jwks ?? createRemoteJWKSet(new URL(`${this.issuer}/.well-known/jwks.json`));
    this.fetch = deps.fetch ?? fetch;
  }

  private get base() {
    return this.cfg.domain.replace(/\/+$/, '');
  }

  /** Where to send the browser, and the cookie value that must come back with the callback */
  startLogin(): { url: string; cookie: string } {
    const state = random();
    const verifier = random();
    const nonce = random();
    const q = new URLSearchParams({
      response_type: 'code',
      client_id: this.cfg.clientId,
      redirect_uri: this.cfg.redirectUri,
      scope: 'openid email profile',
      state,
      nonce,
      code_challenge: b64url(createHash('sha256').update(verifier).digest()),
      code_challenge_method: 'S256',
    });
    return { url: `${this.base}/oauth2/authorize?${q}`, cookie: [state, verifier, nonce].join('.') };
  }

  /** Callback query + the login cookie -> verified ID token claims. Throws CognitoError */
  async finishLogin(query: Record<string, unknown>, cookie: string | undefined): Promise<IdClaims> {
    if (typeof query.error === 'string') throw new CognitoError('cognito_denied');
    const [state, verifier, nonce] = (cookie ?? '').split('.');
    if (!state || !verifier || !nonce || typeof query.state !== 'string' || !sameString(query.state, state))
      throw new CognitoError('state_mismatch');
    if (typeof query.code !== 'string' || !query.code) throw new CognitoError('missing_code');
    const idToken = await this.exchange(query.code, verifier);
    return this.verifyIdToken(idToken, nonce);
  }

  private async exchange(code: string, verifier: string): Promise<string> {
    const basic = Buffer.from(`${this.cfg.clientId}:${await this.deps.clientSecret()}`).toString('base64');
    let res: Response;
    try {
      res = await this.fetch(`${this.base}/oauth2/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: `Basic ${basic}` },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: this.cfg.clientId,
          code,
          redirect_uri: this.cfg.redirectUri,
          code_verifier: verifier,
        }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new CognitoError('token_exchange_failed');
    }
    const body = (await res.json().catch(() => ({}))) as { id_token?: unknown };
    if (!res.ok || typeof body.id_token !== 'string') throw new CognitoError('token_exchange_failed');
    return body.id_token;
  }

  /** Signature (RS256, pool JWKS), iss, aud = client id, exp, token_use = id and, when given, nonce */
  async verifyIdToken(token: string, nonce?: string): Promise<IdClaims> {
    let payload: JWTPayload;
    try {
      ({ payload } = await jwtVerify(token, this.jwks, {
        issuer: this.issuer,
        audience: this.cfg.clientId,
        algorithms: ['RS256'],
        requiredClaims: ['sub', 'exp', 'iat'],
        clockTolerance: 5,
      }));
    } catch {
      throw new CognitoError('invalid_token');
    }
    if (payload.token_use !== 'id') throw new CognitoError('invalid_token');
    if (nonce !== undefined && (typeof payload.nonce !== 'string' || !sameString(payload.nonce, nonce)))
      throw new CognitoError('invalid_token');
    return payload as IdClaims;
  }

  /** Hosted UI sign-out: ends the Cognito session too, then comes back to logoutUri */
  logoutUrl(): string {
    return `${this.base}/logout?${new URLSearchParams({ client_id: this.cfg.clientId, logout_uri: this.cfg.logoutUri })}`;
  }

  roleOf(claims: IdClaims): 'admin' | 'user' {
    const groups = claims['cognito:groups'];
    return Array.isArray(groups) && groups.includes(this.cfg.adminGroup) ? 'admin' : 'user';
  }

  /** Studio user id of a Cognito identity: stable per pool + sub, in the UUID shape uid() makes */
  userIdOf(claims: IdClaims): string {
    const h = createHash('sha256').update(`${this.issuer}|${claims.sub}`).digest('hex');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
  }

  /**
   * The studio user for verified claims: created on first sign-in, role re-synced from the groups every time.
   * A user disabled in the studio stays out (CognitoError 'account_disabled').
   */
  async userFor(claims: IdClaims): Promise<User> {
    const id = this.userIdOf(claims);
    const role = this.roleOf(claims);
    let u = await repo.users.get(id);
    if (!u) {
      const name = String(claims.preferred_username ?? claims['cognito:username'] ?? claims.email ?? claims.sub).slice(0, 64);
      // A name another identity holds gets this one's sub appended; a concurrent first sign-in of the same identity
      // loses the create and finds the row by id
      for (const username of [name, `${name}-${claims.sub.slice(0, 8)}`, claims.sub]) {
        const at = now();
        const created = await repo.users.create({
          id,
          username,
          display_name: String(claims.name ?? claims.email ?? name).slice(0, 60),
          password_hash: '!cognito', // never verifies: verifyPassword only accepts scrypt$...
          role,
          must_change_password: 0,
          disabled: 0,
          created_at: at,
          updated_at: at,
        });
        u = await repo.users.get(id);
        if (created || u) break;
      }
      if (!u) throw new CognitoError('user_create_failed');
    }
    if (u.disabled) throw new CognitoError('account_disabled');
    if (u.role !== role) {
      await repo.users.setRole(id, role);
      u = { ...u, role };
    }
    return u;
  }
}

/**
 * Settings of the cloud deployment (deploy/cdk sets them on the API Lambda):
 *   KILOFRAME_COGNITO_USER_POOL_ID, KILOFRAME_COGNITO_CLIENT_ID, KILOFRAME_COGNITO_DOMAIN,
 *   KILOFRAME_COGNITO_REDIRECT_URI, KILOFRAME_COGNITO_LOGOUT_URI, KILOFRAME_COGNITO_CLIENT_SECRET_ARN,
 *   KILOFRAME_COGNITO_ADMIN_GROUP (default kiloframe-admin)
 */
export function cognitoFromEnv(): CognitoAuth {
  const secretArn = cloudSetting('COGNITO_CLIENT_SECRET_ARN');
  const store = new SecretsManagerStore({ prefix: '' });
  return new CognitoAuth(
    {
      userPoolId: cloudSetting('COGNITO_USER_POOL_ID'),
      clientId: cloudSetting('COGNITO_CLIENT_ID'),
      domain: cloudSetting('COGNITO_DOMAIN'),
      redirectUri: cloudSetting('COGNITO_REDIRECT_URI'),
      logoutUri: cloudSetting('COGNITO_LOGOUT_URI'),
      adminGroup: envVar('COGNITO_ADMIN_GROUP')?.trim() || DEFAULT_ADMIN_GROUP,
    },
    {
      clientSecret: async () => {
        const v = await store.get(secretArn);
        if (!v) throw new CognitoError('client_secret_missing');
        return v;
      },
    },
  );
}

export const oauthCookieOptions = {
  path: '/',
  httpOnly: true,
  secure: true,
  sameSite: 'lax' as const,
  maxAge: OAUTH_COOKIE_MAX_AGE,
};
