// Cloud mode: every row in one DynamoDB table (KILOFRAME_TABLE). Key design (also in the PR and in deploy/cdk):
//
//   entity          PK                         SK                        GSI1PK / GSI1SK                     GSI2PK / GSI2SK                GSI3PK / GSI3SK
//   user            USER#<id>                  USER                      USERS / created                     -                              -
//   username        USERNAME#<lower name>      USERNAME                  (uniqueness of names)
//   session         SESSION#<token sha256>     SESSION                   USER#<uid>#SESSION / created        -  (expiresAt = TTL)           -
//   setting         SETTINGS                   <key>                     -
//   project         PROJECT#<id>               PROJECT                   USER#<owner>#PROJECT / created      PROJECTS / created             -
//   workflow        WORKFLOW#<id>              WORKFLOW                  PROJECT#<pid>#WORKFLOW / created    -                              -
//   version         WFVERSION#<id>             WFVERSION                 WORKFLOW#<wid>#WFVERSION / created  -                              -
//   task            TASK#<id>                  TASK                      PROJECT#<pid>#TASK / created        WORKFLOW#<wid>#TASK / created  CHAT#<cid>#TASK / created
//   task log        TASK#<id>                  LOG#<ts>#<seq>            -
//   active task     TASKQ#<queued|running>     <created>#<task id>       (one marker per queued / running task: the scheduler's queue)
//   asset           ASSET#<id>                 ASSET                     PROJECT#<pid>#ASSET / created       TASK#<tid>#ASSET / created     -
//   chat            CHAT#<id>                  CHAT                      PROJECT#<pid>#CHAT / created        WORKFLOW#<wid>#CHAT / created  USER#<uid>#CHAT / created
//   message         CHAT#<id>                  MSG#<created>#<seq>#<id>  -
//   queued change   CHAT#<id>                  REVQ#<created>#<seq>#<id> -
//   chat turn       CHAT#<id>                  TURN                      -  (the current or last agent turn, acp/chat-turn.ts)
//   chat approval   CHAT#<id>                  APPROVAL#<request id>     -  (a dialog waiting for the user; expiresAt = TTL)
//   chat grant      CHAT#<id>                  GRANT / COSTOK            -  (approved budget; costly tool just approved)
//   notification    NOTIF#<id>                 NOTIF                     USER#<uid>#NOTIF / created          -                              -
//   feedback        FEEDBACK#<task>#<user>     FEEDBACK                  PROJECT#<pid>#FEEDBACK / created    MODULE#<m>#FEEDBACK / updated  -
//   rating          RATING#<type>#<target>#<u> RATING                    PROJECT#<pid>#RATING / created      -                              -
//   user template   UTPL#<id>                  UTPL                      USER#<uid>#UTPL / created           -                              -
//   template index  UTPLIDX#<uid>              UTPLIDX                   (the user's template ids, names, source canvases: unique names, limit)
//   template cover  TPLCOVER#<uid>             <template id>             -
//   cover upload    COVERUP#<id>               COVERUP                   USER#<uid>#COVERUP / created        -                              -
//   character       CHAR#<id>                  CHAR                      USER#<uid>#CHAR / created           CHARS / created                -
//   agent token     AGTOK#<token sha256>       AGTOK                     USER#<uid>#AGTOK / created          PROJECT#<pid>#AGTOK / created  -
//   agent control   AGENTCTL#<runtime session> <created>#<id>              (relay to the agent container, agentcore/src/control.ts; expiresAt = TTL)
//   task callback   TASKCB#<inference id>      TASKCB                    -  (expiresAt = TTL)
//   (semaphore      SEM#<key>                  SLOT#<n>                  semaphore.ts; tool token TOOLTOK#<sha256> / TOKEN, acp/tokens.ts)
//   (events         EVENTS#U#<uid> | EVENTS#PUBLIC  <ms>#<instance>#<seq>  GSI1 EVENTS#ALL, TTL; events.ts)
//
// Times in sort keys are zero-padded epoch ms. Counters kept on items instead of COUNT/SUM over rows: a project's
// spent_usd (ADD with each cost, minus a deleted task's cost), a user's project_count (first-project check) and a
// workflow's version_count (version numbers; workflows from before it are counted once).
// Other counts (stats, unread, versions) are Query Select=COUNT over one small collection. Lists sorted by updated_at
// read their collection (per user / project, small) and sort in memory. Cascading deletes query the children and
// batch-delete them; a child written a moment before may still be missing from an eventually consistent index.
import { DeleteItemCommand, DynamoDBClient, PutItemCommand, UpdateItemCommand, type TransactWriteItem } from '@aws-sdk/client-dynamodb';
import { ACTIVE_STATUSES, MEDIA_KINDS, turnActive, type Repo, type TaskQuery } from './repo.ts';
import type {
  AgentControlRow,
  AgentTokenRow,
  AssetRow,
  CharacterRow,
  ChatApprovalRow,
  ChatGrantRow,
  ChatRow,
  ChatTurnRow,
  CoverUploadRow,
  FeedbackRow,
  MessageRow,
  NotificationRow,
  ProjectRow,
  RatingRow,
  RevisionRow,
  SessionRow,
  TaskCallbackRow,
  TaskRow,
  TemplateCoverRow,
  UserRow,
  UserTemplateRow,
  WorkflowRow,
  WorkflowVersionRow,
} from './types.ts';
import type { NodeRunState, TaskStatus } from '@kiloframe/shared';
import {
  Expr,
  SPILL_SUFFIX,
  Table,
  asciiLower,
  fromAttr,
  isConditionFailure,
  isTransactionConflict,
  pad,
  rowOf,
  sizeOf,
  toItem,
  type DynamoClient,
  type Item,
  type SpillStore,
} from './dynamo-base.ts';
import { claimSpan, COST_SPAN_KEEP_MS, json, uniqueName } from './util.ts';

export { MemorySpillStore, type DynamoClient, type SpillStore } from './dynamo-base.ts';

export interface DynamoRepoOptions {
  table: string;
  client?: DynamoClient;
  /** Where fields too big for an item go (cloud: S3SpillStore, spill-s3.ts); without one such a write fails */
  spill?: SpillStore;
}

/** Text fields that may outgrow an item, per entity; each gets an equal share of SPILL_BUDGET before it moves out */
const BIG: Record<string, string[]> = {
  WORKFLOW: ['graph_json'],
  WFVERSION: ['graph_json'],
  TASK: ['graph_json', 'node_states_json'],
  ASSET: ['text_content', 'meta_json'],
  MSG: ['content', 'meta_json'],
  UTPL: ['graph_json'],
  REVQ: ['msg'],
  TURN: ['draft_json'],
  APPROVAL: ['payload_json'],
  GRANT: ['songs_json'],
};
/** The BIG entry of an item by its sort key */
const kindOf = (sk: string) => (/^(MSG|REVQ|APPROVAL)#/.test(sk) ? sk.slice(0, sk.indexOf('#')) : sk);
interface TplEntry {
  id: string;
  name: string;
  src: string | null;
}
const SPILL_BUDGET = 350 * 1024;
const RETRIES = 8;

let seq = 0;
/** Order within one millisecond (one process): log lines and messages keep their write order */
const nextSeq = () => (seq = (seq + 1) % 1e6).toString().padStart(6, '0');

const key = (PK: string, SK: string) => ({ PK: { S: PK }, SK: { S: SK } });
const S = (it: Item | undefined, a: string) => (it?.[a]?.S ?? undefined) as string | undefined;
const N = (it: Item | undefined, a: string) => (it?.[a]?.N !== undefined ? Number(it[a].N) : undefined);
const byUpdatedDesc = <T extends { updated_at: number }>(rows: T[]) => rows.sort((a, b) => b.updated_at - a.updated_at);
interface UpdateOpts {
  /** Index keys to set, or (null) to remove */
  keys?: Record<string, string | null>;
  condition?: (e: Expr) => string;
  add?: Record<string, number>;
}
const likeAscii = (name: string, q: string) => asciiLower(name).includes(asciiLower(q));

export class DynamoRepo implements Repo {
  private readonly t: Table;
  constructor(opts: DynamoRepoOptions) {
    this.t = new Table(opts.client ?? new DynamoDBClient({}), opts.table, opts.spill);
  }

  async init() {
    // The table is made by deploy/cdk; nothing to migrate
  }

  // ---------------- generic item handling ----------------

  /** Values to write for a row's fields: big ones over their share go to the spill store */
  private async spillFields(kind: string, pk: string, sk: string, fields: Record<string, unknown>) {
    const big = BIG[kind] ?? [];
    const share = SPILL_BUDGET / Math.max(1, big.length);
    const set: Record<string, unknown> = {};
    const refs: Record<string, string> = {};
    const unref: string[] = [];
    for (const [f, v] of Object.entries(fields)) {
      if (v === undefined) continue;
      if (big.includes(f) && typeof v === 'string' && sizeOf(v) > share) {
        if (!this.t.spill) throw new Error(`${kind}.${f} is ${sizeOf(v)} bytes: too big for a DynamoDB item and no spill store is set`);
        const k = this.t.spillKey(pk, sk, f);
        await this.t.spill.put(k, v);
        set[f] = '';
        refs[f + SPILL_SUFFIX] = k;
      } else {
        set[f] = v;
        if (big.includes(f)) unref.push(f + SPILL_SUFFIX);
      }
    }
    return { set, refs, unref };
  }

  /** An item back to its row, spilled fields read back in */
  private async rowFrom<T>(it: Item | undefined): Promise<T | undefined> {
    if (!it) return undefined;
    const row = rowOf<Record<string, unknown>>(it);
    for (const [a, v] of Object.entries(it))
      if (a.endsWith(SPILL_SUFFIX) && v.S && this.t.spill) row[a.slice(0, -SPILL_SUFFIX.length)] = (await this.t.spill.get(v.S)) ?? '';
    return row as T;
  }
  private rowsFrom<T>(items: Item[]): Promise<T[]> {
    return Promise.all(items.map((it) => this.rowFrom<T>(it) as Promise<T>));
  }

  /** The item of a new row (big fields spilled) */
  private async itemOf(kind: string, pk: string, sk: string, row: object, keys: Record<string, string | undefined>): Promise<Item> {
    const { set, refs } = await this.spillFields(kind, pk, sk, row as Record<string, unknown>);
    return { ...toItem(set, { PK: pk, SK: sk, ...keys }), ...toItem({}, refs), _v: { N: '0' } };
  }
  private async putRow(kind: string, pk: string, sk: string, row: object, keys: Record<string, string | undefined>, condition?: string) {
    await this.t.put(await this.itemOf(kind, pk, sk, row, keys), condition ?? 'attribute_not_exists(PK)');
  }
  /** A new row as a transaction step (fails when the item exists) */
  private async putStep(
    kind: string,
    pk: string,
    sk: string,
    row: object,
    keys: Record<string, string | undefined>,
  ): Promise<TransactWriteItem> {
    return {
      Put: { TableName: this.t.name, Item: await this.itemOf(kind, pk, sk, row, keys), ConditionExpression: 'attribute_not_exists(PK)' },
    };
  }
  /** Spilled fields of items that are gone */
  private async dropSpill(items: Item[]) {
    if (!this.t.spill) return;
    for (const it of items)
      for (const f of BIG[kindOf(it.SK.S!)] ?? []) await this.t.spill.delete(this.t.spillKey(it.PK.S!, it.SK.S!, f)).catch(() => {});
  }
  /** Run a read-then-write step until its conditions hold (another writer changed what it read: read again) */
  private async retry<T>(what: string, step: () => Promise<T>): Promise<T> {
    for (let round = 0; round < RETRIES; round++) {
      try {
        return await step();
      } catch (e) {
        if (!isConditionFailure(e) && !isTransactionConflict(e)) throw e;
      }
    }
    throw new Error(`${what}: too many concurrent changes`);
  }

  /** The UpdateItem that sets `patch` (and keys), only on an existing item, plus an optional condition */
  private async updateInput(kind: string, pk: string, sk: string, patch: Record<string, unknown>, o: UpdateOpts = {}) {
    const { set, refs, unref } = await this.spillFields(kind, pk, sk, patch);
    const e = new Expr();
    const sets = [...Object.entries(set), ...Object.entries(refs)].map(([a, v]) => `${e.name(a)} = ${e.value(v)}`);
    const removes = unref.map((a) => e.name(a));
    for (const [a, v] of Object.entries(o.keys ?? {})) {
      if (v === null) removes.push(e.name(a));
      else sets.push(`${e.name(a)} = ${e.value(v)}`);
    }
    const adds = [`${e.name('_v')} ${e.value(1)}`, ...Object.entries(o.add ?? {}).map(([a, v]) => `${e.name(a)} ${e.value(v)}`)];
    const cond = [`attribute_exists(${e.name('PK')})`, ...(o.condition ? [`(${o.condition(e)})`] : [])].join(' AND ');
    return {
      TableName: this.t.name,
      Key: key(pk, sk),
      UpdateExpression: [
        sets.length ? `SET ${sets.join(', ')}` : '',
        removes.length ? `REMOVE ${removes.join(', ')}` : '',
        `ADD ${adds.join(', ')}`,
      ]
        .filter(Boolean)
        .join(' '),
      ConditionExpression: cond,
      ...e.parts(),
    };
  }

  /** Update an existing item; false when it is missing or the condition fails */
  private async update(kind: string, pk: string, sk: string, patch: Record<string, unknown>, o: UpdateOpts = {}): Promise<boolean> {
    try {
      await this.t.client.send(new UpdateItemCommand(await this.updateInput(kind, pk, sk, patch, o)));
      return true;
    } catch (e) {
      if (isConditionFailure(e)) return false;
      throw e;
    }
  }

  /** Delete items and their spilled fields (also ones written back inline since: those objects were left behind) */
  private async deleteItems(items: Item[]) {
    await this.dropSpill(items);
    await this.t.deleteAll(items.map((it) => ({ PK: it.PK.S!, SK: it.SK.S! })));
  }

  private async count(index: 'GSI1' | 'GSI2' | 'GSI3', pk: string, filter?: (it: Item) => boolean) {
    // Select=COUNT would still read every item; the collections counted here are one project's or one user's
    return (await this.t.query({ index, pk, filter })).length;
  }

  // ---------------- users ----------------

  private userKeys(u: Pick<UserRow, 'id' | 'created_at'>) {
    return { GSI1PK: 'USERS', GSI1SK: `${pad(u.created_at)}#${u.id}` };
  }

  users: Repo['users'] = {
    get: async (id) => this.rowFrom<UserRow>(await this.t.get(`USER#${id}`, 'USER')),
    byUsername: async (name) => {
      const n = await this.t.get(`USERNAME#${asciiLower(name)}`, 'USERNAME');
      return n ? this.users.get(S(n, 'user_id')!) : undefined;
    },
    list: async () => this.rowsFrom<UserRow>(await this.t.query({ index: 'GSI1', pk: 'USERS' })),
    count: async () => this.count('GSI1', 'USERS'),
    create: async (u) => {
      const row: UserRow = { prefs_json: '{}', ...u };
      try {
        await this.t.transact([
          {
            Put: {
              TableName: this.t.name,
              Item: toItem({ user_id: u.id }, { PK: `USERNAME#${asciiLower(u.username)}`, SK: 'USERNAME' }),
              ConditionExpression: 'attribute_not_exists(PK)',
            },
          },
          {
            Put: {
              TableName: this.t.name,
              Item: { ...toItem(row, { PK: `USER#${u.id}`, SK: 'USER', ...this.userKeys(u) }), _v: { N: '0' }, project_count: { N: '0' } },
              ConditionExpression: 'attribute_not_exists(PK)',
            },
          },
        ]);
        return true;
      } catch (e) {
        if (isConditionFailure(e)) return false;
        throw e;
      }
    },
    update: async (id, patch) => void (await this.update('USER', `USER#${id}`, 'USER', patch)),
    setRoleDisabled: async (id, c) => {
      for (let round = 0; round < RETRIES; round++) {
        const u = await this.users.get(id);
        if (!u) return 'not_found';
        const role = c.role ?? u.role;
        const disabled = c.disabled ?? u.disabled;
        const demotes = c.role === 'user' || !!c.disabled;
        const same = (e: Expr) => `${e.name('role')} = ${e.value(u.role)} AND ${e.name('disabled')} = ${e.value(u.disabled)}`;
        const change = await this.updateInput('USER', `USER#${id}`, 'USER', { role, disabled }, { condition: same });
        const checks: TransactWriteItem[] = [];
        if (demotes && u.role === 'admin') {
          // The check counts active admins with this one: at least two, i.e. enough other active admins, each still one
          // when the change is written (a concurrent demotion of one of them cancels this transaction)
          const others = (await this.users.list()).filter((x) => x.id !== id && x.role === 'admin' && !x.disabled);
          const need = 2 - (u.disabled ? 0 : 1);
          if (others.length < need) return 'last_admin';
          for (const o of others.slice(0, need)) {
            const e = new Expr();
            checks.push({
              ConditionCheck: {
                TableName: this.t.name,
                Key: key(`USER#${o.id}`, 'USER'),
                ConditionExpression: `${e.name('role')} = ${e.value('admin')} AND ${e.name('disabled')} = ${e.value(0)}`,
                ...e.parts(),
              },
            });
          }
        }
        try {
          await this.t.transact([{ Update: change }, ...checks]);
          return 'ok';
        } catch (e) {
          if (!isConditionFailure(e) && !isTransactionConflict(e)) throw e;
        }
      }
      throw new Error('users.setRoleDisabled: too many concurrent changes');
    },
    setRole: async (id, role) => void (await this.update('USER', `USER#${id}`, 'USER', { role })),
    delete: async (id) => {
      const u = await this.t.get(`USER#${id}`, 'USER');
      if (!u) return;
      for (const p of await this.t.query({ index: 'GSI1', pk: `USER#${id}#PROJECT` })) await this.projects.delete(S(p, 'id')!);
      for (const c of await this.t.query({ index: 'GSI3', pk: `USER#${id}#CHAT` })) await this.chats.delete(S(c, 'id')!);
      const own: Item[] = [];
      for (const kind of ['SESSION', 'NOTIF', 'AGTOK', 'CHAR', 'UTPL', 'COVERUP'])
        own.push(...(await this.t.query({ index: 'GSI1', pk: `USER#${id}#${kind}` })));
      own.push(...(await this.t.query({ pk: `TPLCOVER#${id}` })), toItem({}, { PK: `UTPLIDX#${id}`, SK: 'UTPLIDX' }));
      const name = S(u, 'username');
      if (name) own.push(toItem({}, { PK: `USERNAME#${asciiLower(name)}`, SK: 'USERNAME' }));
      await this.deleteItems([...own, u]);
    },
  };

  // ---------------- sessions ----------------

  sessions: Repo['sessions'] = {
    create: async (s) =>
      this.t.put({
        ...toItem(s, {
          PK: `SESSION#${s.token_hash}`,
          SK: 'SESSION',
          GSI1PK: `USER#${s.user_id}#SESSION`,
          GSI1SK: `${pad(s.created_at)}#${s.token_hash}`,
        }),
        expiresAt: { N: String(Math.ceil(s.expires_at / 1000)) },
      }),
    withUser: async (h) => {
      const s = await this.rowFrom<SessionRow>(await this.t.get(`SESSION#${h}`, 'SESSION'));
      const u = s && (await this.users.get(s.user_id));
      return u ? { ...u, expires_at: s!.expires_at } : undefined;
    },
    delete: async (h) => this.t.deleteAll([{ PK: `SESSION#${h}`, SK: 'SESSION' }]),
    deleteForUser: async (userId, except) =>
      this.deleteItems(await this.t.query({ index: 'GSI1', pk: `USER#${userId}#SESSION`, filter: (it) => S(it, 'token_hash') !== except })),
    // The table's TTL removes expired sessions (expiresAt); withUser checks expires_at itself, as TTL deletion lags
    deleteExpired: async () => {},
  };

  // ---------------- settings ----------------

  settings: Repo['settings'] = {
    list: async () => (await this.t.query({ pk: 'SETTINGS' })).map((it) => ({ key: S(it, 'SK')!, value: S(it, 'value') ?? '' })),
    get: async (k) => S(await this.t.get('SETTINGS', k), 'value'),
    put: async (k, value, at) => this.t.put(toItem({ value, updated_at: at }, { PK: 'SETTINGS', SK: k })),
    putIf: async (k, value, at, expected) => {
      const e = new Expr();
      const cond = expected === undefined ? `attribute_not_exists(${e.name('PK')})` : `${e.name('value')} = ${e.value(expected)}`;
      try {
        await this.t.client.send(
          new PutItemCommand({
            TableName: this.t.name,
            Item: toItem({ value, updated_at: at }, { PK: 'SETTINGS', SK: k }),
            ConditionExpression: cond,
            ...e.parts(),
          }),
        );
        return true;
      } catch (err) {
        if (isConditionFailure(err)) return false;
        throw err;
      }
    },
  };

  // ---------------- projects ----------------

  private projectPut(p: Omit<ProjectRow, 'cover_asset_id' | 'budget_usd' | 'budget_alerted'>): TransactWriteItem {
    const row: ProjectRow = { cover_asset_id: null, budget_usd: null, budget_alerted: 0, ...p };
    return {
      Put: {
        TableName: this.t.name,
        Item: {
          ...toItem(row, {
            PK: `PROJECT#${p.id}`,
            SK: 'PROJECT',
            GSI1PK: `USER#${p.owner_id}#PROJECT`,
            GSI1SK: `${pad(p.created_at)}#${p.id}`,
            GSI2PK: 'PROJECTS',
            GSI2SK: `${pad(p.created_at)}#${p.id}`,
          }),
          _v: { N: '0' },
          spent_usd: { N: '0' },
        },
        ConditionExpression: 'attribute_not_exists(PK)',
      },
    };
  }
  private ownerCount(ownerId: string, by: number, onlyFromZero = false): TransactWriteItem {
    const e = new Expr();
    const cnt = e.name('project_count');
    const zero = onlyFromZero ? ` AND (attribute_not_exists(${cnt}) OR ${cnt} = ${e.value(0)})` : '';
    return {
      Update: {
        TableName: this.t.name,
        Key: key(`USER#${ownerId}`, 'USER'),
        UpdateExpression: `ADD ${cnt} ${e.value(by)}`,
        ConditionExpression: `attribute_exists(${e.name('PK')})${zero}`,
        ...e.parts(),
      },
    };
  }

  projects: Repo['projects'] = {
    get: async (id) => this.rowFrom<ProjectRow>(await this.t.get(`PROJECT#${id}`, 'PROJECT')),
    listByOwner: async (owner) =>
      byUpdatedDesc(await this.rowsFrom<ProjectRow>(await this.t.query({ index: 'GSI1', pk: `USER#${owner}#PROJECT` }))),
    listAll: async () => byUpdatedDesc(await this.rowsFrom<ProjectRow>(await this.t.query({ index: 'GSI2', pk: 'PROJECTS' }))),
    create: async (p) => this.t.transact([this.projectPut(p), this.ownerCount(p.owner_id, 1)]),
    createFirst: async (p) => {
      try {
        await this.t.transact([this.projectPut(p), this.ownerCount(p.owner_id, 1, true)]);
        return true;
      } catch (e) {
        if (isConditionFailure(e)) return false;
        throw e;
      }
    },
    update: async (id, patch) => void (await this.update('PROJECT', `PROJECT#${id}`, 'PROJECT', patch)),
    setBudget: async (id, budget) =>
      void (await this.update('PROJECT', `PROJECT#${id}`, 'PROJECT', { budget_usd: budget, budget_alerted: 0 })),
    claimBudgetAlert: async (id) =>
      this.update(
        'PROJECT',
        `PROJECT#${id}`,
        'PROJECT',
        { budget_alerted: 1 },
        { condition: (e) => `${e.name('budget_alerted')} = ${e.value(0)}` },
      ),
    delete: async (id) => {
      const p = await this.t.get(`PROJECT#${id}`, 'PROJECT');
      if (!p) return;
      for (const w of await this.t.query({ index: 'GSI1', pk: `PROJECT#${id}#WORKFLOW` })) await this.workflows.delete(S(w, 'id')!);
      for (const t of await this.t.query({ index: 'GSI1', pk: `PROJECT#${id}#TASK` })) await this.removeTask(t);
      for (const c of await this.t.query({ index: 'GSI1', pk: `PROJECT#${id}#CHAT` })) await this.chats.delete(S(c, 'id')!);
      const rest: Item[] = [];
      for (const kind of ['ASSET', 'FEEDBACK', 'RATING'])
        rest.push(...(await this.t.query({ index: 'GSI1', pk: `PROJECT#${id}#${kind}` })));
      rest.push(...(await this.t.query({ index: 'GSI2', pk: `PROJECT#${id}#AGTOK` })));
      await this.deleteItems([...rest, p]);
      await this.t.transact([this.ownerCount(S(p, 'owner_id')!, -1)]).catch(() => {}); // the owner may be going too
    },
    stats: async (id) => ({
      tasks: await this.count('GSI1', `PROJECT#${id}#TASK`),
      assets: await this.count('GSI1', `PROJECT#${id}#ASSET`, (it) => (MEDIA_KINDS as readonly string[]).includes(S(it, 'kind') ?? '')),
      workflows: await this.count('GSI1', `PROJECT#${id}#WORKFLOW`),
    }),
    spentUsd: async (id) => N(await this.t.get(`PROJECT#${id}`, 'PROJECT'), 'spent_usd') ?? 0,
  };

  // ---------------- workflows ----------------

  workflows: Repo['workflows'] = {
    get: async (id) => this.rowFrom<WorkflowRow>(await this.t.get(`WORKFLOW#${id}`, 'WORKFLOW')),
    create: async (w) =>
      this.putRow('WORKFLOW', `WORKFLOW#${w.id}`, 'WORKFLOW', w, {
        GSI1PK: `PROJECT#${w.project_id}#WORKFLOW`,
        GSI1SK: `${pad(w.created_at)}#${w.id}`,
      }),
    update: async (id, patch) => void (await this.update('WORKFLOW', `WORKFLOW#${id}`, 'WORKFLOW', patch)),
    delete: async (id) => {
      const w = await this.t.get(`WORKFLOW#${id}`, 'WORKFLOW');
      if (!w) return;
      await this.deleteItems([...(await this.t.query({ index: 'GSI1', pk: `WORKFLOW#${id}#WFVERSION` })), w]);
    },
    listByProject: async (pid) =>
      byUpdatedDesc(await this.rowsFrom<WorkflowRow>(await this.t.query({ index: 'GSI1', pk: `PROJECT#${pid}#WORKFLOW` }))),
    listWithChatActivity: async (pid) => {
      const workflows = await this.workflows.listByProject(pid);
      const chats = await this.t.query({ index: 'GSI1', pk: `PROJECT#${pid}#CHAT`, filter: (it) => !!S(it, 'workflow_id') });
      const info = new Map<string, { at: number | null; ran: boolean }>();
      for (const c of chats) {
        const cid = S(c, 'id')!;
        const wid = S(c, 'workflow_id')!;
        const last = (await this.t.query({ pk: `CHAT#${cid}`, sk: { prefix: 'MSG#' }, forward: false, limit: 1 }))[0];
        const ran = (await this.t.query({ index: 'GSI3', pk: `CHAT#${cid}#TASK`, limit: 1 })).length > 0;
        const cur = info.get(wid) ?? { at: null, ran: false };
        const at = N(last, 'created_at') ?? null;
        info.set(wid, { at: at !== null && (cur.at === null || at > cur.at) ? at : cur.at, ran: cur.ran || ran });
      }
      return workflows.map((w) => ({ ...w, chat_at: info.get(w.id)?.at ?? null, chat_ran: info.get(w.id)?.ran ? 1 : 0 }));
    },
  };

  workflowVersions: Repo['workflowVersions'] = {
    get: async (id) => this.rowFrom<WorkflowVersionRow>(await this.t.get(`WFVERSION#${id}`, 'WFVERSION')),
    list: async (wid, limit) =>
      this.rowsFrom<WorkflowVersionRow>(await this.t.query({ index: 'GSI1', pk: `WORKFLOW#${wid}#WFVERSION`, forward: false, limit })),
    count: async (wid) => this.count('GSI1', `WORKFLOW#${wid}#WFVERSION`),
    // Through createNumbered too, so the workflow's version_count stays the number of its versions
    create: async ({ name, ...v }) => void (await this.workflowVersions.createNumbered(v, () => name)),
    createNumbered: async (v, makeName) =>
      this.retry('workflowVersions.createNumbered', async () => {
        const w = await this.t.get(`WORKFLOW#${v.workflow_id}`, 'WORKFLOW');
        if (!w) throw new Error('workflow not found');
        const cur = N(w, 'version_count');
        // A workflow from before the counter: its versions are counted once, the counter starts from there
        const n = (cur ?? (await this.workflowVersions.count(v.workflow_id))) + 1;
        const name = makeName(n);
        const e = new Expr();
        const vc = e.name('version_count');
        await this.t.transact([
          await this.putStep(
            'WFVERSION',
            `WFVERSION#${v.id}`,
            'WFVERSION',
            { ...v, name },
            {
              GSI1PK: `WORKFLOW#${v.workflow_id}#WFVERSION`,
              GSI1SK: `${pad(v.created_at)}#${v.id}`,
            },
          ),
          {
            Update: {
              TableName: this.t.name,
              Key: key(`WORKFLOW#${v.workflow_id}`, 'WORKFLOW'),
              UpdateExpression: `SET ${vc} = ${e.value(n)}`,
              ConditionExpression:
                cur === undefined ? `attribute_exists(${e.name('PK')}) AND attribute_not_exists(${vc})` : `${vc} = ${e.value(cur)}`,
              ...e.parts(),
            },
          },
        ]);
        return name;
      }),
    delete: async (id, wid) =>
      this.retry('workflowVersions.delete', async () => {
        const v = await this.t.get(`WFVERSION#${id}`, 'WFVERSION');
        if (!v || S(v, 'workflow_id') !== wid) return;
        const w = await this.t.get(`WORKFLOW#${wid}`, 'WORKFLOW');
        // shortcut: a workflow without the counter yet (from before it) only loses the version; its first numbered
        // save counts what is left
        if (N(w, 'version_count') === undefined) return this.deleteItems([v]);
        const e = new Expr();
        const vc = e.name('version_count');
        await this.t.transact([
          { Delete: { TableName: this.t.name, Key: key(`WFVERSION#${id}`, 'WFVERSION'), ConditionExpression: 'attribute_exists(PK)' } },
          {
            Update: {
              TableName: this.t.name,
              Key: key(`WORKFLOW#${wid}`, 'WORKFLOW'),
              UpdateExpression: `ADD ${vc} ${e.value(-1)}`,
              ConditionExpression: `attribute_exists(${vc})`,
              ...e.parts(),
            },
          },
        ]);
        await this.dropSpill([v]);
      }),
  };

  // ---------------- tasks ----------------

  private taskKeys(t: Pick<TaskRow, 'id' | 'project_id' | 'workflow_id' | 'chat_id' | 'created_at'>) {
    const sk = `${pad(t.created_at)}#${t.id}`;
    return {
      GSI1PK: `PROJECT#${t.project_id}#TASK`,
      GSI1SK: sk,
      GSI2PK: t.workflow_id ? `WORKFLOW#${t.workflow_id}#TASK` : undefined,
      GSI2SK: t.workflow_id ? sk : undefined,
      GSI3PK: t.chat_id ? `CHAT#${t.chat_id}#TASK` : undefined,
      GSI3SK: t.chat_id ? sk : undefined,
    };
  }
  private marker(status: string, t: Pick<TaskRow, 'id' | 'created_at' | 'module'>) {
    return toItem({ task_id: t.id, module: t.module }, { PK: `TASKQ#${status}`, SK: `${pad(t.created_at)}#${t.id}` });
  }
  private async taskItem(id: string) {
    return this.t.get(`TASK#${id}`, 'TASK');
  }
  /** A task item and its logs and queue marker (cascades; no cost bookkeeping, the project goes too) */
  private async removeTask(it: Item) {
    const id = S(it, 'id')!;
    const status = S(it, 'status')!;
    const logs = await this.t.query({ pk: `TASK#${id}`, sk: { prefix: 'LOG#' } });
    const marks = ACTIVE_STATUSES.includes(status as TaskStatus)
      ? [this.marker(status, { id, created_at: N(it, 'created_at')!, module: S(it, 'module') ?? null })]
      : [];
    await this.deleteItems([...logs, ...marks, it]);
  }

  /** Change status from exactly `cur.status` (and other fields), moving the queue marker in the same transaction */
  private async moveStatus(cur: TaskRow, patch: Record<string, unknown> & { status: TaskStatus }) {
    const same = (e: Expr) => `${e.name('status')} = ${e.value(cur.status)}`;
    const items: TransactWriteItem[] = [{ Update: await this.updateInput('TASK', `TASK#${cur.id}`, 'TASK', patch, { condition: same }) }];
    if (patch.status !== cur.status) {
      if (ACTIVE_STATUSES.includes(cur.status))
        items.push({ Delete: { TableName: this.t.name, Key: key(`TASKQ#${cur.status}`, `${pad(cur.created_at)}#${cur.id}`) } });
      if (ACTIVE_STATUSES.includes(patch.status)) items.push({ Put: { TableName: this.t.name, Item: this.marker(patch.status, cur) } });
    }
    await this.t.transact(items);
  }

  tasks: Repo['tasks'] = {
    get: async (id) => this.rowFrom<TaskRow>(await this.taskItem(id)),
    create: async (t) => {
      const row: TaskRow = {
        label: null,
        cost_usd: 0,
        prior_run_ms: 0,
        current_node: null,
        error: null,
        started_at: null,
        finished_at: null,
        ...t,
      };
      const { set, refs } = await this.spillFields('TASK', `TASK#${t.id}`, 'TASK', row as unknown as Record<string, unknown>);
      const items: TransactWriteItem[] = [
        {
          Put: {
            TableName: this.t.name,
            Item: { ...toItem(set, { PK: `TASK#${t.id}`, SK: 'TASK', ...this.taskKeys(t) }), ...toItem({}, refs), _v: { N: '0' } },
            ConditionExpression: 'attribute_not_exists(PK)',
          },
        },
      ];
      if (ACTIVE_STATUSES.includes(row.status)) items.push({ Put: { TableName: this.t.name, Item: this.marker(row.status, row) } });
      await this.t.transact(items);
    },
    update: async (id, patch) => {
      const keys: Record<string, string | null> = {};
      if ('workflow_id' in patch) {
        const t = await this.tasks.get(id);
        if (!t) return;
        const k = this.taskKeys({ ...t, workflow_id: patch.workflow_id ?? null });
        keys.GSI2PK = k.GSI2PK ?? null;
        keys.GSI2SK = k.GSI2SK ?? null;
      }
      await this.update('TASK', `TASK#${id}`, 'TASK', patch, { keys });
    },
    transition: async (id, from, patch, opts) => {
      for (let round = 0; round < RETRIES; round++) {
        const cur = await this.tasks.get(id);
        if (!cur || !from.includes(cur.status)) return false;
        const p: Record<string, unknown> & { status: TaskStatus } = { ...patch };
        if (opts?.startedAtIfUnset !== undefined && cur.started_at == null) p.started_at = opts.startedAtIfUnset;
        try {
          await this.moveStatus(cur, p);
          return true;
        } catch (e) {
          if (!isConditionFailure(e) && !isTransactionConflict(e)) throw e; // status changed since the read: look again
        }
      }
      return false;
    },
    setNodeState: async (id, nodeId, state, opts) => {
      // node_states_json is one attribute (and may be spilled): read, merge, write back only if no one wrote in between
      for (let round = 0; round < RETRIES * 4; round++) {
        const it = await this.taskItem(id);
        if (!it) return undefined;
        const row = (await this.rowFrom<TaskRow>(it))!;
        if (opts?.whileRunning && row.status !== 'running') return undefined;
        const cur = JSON.parse(row.node_states_json || '{}') as Record<string, NodeRunState>;
        // Checked on every read: the write below only lands when no one wrote since (_v), so the check still holds
        if (opts?.onlyIf && !opts.onlyIf(cur[nodeId])) return undefined;
        const states = { ...cur, [nodeId]: state };
        const v = N(it, '_v');
        // _v moves with every write of the item, the status included
        const unchanged = (e: Expr) => (v === undefined ? `attribute_not_exists(${e.name('_v')})` : `${e.name('_v')} = ${e.value(v)}`);
        if (await this.update('TASK', `TASK#${id}`, 'TASK', { node_states_json: JSON.stringify(states) }, { condition: unchanged }))
          return states;
        await new Promise((r) => setTimeout(r, 10 + Math.random() * 20 * (round + 1)));
      }
      throw new Error(`tasks.setNodeState(${id}, ${nodeId}): too many concurrent writers`);
    },
    claimNextQueued: async (t) => {
      for (let round = 0; round < RETRIES; round++) {
        const marks = await this.t.query({ pk: 'TASKQ#queued', limit: 5 });
        if (!marks.length) return undefined;
        for (const m of marks) {
          const id = S(m, 'task_id')!;
          if (await this.tasks.transition(id, ['queued'], { status: 'running' }, { startedAtIfUnset: t })) return this.tasks.get(id);
          // Gone or taken by another instance: a stale marker of a vanished task is cleaned up
          if (!(await this.taskItem(id))) await this.t.deleteAll([{ PK: S(m, 'PK')!, SK: S(m, 'SK')! }]);
        }
      }
      return undefined;
    },
    addCost: async (id, usd) => {
      const t = await this.taskItem(id);
      const pid = S(t, 'project_id');
      if (!t || !pid) return undefined;
      const add = (pk: string, sk: string, attr: string): TransactWriteItem => {
        const x = new Expr();
        return {
          Update: {
            TableName: this.t.name,
            Key: key(pk, sk),
            // _v too: a delete that read the task before this cost was added fails its check and reads again
            UpdateExpression: `ADD ${x.name(attr)} ${x.value(usd)}, ${x.name('_v')} ${x.value(1)}`,
            ConditionExpression: `attribute_exists(${x.name('PK')})`,
            ...x.parts(),
          },
        };
      };
      try {
        // The task's cost and the project's running total move together
        await this.t.transact([add(`TASK#${id}`, 'TASK', 'cost_usd'), add(`PROJECT#${pid}`, 'PROJECT', 'spent_usd')]);
        return pid;
      } catch (err) {
        if (isConditionFailure(err)) return undefined;
        throw err;
      }
    },
    delete: async (id) => void (await this.deleteTask(id, false)),
    deleteIfInactive: async (id) => this.deleteTask(id, true),
    listForProject: async (pid, q) => this.listTasks(pid, q),
    listByWorkflow: async (wid) => this.rowsFrom<TaskRow>(await this.t.query({ index: 'GSI2', pk: `WORKFLOW#${wid}#TASK` })),
    listWithoutWorkflow: async (pid) =>
      this.rowsFrom<TaskRow>(await this.t.query({ index: 'GSI1', pk: `PROJECT#${pid}#TASK`, filter: (it) => !S(it, 'workflow_id') })),
    listByStatus: async (status) => {
      if (!ACTIVE_STATUSES.includes(status)) throw new Error(`tasks.listByStatus: only ${ACTIVE_STATUSES.join(' / ')} are indexed`);
      const rows: TaskRow[] = [];
      for (const m of await this.t.query({ pk: `TASKQ#${status}` })) {
        const t = await this.tasks.get(S(m, 'task_id')!);
        if (t?.status === status) rows.push(t);
      }
      return rows;
    },
    countActiveByModule: async (module) => {
      let n = 0;
      for (const s of ACTIVE_STATUSES) n += (await this.t.query({ pk: `TASKQ#${s}`, filter: (it) => S(it, 'module') === module })).length;
      return n;
    },
  };

  /** Delete a task with its logs; its cost leaves the project's total in the same transaction */
  private async deleteTask(id: string, onlyInactive: boolean): Promise<boolean> {
    for (let round = 0; round < RETRIES; round++) {
      const it = await this.taskItem(id);
      if (!it) return false;
      const status = S(it, 'status')!;
      if (onlyInactive && ACTIVE_STATUSES.includes(status as TaskStatus)) return false;
      const cost = N(it, 'cost_usd') ?? 0;
      const e = new Expr();
      const items: TransactWriteItem[] = [
        {
          Delete: {
            TableName: this.t.name,
            Key: key(`TASK#${id}`, 'TASK'),
            // Unchanged since the read: no cost was added and the status did not move meanwhile
            ConditionExpression: `${e.name('_v')} = ${e.value(N(it, '_v') ?? 0)}`,
            ...e.parts(),
          },
        },
      ];
      if (cost) {
        const x = new Expr();
        items.push({
          Update: {
            TableName: this.t.name,
            Key: key(`PROJECT#${S(it, 'project_id')}`, 'PROJECT'),
            UpdateExpression: `ADD ${x.name('spent_usd')} ${x.value(-cost)}`,
            ConditionExpression: `attribute_exists(${x.name('PK')})`,
            ...x.parts(),
          },
        });
      }
      if (ACTIVE_STATUSES.includes(status as TaskStatus))
        items.push({ Delete: { TableName: this.t.name, Key: key(`TASKQ#${status}`, `${pad(N(it, 'created_at')!)}#${id}`) } });
      try {
        await this.t.transact(items);
      } catch (err) {
        if (isConditionFailure(err) || isTransactionConflict(err)) continue;
        throw err;
      }
      await this.deleteItems([...(await this.t.query({ pk: `TASK#${id}`, sk: { prefix: 'LOG#' } })), it]);
      return true;
    }
    return false;
  }

  private async listTasks(pid: string, q: TaskQuery): Promise<TaskRow[]> {
    const keep = (it: Item) =>
      S(it, 'project_id') === pid &&
      (!q.statuses?.length || q.statuses.includes(S(it, 'status') ?? '')) &&
      (!q.module || S(it, 'module') === q.module) &&
      (q.since === undefined || (N(it, 'created_at') ?? 0) >= q.since) &&
      (!q.costOnly || (N(it, 'cost_usd') ?? 0) > 0);
    if (q.workflowId) {
      const items = await this.t.query({ index: 'GSI2', pk: `WORKFLOW#${q.workflowId}#TASK`, filter: keep });
      if (q.withChats)
        for (const c of await this.t.query({ index: 'GSI2', pk: `WORKFLOW#${q.workflowId}#CHAT` }))
          items.push(...(await this.t.query({ index: 'GSI3', pk: `CHAT#${S(c, 'id')}#TASK`, filter: keep })));
      const seen = new Set<string>();
      const unique = items.filter((it) => !seen.has(S(it, 'id')!) && seen.add(S(it, 'id')!));
      unique.sort((a, b) => (S(b, 'GSI1SK')! < S(a, 'GSI1SK')! ? -1 : 1));
      return this.rowsFrom<TaskRow>(unique.slice(0, q.limit));
    }
    return this.rowsFrom<TaskRow>(
      await this.t.query({
        index: 'GSI1',
        pk: `PROJECT#${pid}#TASK`,
        ...(q.since !== undefined ? { sk: { gte: pad(q.since) } } : {}),
        forward: false,
        filter: keep,
        limit: q.limit,
      }),
    );
  }

  taskLogs: Repo['taskLogs'] = {
    add: async (taskId, l) => this.t.put(toItem({ ...l }, { PK: `TASK#${taskId}`, SK: `LOG#${pad(l.ts)}#${nextSeq()}` })),
    list: async (taskId, limit) =>
      (await this.t.query({ pk: `TASK#${taskId}`, sk: { prefix: 'LOG#' }, limit })).map((it) => ({
        ts: N(it, 'ts')!,
        level: S(it, 'level')!,
        nodeId: (fromAttr(it.nodeId) as string | null) ?? null,
        message: S(it, 'message') ?? '',
      })),
  };

  // ---------------- assets ----------------

  assets: Repo['assets'] = {
    get: async (id) => this.rowFrom<AssetRow>(await this.t.get(`ASSET#${id}`, 'ASSET')),
    getMany: async (pid, ids) => {
      // 16 reads at a time: the media URLs of a task list name a few hundred assets
      const unique = [...new Set(ids)];
      const out: AssetRow[] = [];
      for (let i = 0; i < unique.length; i += 16) {
        const rows = await Promise.all(unique.slice(i, i + 16).map((id) => this.assets.get(id)));
        for (const a of rows) if (a?.project_id === pid) out.push(a);
      }
      return out;
    },
    create: async (a) =>
      this.putRow('ASSET', `ASSET#${a.id}`, 'ASSET', a, {
        GSI1PK: `PROJECT#${a.project_id}#ASSET`,
        GSI1SK: `${pad(a.created_at)}#${a.id}`,
        GSI2PK: a.task_id ? `TASK#${a.task_id}#ASSET` : undefined,
        GSI2SK: a.task_id ? `${pad(a.created_at)}#${a.id}` : undefined,
      }),
    update: async (id, patch) => void (await this.update('ASSET', `ASSET#${id}`, 'ASSET', patch)),
    mergeMeta: async (id, patch) => {
      // Optimistic: written only if the item is unchanged since it was read (_v), else read again
      for (let round = 0; round < RETRIES; round++) {
        const it = await this.t.get(`ASSET#${id}`, 'ASSET');
        if (!it) return;
        const cur = (await this.rowFrom<AssetRow>(it))!;
        let meta: Record<string, unknown> = {};
        try {
          meta = JSON.parse(cur.meta_json || '{}');
        } catch {}
        const v = N(it, '_v') ?? 0;
        const ok = await this.update(
          'ASSET',
          `ASSET#${id}`,
          'ASSET',
          { meta_json: JSON.stringify({ ...meta, ...patch }) },
          { condition: (e) => `${e.name('_v')} = ${e.value(v)}` },
        );
        if (ok) return;
      }
      throw new Error('assets.mergeMeta: too many concurrent changes');
    },
    setFavorite: async (pid, ids) => {
      for (const id of new Set(ids))
        await this.update(
          'ASSET',
          `ASSET#${id}`,
          'ASSET',
          { favorite: 1 },
          { condition: (e) => `${e.name('project_id')} = ${e.value(pid)}` },
        );
    },
    delete: async (id) => {
      const it = await this.t.get(`ASSET#${id}`, 'ASSET');
      if (it) await this.deleteItems([it]);
    },
    deleteByTask: async (tid) => this.deleteItems(await this.t.query({ index: 'GSI2', pk: `TASK#${tid}#ASSET` })),
    listByTask: async (tid) => this.rowsFrom<AssetRow>(await this.t.query({ index: 'GSI2', pk: `TASK#${tid}#ASSET` })),
    countByTask: async (tid, kinds) => this.count('GSI2', `TASK#${tid}#ASSET`, (it) => !kinds || kinds.includes(S(it, 'kind') ?? '')),
    listForProject: async (pid, q) =>
      this.rowsFrom<AssetRow>(
        await this.t.query({
          index: 'GSI1',
          pk: `PROJECT#${pid}#ASSET`,
          forward: false,
          limit: q.limit,
          filter:
            q.kind || q.favorite || q.q
              ? (it) =>
                  (!q.kind || S(it, 'kind') === q.kind) &&
                  (!q.favorite || N(it, 'favorite') === 1) &&
                  (!q.q || likeAscii(S(it, 'name') ?? '', q.q))
              : undefined,
        }),
      ),
    history: async (q) => {
      const rows: (AssetRow & { project_name: string; stars: number | null })[] = [];
      for (const pid of q.projectIds) {
        const p = await this.projects.get(pid);
        if (!p) continue;
        const stars = new Map((await this.ratings.list(pid, q.userId, 'asset')).map((r) => [r.target_id, r.stars] as const));
        for (const a of await this.rowsFrom<AssetRow>(await this.t.query({ index: 'GSI1', pk: `PROJECT#${pid}#ASSET` }))) {
          const s = stars.get(a.id) ?? null;
          if (q.kind ? a.kind !== q.kind : !(MEDIA_KINDS as readonly string[]).includes(a.kind)) continue;
          if (!a.file_path || (q.favorite && !a.favorite) || (q.minStars && (s ?? 0) < q.minStars) || (q.q && !likeAscii(a.name, q.q)))
            continue;
          rows.push({ ...a, project_name: p.name, stars: s });
        }
      }
      rows.sort((a, b) => b.created_at - a.created_at || (a.id < b.id ? 1 : -1));
      return {
        total: rows.length,
        rows: rows.slice(q.offset, q.offset + q.limit).map(({ text_content: _t, ...r }) => r),
      };
    },
  };

  // ---------------- chats and messages ----------------

  private chatKeys(c: Pick<ChatRow, 'id' | 'project_id' | 'user_id' | 'workflow_id' | 'created_at'>) {
    const sk = `${pad(c.created_at)}#${c.id}`;
    return {
      GSI1PK: `PROJECT#${c.project_id}#CHAT`,
      GSI1SK: sk,
      GSI2PK: c.workflow_id ? `WORKFLOW#${c.workflow_id}#CHAT` : undefined,
      GSI2SK: c.workflow_id ? sk : undefined,
      GSI3PK: `USER#${c.user_id}#CHAT`,
      GSI3SK: sk,
    };
  }
  private async messagesOf(
    chatId: string,
    opts: { forward?: boolean; from?: number; to?: number; filter?: (it: Item) => boolean; limit?: number },
  ) {
    const lo = opts.from !== undefined ? `MSG#${pad(opts.from)}` : 'MSG#';
    const hi = opts.to !== undefined ? `MSG#${pad(opts.to)}#\uffff` : 'MSG#\uffff';
    return this.t.query({ pk: `CHAT#${chatId}`, sk: { between: [lo, hi] }, forward: opts.forward, filter: opts.filter, limit: opts.limit });
  }

  chats: Repo['chats'] = {
    get: async (id) => this.rowFrom<ChatRow>(await this.t.get(`CHAT#${id}`, 'CHAT')),
    create: async (c) => {
      const row: ChatRow = { collab_mode: 'auto', director: null, ...c };
      await this.putRow('CHAT', `CHAT#${c.id}`, 'CHAT', row, this.chatKeys(row));
    },
    update: async (id, patch) => {
      const keys: Record<string, string | null> = {};
      if ('workflow_id' in patch) {
        const c = await this.chats.get(id);
        if (!c) return;
        const k = this.chatKeys({ ...c, workflow_id: patch.workflow_id ?? null });
        keys.GSI2PK = k.GSI2PK ?? null;
        keys.GSI2SK = k.GSI2SK ?? null;
      }
      await this.update('CHAT', `CHAT#${id}`, 'CHAT', patch, { keys });
    },
    delete: async (id) => {
      // The chat item and its messages share a partition
      await this.deleteItems(await this.t.query({ pk: `CHAT#${id}` }));
    },
    listByProject: async (pid) => this.rowsFrom<ChatRow>(await this.t.query({ index: 'GSI1', pk: `PROJECT#${pid}#CHAT` })),
    listForWorkflow: async (pid, userId, wid) => {
      const items = wid
        ? await this.t.query({
            index: 'GSI2',
            pk: `WORKFLOW#${wid}#CHAT`,
            filter: (it) => S(it, 'project_id') === pid && S(it, 'user_id') === userId,
          })
        : await this.t.query({
            index: 'GSI1',
            pk: `PROJECT#${pid}#CHAT`,
            filter: (it) => S(it, 'user_id') === userId && !S(it, 'workflow_id'),
          });
      return byUpdatedDesc(await this.rowsFrom<ChatRow>(items));
    },
    listForWork: async (userId, wid, chatId) => {
      const ids = new Set<string>((await this.t.query({ index: 'GSI2', pk: `WORKFLOW#${wid}#CHAT` })).map((it) => S(it, 'id')!));
      for (const t of await this.t.query({ index: 'GSI2', pk: `WORKFLOW#${wid}#TASK` })) if (S(t, 'chat_id')) ids.add(S(t, 'chat_id')!);
      if (chatId) ids.add(chatId);
      const rows: ChatRow[] = [];
      for (const id of ids) {
        const c = await this.chats.get(id);
        if (c?.user_id === userId) rows.push(c);
      }
      return byUpdatedDesc(rows);
    },
    clearDirector: async (pid, d) => {
      for (const c of await this.t.query({ index: 'GSI1', pk: `PROJECT#${pid}#CHAT`, filter: (it) => S(it, 'director') === d }))
        await this.update('CHAT', S(c, 'PK')!, 'CHAT', { director: null }, { condition: (e) => `${e.name('director')} = ${e.value(d)}` });
    },
  };

  messages: Repo['messages'] = {
    add: async (m) => this.putRow('MSG', `CHAT#${m.chat_id}`, `MSG#${pad(m.created_at)}#${nextSeq()}#${m.id}`, m, {}),
    list: async (chatId, o = {}) =>
      this.rowsFrom<MessageRow>(
        await this.messagesOf(chatId, {
          from: o.from,
          to: o.to,
          filter: o.roles ? (it) => o.roles!.includes(S(it, 'role') ?? '') : undefined,
        }),
      ),
    listForChats: async (ids, roles) => {
      const all: MessageRow[] = [];
      for (const id of ids) all.push(...(await this.messages.list(id, { roles })));
      return all.sort((a, b) => a.created_at - b.created_at);
    },
    recent: async (chatId, roles, limit) =>
      this.rowsFrom<MessageRow>(
        await this.messagesOf(chatId, { forward: false, filter: (it) => roles.includes(S(it, 'role') ?? ''), limit }),
      ),
    latestAt: async (chatId, role, at) =>
      N((await this.messagesOf(chatId, { forward: false, to: at, filter: (it) => S(it, 'role') === role, limit: 1 }))[0], 'created_at'),
  };

  // ---------------- notifications ----------------

  notifications: Repo['notifications'] = {
    create: async (n) =>
      this.t.put({
        ...toItem(n, { PK: `NOTIF#${n.id}`, SK: 'NOTIF', GSI1PK: `USER#${n.user_id}#NOTIF`, GSI1SK: `${pad(n.created_at)}#${n.id}` }),
        _v: { N: '0' },
      }),
    list: async (userId, limit) =>
      this.rowsFrom<NotificationRow>(await this.t.query({ index: 'GSI1', pk: `USER#${userId}#NOTIF`, forward: false, limit })),
    countUnread: async (userId) => this.count('GSI1', `USER#${userId}#NOTIF`, (it) => N(it, 'read') === 0),
    markRead: async (userId, ids) => {
      const targets = ids?.length
        ? [...new Set(ids)]
        : (await this.t.query({ index: 'GSI1', pk: `USER#${userId}#NOTIF`, filter: (it) => N(it, 'read') === 0 })).map((it) =>
            S(it, 'id')!,
          );
      for (const id of targets)
        await this.update('NOTIF', `NOTIF#${id}`, 'NOTIF', { read: 1 }, { condition: (e) => `${e.name('user_id')} = ${e.value(userId)}` });
    },
    deleteForUser: async (userId) => this.deleteItems(await this.t.query({ index: 'GSI1', pk: `USER#${userId}#NOTIF` })),
  };

  // ---------------- feedback and ratings ----------------

  feedback: Repo['feedback'] = {
    get: async (taskId, userId) => this.rowFrom<FeedbackRow>(await this.t.get(`FEEDBACK#${taskId}#${userId}`, 'FEEDBACK')),
    upsert: async (f) => {
      // One UpdateItem: creates the row the first time (its identity fields only then), else changes the answer
      const e = new Expr();
      const keep = (a: string, v: unknown) => `${e.name(a)} = if_not_exists(${e.name(a)}, ${e.value(v)})`;
      const put = (a: string, v: unknown) => `${e.name(a)} = ${e.value(v)}`;
      const sets = [
        ...(['id', 'project_id', 'task_id', 'module', 'created_by', 'created_at'] as const).map((a) => keep(a, f[a])),
        keep('GSI1PK', `PROJECT#${f.project_id}#FEEDBACK`),
        keep('GSI1SK', `${pad(f.created_at)}#${f.id}`),
        keep('GSI2PK', `MODULE#${f.module}#FEEDBACK`),
        ...(['rating', 'reasons_json', 'comment', 'input_json', 'updated_at'] as const).map((a) => put(a, f[a])),
        put('GSI2SK', `${pad(f.updated_at)}#${f.task_id}#${f.created_by}`),
      ];
      const r = await this.t.client.send(
        new UpdateItemCommand({
          TableName: this.t.name,
          Key: key(`FEEDBACK#${f.task_id}#${f.created_by}`, 'FEEDBACK'),
          UpdateExpression: `SET ${sets.join(', ')}`,
          ...e.parts(),
          ReturnValues: 'ALL_NEW',
        }),
      );
      return rowOf<FeedbackRow>(r.Attributes);
    },
    delete: async (taskId, userId) => this.t.deleteAll([{ PK: `FEEDBACK#${taskId}#${userId}`, SK: 'FEEDBACK' }]),
    listForProject: async (pid, userId) =>
      this.rowsFrom<FeedbackRow>(
        await this.t.query({ index: 'GSI1', pk: `PROJECT#${pid}#FEEDBACK`, filter: (it) => S(it, 'created_by') === userId }),
      ),
    downReasons: async (module, since) =>
      (
        await this.t.query({
          index: 'GSI2',
          pk: `MODULE#${module}#FEEDBACK`,
          sk: { gt: `${pad(since)}#\uffff` },
          filter: (it) => S(it, 'rating') === 'down' && (N(it, 'updated_at') ?? 0) > since,
        })
      ).map((it) => S(it, 'reasons_json') ?? '[]'),
    listForModule: async (module, userId, limit) => {
      const rows = await this.rowsFrom<FeedbackRow>(
        await this.t.query({
          index: 'GSI2',
          pk: `MODULE#${module}#FEEDBACK`,
          forward: false,
          limit,
          filter: userId ? (it) => S(it, 'created_by') === userId : undefined,
        }),
      );
      const titles = new Map<string, string | null>();
      for (const r of rows) if (!titles.has(r.task_id)) titles.set(r.task_id, S(await this.taskItem(r.task_id), 'title') ?? null);
      return rows.map((r) => ({ ...r, title: titles.get(r.task_id) ?? null }));
    },
  };

  ratings: Repo['ratings'] = {
    set: async (r) => {
      const e = new Expr();
      const keep = (a: string, v: unknown) => `${e.name(a)} = if_not_exists(${e.name(a)}, ${e.value(v)})`;
      const sets = [
        ...(['id', 'project_id', 'target_type', 'target_id', 'created_by', 'created_at'] as const).map((a) => keep(a, r[a])),
        keep('GSI1PK', `PROJECT#${r.project_id}#RATING`),
        keep('GSI1SK', `${pad(r.created_at)}#${r.id}`),
        `${e.name('stars')} = ${e.value(r.stars)}`,
        `${e.name('updated_at')} = ${e.value(r.updated_at)}`,
      ];
      await this.t.client.send(
        new UpdateItemCommand({
          TableName: this.t.name,
          Key: key(`RATING#${r.target_type}#${r.target_id}#${r.created_by}`, 'RATING'),
          UpdateExpression: `SET ${sets.join(', ')}`,
          ...e.parts(),
        }),
      );
    },
    delete: async (type, target, userId) => this.t.deleteAll([{ PK: `RATING#${type}#${target}#${userId}`, SK: 'RATING' }]),
    list: async (pid, userId, type) =>
      this.rowsFrom<RatingRow>(
        await this.t.query({
          index: 'GSI1',
          pk: `PROJECT#${pid}#RATING`,
          filter: (it) => S(it, 'created_by') === userId && (!type || S(it, 'target_type') === type),
        }),
      ),
  };

  // ---------------- per-user libraries ----------------

  userTemplates: Repo['userTemplates'] = {
    get: async (id) => this.rowFrom<UserTemplateRow>(await this.t.get(`UTPL#${id}`, 'UTPL')),
    listByUser: async (userId) =>
      byUpdatedDesc(await this.rowsFrom<UserTemplateRow>(await this.t.query({ index: 'GSI1', pk: `USER#${userId}#UTPL` }))),
    create: async (t) => void (await this.tplCreate(t)),
    createUnique: async (t, o) => this.tplCreate(t, o),
    update: async (id, patch) => void (await this.update('UTPL', `UTPL#${id}`, 'UTPL', patch)),
    updateUnique: async (id, patch, o) =>
      this.retry('userTemplates.updateUnique', async () => {
        const it = await this.t.get(`UTPL#${id}`, 'UTPL');
        if (!it) return undefined;
        const userId = S(it, 'user_id')!;
        const cur = S(it, 'name') ?? '';
        const { entries, v } = await this.tplIndex(userId);
        let name = patch.name;
        if (name !== undefined) {
          const taken = new Set(entries.filter((x) => x.id !== id).map((x) => x.name));
          name = taken.has(name) && o.keepNameOnClash ? cur : uniqueName(taken, name, o.nameMax);
        }
        const src =
          'source_workflow_id' in patch ? (patch.source_workflow_id ?? null) : ((fromAttr(it.source_workflow_id) as string | null) ?? null);
        const mine: TplEntry = { id, name: name ?? cur, src };
        const next = [...entries.filter((x) => x.id !== id), mine];
        await this.t.transact([
          { Update: await this.updateInput('UTPL', `UTPL#${id}`, 'UTPL', { ...patch, ...(name !== undefined ? { name } : {}) }) },
          this.tplIndexPut(userId, next, v),
        ]);
        return mine.name;
      }),
    delete: async (id, userId) =>
      this.retry('userTemplates.delete', async () => {
        const it = await this.t.get(`UTPL#${id}`, 'UTPL');
        if (!it || S(it, 'user_id') !== userId) return false;
        const { entries, v } = await this.tplIndex(userId);
        await this.t.transact([
          { Delete: { TableName: this.t.name, Key: key(`UTPL#${id}`, 'UTPL'), ConditionExpression: 'attribute_exists(PK)' } },
          this.tplIndexPut(
            userId,
            entries.filter((x) => x.id !== id),
            v,
          ),
        ]);
        await this.dropSpill([it]);
        return true;
      }),
  };

  /**
   * A user's templates as one item (ids, names, source canvases), read consistently and replaced under a version
   * check with each template write: unique names and the per-user limit hold across instances, which a check over
   * the eventually consistent user index could not promise.
   */
  private async tplIndex(userId: string): Promise<{ entries: TplEntry[]; v: number | undefined }> {
    const it = await this.t.get(`UTPLIDX#${userId}`, 'UTPLIDX');
    if (it) return { entries: JSON.parse(S(it, 'entries') ?? '[]') as TplEntry[], v: N(it, '_v') ?? 0 };
    // shortcut: templates from before the index item are read once from the user's (eventually consistent) index;
    // the first template write stores the item
    const rows = await this.rowsFrom<UserTemplateRow>(await this.t.query({ index: 'GSI1', pk: `USER#${userId}#UTPL` }));
    return { entries: rows.map((r) => ({ id: r.id, name: r.name, src: r.source_workflow_id ?? null })), v: undefined };
  }
  private tplIndexPut(userId: string, entries: TplEntry[], v: number | undefined): TransactWriteItem {
    const e = new Expr();
    return {
      Put: {
        TableName: this.t.name,
        Item: {
          ...toItem({ entries: JSON.stringify(entries) }, { PK: `UTPLIDX#${userId}`, SK: 'UTPLIDX' }),
          _v: { N: String((v ?? 0) + 1) },
        },
        ConditionExpression: v === undefined ? `attribute_not_exists(${e.name('PK')})` : `${e.name('_v')} = ${e.value(v)}`,
        ...e.parts(),
      },
    };
  }
  /** Create a template and its index entry; with `o` the name is made unique and the limit / same canvas checked */
  private tplCreate(t: UserTemplateRow, o?: { max: number; nameMax: number }) {
    return this.retry('userTemplates.create', async () => {
      const { entries, v } = await this.tplIndex(t.user_id);
      let name = t.name;
      if (o) {
        const same = t.source_workflow_id ? entries.find((x) => x.src === t.source_workflow_id) : undefined;
        if (same) return { existing: same.id };
        name = uniqueName(new Set(entries.map((x) => x.name)), t.name, o.nameMax);
        if (entries.length >= o.max) return 'limit' as const;
      }
      await this.t.transact([
        await this.putStep(
          'UTPL',
          `UTPL#${t.id}`,
          'UTPL',
          { ...t, name },
          { GSI1PK: `USER#${t.user_id}#UTPL`, GSI1SK: `${pad(t.created_at)}#${t.id}` },
        ),
        this.tplIndexPut(t.user_id, [...entries, { id: t.id, name, src: t.source_workflow_id ?? null }], v),
      ]);
      return { id: t.id, name };
    });
  }

  templateCovers: Repo['templateCovers'] = {
    listByUser: async (userId) =>
      (await this.t.query({ pk: `TPLCOVER#${userId}` })).map((it) => ({
        user_id: userId,
        template_id: S(it, 'SK')!,
        cover_url: (fromAttr(it.cover_url) as string | null) ?? null,
      })) satisfies TemplateCoverRow[],
    set: async (c) => this.t.put(toItem({ cover_url: c.cover_url }, { PK: `TPLCOVER#${c.user_id}`, SK: c.template_id })),
  };

  coverUploads: Repo['coverUploads'] = {
    get: async (id) => this.rowFrom<CoverUploadRow>(await this.t.get(`COVERUP#${id}`, 'COVERUP')),
    create: async (c) =>
      this.t.put(
        toItem(c, { PK: `COVERUP#${c.id}`, SK: 'COVERUP', GSI1PK: `USER#${c.user_id}#COVERUP`, GSI1SK: `${pad(c.created_at)}#${c.id}` }),
      ),
  };

  characters: Repo['characters'] = {
    get: async (id) => this.rowFrom<CharacterRow>(await this.t.get(`CHAR#${id}`, 'CHAR')),
    listByUser: async (userId) =>
      byUpdatedDesc(await this.rowsFrom<CharacterRow>(await this.t.query({ index: 'GSI1', pk: `USER#${userId}#CHAR` }))),
    listAll: async () => this.rowsFrom<CharacterRow>(await this.t.query({ index: 'GSI2', pk: 'CHARS' })),
    create: async (c) =>
      this.putRow('CHAR', `CHAR#${c.id}`, 'CHAR', c, {
        GSI1PK: `USER#${c.user_id}#CHAR`,
        GSI1SK: `${pad(c.created_at)}#${c.id}`,
        GSI2PK: 'CHARS',
        GSI2SK: `${pad(c.created_at)}#${c.id}`,
      }),
    update: async (id, patch) => void (await this.update('CHAR', `CHAR#${id}`, 'CHAR', patch)),
    setImages: async (id, expected, images, at) =>
      this.update(
        'CHAR',
        `CHAR#${id}`,
        'CHAR',
        { images_json: images, updated_at: at },
        { condition: (e) => `${e.name('images_json')} = ${e.value(expected)}` },
      ),
    delete: async (id) => this.t.deleteAll([{ PK: `CHAR#${id}`, SK: 'CHAR' }]),
  };

  // ---------------- queued film changes (in the chat's partition: they go with it) ----------------

  private revisionItems(chatId: string) {
    return this.t.query({ pk: `CHAT#${chatId}`, sk: { prefix: 'REVQ#' } });
  }
  revisions: Repo['revisions'] = {
    push: async (r, keep) => {
      await this.putRow('REVQ', `CHAT#${r.chat_id}`, `REVQ#${pad(r.created_at)}#${nextSeq()}#${r.id}`, r, {});
      const items = await this.revisionItems(r.chat_id);
      if (items.length > keep) await this.deleteItems(items.slice(0, items.length - keep));
    },
    list: async (chatId) => this.rowsFrom<RevisionRow>(await this.revisionItems(chatId)),
    take: async (chatId) => {
      const out: RevisionRow[] = [];
      for (const it of await this.revisionItems(chatId)) {
        const row = (await this.rowFrom<RevisionRow>(it))!;
        try {
          // Only the caller whose delete removed the item gets the change
          await this.t.client.send(
            new DeleteItemCommand({ TableName: this.t.name, Key: key(it.PK.S!, it.SK.S!), ConditionExpression: 'attribute_exists(PK)' }),
          );
        } catch (e) {
          if (isConditionFailure(e)) continue;
          throw e;
        }
        await this.dropSpill([it]);
        out.push(row);
      }
      return out;
    },
    clear: async (chatId) => this.deleteItems(await this.revisionItems(chatId)),
  };

  taskCallbacks: Repo['taskCallbacks'] = {
    put: async (c) =>
      this.t.put({
        ...toItem(c, {
          PK: `TASKCB#${c.inference_id}`,
          SK: 'TASKCB',
          GSI1PK: 'TASKCB',
          GSI1SK: `${pad(c.created_at)}#${c.inference_id}`,
        }),
        expiresAt: { N: String(Math.ceil(c.expires_at / 1000)) },
      }),
    take: async (inferenceId, at) => {
      const r = await this.t.client.send(
        new DeleteItemCommand({ TableName: this.t.name, Key: key(`TASKCB#${inferenceId}`, 'TASKCB'), ReturnValues: 'ALL_OLD' }),
      );
      const row = r.Attributes ? rowOf<TaskCallbackRow>(r.Attributes) : undefined;
      // TTL deletion lags: an expired row is gone now, but it does not count
      return row && row.expires_at >= at ? row : undefined;
    },
    // shortcut: one GSI1 partition for every waiting token (a few hundred at most); shard it if that ever grows
    listCreatedBefore: async (before, at, limit) =>
      (
        await this.t.query({
          index: 'GSI1',
          pk: 'TASKCB',
          sk: { lte: pad(before) },
          filter: (it) => (N(it, 'expires_at') ?? 0) >= at,
        })
      )
        .slice(0, limit)
        .map((it) => rowOf<TaskCallbackRow>(it)),
  };

  // One item per endpoint, written only when it still has the version read (concurrent steps retry)
  costSpans: Repo['costSpans'] = {
    claim: async (endpoint, from, to, at) => {
      for (let i = 0; ; i++) {
        const it = await this.t.get(`COSTSPANS#${endpoint}`, 'COSTSPANS');
        const ver = N(it, 'ver') ?? 0;
        const r = claimSpan(json<[number, number][]>(S(it, 'spans'), []), from, to, at);
        try {
          await this.t.put(
            {
              ...key(`COSTSPANS#${endpoint}`, 'COSTSPANS'),
              spans: { S: JSON.stringify(r.spans) },
              ver: { N: String(ver + 1) },
              expiresAt: { N: String(Math.ceil((at + COST_SPAN_KEEP_MS) / 1000)) },
            },
            it ? `ver = :v` : 'attribute_not_exists(PK)',
            it ? { ':v': { N: String(ver) } } : undefined,
          );
          return r.free;
        } catch (e) {
          if (!isConditionFailure(e) || i >= RETRIES) throw e;
        }
      }
    },
  };

  agentTokens: Repo['agentTokens'] = {
    create: async (t) =>
      this.putRow('AGTOK', `AGTOK#${t.token_hash}`, 'AGTOK', t, {
        GSI1PK: `USER#${t.user_id}#AGTOK`,
        GSI1SK: `${pad(t.created_at)}#${t.id}`,
        GSI2PK: `PROJECT#${t.project_id}#AGTOK`,
        GSI2SK: `${pad(t.created_at)}#${t.id}`,
      }),
    listByUser: async (userId) =>
      this.rowsFrom<AgentTokenRow>(await this.t.query({ index: 'GSI1', pk: `USER#${userId}#AGTOK`, forward: false })),
    byHash: async (h) => this.rowFrom<AgentTokenRow>(await this.t.get(`AGTOK#${h}`, 'AGTOK')),
    markUsed: async (h, at) => void (await this.update('AGTOK', `AGTOK#${h}`, 'AGTOK', { last_used_at: at })),
    revoke: async (id, userId) => {
      const it = (await this.t.query({ index: 'GSI1', pk: `USER#${userId}#AGTOK`, filter: (x) => S(x, 'id') === id }))[0];
      if (!it) return false;
      await this.deleteItems([it]);
      return true;
    },
  };

  // The container reads these items itself (agentcore/src/control.ts): keep the layout in step with it
  agentControl: Repo['agentControl'] = {
    put: async (c) =>
      this.t.put({
        ...toItem(c, { PK: `AGENTCTL#${c.session_id}`, SK: `${pad(c.created_at)}#${c.id}` }),
        expiresAt: { N: String(Math.ceil(c.created_at / 1000) + AGENT_CONTROL_TTL_S) },
      }),
    take: async (sessionId) => {
      const items = await this.t.query({ pk: `AGENTCTL#${sessionId}` });
      await this.t.deleteAll(items.map((it) => ({ PK: S(it, 'PK')!, SK: S(it, 'SK')! })));
      return items.map((it) => rowOf<AgentControlRow>(it));
    },
  };
  // ---------------- cloud chat turns, their dialogs and budget grants (in the chat's partition: they go with it) ----------------

  chatTurns: Repo['chatTurns'] = {
    get: async (chatId) => this.rowFrom<ChatTurnRow>(await this.t.get(`CHAT#${chatId}`, 'TURN')),
    claim: async (row, at) =>
      this.retry('chat turn', async () => {
        const prev = await this.t.get(`CHAT#${row.chat_id}`, 'TURN');
        const p = prev ? (await this.rowFrom<ChatTurnRow>(prev))! : undefined;
        if (turnActive(p, at)) return false;
        const item = await this.itemOf(
          'TURN',
          `CHAT#${row.chat_id}`,
          'TURN',
          {
            ...row,
            session_id: p?.session_id ?? null,
            agent_name: p?.agent_name ?? null,
            agent_info_json: p?.agent_info_json ?? null,
          },
          {},
        );
        // Written only over the item just read: another claim in between fails this one, which then reads again
        const e = new Expr();
        const cond = prev ? `${e.name('_v')} = ${e.value(N(prev, '_v') ?? 0)}` : `attribute_not_exists(${e.name('PK')})`;
        if (prev) item._v = { N: String((N(prev, '_v') ?? 0) + 1) };
        await this.t.client.send(new PutItemCommand({ TableName: this.t.name, Item: item, ConditionExpression: cond, ...e.parts() }));
        return true;
      }),
    update: async (chatId, turnId, patch, from) =>
      this.update('TURN', `CHAT#${chatId}`, 'TURN', patch, {
        condition: (e) =>
          [
            `${e.name('id')} = ${e.value(turnId)}`,
            ...(from?.length ? [`${e.name('status')} IN (${from.map((x) => e.value(x)).join(', ')})`] : []),
          ].join(' AND '),
      }),
    clearSession: async (chatId) =>
      void (await this.update('TURN', `CHAT#${chatId}`, 'TURN', { session_id: null, agent_name: null, agent_info_json: null })),
  };

  chatApprovals: Repo['chatApprovals'] = {
    put: async (a) => {
      // No answer yet is a missing attribute, so `answer` can require attribute_not_exists
      const item = await this.itemOf(
        'APPROVAL',
        `CHAT#${a.chat_id}`,
        `APPROVAL#${a.id}`,
        { ...a, answer_json: a.answer_json ?? undefined },
        {},
      );
      await this.t.put({ ...item, expiresAt: { N: String(Math.ceil(a.expires_at / 1000)) } });
    },
    get: async (chatId, id) => {
      const r = await this.rowFrom<ChatApprovalRow>(await this.t.get(`CHAT#${chatId}`, `APPROVAL#${id}`));
      return r && { ...r, answer_json: r.answer_json ?? null };
    },
    list: async (chatId) =>
      (await this.rowsFrom<ChatApprovalRow>(await this.t.query({ pk: `CHAT#${chatId}`, sk: { prefix: 'APPROVAL#' } })))
        .map((r) => ({ ...r, answer_json: r.answer_json ?? null }))
        .sort((a, b) => a.created_at - b.created_at || (a.id < b.id ? -1 : 1)),
    answer: async (chatId, id, answer) =>
      this.update(
        'APPROVAL',
        `CHAT#${chatId}`,
        `APPROVAL#${id}`,
        { answer_json: answer },
        {
          condition: (e) => `attribute_not_exists(${e.name('answer_json')})`,
        },
      ),
    delete: async (chatId, id) => {
      const it = await this.t.get(`CHAT#${chatId}`, `APPROVAL#${id}`);
      if (it) await this.deleteItems([it]);
    },
  };

  chatGrants: Repo['chatGrants'] = {
    get: async (chatId) => this.rowFrom<ChatGrantRow>(await this.t.get(`CHAT#${chatId}`, 'GRANT')),
    put: async (g) => {
      const item = await this.itemOf('GRANT', `CHAT#${g.chat_id}`, 'GRANT', g, {});
      await this.t.put({ ...item, expiresAt: { N: String(Math.ceil(g.expires_at / 1000)) } });
    },
    // No arithmetic in a condition: read, check, then write only over the version read
    spend: async (chatId, usd, at) =>
      this.retry('grant', async () => {
        const it = await this.t.get(`CHAT#${chatId}`, 'GRANT');
        const g = it ? rowOf<ChatGrantRow>(it) : undefined;
        if (!g || g.expires_at < at || g.spent_usd + usd > g.limit_usd + 1e-9) return false;
        const v = N(it, '_v') ?? 0;
        const ok = await this.update(
          'GRANT',
          `CHAT#${chatId}`,
          'GRANT',
          { spent_usd: g.spent_usd + usd },
          {
            condition: (e) => `${e.name('_v')} = ${e.value(v)}`,
          },
        );
        if (!ok) throw Object.assign(new Error('grant changed'), { name: 'ConditionalCheckFailedException' });
        return true;
      }),
    markApproved: async (chatId, tool, at) => this.t.put(toItem({ chat_id: chatId, tool, at }, { PK: `CHAT#${chatId}`, SK: 'COSTOK' })),
    takeApproved: async (chatId, tool, since) => {
      try {
        const e = new Expr();
        await this.t.client.send(
          new DeleteItemCommand({
            TableName: this.t.name,
            Key: key(`CHAT#${chatId}`, 'COSTOK'),
            ConditionExpression: `${e.name('tool')} = ${e.value(tool)} AND ${e.name('at')} >= ${e.value(since)}`,
            ...e.parts(),
          }),
        );
        return true;
      } catch (err) {
        if (isConditionFailure(err)) return false;
        throw err;
      }
    },
  };
}

/** A control message nobody took (the turn ended first) goes with the table's TTL */
const AGENT_CONTROL_TTL_S = 3600;
