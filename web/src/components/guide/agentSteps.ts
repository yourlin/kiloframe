// Agent work as a few steps a person understands (Slate-style task timeline): the agent's tool calls in the chat messages
// are grouped into stages; internal reading (guides, file reads, tool search) folds into "understanding the brief" and its
// details (paths, raw arguments) are never shown.
import type { ChatMessage } from '../../lib/api';
import { splitOptions } from '../chat/options';

export type StageKey = 'understand' | 'research' | 'plan' | 'budget' | 'preview' | 'generate' | 'review' | 'deliver';
export const STAGES: StageKey[] = ['understand', 'research', 'plan', 'budget', 'preview', 'generate', 'review', 'deliver'];
export type StageStatus = 'todo' | 'live' | 'done' | 'failed';

export interface ToolCall {
  id: string;
  title?: string;
  kind?: string;
  status?: string;
  rawInput?: unknown;
  content?: unknown;
}

/** The tool's own name without the MCP prefix: mcp__kiloframe__create_image -> create_image */
export const toolName = (title = '') => title.replace(/^mcp__[^_]+(?:-[^_]+)*__/, '').split(/\s/)[0];

const BY_TOOL: Record<string, StageKey> = {
  get_guide: 'understand',
  get_motion_guide: 'understand',
  get_music_guide: 'understand',
  get_model3d_guide: 'understand',
  get_video_prompt_guide: 'understand',
  list_node_types: 'understand',
  list_workflows: 'understand',
  get_workflow: 'understand',
  list_templates: 'understand',
  list_recent_assets: 'understand',
  list_fonts: 'understand',
  list_gen_sources: 'understand',
  get_task_status: 'generate',
  ToolSearch: 'understand',
  Read: 'understand',
  Glob: 'understand',
  Grep: 'understand',
  LS: 'understand',
  TodoWrite: 'understand',
  Fetch: 'research',
  WebFetch: 'research',
  WebSearch: 'research',
  Write: 'plan',
  Edit: 'plan',
  MultiEdit: 'plan',
  save_workflow: 'plan',
  create_motion_film: 'plan',
  update_motion_scene: 'plan',
  use_template: 'plan',
  save_template: 'plan',
  save_motion_style: 'plan',
  request_budget: 'budget',
  motion_preview: 'preview',
  motion_reference_frames: 'preview',
  model3d_render: 'preview',
  create_image: 'generate',
  create_video: 'generate',
  compose_song: 'generate',
  run_workflow: 'generate',
  save_model3d: 'generate',
  motion_review_film: 'review',
  check_music: 'review',
};

export function stageOf(t: ToolCall): StageKey {
  const n = toolName(t.title);
  if (BY_TOOL[n]) return BY_TOOL[n];
  if (t.kind === 'fetch' || /^(fetch|web ?search)/i.test(t.title ?? '')) return 'research';
  if (t.kind === 'read' || t.kind === 'search') return 'understand';
  if (t.kind === 'edit') return 'plan';
  return 'understand';
}

/** Tool output text (ACP content array) parsed as JSON when it is */
export function outputOf(t: ToolCall): unknown {
  let text = '';
  try {
    const arr = typeof t.content === 'string' ? JSON.parse(t.content) : t.content;
    if (Array.isArray(arr))
      text = arr
        .map((c: { content?: { text?: string }; text?: string }) => c?.content?.text ?? c?.text ?? '')
        .filter(Boolean)
        .join('\n');
  } catch {
    text = typeof t.content === 'string' ? t.content : '';
  }
  const s = text.trim();
  if (/^[[{]/.test(s))
    try {
      return JSON.parse(s);
    } catch {
      /* plain text */
    }
  return s;
}
const inputOf = (t: ToolCall): Record<string, unknown> => {
  if (t.rawInput && typeof t.rawInput === 'object') return t.rawInput as Record<string, unknown>;
  try {
    return JSON.parse(String(t.rawInput ?? '{}'));
  } catch {
    return {};
  }
};

/** A short, path-free subject for one call: a page title, a scene name, a song title */
export function subjectOf(t: ToolCall): string {
  const a = inputOf(t);
  const title = t.title ?? '';
  const url = typeof a.url === 'string' ? a.url : /https?:\/\/\S+/.exec(title)?.[0];
  if (url) {
    try {
      const u = new URL(url);
      const last = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() ?? '');
      return last && last.length < 40 ? `${last}（${u.hostname.replace(/^www\./, '')}）` : u.hostname.replace(/^www\./, '');
    } catch {
      return '';
    }
  }
  if (typeof a.query === 'string' && stageOf(t) === 'research') return a.query.slice(0, 40);
  for (const k of ['title', 'name', 'label']) if (typeof a[k] === 'string' && a[k]) return String(a[k]).slice(0, 40);
  return '';
}

export interface Still {
  at: number;
  url: string;
}
/** Preview frames returned by motion_preview (served by the studio; paths are never shown) */
export function stillsOf(t: ToolCall): Still[] {
  const o = outputOf(t) as { stills?: { at: number; url?: string }[] } | string;
  if (!o || typeof o !== 'object' || !Array.isArray(o.stills)) return [];
  // Only media URLs of the project (older replies without one are not shown)
  return o.stills.filter((s) => typeof s.url === 'string' && s.url.startsWith('/media/')).map((s) => ({ at: s.at, url: s.url! }));
}

export interface Stage {
  key: StageKey;
  status: StageStatus;
  calls: ToolCall[];
  /** First / last time a call of this stage was seen (message times; live calls use now) */
  startedAt?: number;
  endedAt?: number;
  note: string;
}

interface Ctx {
  zh: boolean;
  /** The agent is still working on the latest turn */
  busy: boolean;
  /** Latest workflow run, if any */
  task?: { status: string; startedAt: number | null; finishedAt: number | null; progress: number } | null;
}

const isLive = (t: ToolCall) => t.status === 'pending' || t.status === 'in_progress';
const isFailed = (t: ToolCall) => t.status === 'failed';

function noteOf(key: StageKey, calls: ToolCall[], zh: boolean): string {
  const n = calls.length;
  const subjects = [...new Set(calls.map(subjectOf).filter(Boolean))];
  switch (key) {
    case 'understand':
      return zh ? '读了需求和做法手册' : 'Read the brief and the guides';
    case 'research':
      return subjects.length
        ? (zh ? '查了 ' : 'Looked up ') + subjects.slice(0, 3).join(zh ? '、' : ', ') + (subjects.length > 3 ? (zh ? ' 等' : '…') : '')
        : zh
          ? `查了 ${n} 份资料`
          : `${n} sources`;
    case 'plan': {
      const film = calls.find((c) => toolName(c.title) === 'create_motion_film');
      const scenes = film ? (outputOf(film) as { scenes?: unknown[] })?.scenes : undefined;
      if (Array.isArray(scenes)) return zh ? `搭好 ${scenes.length} 个镜头的方案` : `Planned ${scenes.length} scenes`;
      const saved = calls.some((c) => /save_workflow|use_template/.test(toolName(c.title)));
      return saved ? (zh ? '方案已放到画布上' : 'Plan is on the canvas') : zh ? '写稿、定方案' : 'Script and plan';
    }
    case 'budget': {
      const last = calls.at(-1);
      const o = last ? (outputOf(last) as Record<string, unknown>) : null;
      if (o && typeof o === 'object') {
        if (o.approved)
          return zh ? `已批准，约 $${Number(o.totalUsd ?? 0).toFixed(2)}` : `Approved, about $${Number(o.totalUsd ?? 0).toFixed(2)}`;
        if (o.changing_on_canvas) return zh ? '你在画布里修改方案' : 'You are editing the plan on the canvas';
        if (o.feedback) return zh ? '按你的意见改方案' : 'Revising the plan with your feedback';
        return zh ? '没有批准' : 'Not approved';
      }
      return zh ? '等你确认费用' : 'Waiting for you to approve the cost';
    }
    case 'preview': {
      const stills = calls.reduce((a, c) => a + stillsOf(c).length, 0);
      return zh ? `画了 ${n} 次预览${stills ? `，${stills} 张静帧` : ''}` : `${n} previews${stills ? `, ${stills} frames` : ''}`;
    }
    case 'generate':
      return subjects.length ? subjects.slice(0, 2).join(zh ? '、' : ', ') : zh ? `${n} 项生成` : `${n} generations`;
    case 'review':
      return zh ? `检查了 ${n} 次` : `${n} checks`;
    default:
      return '';
  }
}

/** Stages for the whole conversation (guide view) or for one reply (chat summary: pass just that message) */
export function stagesOf(messages: ChatMessage[], ctx: Ctx): Stage[] {
  const map = new Map<StageKey, Stage>();
  for (const k of STAGES) map.set(k, { key: k, status: 'todo', calls: [], note: '' });
  let lastIdx = -1;
  const assistants = messages.filter((m) => m.role === 'assistant');
  for (const m of assistants) {
    for (const t of (m.meta?.tools ?? []) as ToolCall[]) {
      const st = map.get(stageOf(t))!;
      st.calls.push(t);
      st.startedAt ??= m.createdAt;
      st.endedAt = m.createdAt;
      lastIdx = Math.max(lastIdx, STAGES.indexOf(st.key));
    }
  }
  // The workflow run counts as generation (and its end as delivery)
  const task = ctx.task;
  const gen = map.get('generate')!;
  if (task) {
    if (task.startedAt) gen.startedAt = Math.min(gen.startedAt ?? task.startedAt, task.startedAt);
    if (task.finishedAt) gen.endedAt = Math.max(gen.endedAt ?? 0, task.finishedAt);
    lastIdx = Math.max(lastIdx, STAGES.indexOf('generate'));
  }
  // A call still marked running only counts while the agent works: a turn cut off (timeout, restart) leaves its last
  // calls 'pending' for good, and those stages are not in progress
  const running = (t: ToolCall) => ctx.busy && isLive(t);
  const liveStage = [...map.values()].find((s) => s.calls.some(running))?.key;
  for (const s of map.values()) {
    if (!s.calls.length && !(s.key === 'generate' && task)) continue;
    const i = STAGES.indexOf(s.key);
    if (s.calls.some(isFailed) && !s.calls.at(-1)?.status?.match(/completed/)) s.status = 'failed';
    else if (s.calls.some(running)) s.status = 'live';
    else s.status = 'done';
    // Generation follows the workflow run
    if (s.key === 'generate' && task)
      s.status = task.status === 'succeeded' ? 'done' : task.status === 'failed' ? 'failed' : task.status === 'cancelled' ? 'done' : 'live';
    // The stage the agent is still working in: in progress, even when a call in it finished or failed (it retries)
    if (s.status !== 'live' && ctx.busy && i === lastIdx && (!liveStage || liveStage === s.key)) s.status = 'live';
    s.note = noteOf(s.key, s.calls, ctx.zh);
  }
  const deliver = map.get('deliver')!;
  if (task?.status === 'succeeded' && !ctx.busy) {
    deliver.status = 'done';
    deliver.endedAt = task.finishedAt ?? undefined;
    deliver.note = ctx.zh ? '做好了' : 'Done';
  }
  return STAGES.map((k) => map.get(k)!);
}

/** Stages worth listing: everything that happened, plus the delivery step at the end */
export const shownStages = (all: Stage[]) => all.filter((s) => s.status !== 'todo' || s.key === 'deliver');

export const currentStage = (all: Stage[]) =>
  all.find((s) => s.status === 'live') ?? [...all].reverse().find((s) => s.status === 'failed') ?? null;

export function progressOf(all: Stage[]) {
  const shown = shownStages(all);
  const done = shown.filter((s) => s.status === 'done').length;
  return { done, total: shown.length, pct: shown.length ? Math.round((done / shown.length) * 100) : 0 };
}

/** Latest preview frames (for the guide's stage) */
export function latestStills(messages: ChatMessage[]): Still[] {
  for (const m of [...messages].reverse()) {
    if (m.role !== 'assistant') continue;
    for (const t of [...((m.meta?.tools ?? []) as ToolCall[])].reverse()) {
      if (stageOf(t) !== 'preview') continue;
      const s = stillsOf(t);
      if (s.length) return s;
    }
  }
  return [];
}

/** Plain text of an agent reply (markdown and quick options stripped) */
export function plainOf(content: string) {
  return splitOptions(content ?? '')
    .text.replace(/```[\s\S]*?```/g, '')
    .replace(/[#>*_`|]/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .trim();
}
/** Last sentence-ish line of an agent reply: the status line */
export function lastLineOf(content: string) {
  const lines = plainOf(content)
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !/^[-–—]+$/.test(l));
  return (lines.at(-1) ?? '').slice(0, 160);
}

/** What the agent and the user said, attached to the stage it happened in (replies after their last tool call) */
export function notesByStage(messages: ChatMessage[]) {
  type Note = { who: 'agent' | 'user'; text: string; at: number };
  const out = new Map<StageKey, Note[]>();
  const add = (k: StageKey, n: Note) => out.set(k, [...(out.get(k) ?? []), n]);
  let cur: StageKey = 'understand';
  // A change request belongs to the step the agent works on next (or the current one when nothing followed yet)
  let waiting: Note[] = [];
  // The first message is the brief itself, not a change request
  const firstUser = messages.find((m) => m.role === 'user');
  for (const m of messages) {
    if (m === firstUser) continue;
    if (m.role === 'assistant') {
      const tools = (m.meta?.tools ?? []) as ToolCall[];
      if (tools.length) {
        for (const n of waiting) add(stageOf(tools[0]), n);
        waiting = [];
        cur = stageOf(tools.at(-1)!);
      }
      const text = lastLineOf(m.content ?? '');
      if (text) add(cur, { who: 'agent', text, at: m.createdAt });
    } else if (m.role === 'user') {
      const text = (m.content ?? '')
        .replace(/^【[^】]*】[^\n]*\n\n/, '')
        .trim()
        .split('\n')[0]
        .slice(0, 160);
      if (text) waiting.push({ who: 'user', text, at: m.createdAt });
    }
  }
  for (const n of waiting) add(cur, n);
  return out;
}

/** Whether the plan is under way: a budget approval, a paid / render step, or a run of this workflow */
export function isConfirmed(stages: Stage[], hasRun: boolean) {
  if (hasRun) return true;
  const budget = stages.find((s) => s.key === 'budget');
  if (budget?.calls.some((c) => (outputOf(c) as { approved?: boolean } | null)?.approved === true)) return true;
  return stages.some((s) => (s.key === 'generate' || s.key === 'review') && s.calls.some((c) => toolName(c.title) !== 'get_task_status'));
}

export type Decision = { kind: 'interrupted' } | { kind: 'canvas' } | { kind: 'ask'; text: string; options: string[] };
/** What only the user can decide right now (the cost dialog itself stays the chat's modal) */
export function pendingDecision(messages: ChatMessage[], stages: Stage[], busy: boolean, interrupted: boolean): Decision | null {
  if (busy) return null;
  if (interrupted) return { kind: 'interrupted' };
  const last = [...messages].reverse().find((m) => m.role === 'user' || m.role === 'assistant');
  if (last?.role !== 'assistant' || last.meta?.streaming) return null;
  const budget = stages.find((s) => s.key === 'budget');
  const lastBudget = budget?.calls.at(-1);
  const bo = lastBudget ? (outputOf(lastBudget) as Record<string, unknown> | string) : null;
  const laterWork = stages.some(
    (s) => (s.key === 'generate' || s.key === 'review') && s.calls.length && (s.startedAt ?? 0) > (budget?.endedAt ?? Infinity),
  );
  if (bo && typeof bo === 'object' && bo.changing_on_canvas && !laterWork) return { kind: 'canvas' };
  const { options } = splitOptions(last.content ?? '');
  const text = lastLineOf(last.content ?? '');
  return options.length > 0 || /[？?]$/.test(text) ? { kind: 'ask', text, options } : null;
}
