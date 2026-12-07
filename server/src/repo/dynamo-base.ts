// Low-level helpers of the DynamoDB repository: rows <-> items, expressions, paged queries, batch deletes, spilled
// big fields. Kept apart from dynamo.ts, which only says which item each row is and how it is found.
import {
  BatchWriteItemCommand,
  DeleteItemCommand,
  GetItemCommand,
  PutItemCommand,
  QueryCommand,
  TransactWriteItemsCommand,
  UpdateItemCommand,
  type AttributeValue,
  type TransactWriteItem,
} from '@aws-sdk/client-dynamodb';

export type Item = Record<string, AttributeValue>;
export type Cmd =
  | GetItemCommand
  | PutItemCommand
  | UpdateItemCommand
  | DeleteItemCommand
  | QueryCommand
  | BatchWriteItemCommand
  | TransactWriteItemsCommand;
/** The DynamoDB calls the repository makes: the SDK client, or a fake in tests */
export interface DynamoClient {
  send(cmd: Cmd): Promise<any>;
}

/**
 * Where text fields too big for an item go (DynamoDB items are at most 400 KB). Keys are stable per item and field,
 * so a later write of the same field replaces the earlier object.
 */
export interface SpillStore {
  put(key: string, text: string): Promise<void>;
  get(key: string): Promise<string | undefined>;
  delete(key: string): Promise<void>;
}

/** In memory (tests) */
export class MemorySpillStore implements SpillStore {
  readonly objects = new Map<string, string>();
  async put(key: string, text: string) {
    this.objects.set(key, text);
  }
  async get(key: string) {
    return this.objects.get(key);
  }
  async delete(key: string) {
    this.objects.delete(key);
  }
}

/** Key and index attributes, and internal counters: never part of a row */
const KEY_ATTRS = new Set([
  'PK',
  'SK',
  'GSI1PK',
  'GSI1SK',
  'GSI2PK',
  'GSI2SK',
  'GSI3PK',
  'GSI3SK',
  'expiresAt',
  '_v',
  '_spill',
  'version_count',
]);
export const SPILL_SUFFIX = '__ref';

/** Zero-padded epoch ms, so string order is time order */
export const pad = (n: number) => String(Math.max(0, Math.trunc(n))).padStart(15, '0');
/** Lower-case ASCII letters only, as SQLite's NOCASE and LIKE */
export const asciiLower = (s: string) => s.replace(/[A-Z]/g, (c) => c.toLowerCase());

export function toAttr(v: unknown): AttributeValue {
  if (v === null || v === undefined) return { NULL: true };
  if (typeof v === 'string') return { S: v };
  if (typeof v === 'number') return { N: String(v) };
  if (typeof v === 'boolean') return { N: v ? '1' : '0' };
  if (v instanceof Uint8Array) return { B: v };
  throw new Error(`cannot store ${typeof v}`);
}
export function fromAttr(a: AttributeValue | undefined): unknown {
  if (!a || 'NULL' in a) return null;
  if (a.S !== undefined) return a.S;
  if (a.N !== undefined) return Number(a.N);
  if (a.B !== undefined) return a.B;
  if (a.BOOL !== undefined) return a.BOOL ? 1 : 0;
  return null;
}
export function toItem(row: object, keys: Record<string, string | undefined>): Item {
  const it: Item = {};
  for (const [k, v] of Object.entries(keys)) if (v !== undefined) it[k] = { S: v };
  for (const [k, v] of Object.entries(row)) if (v !== undefined) it[k] = toAttr(v);
  return it;
}
export function rowOf<T>(it: Item): T {
  const r: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(it)) if (!KEY_ATTRS.has(k) && !k.endsWith(SPILL_SUFFIX)) r[k] = fromAttr(v);
  return r as T;
}

/** Placeholders for an expression: #n0 / :v0 ... */
export class Expr {
  names: Record<string, string> = {};
  values: Item = {};
  private n = 0;
  private v = 0;
  name(a: string) {
    const k = `#n${this.n++}`;
    this.names[k] = a;
    return k;
  }
  value(x: unknown) {
    const k = `:v${this.v++}`;
    this.values[k] = toAttr(x);
    return k;
  }
  /** Only the parts that are set (DynamoDB refuses empty maps) */
  parts() {
    return {
      ...(Object.keys(this.names).length ? { ExpressionAttributeNames: this.names } : {}),
      ...(Object.keys(this.values).length ? { ExpressionAttributeValues: this.values } : {}),
    };
  }
}

export const isConditionFailure = (e: unknown) => {
  const n = (e as { name?: string }).name;
  if (n === 'ConditionalCheckFailedException') return true;
  if (n !== 'TransactionCanceledException') return false;
  const reasons = (e as { CancellationReasons?: { Code?: string }[] }).CancellationReasons ?? [];
  return reasons.some((r) => r.Code === 'ConditionalCheckFailed');
};
/** A transaction that lost a race with another write (not a failed condition): try again */
export const isTransactionConflict = (e: unknown) =>
  (e as { name?: string }).name === 'TransactionCanceledException' &&
  ((e as { CancellationReasons?: { Code?: string }[] }).CancellationReasons ?? []).some((r) => r.Code === 'TransactionConflict');

export interface QueryOpts {
  index?: 'GSI1' | 'GSI2' | 'GSI3';
  pk: string;
  /** Sort key condition: between [from, to], prefix, or one bound */
  sk?: { between: [string, string] } | { prefix: string } | { gte: string } | { lte: string } | { gt: string };
  forward?: boolean;
  /** Stop after this many matching items */
  limit?: number;
  /** In-memory filter on the rows (expressions stay simple; collections here are small or paged) */
  filter?: (it: Item) => boolean;
  consistent?: boolean;
}

export class Table {
  constructor(
    readonly client: DynamoClient,
    readonly name: string,
    readonly spill?: SpillStore,
  ) {}

  async get(pk: string, sk: string): Promise<Item | undefined> {
    const r = await this.client.send(
      new GetItemCommand({ TableName: this.name, Key: { PK: { S: pk }, SK: { S: sk } }, ConsistentRead: true }),
    );
    return r.Item;
  }

  async put(item: Item, condition?: string, values?: Item) {
    await this.client.send(
      new PutItemCommand({
        TableName: this.name,
        Item: item,
        ...(condition ? { ConditionExpression: condition } : {}),
        ...(values ? { ExpressionAttributeValues: values } : {}),
      }),
    );
  }

  /** Every matching item, in sort-key order, following pages */
  async query(o: QueryOpts): Promise<Item[]> {
    const e = new Expr();
    const pkName = o.index ? `${o.index}PK` : 'PK';
    const skName = o.index ? `${o.index}SK` : 'SK';
    let cond = `${e.name(pkName)} = ${e.value(o.pk)}`;
    if (o.sk) {
      const sk = e.name(skName);
      if ('between' in o.sk) cond += ` AND ${sk} BETWEEN ${e.value(o.sk.between[0])} AND ${e.value(o.sk.between[1])}`;
      else if ('prefix' in o.sk) cond += ` AND begins_with(${sk}, ${e.value(o.sk.prefix)})`;
      else if ('gte' in o.sk) cond += ` AND ${sk} >= ${e.value(o.sk.gte)}`;
      else if ('gt' in o.sk) cond += ` AND ${sk} > ${e.value(o.sk.gt)}`;
      else cond += ` AND ${sk} <= ${e.value(o.sk.lte)}`;
    }
    const out: Item[] = [];
    let start: Item | undefined;
    do {
      const r = await this.client.send(
        new QueryCommand({
          TableName: this.name,
          ...(o.index ? { IndexName: o.index } : { ConsistentRead: o.consistent ?? true }),
          KeyConditionExpression: cond,
          ...e.parts(),
          ScanIndexForward: o.forward ?? true,
          ...(o.limit && !o.filter ? { Limit: o.limit } : {}),
          ...(start ? { ExclusiveStartKey: start } : {}),
        }),
      );
      for (const it of (r.Items ?? []) as Item[]) {
        if (o.filter && !o.filter(it)) continue;
        out.push(it);
        if (o.limit && out.length >= o.limit) return out;
      }
      start = r.LastEvaluatedKey;
    } while (start);
    return out;
  }

  /** Keys of items to delete, 25 per call, retrying what DynamoDB left unprocessed */
  async deleteAll(keys: { PK: string; SK: string }[]) {
    const seen = new Set<string>();
    const unique = keys.filter((k) => !seen.has(`${k.PK}\u0000${k.SK}`) && seen.add(`${k.PK}\u0000${k.SK}`));
    for (let i = 0; i < unique.length; i += 25) {
      let req: Record<string, any[]> = {
        [this.name]: unique.slice(i, i + 25).map((k) => ({ DeleteRequest: { Key: { PK: { S: k.PK }, SK: { S: k.SK } } } })),
      };
      for (let round = 0; Object.keys(req).length && req[this.name]?.length; round++) {
        if (round > 8) throw new Error('DynamoDB kept items unprocessed');
        const r = await this.client.send(new BatchWriteItemCommand({ RequestItems: req }));
        req = r.UnprocessedItems ?? {};
        if (req[this.name]?.length) await new Promise((res) => setTimeout(res, 50 * 2 ** round));
      }
    }
  }

  async transact(items: TransactWriteItem[]) {
    await this.client.send(new TransactWriteItemsCommand({ TransactItems: items }));
  }

  /** Spill-store key of an item's field */
  spillKey(pk: string, sk: string, field: string) {
    return `repo/${encodeURIComponent(pk)}/${encodeURIComponent(sk)}/${field}`;
  }
}

/** UTF-8 size of a value as DynamoDB counts it (close enough for the spill decision) */
export const sizeOf = (v: unknown) => (typeof v === 'string' ? Buffer.byteLength(v) : v instanceof Uint8Array ? v.length : 16);
