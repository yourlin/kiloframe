// Capability tokens for the MCP bridge: one per agent session, scoped to one user / project / chat. The bridge sends it
// back as a Bearer token on every /api/agent-tools call. Only the SHA-256 of a token is ever stored, in memory on this
// machine and in DynamoDB in the cloud (where the API may run on several hosts), so a leaked store holds no usable token.
import { createHash, randomBytes } from 'node:crypto';
import { DeleteItemCommand, DynamoDBClient, GetItemCommand, PutItemCommand } from '@aws-sdk/client-dynamodb';
import { isCloud, optionalCloudSetting } from '../mode.ts';

export interface ToolScope {
  userId: string;
  projectId: string;
  chatId?: string;
  workflowId?: string;
}

export interface TokenStore {
  /** Store the scope under the token's hash; it stops working after `ttlMs` */
  put(token: string, scope: ToolScope, ttlMs: number): Promise<void>;
  /** The scope of a live token, or undefined when it is unknown, revoked or expired */
  get(token: string): Promise<ToolScope | undefined>;
  delete(token: string): Promise<void>;
}

export const TOOL_TOKEN_TTL_MS = 24 * 3600_000;
export const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');

const scopeOf = (s: ToolScope): ToolScope => ({
  userId: s.userId,
  projectId: s.projectId,
  ...(s.chatId ? { chatId: s.chatId } : {}),
  ...(s.workflowId ? { workflowId: s.workflowId } : {}),
});

export class MemoryTokenStore implements TokenStore {
  /** sha256(token) → scope */
  private readonly byHash = new Map<string, ToolScope & { expires: number }>();
  constructor(private readonly now: () => number = Date.now) {}

  async put(token: string, scope: ToolScope, ttlMs: number) {
    this.byHash.set(hashToken(token), { ...scopeOf(scope), expires: this.now() + ttlMs });
  }
  async get(token: string) {
    const h = hashToken(token);
    const s = this.byHash.get(h);
    if (!s || s.expires < this.now()) {
      if (s) this.byHash.delete(h);
      return undefined;
    }
    return scopeOf(s);
  }
  async delete(token: string) {
    this.byHash.delete(hashToken(token));
  }
  /** Stored keys, for tests: hashes only */
  keys() {
    return [...this.byHash.keys()];
  }
}

/** The DynamoDB calls this store makes; the real client or a fake in tests */
export type DynamoSend = Pick<DynamoDBClient, 'send'>;

/**
 * Tokens in the single DynamoDB table: PK = TOOLTOK#<sha256 hex>, SK = TOKEN, `expiresAt` (epoch seconds, the table's
 * TTL attribute, as for the semaphore). TTL deletion is lazy (it can lag by hours), so `get` checks `expiresAt` itself.
 */
export class DynamoTokenStore implements TokenStore {
  constructor(
    private readonly client: DynamoSend,
    private readonly table: string,
    private readonly now: () => number = Date.now,
  ) {}

  static key(token: string) {
    return { PK: { S: `TOOLTOK#${hashToken(token)}` }, SK: { S: 'TOKEN' } };
  }

  async put(token: string, scope: ToolScope, ttlMs: number) {
    const s = scopeOf(scope);
    await this.client.send(
      new PutItemCommand({
        TableName: this.table,
        Item: {
          ...DynamoTokenStore.key(token),
          userId: { S: s.userId },
          projectId: { S: s.projectId },
          ...(s.chatId ? { chatId: { S: s.chatId } } : {}),
          ...(s.workflowId ? { workflowId: { S: s.workflowId } } : {}),
          expiresAt: { N: String(Math.ceil((this.now() + ttlMs) / 1000)) },
        },
      }),
    );
  }

  async get(token: string) {
    const r = await this.client.send(new GetItemCommand({ TableName: this.table, Key: DynamoTokenStore.key(token), ConsistentRead: true }));
    const it = r.Item;
    if (!it?.userId?.S || !it.projectId?.S) return undefined;
    if (Number(it.expiresAt?.N ?? 0) * 1000 < this.now()) return undefined;
    return scopeOf({ userId: it.userId.S, projectId: it.projectId.S, chatId: it.chatId?.S, workflowId: it.workflowId?.S });
  }

  async delete(token: string) {
    await this.client.send(new DeleteItemCommand({ TableName: this.table, Key: DynamoTokenStore.key(token) }));
  }
}

/** Cloud mode: DynamoDB (KILOFRAME_TABLE, required as for the semaphore); otherwise memory on this machine */
export function createTokenStore(env: NodeJS.ProcessEnv = process.env): TokenStore {
  if (!isCloud(env)) return new MemoryTokenStore();
  const table = optionalCloudSetting('TABLE', env);
  if (!table) throw new Error('KILOFRAME_MODE=cloud needs KILOFRAME_TABLE');
  return new DynamoTokenStore(new DynamoDBClient({}), table);
}

let store: TokenStore | undefined;
const tokenStore = () => (store ??= createTokenStore());
/** For tests: replace the store */
export function setTokenStore(s: TokenStore) {
  store = s;
}

export async function issueToolToken(scope: ToolScope): Promise<string> {
  const t = randomBytes(32).toString('base64url');
  await tokenStore().put(t, scope, TOOL_TOKEN_TTL_MS);
  return t;
}
export async function scopeFromToolToken(t: string | undefined): Promise<ToolScope | undefined> {
  if (!t) return undefined;
  return tokenStore().get(t);
}
export async function revokeToolToken(t: string): Promise<void> {
  await tokenStore().delete(t);
}
