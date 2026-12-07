// Rows as the studio stores them: the SQLite column names (snake_case) and value types (0/1 for booleans, epoch ms for
// times). Both repositories hand out these shapes, so callers do not care which one is behind `repo`.
import type { TaskStatus } from '@kiloframe/shared';

export interface UserRow {
  id: string;
  username: string;
  display_name: string | null;
  password_hash: string;
  role: 'admin' | 'user';
  must_change_password: number;
  disabled: number;
  created_at: number;
  updated_at: number;
  prefs_json: string;
}

export interface SessionRow {
  token_hash: string;
  user_id: string;
  created_at: number;
  expires_at: number;
  user_agent: string | null;
}

export interface SettingRow {
  key: string;
  value: string;
}

export interface ProjectRow {
  id: string;
  owner_id: string;
  name: string;
  description: string;
  cover_color: string | null;
  cover_asset_id: string | null;
  budget_usd: number | null;
  budget_alerted: number;
  created_at: number;
  updated_at: number;
}

export interface WorkflowRow {
  id: string;
  project_id: string;
  name: string;
  description: string;
  graph_json: string;
  cover_url: string | null;
  created_by: string | null;
  created_at: number;
  updated_at: number;
}

export interface WorkflowVersionRow {
  id: string;
  workflow_id: string;
  name: string;
  graph_json: string;
  film_asset_id: string | null;
  created_by: string | null;
  created_at: number;
}

export interface TaskRow {
  id: string;
  project_id: string;
  workflow_id: string | null;
  chat_id: string | null;
  batch_id: string | null;
  label: string | null;
  title: string;
  source: string;
  module: string | null;
  status: TaskStatus;
  progress: number;
  current_node: string | null;
  graph_json: string;
  node_states_json: string;
  error: string | null;
  provider: string | null;
  created_by: string | null;
  created_at: number;
  started_at: number | null;
  finished_at: number | null;
  prior_run_ms: number;
  cost_usd: number;
}

export interface TaskLogRow {
  ts: number;
  level: string;
  nodeId: string | null;
  message: string;
}

export interface AssetRow {
  id: string;
  project_id: string;
  task_id: string | null;
  node_id: string | null;
  kind: string;
  name: string;
  file_path: string | null;
  mime: string | null;
  size: number;
  text_content: string | null;
  meta_json: string;
  favorite: number;
  created_at: number;
}

export interface ChatRow {
  id: string;
  project_id: string;
  user_id: string;
  workflow_id: string | null;
  title: string;
  agent_id: string | null;
  collab_mode: string;
  director: string | null;
  created_at: number;
  updated_at: number;
}

export interface MessageRow {
  id: string;
  chat_id: string;
  role: string;
  content: string;
  meta_json: string;
  created_at: number;
}

export interface NotificationRow {
  id: string;
  user_id: string;
  project_id: string | null;
  task_id: string | null;
  level: string;
  title: string;
  body: string;
  read: number;
  created_at: number;
}

export interface FeedbackRow {
  id: string;
  project_id: string;
  task_id: string;
  module: string;
  rating: 'up' | 'down';
  reasons_json: string;
  comment: string;
  input_json: string;
  created_by: string;
  created_at: number;
  updated_at: number;
}

export type RatingTarget = 'task' | 'asset' | 'node';
export interface RatingRow {
  id: string;
  project_id: string;
  target_type: RatingTarget;
  target_id: string;
  stars: number;
  created_by: string;
  created_at: number;
  updated_at: number;
}

export interface UserTemplateRow {
  id: string;
  user_id: string;
  name: string;
  description: string;
  icon: string;
  graph_json: string;
  source_workflow_id: string | null;
  cover_url: string | null;
  created_at: number;
  updated_at: number;
}

export interface TemplateCoverRow {
  user_id: string;
  template_id: string;
  cover_url: string | null;
}

export interface CoverUploadRow {
  id: string;
  user_id: string;
  mime: string;
  /** Image bytes of uploads made before covers became blobs; empty for new rows */
  data: Uint8Array;
  blob_key: string | null;
  created_at: number;
}

export interface CharacterRow {
  id: string;
  user_id: string;
  name: string;
  appearance: string;
  persona: string;
  voice: string | null;
  images_json: string;
  voice_sample: string | null;
  voice_text: string;
  created_at: number;
  updated_at: number;
}

export interface AgentTokenRow {
  id: string;
  user_id: string;
  project_id: string;
  name: string;
  token_hash: string;
  prefix: string;
  created_at: number;
  last_used_at: number | null;
  allow_costly: number;
}

/** A film change the user sent while the agent was busy on the chat: sent together when its turn ends */
export interface RevisionRow {
  id: string;
  chat_id: string;
  /** The message for the agent */
  msg: string;
  /** What the user typed (shown in the queue) */
  text: string;
  lang: string;
  created_at: number;
}

/**
 * A message for the agent container serving one AgentCore runtime session (the relay channel of acp/agentcore.ts): a
 * permission answer or a cancel, read and removed by the container while a turn is open.
 */
export interface AgentControlRow {
  /** The runtime session (runtimeSessionIdOf(chatId)) */
  session_id: string;
  id: string;
  kind: 'permission' | 'cancel';
  body_json: string;
  created_at: number;
}

/** Where an agent turn of a chat stands (cloud: the turn runs in the chat worker Lambda, see acp/chat-turn.ts) */
export type TurnStatus = 'queued' | 'running' | 'waiting_approval' | 'done' | 'failed' | 'cancelled' | 'timeout';

/**
 * The current (or last) agent turn of a chat, one row per chat; a new turn replaces it. It also keeps the agent's ACP
 * session in the AgentCore container, so the next turn talks to the same agent instead of starting a new one.
 */
export interface ChatTurnRow {
  chat_id: string;
  id: string;
  status: TurnStatus;
  /** The user's message this turn answers (its text is the prompt; it may hold 400k characters, so it is not copied) */
  message_id: string;
  message_at: number;
  lang: string;
  /** 1 once the user asked to stop the turn: the worker polls it */
  cancel_requested: number;
  /** The reply streamed so far (the draft message as JSON), shown when the page is loaded during the turn */
  draft_json: string | null;
  error: string | null;
  session_id: string | null;
  agent_name: string | null;
  agent_info_json: string | null;
  created_at: number;
  updated_at: number;
  /** A turn that is still active after this has lost its worker: it no longer counts as running */
  deadline_at: number;
}

/** A dialog waiting for the user (a permission request of the agent, a cost approval, a budget plan) and its answer */
export interface ChatApprovalRow {
  chat_id: string;
  /** The request id the browser answers */
  id: string;
  turn_id: string | null;
  /** What the dialog shows (the `chat.permission` event payload) */
  payload_json: string;
  /** The user's answer ({optionId, edits?, feedback?, canvas?, lyrics?}), null while waiting */
  answer_json: string | null;
  created_at: number;
  expires_at: number;
}

/** The budget the user approved for a chat's plan: costly calls within it run without asking again */
export interface ChatGrantRow {
  chat_id: string;
  limit_usd: number;
  spent_usd: number;
  /** [{label, usd}] */
  items_json: string;
  /** Lyrics of the approved songs (JSON string array) */
  songs_json: string;
  expires_at: number;
}

/** A Step Functions task token waiting on a SageMaker async inference (cloud task steps; see server/src/sfn) */
export interface TaskCallbackRow {
  inference_id: string;
  task_id: string;
  node_id: string;
  token: string;
  created_at: number;
  /** After this the row is dropped (DynamoDB TTL; SQLite ignores and prunes it) */
  expires_at: number;
}
