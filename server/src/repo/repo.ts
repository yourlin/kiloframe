// The Repository: every read and write of studio data goes through these methods. Two implementations:
//   SqliteRepo (./sqlite.ts) - this machine, the existing kiloframe.sqlite file and its migrations
//   DynamoRepo (./dynamo.ts) - cloud mode, one DynamoDB table (KILOFRAME_TABLE)
// Only the access patterns the studio really uses are here. Where the code needs a step to be atomic (claim a queued
// task, change a task's status only from an expected one, add a cost, alert a budget once, keep one admin) the
// interface has a method for exactly that step instead of a transaction callback.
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
  RatingTarget,
  RevisionRow,
  SessionRow,
  SettingRow,
  TaskCallbackRow,
  TaskLogRow,
  TaskRow,
  TemplateCoverRow,
  TurnStatus,
  UserRow,
  UserTemplateRow,
  WorkflowRow,
  WorkflowVersionRow,
} from './types.ts';
import type { NodeRunState, TaskStatus } from '@kiloframe/shared';

/** Fields a caller may set on an existing row (never its id or its parent) */
export type Patch<T, K extends keyof T = never> = Partial<Omit<T, 'id' | K>>;

export const MEDIA_KINDS = ['audio', 'image', 'video'] as const;
export const ACTIVE_STATUSES: TaskStatus[] = ['queued', 'running'];
/** The statuses of a chat turn that is not over yet: a chat has at most one such turn */
export const ACTIVE_TURN_STATUSES: readonly TurnStatus[] = ['queued', 'running', 'waiting_approval'];
/** A turn that is active (and not past its deadline) at `at` */
export const turnActive = (t: { status: TurnStatus; deadline_at: number } | undefined, at: number) =>
  !!t && ACTIVE_TURN_STATUSES.includes(t.status) && t.deadline_at > at;

export interface TaskQuery {
  statuses?: string[];
  module?: string;
  workflowId?: string;
  /** With workflowId: also the tasks started from the chats on that workflow */
  withChats?: boolean;
  /** created_at >= since */
  since?: number;
  /** Only tasks with a cost recorded */
  costOnly?: boolean;
  limit: number;
}

export interface AssetQuery {
  kind?: string;
  favorite?: boolean;
  /** Substring of the name (case-insensitive for ASCII, as SQLite LIKE) */
  q?: string;
  limit: number;
}

export interface AssetHistoryQuery {
  /** The assets of these projects (the caller resolved access) */
  projectIds: string[];
  /** One kind, or (undefined) any of audio / image / video */
  kind?: string;
  favorite?: boolean;
  /** Only assets this user rated at least this many stars */
  minStars?: number;
  /** The user whose ratings are joined */
  userId: string;
  q?: string;
  limit: number;
  offset: number;
}
export type AssetHistoryRow = Omit<AssetRow, 'text_content'> & { project_name: string; stars: number | null };

export type WorkflowWithChat = WorkflowRow & {
  /** Latest message in a chat on this workflow */
  chat_at: number | null;
  /** 1 when a chat on this workflow already made a task */
  chat_ran: number;
};

export type FeedbackWithTitle = FeedbackRow & { title: string | null };

export interface Repo {
  /** Prepare storage (SQLite: run the migrations). Called once at startup before anything else */
  init(): Promise<void>;

  users: {
    get(id: string): Promise<UserRow | undefined>;
    /** Case-insensitive (ASCII) as the login form */
    byUsername(username: string): Promise<UserRow | undefined>;
    /** Oldest first */
    list(): Promise<UserRow[]>;
    count(): Promise<number>;
    /** False when the username is taken (case-insensitively) */
    create(row: Omit<UserRow, 'prefs_json'> & { prefs_json?: string }): Promise<boolean>;
    update(id: string, patch: Patch<UserRow, 'username' | 'role' | 'disabled'>): Promise<void>;
    /**
     * Change role and / or disabled unless the user is an admin, the active admins are at most one, and the change
     * demotes or disables: then nothing changes and 'last_admin' comes back.
     */
    setRoleDisabled(id: string, change: { role?: 'admin' | 'user'; disabled?: number }): Promise<'ok' | 'last_admin' | 'not_found'>;
    /**
     * Set the role with no last-admin check, for an identity provider that owns roles (Cognito groups): its answer
     * stands even when it leaves no admin. Nothing happens to a missing user.
     */
    setRole(id: string, role: 'admin' | 'user'): Promise<void>;
    /** With everything the user owns: sessions, projects (and all in them), chats, notifications, tokens, characters, templates, covers */
    delete(id: string): Promise<void>;
  };

  sessions: {
    create(row: SessionRow): Promise<void>;
    /** The session's user and when it expires */
    withUser(tokenHash: string): Promise<(UserRow & { expires_at: number }) | undefined>;
    delete(tokenHash: string): Promise<void>;
    deleteForUser(userId: string, exceptTokenHash?: string): Promise<void>;
    deleteExpired(now: number): Promise<void>;
  };

  settings: {
    list(): Promise<SettingRow[]>;
    get(key: string): Promise<string | undefined>;
    put(key: string, value: string, at: number): Promise<void>;
    /** Write only when the stored value is still `expected` (undefined: no row yet); false when another writer was first */
    putIf(key: string, value: string, at: number, expected: string | undefined): Promise<boolean>;
  };

  projects: {
    get(id: string): Promise<ProjectRow | undefined>;
    /** Newest change first */
    listByOwner(ownerId: string): Promise<ProjectRow[]>;
    listAll(): Promise<ProjectRow[]>;
    create(row: Omit<ProjectRow, 'cover_asset_id' | 'budget_usd' | 'budget_alerted'>): Promise<void>;
    /** Create only when the owner has no project yet (first use); false when one exists */
    createFirst(row: Omit<ProjectRow, 'cover_asset_id' | 'budget_usd' | 'budget_alerted'>): Promise<boolean>;
    update(id: string, patch: Patch<ProjectRow, 'owner_id' | 'budget_alerted'>): Promise<void>;
    /** Set the budget and re-arm its alert */
    setBudget(id: string, budgetUsd: number | null): Promise<void>;
    /** Mark the budget alert as sent; true only for the one caller that flipped it */
    claimBudgetAlert(id: string): Promise<boolean>;
    /** With its workflows (and versions), tasks (and logs), assets, chats (and messages), feedback, ratings, agent tokens */
    delete(id: string): Promise<void>;
    stats(id: string): Promise<{ tasks: number; assets: number; workflows: number }>;
    /** Sum of the project's task costs */
    spentUsd(id: string): Promise<number>;
  };

  workflows: {
    get(id: string): Promise<WorkflowRow | undefined>;
    create(row: WorkflowRow): Promise<void>;
    update(id: string, patch: Patch<WorkflowRow, 'project_id' | 'created_by' | 'created_at'>): Promise<void>;
    /** With its versions */
    delete(id: string): Promise<void>;
    /** Newest change first */
    listByProject(projectId: string): Promise<WorkflowRow[]>;
    listWithChatActivity(projectId: string): Promise<WorkflowWithChat[]>;
  };

  workflowVersions: {
    get(id: string): Promise<WorkflowVersionRow | undefined>;
    /** Newest first */
    list(workflowId: string, limit: number): Promise<WorkflowVersionRow[]>;
    count(workflowId: string): Promise<number>;
    create(row: WorkflowVersionRow): Promise<void>;
    /**
     * Create a version named `name(n)`, n = the workflow's versions so far + 1, counted in the same step as the write:
     * two saves at once get two numbers. The stored name
     */
    createNumbered(row: Omit<WorkflowVersionRow, 'name'>, name: (n: number) => string): Promise<string>;
    delete(id: string, workflowId: string): Promise<void>;
  };

  tasks: {
    get(id: string): Promise<TaskRow | undefined>;
    create(
      row: Omit<TaskRow, 'label' | 'cost_usd' | 'prior_run_ms' | 'current_node' | 'error' | 'started_at' | 'finished_at'>,
    ): Promise<void>;
    /** Fields that do not change the status (graph, node states, progress, current node, title, label, workflow) */
    update(
      id: string,
      patch: Patch<
        TaskRow,
        'project_id' | 'status' | 'cost_usd' | 'chat_id' | 'created_at' | 'created_by' | 'batch_id' | 'source' | 'provider'
      >,
    ): Promise<void>;
    /**
     * Change the status (and other fields with it) only when the task is in one of `from`; false otherwise (another
     * caller changed it first, or it is gone). `startedAtIfUnset` sets started_at only when it has none.
     */
    transition(
      id: string,
      from: TaskStatus[],
      patch: Patch<TaskRow, 'project_id' | 'cost_usd' | 'chat_id' | 'created_at' | 'created_by'> & { status: TaskStatus },
      opts?: { startedAtIfUnset?: number },
    ): Promise<boolean>;
    /**
     * Replace one node's entry in node_states_json, keeping what concurrent writers changed in the other entries (cloud
     * task steps run the nodes of a layer in parallel, each in its own Lambda). The merged states; undefined when the
     * task is gone, or `whileRunning` and the task is not running (a step finishing after its task was cancelled), or
     * `onlyIf` refused the node's current entry. `onlyIf` is checked against the entry the write replaces, atomically
     * with it: of two writers whose check passes on the same entry, only one writes (a conditional write).
     */
    setNodeState(
      id: string,
      nodeId: string,
      state: NodeRunState,
      opts?: { whileRunning?: boolean; onlyIf?: (current: NodeRunState | undefined) => boolean },
    ): Promise<Record<string, NodeRunState> | undefined>;
    /** Atomically take the oldest queued task: it comes back already 'running' (started_at kept when set) */
    claimNextQueued(now: number): Promise<TaskRow | undefined>;
    /** Add to cost_usd; the task's project id, or undefined when the task is gone */
    addCost(id: string, usd: number): Promise<string | undefined>;
    /** With its logs */
    delete(id: string): Promise<void>;
    /** Delete unless queued or running; false when it is active (or gone) */
    deleteIfInactive(id: string): Promise<boolean>;
    /** Newest first */
    listForProject(projectId: string, q: TaskQuery): Promise<TaskRow[]>;
    /** Oldest first */
    listByWorkflow(workflowId: string): Promise<TaskRow[]>;
    /** Tasks that belong to no workflow, oldest first (SQLite: all of them; DynamoDB: those of `projectId`) */
    listWithoutWorkflow(projectId: string): Promise<TaskRow[]>;
    listByStatus(status: TaskStatus): Promise<TaskRow[]>;
    countActiveByModule(module: string): Promise<number>;
  };

  /** Step Functions task tokens by SageMaker InferenceId (cloud task steps) */
  taskCallbacks: {
    /** Store or replace the token waiting on an inference */
    put(row: TaskCallbackRow): Promise<void>;
    /** Read and delete in one step, so one caller answers the token; undefined when none (or expired) */
    take(inferenceId: string, now: number): Promise<TaskCallbackRow | undefined>;
    /** Tokens stored before `createdBefore` and not expired at `now`, oldest first, at most `limit` */
    listCreatedBefore(createdBefore: number, now: number, limit: number): Promise<TaskCallbackRow[]>;
  };

  /**
   * Instance time already charged per SageMaker endpoint, shared by every process (cloud task steps run in many
   * Lambdas): steps waiting on one endpoint at the same time share its instance and pay for it once
   */
  costSpans: {
    /** Record [from, to] (epoch ms) as charged on the endpoint, in one step: the milliseconds no earlier span covered */
    claim(endpointName: string, from: number, to: number, now: number): Promise<number>;
  };

  taskLogs: {
    add(taskId: string, row: TaskLogRow): Promise<void>;
    /** In write order */
    list(taskId: string, limit: number): Promise<TaskLogRow[]>;
  };

  assets: {
    get(id: string): Promise<AssetRow | undefined>;
    getMany(projectId: string, ids: string[]): Promise<AssetRow[]>;
    create(row: AssetRow): Promise<void>;
    update(id: string, patch: Patch<AssetRow, 'project_id' | 'task_id' | 'created_at'>): Promise<void>;
    /** Merge keys into meta_json without losing a concurrent merge */
    mergeMeta(id: string, patch: Record<string, unknown>): Promise<void>;
    setFavorite(projectId: string, ids: string[]): Promise<void>;
    delete(id: string): Promise<void>;
    deleteByTask(taskId: string): Promise<void>;
    /** Oldest first */
    listByTask(taskId: string): Promise<AssetRow[]>;
    countByTask(taskId: string, kinds?: readonly string[]): Promise<number>;
    /** Newest first */
    listForProject(projectId: string, q: AssetQuery): Promise<AssetRow[]>;
    /** Media with a file across projects, the user's star rating joined; newest first, paged */
    history(q: AssetHistoryQuery): Promise<{ total: number; rows: AssetHistoryRow[] }>;
  };

  chats: {
    get(id: string): Promise<ChatRow | undefined>;
    create(row: Omit<ChatRow, 'collab_mode' | 'director'> & { collab_mode?: string; director?: string | null }): Promise<void>;
    update(id: string, patch: Patch<ChatRow, 'project_id' | 'user_id' | 'created_at'>): Promise<void>;
    /** With its messages */
    delete(id: string): Promise<void>;
    listByProject(projectId: string): Promise<ChatRow[]>;
    /** A user's chats in a project on one workflow (null: on none); newest change first */
    listForWorkflow(projectId: string, userId: string, workflowId: string | null): Promise<ChatRow[]>;
    /**
     * A user's chats a work goes through: on the workflow, those that started any of its tasks, and `chatId`;
     * newest change first
     */
    listForWork(userId: string, workflowId: string, chatId: string | null): Promise<ChatRow[]>;
    clearDirector(projectId: string, director: string): Promise<void>;
  };

  messages: {
    add(row: MessageRow): Promise<void>;
    /** Oldest first; optionally only some roles and created_at within [from, to] */
    list(chatId: string, opts?: { roles?: string[]; from?: number; to?: number }): Promise<MessageRow[]>;
    /** Several chats merged, oldest first */
    listForChats(chatIds: string[], roles: string[]): Promise<MessageRow[]>;
    /** The newest `limit` messages of these roles, newest first */
    recent(chatId: string, roles: string[], limit: number): Promise<MessageRow[]>;
    /** created_at of the newest message of `role` at or before `at` */
    latestAt(chatId: string, role: string, at: number): Promise<number | undefined>;
  };

  notifications: {
    create(row: NotificationRow): Promise<void>;
    /** Newest first */
    list(userId: string, limit: number): Promise<NotificationRow[]>;
    countUnread(userId: string): Promise<number>;
    /** These (or, with no ids, all) of the user's notifications */
    markRead(userId: string, ids?: string[]): Promise<void>;
    deleteForUser(userId: string): Promise<void>;
  };

  feedback: {
    get(taskId: string, userId: string): Promise<FeedbackRow | undefined>;
    /** Insert, or update the user's feedback on that task (one per task and user); the stored row */
    upsert(row: FeedbackRow): Promise<FeedbackRow>;
    delete(taskId: string, userId: string): Promise<void>;
    listForProject(projectId: string, userId: string): Promise<FeedbackRow[]>;
    /** reasons_json of thumbs-downs on a module updated after `since` */
    downReasons(module: string, since: number): Promise<string[]>;
    /** Newest change first, with the task title, at most `limit`; one user's or (no userId) everyone's */
    listForModule(module: string, userId: string | undefined, limit: number): Promise<FeedbackWithTitle[]>;
  };

  ratings: {
    /** Insert or update the user's stars on a target */
    set(row: RatingRow): Promise<void>;
    delete(targetType: RatingTarget, targetId: string, userId: string): Promise<void>;
    list(projectId: string, userId: string, targetType?: RatingTarget): Promise<RatingRow[]>;
  };

  userTemplates: {
    get(id: string): Promise<UserTemplateRow | undefined>;
    /** Newest change first */
    listByUser(userId: string): Promise<UserTemplateRow[]>;
    create(row: UserTemplateRow): Promise<void>;
    /**
     * Create `row`, its name made unique among the user's templates (uniqueName), as one step with the checks: 'limit'
     * when the user has `max` templates already, { existing } when one saved from the same canvas
     * (source_workflow_id) exists. The id and stored name otherwise
     */
    createUnique(
      row: UserTemplateRow,
      o: { max: number; nameMax: number },
    ): Promise<{ id: string; name: string } | 'limit' | { existing: string }>;
    /** Fields other than the name and the source canvas (those change with updateUnique) */
    update(id: string, patch: Patch<UserTemplateRow, 'user_id' | 'created_at' | 'name' | 'source_workflow_id'>): Promise<void>;
    /**
     * Update a template; a new name is made unique among the user's other templates, or with keepNameOnClash a name
     * taken by another one leaves the old name. The stored name; undefined when the template is gone
     */
    updateUnique(
      id: string,
      patch: Patch<UserTemplateRow, 'user_id' | 'created_at'>,
      o: { nameMax: number; keepNameOnClash?: boolean },
    ): Promise<string | undefined>;
    /** False when it is not this user's */
    delete(id: string, userId: string): Promise<boolean>;
  };

  templateCovers: {
    listByUser(userId: string): Promise<TemplateCoverRow[]>;
    set(row: TemplateCoverRow): Promise<void>;
  };

  coverUploads: {
    get(id: string): Promise<CoverUploadRow | undefined>;
    create(row: CoverUploadRow): Promise<void>;
  };

  characters: {
    get(id: string): Promise<CharacterRow | undefined>;
    /** Newest change first */
    listByUser(userId: string): Promise<CharacterRow[]>;
    listAll(): Promise<CharacterRow[]>;
    create(row: CharacterRow): Promise<void>;
    update(id: string, patch: Patch<CharacterRow, 'user_id' | 'created_at'>): Promise<void>;
    /** Replace images_json only when it still is `expected`; false when another change came first (read again, retry) */
    setImages(id: string, expected: string, images: string, at: number): Promise<boolean>;
    delete(id: string): Promise<void>;
  };

  revisions: {
    /** Queue a change for the chat, keeping only its newest `keep` */
    push(row: RevisionRow, keep: number): Promise<void>;
    /** Oldest first */
    list(chatId: string): Promise<RevisionRow[]>;
    /** Remove and return the queued changes, oldest first: each one goes to exactly one caller */
    take(chatId: string): Promise<RevisionRow[]>;
    clear(chatId: string): Promise<void>;
  };

  agentTokens: {
    create(row: AgentTokenRow): Promise<void>;
    /** Newest first */
    listByUser(userId: string): Promise<AgentTokenRow[]>;
    byHash(tokenHash: string): Promise<AgentTokenRow | undefined>;
    markUsed(tokenHash: string, at: number): Promise<void>;
    /** False when there is no such token of this user */
    revoke(id: string, userId: string): Promise<boolean>;
  };

  /**
   * Relay channel to the agent container (acp/agentcore.ts): the studio puts, the container takes. The container reads
   * the DynamoDB items itself (agentcore/src/control.ts), so the item layout there must match DynamoRepo's.
   */
  agentControl: {
    put(row: AgentControlRow): Promise<void>;
    /** Every message of the session, oldest first; they are removed */
    take(sessionId: string): Promise<AgentControlRow[]>;
  };

  /** The agent turn of a chat (cloud chats: acp/chat-turn.ts), one row per chat */
  chatTurns: {
    get(chatId: string): Promise<ChatTurnRow | undefined>;
    /**
     * Start a turn: only when the chat has no active turn (ACTIVE_TURN_STATUSES with deadline_at > at). The agent
     * session fields of the previous turn are kept. False when another turn is active.
     */
    claim(row: Omit<ChatTurnRow, 'session_id' | 'agent_name' | 'agent_info_json'>, at: number): Promise<boolean>;
    /** Change the turn `turnId` (only while it is the chat's turn and, with `from`, in one of those statuses) */
    update(chatId: string, turnId: string, patch: TurnPatch, from?: readonly TurnStatus[]): Promise<boolean>;
    /** Forget the agent session (the agent was closed): the next turn starts a new one */
    clearSession(chatId: string): Promise<void>;
  };

  /** Dialogs waiting for the user, readable and answerable from any instance */
  chatApprovals: {
    put(row: ChatApprovalRow): Promise<void>;
    get(chatId: string, id: string): Promise<ChatApprovalRow | undefined>;
    /** Oldest first */
    list(chatId: string): Promise<ChatApprovalRow[]>;
    /** Record the answer; false when there is no such request or it was answered already */
    answer(chatId: string, id: string, answerJson: string): Promise<boolean>;
    delete(chatId: string, id: string): Promise<void>;
  };

  /** Budget grants of chats, and the costly tool the user just approved in the agent's own dialog */
  chatGrants: {
    get(chatId: string): Promise<ChatGrantRow | undefined>;
    put(row: ChatGrantRow): Promise<void>;
    /** Charge `usd` to the grant: false when there is none, it expired (expires_at < at) or it would go over */
    spend(chatId: string, usd: number, at: number): Promise<boolean>;
    markApproved(chatId: string, tool: string, at: number): Promise<void>;
    /** Remove and report a mark of `tool` made at or after `since` (one caller gets it) */
    takeApproved(chatId: string, tool: string, since: number): Promise<boolean>;
  };
}

export type TurnPatch = Partial<
  Pick<
    ChatTurnRow,
    'status' | 'cancel_requested' | 'draft_json' | 'error' | 'session_id' | 'agent_name' | 'agent_info_json' | 'updated_at' | 'deadline_at'
  >
>;
