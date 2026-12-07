/**
 * An in-memory DynamoDB for tests: one table with PK/SK and the GSI1..GSI3 indexes of deploy/cdk, the calls the
 * repository makes (GetItem, PutItem, UpdateItem, DeleteItem, Query, BatchWriteItem, TransactWriteItems) and the
 * expression subset it writes: conditions (= <> < <= > >= BETWEEN IN, AND / OR / NOT, attribute_exists,
 * attribute_not_exists, begins_with), updates (SET with if_not_exists and + / -, REMOVE, ADD). Queries return small
 * pages (pageSize) so callers must follow LastEvaluatedKey, and BatchWriteItem can leave items unprocessed once.
 */
import {
  BatchWriteItemCommand,
  DeleteItemCommand,
  GetItemCommand,
  PutItemCommand,
  QueryCommand,
  TransactWriteItemsCommand,
  UpdateItemCommand,
  type AttributeValue,
} from '@aws-sdk/client-dynamodb';

type Item = Record<string, AttributeValue>;
type Names = Record<string, string> | undefined;
type Values = Record<string, AttributeValue> | undefined;

const fail = (name: string, message = name) => Object.assign(new Error(message), { name });
const clone = <T>(x: T): T => structuredClone(x);
const itemKey = (pk: string, sk: string) => `${pk}\u0000${sk}`;
const MAX_ITEM = 400 * 1024;
const sizeOf = (it: Item) =>
  Object.entries(it).reduce((n, [k, v]) => n + k.length + (v.S?.length ?? 0) + (v.N?.length ?? 0) + (v.B?.length ?? 0) + 1, 0);

// ---------- expressions ----------
type Tok = { t: 'id' | 'op' | 'p' | 'kw' | ','; v: string };
function lex(src: string): Tok[] {
  const out: Tok[] = [];
  const re = /\s*(<>|<=|>=|=|<|>|\+|-|\(|\)|,|[#:]?[A-Za-z_][\w.]*)/y;
  re.lastIndex = 0;
  while (!/^\s*$/.test(src.slice(re.lastIndex))) {
    const at = re.lastIndex;
    const m = re.exec(src);
    if (!m) throw fail('ValidationException', `cannot parse expression at ${at}: ${src}`);
    const v = m[1];
    if (v === '(' || v === ')') out.push({ t: 'p', v });
    else if (v === ',') out.push({ t: ',', v });
    else if (['<>', '<=', '>=', '=', '<', '>', '+', '-'].includes(v)) out.push({ t: 'op', v });
    else if (/^(AND|OR|NOT|BETWEEN|IN|SET|REMOVE|ADD)$/i.test(v)) out.push({ t: 'kw', v: v.toUpperCase() });
    else out.push({ t: 'id', v });
  }
  return out;
}

class Parser {
  i = 0;
  constructor(
    readonly toks: Tok[],
    readonly names: Names,
    readonly values: Values,
  ) {}
  peek() {
    return this.toks[this.i];
  }
  next() {
    return this.toks[this.i++];
  }
  expect(v: string) {
    const t = this.next();
    if (!t || t.v !== v) throw fail('ValidationException', `expected ${v}`);
  }
  path(t = this.next()): string {
    if (!t || t.t !== 'id' || t.v.startsWith(':')) throw fail('ValidationException', 'expected an attribute');
    if (t.v.startsWith('#')) {
      const n = this.names?.[t.v];
      if (n === undefined) throw fail('ValidationException', `unknown name ${t.v}`);
      return n;
    }
    return t.v;
  }
  value(it: Item, t = this.next()): AttributeValue | undefined {
    if (t?.t === 'id' && t.v.startsWith(':')) {
      const v = this.values?.[t.v];
      if (!v) throw fail('ValidationException', `unknown value ${t.v}`);
      return v;
    }
    return it[this.path(t)];
  }
  // condition := or
  cond(it: Item): boolean {
    let r = this.and(it);
    while (this.peek()?.v === 'OR') {
      this.next();
      const b = this.and(it);
      r = r || b;
    }
    return r;
  }
  and(it: Item): boolean {
    let r = this.not(it);
    while (this.peek()?.v === 'AND') {
      this.next();
      const b = this.not(it);
      r = r && b;
    }
    return r;
  }
  not(it: Item): boolean {
    if (this.peek()?.v === 'NOT') {
      this.next();
      return !this.not(it);
    }
    return this.atom(it);
  }
  atom(it: Item): boolean {
    const t = this.peek();
    if (t?.v === '(') {
      this.next();
      const r = this.cond(it);
      this.expect(')');
      return r;
    }
    if (t?.t === 'id' && ['attribute_exists', 'attribute_not_exists', 'begins_with'].includes(t.v)) {
      this.next();
      this.expect('(');
      if (t.v === 'begins_with') {
        const a = this.value(it);
        this.expect(',');
        const b = this.value(it);
        this.expect(')');
        return a?.S !== undefined && b?.S !== undefined && a.S.startsWith(b.S);
      }
      const p = this.path();
      this.expect(')');
      return t.v === 'attribute_exists' ? p in it : !(p in it);
    }
    const a = this.value(it);
    const op = this.next();
    if (op?.v === 'BETWEEN') {
      const lo = this.value(it);
      this.expect('AND');
      const hi = this.value(it);
      return cmp(a, lo) >= 0 && cmp(a, hi) <= 0;
    }
    if (op?.v === 'IN') {
      this.expect('(');
      const list = [this.value(it)];
      while (this.peek()?.t === ',') {
        this.next();
        list.push(this.value(it));
      }
      this.expect(')');
      return list.some((b) => eq(a, b));
    }
    const b = this.value(it);
    switch (op?.v) {
      case '=':
        return eq(a, b);
      case '<>':
        return !eq(a, b);
      case '<':
        return comparable(a, b) && cmp(a, b) < 0;
      case '<=':
        return comparable(a, b) && cmp(a, b) <= 0;
      case '>':
        return comparable(a, b) && cmp(a, b) > 0;
      case '>=':
        return comparable(a, b) && cmp(a, b) >= 0;
    }
    throw fail('ValidationException', `bad operator ${op?.v}`);
  }
}
const typeOf = (a?: AttributeValue) => (a ? (Object.keys(a)[0] ?? '') : '');
const comparable = (a?: AttributeValue, b?: AttributeValue) =>
  !!a && !!b && typeOf(a) === typeOf(b) && (a.S !== undefined || a.N !== undefined);
function eq(a?: AttributeValue, b?: AttributeValue) {
  if (!a || !b || typeOf(a) !== typeOf(b)) return false;
  if (a.N !== undefined) return Number(a.N) === Number(b.N);
  return JSON.stringify(a) === JSON.stringify(b);
}
function cmp(a?: AttributeValue, b?: AttributeValue) {
  if (a?.N !== undefined && b?.N !== undefined) return Number(a.N) - Number(b.N);
  const x = a?.S ?? '';
  const y = b?.S ?? '';
  return x < y ? -1 : x > y ? 1 : 0;
}
function check(expr: string | undefined, it: Item, names: Names, values: Values) {
  if (!expr) return true;
  const p = new Parser(lex(expr), names, values);
  const r = p.cond(it);
  if (p.i !== p.toks.length) throw fail('ValidationException', `trailing tokens in ${expr}`);
  return r;
}

function applyUpdate(expr: string, it: Item, names: Names, values: Values): Item {
  const out = clone(it);
  const p = new Parser(lex(expr), names, values);
  const operand = (): AttributeValue | undefined => {
    const t = p.peek();
    if (t?.v === 'if_not_exists') {
      p.next();
      p.expect('(');
      const path = p.path();
      p.expect(',');
      const d = p.value(out);
      p.expect(')');
      return path in out ? out[path] : d;
    }
    return p.value(out);
  };
  while (p.i < p.toks.length) {
    const clause = p.next().v;
    do {
      if (p.peek()?.t === ',') p.next();
      if (clause === 'SET') {
        const path = p.path();
        p.expect('=');
        let v = operand();
        const op = p.peek();
        if (op?.v === '+' || op?.v === '-') {
          p.next();
          const w = operand();
          if (v?.N === undefined || w?.N === undefined) throw fail('ValidationException', 'arithmetic on non-numbers');
          v = { N: String(Number(v.N) + (op.v === '+' ? 1 : -1) * Number(w.N)) };
        }
        if (!v) throw fail('ValidationException', 'SET of a missing value');
        out[path] = clone(v);
      } else if (clause === 'REMOVE') {
        delete out[p.path()];
      } else if (clause === 'ADD') {
        const path = p.path();
        const v = p.value(out);
        if (v?.N === undefined) throw fail('ValidationException', 'ADD needs a number');
        const cur = out[path];
        if (cur && cur.N === undefined) throw fail('ValidationException', 'ADD to a non-number');
        out[path] = { N: String((cur ? Number(cur.N) : 0) + Number(v.N)) };
      } else throw fail('ValidationException', `unknown clause ${clause}`);
    } while (p.peek()?.t === ',');
  }
  return out;
}

// ---------- the table ----------
export interface FakeDynamoOptions {
  /** Items per Query page before LastEvaluatedKey (default 3) */
  pageSize?: number;
  /** The first BatchWriteItem leaves its last request unprocessed */
  unprocessedOnce?: boolean;
}

export class FakeDynamo {
  readonly items = new Map<string, Item>();
  calls: string[] = [];
  private unprocessed: boolean;
  constructor(private readonly opts: FakeDynamoOptions = {}) {
    this.unprocessed = !!opts.unprocessedOnce;
  }

  private load(key: Item) {
    if (key.PK?.S === undefined || key.SK?.S === undefined) throw fail('ValidationException', 'key needs PK and SK strings');
    return this.items.get(itemKey(key.PK.S, key.SK.S));
  }
  private store(it: Item) {
    if (sizeOf(it) > MAX_ITEM) throw fail('ValidationException', 'Item size has exceeded the maximum allowed size');
    for (const [k, v] of Object.entries(it))
      if (/^GSI\dSK$|^GSI\dPK$|^PK$|^SK$/.test(k) && v.S === undefined) throw fail('ValidationException', `${k} must be a string`);
    this.items.set(itemKey(it.PK.S!, it.SK.S!), clone(it));
  }

  async send(cmd: any): Promise<any> {
    this.calls.push(cmd.constructor.name);
    const i = cmd.input;
    if (cmd instanceof GetItemCommand) {
      const it = this.load(i.Key);
      return { Item: it ? clone(it) : undefined };
    }
    if (cmd instanceof PutItemCommand) {
      const cur = this.load(i.Item) ?? {};
      if (!check(i.ConditionExpression, cur, i.ExpressionAttributeNames, i.ExpressionAttributeValues))
        throw fail('ConditionalCheckFailedException');
      this.store(i.Item);
      return {};
    }
    if (cmd instanceof DeleteItemCommand) {
      const cur = this.load(i.Key) ?? {};
      if (!check(i.ConditionExpression, cur, i.ExpressionAttributeNames, i.ExpressionAttributeValues))
        throw fail('ConditionalCheckFailedException');
      this.items.delete(itemKey(i.Key.PK.S, i.Key.SK.S));
      return i.ReturnValues === 'ALL_OLD' && cur.PK ? { Attributes: clone(cur) } : {};
    }
    if (cmd instanceof UpdateItemCommand) {
      const cur = this.load(i.Key) ?? {};
      if (!check(i.ConditionExpression, cur, i.ExpressionAttributeNames, i.ExpressionAttributeValues))
        throw fail('ConditionalCheckFailedException');
      const next = applyUpdate(i.UpdateExpression, { ...cur, ...clone(i.Key) }, i.ExpressionAttributeNames, i.ExpressionAttributeValues);
      this.store(next);
      return i.ReturnValues === 'ALL_NEW' ? { Attributes: clone(next) } : {};
    }
    if (cmd instanceof QueryCommand) return this.query(i);
    if (cmd instanceof BatchWriteItemCommand) {
      const reqs: any[] = Object.values(i.RequestItems ?? {}).flat() as any[];
      if (reqs.length > 25) throw fail('ValidationException', 'too many items in BatchWriteItem');
      const keep = this.unprocessed && reqs.length ? reqs.slice(-1) : [];
      this.unprocessed = false;
      for (const r of reqs.slice(0, reqs.length - keep.length)) {
        if (r.PutRequest) this.store(r.PutRequest.Item);
        else this.items.delete(itemKey(r.DeleteRequest.Key.PK.S, r.DeleteRequest.Key.SK.S));
      }
      const table = Object.keys(i.RequestItems)[0];
      return { UnprocessedItems: keep.length ? { [table]: keep } : {} };
    }
    if (cmd instanceof TransactWriteItemsCommand) return this.transact(i.TransactItems);
    throw new Error(`fake DynamoDB: ${cmd.constructor.name} not supported`);
  }

  private query(i: any) {
    const idx: string | undefined = i.IndexName;
    const pkA = idx ? `${idx}PK` : 'PK';
    const skA = idx ? `${idx}SK` : 'SK';
    if (idx && i.ConsistentRead) throw fail('ValidationException', 'consistent reads are not supported on global secondary indexes');
    const rows = [...this.items.values()].filter(
      (it) =>
        it[pkA]?.S !== undefined &&
        (!idx || it[skA]?.S !== undefined) &&
        check(i.KeyConditionExpression, it, i.ExpressionAttributeNames, i.ExpressionAttributeValues),
    );
    rows.sort((a, b) => cmp(a[skA], b[skA]) || cmp(a.PK, b.PK) || cmp(a.SK, b.SK));
    if (i.ScanIndexForward === false) rows.reverse();
    let start = 0;
    if (i.ExclusiveStartKey) {
      const k = i.ExclusiveStartKey;
      start = rows.findIndex((r) => r.PK.S === k.PK.S && r.SK.S === k.SK.S) + 1;
    }
    const size = Math.min(i.Limit ?? Infinity, this.opts.pageSize ?? 3);
    const page = rows.slice(start, start + size);
    const filtered = page.filter((it) => check(i.FilterExpression, it, i.ExpressionAttributeNames, i.ExpressionAttributeValues));
    const last = page.at(-1);
    const more = start + size < rows.length;
    const out: any = { Count: filtered.length, ScannedCount: page.length };
    if (i.Select !== 'COUNT') out.Items = filtered.map(clone);
    if (more && last) out.LastEvaluatedKey = { PK: last.PK, SK: last.SK, ...(idx ? { [pkA]: last[pkA], [skA]: last[skA] } : {}) };
    return out;
  }

  private transact(items: any[]) {
    if (items.length > 100) throw fail('ValidationException', 'too many items in a transaction');
    const keys = new Set<string>();
    const ops = items.map((x) => {
      const [kind, op] = Object.entries(x)[0] as [string, any];
      const k = op.Key ?? op.Item;
      const id = itemKey(k.PK.S, k.SK.S);
      if (keys.has(id)) throw fail('ValidationException', 'Transaction request cannot include multiple operations on one item');
      keys.add(id);
      return { kind, op, cur: this.load(k) ?? {} };
    });
    const reasons = ops.map(({ op, cur }) =>
      check(op.ConditionExpression, cur, op.ExpressionAttributeNames, op.ExpressionAttributeValues)
        ? { Code: 'None' }
        : { Code: 'ConditionalCheckFailed' },
    );
    if (reasons.some((r) => r.Code !== 'None'))
      throw Object.assign(fail('TransactionCanceledException', 'Transaction cancelled'), { CancellationReasons: reasons });
    const next = ops.map(({ kind, op, cur }) =>
      kind === 'Put'
        ? op.Item
        : kind === 'Update'
          ? applyUpdate(op.UpdateExpression, { ...cur, ...clone(op.Key) }, op.ExpressionAttributeNames, op.ExpressionAttributeValues)
          : null,
    );
    for (const it of next)
      if (it && sizeOf(it) > MAX_ITEM) throw fail('ValidationException', 'Item size has exceeded the maximum allowed size');
    ops.forEach(({ kind, op }, n) => {
      if (kind === 'Put' || kind === 'Update') this.store(next[n]!);
      else if (kind === 'Delete') this.items.delete(itemKey(op.Key.PK.S, op.Key.SK.S));
    });
    return {};
  }
}
