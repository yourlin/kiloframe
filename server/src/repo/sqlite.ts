// Local mode: the SQLite file under DATA_DIR (db.ts), the same SQL the routes used to run. node:sqlite is synchronous,
// so each method is one statement (or a few inside one transaction) and atomic by itself.
import type { SQLInputValue } from 'node:sqlite';
import { all, get, migrate, run, tx } from '../db.ts';
import { ACTIVE_STATUSES, ACTIVE_TURN_STATUSES, MEDIA_KINDS, type Repo } from './repo.ts';
import { claimSpan, json, uniqueName } from './util.ts';
import type {
  AgentControlRow,
  AssetRow,
  ChatApprovalRow,
  ChatGrantRow,
  ChatRow,
  ChatTurnRow,
  FeedbackRow,
  MessageRow,
  ProjectRow,
  RevisionRow,
  TaskCallbackRow,
  TaskRow,
  UserRow,
  UserTemplateRow,
  WorkflowRow,
} from './types.ts';
import type { NodeRunState } from '@kiloframe/shared';

const COLUMNS: Record<string, readonly string[]> = {
  users: ['display_name', 'password_hash', 'must_change_password', 'updated_at', 'prefs_json', 'created_at'],
  projects: ['name', 'description', 'cover_color', 'cover_asset_id', 'budget_usd', 'updated_at', 'created_at'],
  workflows: ['name', 'description', 'graph_json', 'cover_url', 'updated_at'],
  tasks: [
    'workflow_id',
    'label',
    'title',
    'module',
    'status',
    'progress',
    'current_node',
    'graph_json',
    'node_states_json',
    'error',
    'started_at',
    'finished_at',
    'prior_run_ms',
    'source',
    'provider',
    'batch_id',
  ],
  assets: ['node_id', 'kind', 'name', 'file_path', 'mime', 'size', 'text_content', 'meta_json', 'favorite'],
  chat_turns: [
    'status',
    'cancel_requested',
    'draft_json',
    'error',
    'session_id',
    'agent_name',
    'agent_info_json',
    'updated_at',
    'deadline_at',
  ],
  chats: ['workflow_id', 'title', 'agent_id', 'collab_mode', 'director', 'updated_at'],
  user_templates: ['name', 'description', 'icon', 'graph_json', 'source_workflow_id', 'cover_url', 'updated_at'],
  characters: ['name', 'appearance', 'persona', 'voice', 'images_json', 'voice_sample', 'voice_text', 'updated_at'],
};

/** `col = ?, ...` for the keys of a patch; a key that is not a column of the table is a programming error */
function setClause(table: keyof typeof COLUMNS, patch: object): { sql: string; args: SQLInputValue[] } {
  const entries = Object.entries(patch).filter(([, v]) => v !== undefined);
  for (const [k] of entries) if (!COLUMNS[table].includes(k)) throw new Error(`${table}.${k} cannot be updated`);
  return { sql: entries.map(([k]) => `${k} = ?`).join(', '), args: entries.map(([, v]) => v as SQLInputValue) };
}
function update(table: keyof typeof COLUMNS, id: string, patch: object) {
  const { sql, args } = setClause(table, patch);
  if (sql) run(`UPDATE ${table} SET ${sql} WHERE id = ?`, ...args, id);
}
function insert(table: string, row: object) {
  const entries = Object.entries(row).filter(([, v]) => v !== undefined);
  run(
    `INSERT INTO ${table} (${entries.map(([k]) => k).join(', ')}) VALUES (${entries.map(() => '?').join(', ')})`,
    ...entries.map(([, v]) => v as SQLInputValue),
  );
}
const inList = (n: number) => Array.from({ length: n }, () => '?').join(', ');
const metaKey = /^[A-Za-z0-9_]+$/;

export class SqliteRepo implements Repo {
  async init() {
    migrate();
  }

  users: Repo['users'] = {
    get: async (id) => get<UserRow>('SELECT * FROM users WHERE id = ?', id),
    byUsername: async (username) => get<UserRow>('SELECT * FROM users WHERE username = ? COLLATE NOCASE', username),
    list: async () => all<UserRow>('SELECT * FROM users ORDER BY created_at'),
    count: async () => get<{ c: number }>('SELECT COUNT(*) AS c FROM users')!.c,
    create: async (u) =>
      run(
        `INSERT INTO users (id, username, display_name, password_hash, role, must_change_password, disabled, created_at, updated_at, prefs_json)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM users WHERE username = ? COLLATE NOCASE)`,
        u.id,
        u.username,
        u.display_name,
        u.password_hash,
        u.role,
        u.must_change_password,
        u.disabled,
        u.created_at,
        u.updated_at,
        u.prefs_json ?? '{}',
        u.username,
      ).changes > 0,
    update: async (id, patch) => update('users', id, patch),
    setRoleDisabled: async (id, c) => {
      const demotes = c.role === 'user' || !!c.disabled;
      const r = run(
        `UPDATE users SET role = COALESCE(?, role), disabled = COALESCE(?, disabled) WHERE id = ?
           AND NOT (? AND role = 'admin' AND (SELECT COUNT(*) FROM users WHERE role = 'admin' AND disabled = 0) <= 1)`,
        c.role ?? null,
        c.disabled ?? null,
        id,
        demotes ? 1 : 0,
      );
      if (r.changes > 0) return 'ok';
      return get('SELECT 1 FROM users WHERE id = ?', id) ? 'last_admin' : 'not_found';
    },
    setRole: async (id, role) => void run('UPDATE users SET role = ? WHERE id = ?', role, id),
    delete: async (id) => void run('DELETE FROM users WHERE id = ?', id),
  };

  sessions: Repo['sessions'] = {
    create: async (s) => insert('sessions', s),
    withUser: async (h) =>
      get<UserRow & { expires_at: number }>(
        'SELECT u.*, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?',
        h,
      ),
    delete: async (h) => void run('DELETE FROM sessions WHERE token_hash = ?', h),
    deleteForUser: async (userId, except) => {
      if (except) run('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?', userId, except);
      else run('DELETE FROM sessions WHERE user_id = ?', userId);
    },
    deleteExpired: async (t) => void run('DELETE FROM sessions WHERE expires_at < ?', t),
  };

  settings: Repo['settings'] = {
    list: async () => all('SELECT key, value FROM settings'),
    get: async (key) => get<{ value: string }>('SELECT value FROM settings WHERE key = ?', key)?.value,
    put: async (key, value, at) =>
      void run(
        'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
        key,
        value,
        at,
      ),
    putIf: async (key, value, at, expected) =>
      expected === undefined
        ? run('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO NOTHING', key, value, at).changes > 0
        : run('UPDATE settings SET value = ?, updated_at = ? WHERE key = ? AND value = ?', value, at, key, expected).changes > 0,
  };

  projects: Repo['projects'] = {
    get: async (id) => get<ProjectRow>('SELECT * FROM projects WHERE id = ?', id),
    listByOwner: async (owner) => all<ProjectRow>('SELECT * FROM projects WHERE owner_id = ? ORDER BY updated_at DESC', owner),
    listAll: async () => all<ProjectRow>('SELECT * FROM projects ORDER BY updated_at DESC'),
    create: async (p) => insert('projects', p),
    createFirst: async (p) =>
      run(
        `INSERT INTO projects (id, owner_id, name, description, cover_color, created_at, updated_at)
         SELECT ?, ?, ?, ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM projects WHERE owner_id = ?)`,
        p.id,
        p.owner_id,
        p.name,
        p.description,
        p.cover_color,
        p.created_at,
        p.updated_at,
        p.owner_id,
      ).changes > 0,
    update: async (id, patch) => update('projects', id, patch),
    setBudget: async (id, budget) => void run('UPDATE projects SET budget_usd = ?, budget_alerted = 0 WHERE id = ?', budget, id),
    claimBudgetAlert: async (id) => run('UPDATE projects SET budget_alerted = 1 WHERE id = ? AND budget_alerted = 0', id).changes > 0,
    delete: async (id) => void run('DELETE FROM projects WHERE id = ?', id),
    stats: async (id) =>
      get<{ tasks: number; assets: number; workflows: number }>(
        `SELECT (SELECT COUNT(*) FROM tasks WHERE project_id = ?) AS tasks, (SELECT COUNT(*) FROM assets WHERE project_id = ? AND kind IN ('audio','image','video')) AS assets,
                (SELECT COUNT(*) FROM workflows WHERE project_id = ?) AS workflows`,
        id,
        id,
        id,
      )!,
    spentUsd: async (id) => get<{ s: number | null }>('SELECT SUM(cost_usd) AS s FROM tasks WHERE project_id = ?', id)?.s ?? 0,
  };

  workflows: Repo['workflows'] = {
    get: async (id) => get<WorkflowRow>('SELECT * FROM workflows WHERE id = ?', id),
    create: async (w) => insert('workflows', w),
    update: async (id, patch) => update('workflows', id, patch),
    delete: async (id) => void run('DELETE FROM workflows WHERE id = ?', id),
    listByProject: async (pid) => all<WorkflowRow>('SELECT * FROM workflows WHERE project_id = ? ORDER BY updated_at DESC', pid),
    listWithChatActivity: async (pid) =>
      all(
        `SELECT w.*,
           (SELECT MAX(m.created_at) FROM chats c JOIN chat_messages m ON m.chat_id = c.id WHERE c.workflow_id = w.id) AS chat_at,
           EXISTS (SELECT 1 FROM tasks t WHERE t.chat_id IN (SELECT id FROM chats WHERE workflow_id = w.id)) AS chat_ran
         FROM workflows w WHERE w.project_id = ? ORDER BY w.updated_at DESC`,
        pid,
      ),
  };

  workflowVersions: Repo['workflowVersions'] = {
    get: async (id) => get('SELECT * FROM workflow_versions WHERE id = ?', id),
    list: async (wid, limit) => all('SELECT * FROM workflow_versions WHERE workflow_id = ? ORDER BY created_at DESC LIMIT ?', wid, limit),
    count: async (wid) => get<{ n: number }>('SELECT COUNT(*) AS n FROM workflow_versions WHERE workflow_id = ?', wid)!.n,
    create: async (v) => insert('workflow_versions', v),
    // One synchronous transaction: nothing else runs between the count and the insert
    createNumbered: async (v, name) =>
      tx(() => {
        const n = get<{ n: number }>('SELECT COUNT(*) AS n FROM workflow_versions WHERE workflow_id = ?', v.workflow_id)!.n + 1;
        const row = { ...v, name: name(n) };
        insert('workflow_versions', row);
        return row.name;
      }),
    delete: async (id, wid) => void run('DELETE FROM workflow_versions WHERE id = ? AND workflow_id = ?', id, wid),
  };

  tasks: Repo['tasks'] = {
    get: async (id) => get<TaskRow>('SELECT * FROM tasks WHERE id = ?', id),
    create: async (t) => insert('tasks', t),
    update: async (id, patch) => update('tasks', id, patch),
    transition: async (id, from, patch, opts) => {
      const { sql, args } = setClause('tasks', patch);
      const started = opts?.startedAtIfUnset !== undefined ? ', started_at = COALESCE(started_at, ?)' : '';
      return (
        run(
          `UPDATE tasks SET ${sql}${started} WHERE id = ? AND status IN (${inList(from.length)})`,
          ...args,
          ...(started ? [opts!.startedAtIfUnset!] : []),
          id,
          ...from,
        ).changes > 0
      );
    },
    setNodeState: async (id, nodeId, state, opts) =>
      tx(() => {
        const row = get<{ node_states_json: string; status: string }>('SELECT node_states_json, status FROM tasks WHERE id = ?', id);
        if (!row || (opts?.whileRunning && row.status !== 'running')) return undefined;
        const cur = JSON.parse(row.node_states_json || '{}') as Record<string, NodeRunState>;
        if (opts?.onlyIf && !opts.onlyIf(cur[nodeId])) return undefined;
        const states = { ...cur, [nodeId]: state };
        run('UPDATE tasks SET node_states_json = ? WHERE id = ?', JSON.stringify(states), id);
        return states;
      }),
    claimNextQueued: async (t) =>
      get<TaskRow>(
        `UPDATE tasks SET status = 'running', started_at = COALESCE(started_at, ?)
         WHERE id = (SELECT id FROM tasks WHERE status = 'queued' ORDER BY created_at LIMIT 1) RETURNING *`,
        t,
      ),
    addCost: async (id, usd) =>
      get<{ project_id: string }>('UPDATE tasks SET cost_usd = cost_usd + ? WHERE id = ? RETURNING project_id', usd, id)?.project_id,
    delete: async (id) => void run('DELETE FROM tasks WHERE id = ?', id),
    deleteIfInactive: async (id) =>
      run(`DELETE FROM tasks WHERE id = ? AND status NOT IN (${inList(ACTIVE_STATUSES.length)})`, id, ...ACTIVE_STATUSES).changes > 0,
    listForProject: async (pid, q) => {
      const conds = ['project_id = ?'];
      const args: SQLInputValue[] = [pid];
      if (q.statuses?.length) {
        conds.push(`status IN (${inList(q.statuses.length)})`);
        args.push(...q.statuses);
      }
      if (q.module) {
        conds.push('module = ?');
        args.push(q.module);
      }
      if (q.workflowId && q.withChats) {
        conds.push('(workflow_id = ? OR chat_id IN (SELECT id FROM chats WHERE workflow_id = ?))');
        args.push(q.workflowId, q.workflowId);
      } else if (q.workflowId) {
        conds.push('workflow_id = ?');
        args.push(q.workflowId);
      }
      if (q.since !== undefined) {
        conds.push('created_at >= ?');
        args.push(q.since);
      }
      if (q.costOnly) conds.push('cost_usd > 0');
      return all<TaskRow>(`SELECT * FROM tasks WHERE ${conds.join(' AND ')} ORDER BY created_at DESC LIMIT ?`, ...args, q.limit);
    },
    listByWorkflow: async (wid) => all<TaskRow>('SELECT * FROM tasks WHERE workflow_id = ? ORDER BY created_at', wid),
    // shortcut: every task without a workflow, in any project, as the JianYing version number always counted them
    listWithoutWorkflow: async () => all<TaskRow>('SELECT * FROM tasks WHERE workflow_id IS NULL ORDER BY created_at'),
    listByStatus: async (status) => all<TaskRow>('SELECT * FROM tasks WHERE status = ?', status),
    countActiveByModule: async (m) =>
      get<{ c: number }>("SELECT COUNT(*) AS c FROM tasks WHERE module = ? AND status IN ('queued','running')", m)!.c,
  };

  taskCallbacks: Repo['taskCallbacks'] = {
    put: async (c) =>
      tx(() => {
        run('DELETE FROM task_callbacks WHERE expires_at < ?', c.created_at);
        run(
          'INSERT OR REPLACE INTO task_callbacks (inference_id, task_id, node_id, token, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)',
          c.inference_id,
          c.task_id,
          c.node_id,
          c.token,
          c.created_at,
          c.expires_at,
        );
      }),
    take: async (inferenceId, at) =>
      get<TaskCallbackRow>('DELETE FROM task_callbacks WHERE inference_id = ? AND expires_at >= ? RETURNING *', inferenceId, at),
    listCreatedBefore: async (before, at, limit) =>
      all<TaskCallbackRow>(
        'SELECT * FROM task_callbacks WHERE created_at < ? AND expires_at >= ? ORDER BY created_at, inference_id LIMIT ?',
        before,
        at,
        limit,
      ).map((x) => ({ ...x })),
  };

  costSpans: Repo['costSpans'] = {
    claim: async (endpoint, from, to, at) =>
      tx(() => {
        const row = get<{ spans_json: string }>('SELECT spans_json FROM cost_spans WHERE endpoint = ?', endpoint);
        const r = claimSpan(json<[number, number][]>(row?.spans_json, []), from, to, at);
        run('INSERT OR REPLACE INTO cost_spans (endpoint, spans_json) VALUES (?, ?)', endpoint, JSON.stringify(r.spans));
        return r.free;
      }),
  };

  taskLogs: Repo['taskLogs'] = {
    add: async (taskId, l) =>
      void run(
        'INSERT INTO task_logs (task_id, ts, level, node_id, message) VALUES (?, ?, ?, ?, ?)',
        taskId,
        l.ts,
        l.level,
        l.nodeId,
        l.message,
      ),
    list: async (taskId, limit) =>
      all('SELECT ts, level, node_id AS nodeId, message FROM task_logs WHERE task_id = ? ORDER BY id LIMIT ?', taskId, limit),
  };

  assets: Repo['assets'] = {
    get: async (id) => get<AssetRow>('SELECT * FROM assets WHERE id = ?', id),
    getMany: async (pid, ids) =>
      all<AssetRow>('SELECT * FROM assets WHERE project_id = ? AND id IN (SELECT value FROM json_each(?))', pid, JSON.stringify(ids)),
    create: async (a) => insert('assets', a),
    update: async (id, patch) => update('assets', id, patch),
    mergeMeta: async (id, patch) => {
      const keys = Object.keys(patch);
      if (!keys.length) return;
      for (const k of keys) if (!metaKey.test(k)) throw new Error(`bad meta key ${k}`);
      run(
        `UPDATE assets SET meta_json = json_set(CASE WHEN json_valid(meta_json) THEN meta_json ELSE '{}' END, ${keys.map((k) => `'$.${k}', json(?)`).join(', ')}) WHERE id = ?`,
        ...keys.map((k) => JSON.stringify(patch[k] ?? null)),
        id,
      );
    },
    setFavorite: async (pid, ids) =>
      void run('UPDATE assets SET favorite = 1 WHERE project_id = ? AND id IN (SELECT value FROM json_each(?))', pid, JSON.stringify(ids)),
    delete: async (id) => void run('DELETE FROM assets WHERE id = ?', id),
    deleteByTask: async (tid) => void run('DELETE FROM assets WHERE task_id = ?', tid),
    listByTask: async (tid) => all<AssetRow>('SELECT * FROM assets WHERE task_id = ? ORDER BY created_at', tid),
    countByTask: async (tid, kinds) =>
      kinds
        ? get<{ c: number }>(`SELECT COUNT(*) AS c FROM assets WHERE task_id = ? AND kind IN (${inList(kinds.length)})`, tid, ...kinds)!.c
        : get<{ c: number }>('SELECT COUNT(*) AS c FROM assets WHERE task_id = ?', tid)!.c,
    listForProject: async (pid, q) => {
      const conds = ['project_id = ?'];
      const args: SQLInputValue[] = [pid];
      if (q.kind) {
        conds.push('kind = ?');
        args.push(q.kind);
      }
      if (q.favorite) conds.push('favorite = 1');
      if (q.q) {
        conds.push('name LIKE ?');
        args.push(`%${q.q}%`);
      }
      return all<AssetRow>(`SELECT * FROM assets WHERE ${conds.join(' AND ')} ORDER BY created_at DESC LIMIT ?`, ...args, q.limit);
    },
    history: async (q) => {
      const conds = ['a.project_id IN (SELECT value FROM json_each(?))'];
      const args: SQLInputValue[] = [q.userId, JSON.stringify(q.projectIds)];
      if (q.kind) {
        conds.push('a.kind = ?');
        args.push(q.kind);
      } else conds.push(`a.kind IN (${MEDIA_KINDS.map((k) => `'${k}'`).join(',')})`);
      conds.push('a.file_path IS NOT NULL');
      if (q.favorite) conds.push('a.favorite = 1');
      if (q.minStars) {
        conds.push('r.stars >= ?');
        args.push(q.minStars);
      }
      if (q.q) {
        conds.push('a.name LIKE ?');
        args.push(`%${q.q}%`);
      }
      const from = `FROM assets a JOIN projects p ON p.id = a.project_id
        LEFT JOIN ratings r ON r.target_type = 'asset' AND r.target_id = a.id AND r.created_by = ?
        WHERE ${conds.join(' AND ')}`;
      const total = get<{ n: number }>(`SELECT COUNT(*) AS n ${from}`, ...args)!.n;
      const rows = all<any>(
        `SELECT a.id, a.project_id, a.task_id, a.node_id, a.kind, a.name, a.file_path, a.mime, a.size, a.meta_json, a.favorite, a.created_at,
                p.name AS project_name, r.stars AS stars
         ${from} ORDER BY a.created_at DESC, a.id DESC LIMIT ? OFFSET ?`,
        ...args,
        q.limit,
        q.offset,
      );
      return { total, rows };
    },
  };

  chats: Repo['chats'] = {
    get: async (id) => get<ChatRow>('SELECT * FROM chats WHERE id = ?', id),
    create: async (c) => insert('chats', c),
    update: async (id, patch) => update('chats', id, patch),
    delete: async (id) => void run('DELETE FROM chats WHERE id = ?', id),
    listByProject: async (pid) => all<ChatRow>('SELECT * FROM chats WHERE project_id = ?', pid),
    listForWorkflow: async (pid, userId, wid) =>
      wid
        ? all<ChatRow>(
            'SELECT * FROM chats WHERE project_id = ? AND user_id = ? AND workflow_id = ? ORDER BY updated_at DESC',
            pid,
            userId,
            wid,
          )
        : all<ChatRow>(
            'SELECT * FROM chats WHERE project_id = ? AND user_id = ? AND workflow_id IS NULL ORDER BY updated_at DESC',
            pid,
            userId,
          ),
    listForWork: async (userId, wid, chatId) =>
      all<ChatRow>(
        `SELECT * FROM chats WHERE user_id = ? AND (workflow_id = ? OR id IN (SELECT chat_id FROM tasks WHERE workflow_id = ? AND chat_id IS NOT NULL) OR id = ?)
         ORDER BY updated_at DESC`,
        userId,
        wid,
        wid,
        chatId ?? '',
      ),
    clearDirector: async (pid, d) => void run('UPDATE chats SET director = NULL WHERE project_id = ? AND director = ?', pid, d),
  };

  messages: Repo['messages'] = {
    add: async (m) => insert('chat_messages', m),
    list: async (chatId, o = {}) => {
      const conds = ['chat_id = ?'];
      const args: SQLInputValue[] = [chatId];
      if (o.roles) {
        conds.push(`role IN (${inList(o.roles.length)})`);
        args.push(...o.roles);
      }
      if (o.from !== undefined) {
        conds.push('created_at >= ?');
        args.push(o.from);
      }
      if (o.to !== undefined) {
        conds.push('created_at <= ?');
        args.push(o.to);
      }
      return all<MessageRow>(`SELECT * FROM chat_messages WHERE ${conds.join(' AND ')} ORDER BY created_at`, ...args);
    },
    listForChats: async (ids, roles) =>
      all<MessageRow>(
        `SELECT * FROM chat_messages WHERE chat_id IN (SELECT value FROM json_each(?)) AND role IN (${inList(roles.length)}) ORDER BY created_at`,
        JSON.stringify(ids),
        ...roles,
      ),
    recent: async (chatId, roles, limit) =>
      all<MessageRow>(
        `SELECT * FROM chat_messages WHERE chat_id = ? AND role IN (${inList(roles.length)}) ORDER BY created_at DESC LIMIT ?`,
        chatId,
        ...roles,
        limit,
      ),
    latestAt: async (chatId, role, at) =>
      get<{ created_at: number }>(
        'SELECT created_at FROM chat_messages WHERE chat_id = ? AND role = ? AND created_at <= ? ORDER BY created_at DESC LIMIT 1',
        chatId,
        role,
        at,
      )?.created_at,
  };

  notifications: Repo['notifications'] = {
    create: async (n) => insert('notifications', n),
    list: async (userId, limit) => all('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT ?', userId, limit),
    countUnread: async (userId) => get<{ c: number }>('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND read = 0', userId)!.c,
    markRead: async (userId, ids) => {
      if (ids?.length) tx(() => ids.forEach((id) => run('UPDATE notifications SET read = 1 WHERE id = ? AND user_id = ?', id, userId)));
      else run('UPDATE notifications SET read = 1 WHERE user_id = ?', userId);
    },
    deleteForUser: async (userId) => void run('DELETE FROM notifications WHERE user_id = ?', userId),
  };

  feedback: Repo['feedback'] = {
    get: async (taskId, userId) => get<FeedbackRow>('SELECT * FROM feedback WHERE task_id = ? AND created_by = ?', taskId, userId),
    upsert: async (f) => {
      run(
        `INSERT INTO feedback (id, project_id, task_id, module, rating, reasons_json, comment, input_json, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (task_id, created_by) DO UPDATE SET rating = excluded.rating, reasons_json = excluded.reasons_json,
           comment = excluded.comment, input_json = excluded.input_json, updated_at = excluded.updated_at`,
        f.id,
        f.project_id,
        f.task_id,
        f.module,
        f.rating,
        f.reasons_json,
        f.comment,
        f.input_json,
        f.created_by,
        f.created_at,
        f.updated_at,
      );
      return get<FeedbackRow>('SELECT * FROM feedback WHERE task_id = ? AND created_by = ?', f.task_id, f.created_by)!;
    },
    delete: async (taskId, userId) => void run('DELETE FROM feedback WHERE task_id = ? AND created_by = ?', taskId, userId),
    listForProject: async (pid, userId) => all<FeedbackRow>('SELECT * FROM feedback WHERE project_id = ? AND created_by = ?', pid, userId),
    downReasons: async (module, since) =>
      all<{ reasons_json: string }>(
        "SELECT reasons_json FROM feedback WHERE module = ? AND rating = 'down' AND updated_at > ?",
        module,
        since,
      ).map((r) => r.reasons_json),
    listForModule: async (module, userId, limit) =>
      all(
        `SELECT f.*, t.title FROM feedback f LEFT JOIN tasks t ON t.id = f.task_id WHERE f.module = ?${userId ? ' AND f.created_by = ?' : ''}
         ORDER BY f.updated_at DESC LIMIT ?`,
        module,
        ...(userId ? [userId] : []),
        limit,
      ),
  };

  ratings: Repo['ratings'] = {
    set: async (r) =>
      void run(
        `INSERT INTO ratings (id, project_id, target_type, target_id, stars, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (target_type, target_id, created_by) DO UPDATE SET stars = excluded.stars, updated_at = excluded.updated_at`,
        r.id,
        r.project_id,
        r.target_type,
        r.target_id,
        r.stars,
        r.created_by,
        r.created_at,
        r.updated_at,
      ),
    delete: async (t, target, userId) =>
      void run('DELETE FROM ratings WHERE target_type = ? AND target_id = ? AND created_by = ?', t, target, userId),
    list: async (pid, userId, t) =>
      all(
        `SELECT * FROM ratings WHERE project_id = ? AND created_by = ?${t ? ' AND target_type = ?' : ''}`,
        pid,
        userId,
        ...(t ? [t] : []),
      ),
  };

  userTemplates: Repo['userTemplates'] = {
    get: async (id) => get('SELECT * FROM user_templates WHERE id = ?', id),
    listByUser: async (userId) => all('SELECT * FROM user_templates WHERE user_id = ? ORDER BY updated_at DESC', userId),
    create: async (t) => insert('user_templates', t),
    createUnique: async (t, o) =>
      tx(() => {
        const mine = all<UserTemplateRow>('SELECT id, name, source_workflow_id FROM user_templates WHERE user_id = ?', t.user_id);
        const same = t.source_workflow_id ? mine.find((r) => r.source_workflow_id === t.source_workflow_id) : undefined;
        if (same) return { existing: same.id };
        const name = uniqueName(new Set(mine.map((r) => r.name)), t.name, o.nameMax);
        if (mine.length >= o.max) return 'limit' as const;
        insert('user_templates', { ...t, name });
        return { id: t.id, name };
      }),
    update: async (id, patch) => update('user_templates', id, patch),
    updateUnique: async (id, patch, o) =>
      tx(() => {
        const cur = get<UserTemplateRow>('SELECT id, user_id, name FROM user_templates WHERE id = ?', id);
        if (!cur) return undefined;
        let name = patch.name;
        if (name !== undefined) {
          const taken = new Set(
            all<{ name: string }>('SELECT name FROM user_templates WHERE user_id = ? AND id <> ?', cur.user_id, id).map((r) => r.name),
          );
          name = taken.has(name) && o.keepNameOnClash ? cur.name : uniqueName(taken, name, o.nameMax);
        }
        update('user_templates', id, { ...patch, ...(name !== undefined ? { name } : {}) });
        return name ?? cur.name;
      }),
    delete: async (id, userId) => run('DELETE FROM user_templates WHERE id = ? AND user_id = ?', id, userId).changes > 0,
  };

  templateCovers: Repo['templateCovers'] = {
    listByUser: async (userId) => all('SELECT * FROM template_cover_settings WHERE user_id = ?', userId),
    set: async (c) =>
      void run(
        'INSERT INTO template_cover_settings (user_id, template_id, cover_url) VALUES (?, ?, ?) ON CONFLICT(user_id, template_id) DO UPDATE SET cover_url = excluded.cover_url',
        c.user_id,
        c.template_id,
        c.cover_url,
      ),
  };

  coverUploads: Repo['coverUploads'] = {
    get: async (id) => get('SELECT * FROM workflow_cover_uploads WHERE id = ?', id),
    create: async (c) => insert('workflow_cover_uploads', c),
  };

  characters: Repo['characters'] = {
    get: async (id) => get('SELECT * FROM characters WHERE id = ?', id),
    listByUser: async (userId) => all('SELECT * FROM characters WHERE user_id = ? ORDER BY updated_at DESC', userId),
    listAll: async () => all('SELECT * FROM characters'),
    create: async (c) => insert('characters', c),
    update: async (id, patch) => update('characters', id, patch),
    setImages: async (id, expected, images, at) =>
      run('UPDATE characters SET images_json = ?, updated_at = ? WHERE id = ? AND images_json = ?', images, at, id, expected).changes > 0,
    delete: async (id) => void run('DELETE FROM characters WHERE id = ?', id),
  };

  revisions: Repo['revisions'] = {
    push: async (r, keep) =>
      tx(() => {
        insert('chat_revisions', r);
        run(
          'DELETE FROM chat_revisions WHERE chat_id = ? AND rowid NOT IN (SELECT rowid FROM chat_revisions WHERE chat_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?)',
          r.chat_id,
          r.chat_id,
          keep,
        );
      }),
    list: async (chatId) => all<RevisionRow>('SELECT * FROM chat_revisions WHERE chat_id = ? ORDER BY created_at, rowid', chatId),
    take: async (chatId) =>
      tx(() => {
        const rows = all<RevisionRow>('SELECT * FROM chat_revisions WHERE chat_id = ? ORDER BY created_at, rowid', chatId);
        run('DELETE FROM chat_revisions WHERE chat_id = ?', chatId);
        return rows;
      }),
    clear: async (chatId) => void run('DELETE FROM chat_revisions WHERE chat_id = ?', chatId),
  };

  agentTokens: Repo['agentTokens'] = {
    create: async (t) => insert('agent_tokens', t),
    listByUser: async (userId) => all('SELECT * FROM agent_tokens WHERE user_id = ? ORDER BY created_at DESC', userId),
    byHash: async (h) => get('SELECT * FROM agent_tokens WHERE token_hash = ?', h),
    markUsed: async (h, at) => void run('UPDATE agent_tokens SET last_used_at = ? WHERE token_hash = ?', at, h),
    revoke: async (id, userId) => run('DELETE FROM agent_tokens WHERE id = ? AND user_id = ?', id, userId).changes > 0,
  };

  agentControl: Repo['agentControl'] = {
    put: async (c) =>
      void run(
        'INSERT OR REPLACE INTO agent_control (session_id, id, kind, body_json, created_at) VALUES (?, ?, ?, ?, ?)',
        c.session_id,
        c.id,
        c.kind,
        c.body_json,
        c.created_at,
      ),
    take: async (sessionId) =>
      tx(() => {
        const rows = all<AgentControlRow>('SELECT * FROM agent_control WHERE session_id = ? ORDER BY created_at, id', sessionId);
        run('DELETE FROM agent_control WHERE session_id = ?', sessionId);
        return rows.map((x) => ({ ...x }));
      }),
  };

  chatTurns: Repo['chatTurns'] = {
    get: async (chatId) => {
      const r = get<ChatTurnRow>('SELECT * FROM chat_turns WHERE chat_id = ?', chatId);
      return r ? { ...r } : undefined;
    },
    claim: async (row, at) =>
      tx(() => {
        const prev = get<ChatTurnRow>('SELECT * FROM chat_turns WHERE chat_id = ?', row.chat_id);
        if (prev && ACTIVE_TURN_STATUSES.includes(prev.status) && prev.deadline_at > at) return false;
        run('DELETE FROM chat_turns WHERE chat_id = ?', row.chat_id);
        insert('chat_turns', {
          ...row,
          session_id: prev?.session_id ?? null,
          agent_name: prev?.agent_name ?? null,
          agent_info_json: prev?.agent_info_json ?? null,
        });
        return true;
      }),
    update: async (chatId, turnId, patch, from) => {
      const { sql, args } = setClause('chat_turns', patch);
      if (!sql) return false;
      const only = from?.length ? ` AND status IN (${inList(from.length)})` : '';
      return run(`UPDATE chat_turns SET ${sql} WHERE chat_id = ? AND id = ?${only}`, ...args, chatId, turnId, ...(from ?? [])).changes > 0;
    },
    clearSession: async (chatId) =>
      void run('UPDATE chat_turns SET session_id = NULL, agent_name = NULL, agent_info_json = NULL WHERE chat_id = ?', chatId),
  };

  chatApprovals: Repo['chatApprovals'] = {
    put: async (a) =>
      void run(
        'INSERT OR REPLACE INTO chat_approvals (chat_id, id, turn_id, payload_json, answer_json, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        a.chat_id,
        a.id,
        a.turn_id,
        a.payload_json,
        a.answer_json,
        a.created_at,
        a.expires_at,
      ),
    get: async (chatId, id) => {
      const r = get<ChatApprovalRow>('SELECT * FROM chat_approvals WHERE chat_id = ? AND id = ?', chatId, id);
      return r ? { ...r } : undefined;
    },
    list: async (chatId) =>
      all<ChatApprovalRow>('SELECT * FROM chat_approvals WHERE chat_id = ? ORDER BY created_at, id', chatId).map((r) => ({ ...r })),
    answer: async (chatId, id, answer) =>
      run('UPDATE chat_approvals SET answer_json = ? WHERE chat_id = ? AND id = ? AND answer_json IS NULL', answer, chatId, id).changes > 0,
    delete: async (chatId, id) => void run('DELETE FROM chat_approvals WHERE chat_id = ? AND id = ?', chatId, id),
  };

  chatGrants: Repo['chatGrants'] = {
    get: async (chatId) => {
      const r = get<ChatGrantRow>('SELECT * FROM chat_grants WHERE chat_id = ?', chatId);
      return r ? { ...r } : undefined;
    },
    put: async (g) =>
      void run(
        'INSERT OR REPLACE INTO chat_grants (chat_id, limit_usd, spent_usd, items_json, songs_json, expires_at) VALUES (?, ?, ?, ?, ?, ?)',
        g.chat_id,
        g.limit_usd,
        g.spent_usd,
        g.items_json,
        g.songs_json,
        g.expires_at,
      ),
    spend: async (chatId, usd, at) =>
      run(
        'UPDATE chat_grants SET spent_usd = spent_usd + ? WHERE chat_id = ? AND expires_at >= ? AND spent_usd + ? <= limit_usd + 1e-9',
        usd,
        chatId,
        at,
        usd,
      ).changes > 0,
    markApproved: async (chatId, tool, at) =>
      void run('INSERT OR REPLACE INTO chat_cost_approved (chat_id, tool, at) VALUES (?, ?, ?)', chatId, tool, at),
    takeApproved: async (chatId, tool, since) =>
      run('DELETE FROM chat_cost_approved WHERE chat_id = ? AND tool = ? AND at >= ?', chatId, tool, since).changes > 0,
  };
}
