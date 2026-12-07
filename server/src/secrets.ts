// Secrets (third-party API keys and their base URLs) behind one interface. Local mode reads the environment, as before;
// cloud mode reads AWS Secrets Manager. Values are never logged: callers show at most whether one is set and its last 4.
import { GetSecretValueCommand, SecretsManagerClient } from '@aws-sdk/client-secrets-manager';
import { envVar } from './config.ts';
import { MODE } from './mode.ts';

export interface SecretStore {
  /** The value of a secret (trimmed), or undefined when it is not set */
  get(name: string): Promise<string | undefined>;
}

/** Local: environment variables (FAL_KEY, KIE_API_KEY, ...), read on every call so a changed variable shows at once */
export class EnvSecretStore implements SecretStore {
  constructor(private readonly env: NodeJS.ProcessEnv = process.env) {}
  async get(name: string) {
    return this.env[name]?.trim() || undefined;
  }
}

/** The part of the Secrets Manager client this store uses (a fake one in tests) */
export interface SecretsClient {
  send(cmd: GetSecretValueCommand): Promise<{ SecretString?: string }>;
}

/**
 * Cloud: one plain-text secret per name, `<prefix><NAME>` (e.g. kiloframe/saas/FAL_KEY). Values, and secrets that do not
 * exist, are cached for `ttlMs` so status pages and source lists do not call Secrets Manager on every request; a
 * rotated key is picked up within that time. Other errors are not cached.
 */
export class SecretsManagerStore implements SecretStore {
  private readonly cache = new Map<string, { value: string | undefined; until: number }>();
  private readonly client: SecretsClient;
  private readonly prefix: string;
  private readonly ttlMs: number;
  private readonly now: () => number;

  constructor(opts: { prefix: string; client?: SecretsClient; ttlMs?: number; now?: () => number }) {
    this.prefix = opts.prefix;
    this.client = opts.client ?? new SecretsManagerClient({});
    this.ttlMs = opts.ttlMs ?? 5 * 60_000;
    this.now = opts.now ?? Date.now;
  }

  async get(name: string) {
    const hit = this.cache.get(name);
    if (hit && hit.until > this.now()) return hit.value;
    let value: string | undefined;
    try {
      const r = await this.client.send(new GetSecretValueCommand({ SecretId: this.prefix + name }));
      value = r.SecretString?.trim() || undefined;
    } catch (e) {
      if ((e as { name?: string }).name !== 'ResourceNotFoundException') throw e;
    }
    this.cache.set(name, { value, until: this.now() + this.ttlMs });
    return value;
  }
}

export const secrets: SecretStore =
  MODE === 'cloud' ? new SecretsManagerStore({ prefix: envVar('SECRET_PREFIX') ?? 'kiloframe/saas/' }) : new EnvSecretStore();
