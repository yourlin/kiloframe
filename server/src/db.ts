// The SQLite database of local mode. Only the SQLite repository (repo/sqlite.ts) and tests use this module: the rest of
// the server reads and writes through `repo` (repo/index.ts), which is DynamoDB in cloud mode.
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { DB_PATH } from './config.ts';

export { now, uid, json } from './repo/util.ts';

export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');

const MIGRATIONS: string[] = [
  `CREATE TABLE users (
     id TEXT PRIMARY KEY, username TEXT UNIQUE NOT NULL, display_name TEXT,
     password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'user',
     must_change_password INTEGER NOT NULL DEFAULT 0, disabled INTEGER NOT NULL DEFAULT 0,
     created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
   CREATE TABLE sessions (
     token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, user_agent TEXT);
   CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at INTEGER NOT NULL);
   CREATE TABLE projects (
     id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     name TEXT NOT NULL, description TEXT DEFAULT '', cover_color TEXT,
     created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
   CREATE TABLE workflows (
     id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
     name TEXT NOT NULL, description TEXT DEFAULT '', graph_json TEXT NOT NULL,
     created_by TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
   CREATE TABLE tasks (
     id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
     workflow_id TEXT, chat_id TEXT, title TEXT NOT NULL, source TEXT NOT NULL,
     status TEXT NOT NULL, progress REAL NOT NULL DEFAULT 0, current_node TEXT,
     graph_json TEXT NOT NULL, node_states_json TEXT NOT NULL DEFAULT '{}',
     error TEXT, provider TEXT, created_by TEXT,
     created_at INTEGER NOT NULL, started_at INTEGER, finished_at INTEGER);
   CREATE INDEX tasks_project ON tasks(project_id, created_at DESC);
   CREATE TABLE task_logs (
     id INTEGER PRIMARY KEY AUTOINCREMENT, task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
     ts INTEGER NOT NULL, level TEXT NOT NULL, node_id TEXT, message TEXT NOT NULL);
   CREATE INDEX task_logs_task ON task_logs(task_id, id);
   CREATE TABLE assets (
     id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
     task_id TEXT, node_id TEXT, kind TEXT NOT NULL, name TEXT NOT NULL,
     file_path TEXT, mime TEXT, size INTEGER, text_content TEXT, meta_json TEXT NOT NULL DEFAULT '{}',
     favorite INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
   CREATE INDEX assets_project ON assets(project_id, created_at DESC);
   CREATE TABLE chats (
     id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, workflow_id TEXT,
     title TEXT NOT NULL, agent_id TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
   CREATE TABLE chat_messages (
     id TEXT PRIMARY KEY, chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
     role TEXT NOT NULL, content TEXT NOT NULL, meta_json TEXT NOT NULL DEFAULT '{}', created_at INTEGER NOT NULL);
   CREATE INDEX chat_messages_chat ON chat_messages(chat_id, created_at);`,
  `CREATE TABLE notifications (
     id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, project_id TEXT,
     task_id TEXT, level TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '',
     read INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
   CREATE INDEX notifications_user ON notifications(user_id, created_at DESC);
   ALTER TABLE tasks ADD COLUMN module TEXT;`,
  // Custom project cover image (references an image asset of this project; falls back to the cover color when empty)
  `ALTER TABLE projects ADD COLUMN cover_asset_id TEXT;`,
  // Batch runs: tasks from one batch share batch_id so they can be compared, kept or deleted on the pick page
  `ALTER TABLE tasks ADD COLUMN batch_id TEXT;
   CREATE INDEX tasks_batch ON tasks(batch_id);`,
  // Result feedback: thumbs up / down + reason + comment + an input snapshot, used to improve each module's generation skill
  `CREATE TABLE feedback (
     id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
     task_id TEXT NOT NULL, module TEXT NOT NULL, rating TEXT NOT NULL CHECK (rating IN ('up','down')),
     reasons_json TEXT NOT NULL DEFAULT '[]', comment TEXT NOT NULL DEFAULT '', input_json TEXT NOT NULL DEFAULT '{}',
     created_by TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
     UNIQUE (task_id, created_by));
   CREATE INDEX feedback_module ON feedback(module, rating, updated_at DESC);`,
  // User preferences (UI language, theme, ...): stored per account so they follow the user across browsers / devices
  `ALTER TABLE users ADD COLUMN prefs_json TEXT NOT NULL DEFAULT '{}';`,
  // Agent collaboration mode (auto / manual) and the director persona used in chat; task cost (estimated, USD); project budget
  `ALTER TABLE chats ADD COLUMN collab_mode TEXT NOT NULL DEFAULT 'auto';
   ALTER TABLE chats ADD COLUMN director TEXT;
   ALTER TABLE tasks ADD COLUMN cost_usd REAL NOT NULL DEFAULT 0;
   ALTER TABLE projects ADD COLUMN budget_usd REAL;
   ALTER TABLE projects ADD COLUMN budget_alerted INTEGER NOT NULL DEFAULT 0;`,
  // Access tokens for external agents (local Claude Code / Codex etc.): only sha256 stored, revocable
  `CREATE TABLE agent_tokens (
     id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, name TEXT NOT NULL,
     token_hash TEXT NOT NULL UNIQUE, prefix TEXT NOT NULL, created_at INTEGER NOT NULL, last_used_at INTEGER);`,
  // Character library: characters reused across projects (persona + reference image / turnaround / 3x3 expression sheet; images copied to data/characters/<id>/)
  `CREATE TABLE characters (
     id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL,
     appearance TEXT NOT NULL DEFAULT '', persona TEXT NOT NULL DEFAULT '', voice TEXT,
     images_json TEXT NOT NULL DEFAULT '[]', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);`,
  // A character's voice sample (for voice cloning) and its transcript
  `ALTER TABLE characters ADD COLUMN voice_sample TEXT;
   ALTER TABLE characters ADD COLUMN voice_text TEXT NOT NULL DEFAULT '';`,
  // U12 ratings: 1–5 stars on results (task) / node outputs (asset) / canvas nodes (node, target_id = workflowId:nodeId), alongside thumbs up/down
  `CREATE TABLE ratings (
     id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
     target_type TEXT NOT NULL CHECK (target_type IN ('task','asset','node')), target_id TEXT NOT NULL,
     stars INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 5), created_by TEXT NOT NULL,
     created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
     UNIQUE (target_type, target_id, created_by));
   CREATE INDEX ratings_project ON ratings(project_id, target_type);`,
  // User templates: workflows built on the canvas / by the agent saved to the template library for reuse across projects (visible to the creator only)
  `CREATE TABLE user_templates (
     id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', icon TEXT NOT NULL DEFAULT '',
     graph_json TEXT NOT NULL, source_workflow_id TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
   CREATE INDEX user_templates_user ON user_templates(user_id, updated_at);
   CREATE INDEX user_templates_source ON user_templates(user_id, source_workflow_id);`,
  `ALTER TABLE workflows ADD COLUMN cover_url TEXT;
   ALTER TABLE user_templates ADD COLUMN cover_url TEXT;
   CREATE TABLE template_cover_settings (
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     template_id TEXT NOT NULL, cover_url TEXT,
     PRIMARY KEY (user_id, template_id));
   CREATE TABLE workflow_cover_uploads (
     id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     mime TEXT NOT NULL, data BLOB NOT NULL, created_at INTEGER NOT NULL);`,
  // Task duration counts only running time: on retry the previous run's duration is added here and started_at restarts (idle time after a failure doesn't count)
  `ALTER TABLE tasks ADD COLUMN prior_run_ms INTEGER NOT NULL DEFAULT 0;`,
  // External agent tokens: may this token start paid generations without asking? (off by default)
  `ALTER TABLE agent_tokens ADD COLUMN allow_costly INTEGER NOT NULL DEFAULT 0;`,
  // Saved versions of a workflow's film: the graph at that moment + the film it produced (restore = put the graph back)
  `CREATE TABLE workflow_versions (
     id TEXT PRIMARY KEY, workflow_id TEXT NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
     name TEXT NOT NULL, graph_json TEXT NOT NULL, film_asset_id TEXT,
     created_by TEXT, created_at INTEGER NOT NULL);
   CREATE INDEX workflow_versions_wf ON workflow_versions (workflow_id, created_at);`,
  // Every run of a workflow is a version of the work: the user may name one ("final", "for the client")
  `ALTER TABLE tasks ADD COLUMN label TEXT;`,
  // Uploaded workflow covers are blobs (u/<userId>/covers/...): new rows keep only the object key and an empty data
  // (the column is NOT NULL); rows from before keep their image in data and are served by /api/workflow-cover-images/:id
  `ALTER TABLE workflow_cover_uploads ADD COLUMN blob_key TEXT;`,
  // Relay channel to the AgentCore agent container (cloud only; kept here so both repositories have it)
  `CREATE TABLE agent_control (
     session_id TEXT NOT NULL, id TEXT NOT NULL, kind TEXT NOT NULL, body_json TEXT NOT NULL, created_at INTEGER NOT NULL,
     PRIMARY KEY (session_id, id));`,
  // Step Functions task tokens waiting on a SageMaker async inference. Only the cloud task runner writes them; the table
  // is here so both repositories have the same contract
  `CREATE TABLE task_callbacks (
     inference_id TEXT PRIMARY KEY, task_id TEXT NOT NULL, node_id TEXT NOT NULL, token TEXT NOT NULL,
     created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL);`,
  // Film changes sent while the agent was busy: kept in the database (not in memory) so whichever instance ends the
  // agent's turn sends them
  `CREATE TABLE chat_revisions (
     id TEXT PRIMARY KEY, chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
     msg TEXT NOT NULL, text TEXT NOT NULL, lang TEXT NOT NULL, created_at INTEGER NOT NULL);
   CREATE INDEX chat_revisions_chat ON chat_revisions (chat_id, created_at);`,
  // Agent turns of cloud chats run in a worker, not in the process that took the message: the turn, the dialogs waiting
  // for the user and the approved budget are shared state. Only the cloud chat runner writes them; the tables are here
  // so both repositories have the same contract
  `CREATE TABLE chat_turns (
     chat_id TEXT PRIMARY KEY REFERENCES chats(id) ON DELETE CASCADE, id TEXT NOT NULL, status TEXT NOT NULL,
     message_id TEXT NOT NULL, message_at INTEGER NOT NULL, lang TEXT NOT NULL, cancel_requested INTEGER NOT NULL DEFAULT 0, draft_json TEXT, error TEXT,
     session_id TEXT, agent_name TEXT, agent_info_json TEXT,
     created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deadline_at INTEGER NOT NULL);
   CREATE TABLE chat_approvals (
     chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE, id TEXT NOT NULL, turn_id TEXT,
     payload_json TEXT NOT NULL, answer_json TEXT, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL,
     PRIMARY KEY (chat_id, id));
   CREATE TABLE chat_grants (
     chat_id TEXT PRIMARY KEY REFERENCES chats(id) ON DELETE CASCADE, limit_usd REAL NOT NULL, spent_usd REAL NOT NULL,
     items_json TEXT NOT NULL, songs_json TEXT NOT NULL, expires_at INTEGER NOT NULL);
   CREATE TABLE chat_cost_approved (
     chat_id TEXT PRIMARY KEY REFERENCES chats(id) ON DELETE CASCADE, tool TEXT NOT NULL, at INTEGER NOT NULL);`,
  // Instance time charged per SageMaker endpoint ([from, to] spans as JSON), so steps sharing an instance pay once
  `CREATE TABLE cost_spans (endpoint TEXT PRIMARY KEY, spans_json TEXT NOT NULL);
   CREATE INDEX task_callbacks_created ON task_callbacks (created_at);`,
];

/** Apply the migrations this file does not have yet (startup: SqliteRepo.init) */
export function migrate() {
  db.exec('CREATE TABLE IF NOT EXISTS _migrations (version INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL)');
  const row = db.prepare('SELECT MAX(version) AS v FROM _migrations').get() as { v: number | null };
  const current = row.v ?? 0;
  for (let i = current; i < MIGRATIONS.length; i++) {
    db.exec('BEGIN');
    try {
      db.exec(MIGRATIONS[i]);
      db.prepare('INSERT INTO _migrations (version, applied_at) VALUES (?, ?)').run(i + 1, Date.now());
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }
}

export function all<T>(sql: string, ...params: SQLInputValue[]): T[] {
  return db.prepare(sql).all(...params) as T[];
}
export function get<T>(sql: string, ...params: SQLInputValue[]): T | undefined {
  return db.prepare(sql).get(...params) as T | undefined;
}
export function run(sql: string, ...params: SQLInputValue[]) {
  return db.prepare(sql).run(...params);
}
export function tx<T>(fn: () => T): T {
  db.exec('BEGIN');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
