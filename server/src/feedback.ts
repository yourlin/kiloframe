/**
 * Asset feedback -> better generation skills.
 *
 * Users give a result a thumbs up / down; a thumbs down can tick reasons and add a comment. Recent thumbs-down reasons are
 * counted and turned into "lessons" injected into the prompts of the AI expand (image), AI director (video), and AI lyrics /
 * AI style (music) skills, so later prompts actively avoid problems users keep reporting. Reasons unrelated to the prompt,
 * such as image or audio quality, are only counted.
 */
import { FEEDBACK_REASONS, NODE_TYPE_MAP, type FeedbackSkill, type ModuleKind, type WorkflowGraph } from '@kiloframe/shared';
import { all, get, json, now, run, uid } from './db.ts';
import { ll, userIdLang } from './lang.ts';

export interface FeedbackRow {
  id: string;
  project_id: string;
  task_id: string;
  module: ModuleKind;
  rating: 'up' | 'down';
  reasons_json: string;
  comment: string;
  input_json: string;
  created_by: string;
  created_at: number;
  updated_at: number;
}

const LOOKBACK_MS = 90 * 24 * 3600 * 1000;
const MAX_LESSONS = 5;

export const feedbackView = (f: FeedbackRow) => ({
  id: f.id,
  taskId: f.task_id,
  module: f.module,
  rating: f.rating,
  reasons: json<string[]>(f.reasons_json, []),
  comment: f.comment,
  createdAt: f.created_at,
  updatedAt: f.updated_at,
});

/** Input snapshot at the time: params of generation and input nodes (prompt, lyrics, style, seed…) for later analysis of thumbs-down reasons */
function inputSnapshot(graph: WorkflowGraph) {
  return graph.nodes
    .filter((n) => ['input', 'image', 'video', 'music', 'agent', 'text'].includes(NODE_TYPE_MAP[n.type]?.category ?? ''))
    .map((n) => ({ id: n.id, type: n.type, params: n.data?.params ?? {} }));
}

export function setFeedback(
  task: { id: string; project_id: string; module: string | null; graph_json: string },
  userId: string,
  body: { rating?: string | null; reasons?: unknown; comment?: unknown },
) {
  const module = (['image', 'video', 'music'].includes(task.module ?? '') ? task.module : null) as ModuleKind | null;
  if (!module)
    throw Object.assign(
      new Error(ll(userIdLang(userId), '只能评价图像 / 视频 / 音乐作品', 'Only image / video / music results can be rated')),
      {
        statusCode: 400,
      },
    );
  if (body.rating !== 'up' && body.rating !== 'down') {
    run('DELETE FROM feedback WHERE task_id = ? AND created_by = ?', task.id, userId);
    return null;
  }
  const valid = new Set(FEEDBACK_REASONS[module].map((r) => r.id));
  const reasons = body.rating === 'down' && Array.isArray(body.reasons) ? body.reasons.map(String).filter((r) => valid.has(r)) : [];
  const comment = typeof body.comment === 'string' ? body.comment.trim().slice(0, 2000) : '';
  const snap = JSON.stringify(inputSnapshot(json<WorkflowGraph>(task.graph_json, { nodes: [], edges: [] }))).slice(0, 60_000);
  const ts = now();
  const existing = get<{ id: string }>('SELECT id FROM feedback WHERE task_id = ? AND created_by = ?', task.id, userId);
  if (existing)
    run(
      'UPDATE feedback SET rating = ?, reasons_json = ?, comment = ?, input_json = ?, updated_at = ? WHERE id = ?',
      body.rating,
      JSON.stringify(reasons),
      comment,
      snap,
      ts,
      existing.id,
    );
  else
    run(
      `INSERT INTO feedback (id, project_id, task_id, module, rating, reasons_json, comment, input_json, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      uid(),
      task.project_id,
      task.id,
      module,
      body.rating,
      JSON.stringify(reasons),
      comment,
      snap,
      userId,
      ts,
      ts,
    );
  return feedbackView(get<FeedbackRow>('SELECT * FROM feedback WHERE task_id = ? AND created_by = ?', task.id, userId)!);
}

/** Lessons for a skill: the most frequent prompt-fixable reasons among thumbs-downs in the last 90 days (sorted by count) */
export function skillLessons(skill: FeedbackSkill): { reason: string; reasonEn: string; count: number; guide: string; guideZh?: string }[] {
  return lessonsOf(skill);
}
function lessonsOf(skill: FeedbackSkill) {
  const module: ModuleKind = skill === 'lyrics' || skill === 'style' ? 'music' : skill;
  const rows = all<{ reasons_json: string }>(
    "SELECT reasons_json FROM feedback WHERE module = ? AND rating = 'down' AND updated_at > ?",
    module,
    now() - LOOKBACK_MS,
  );
  const counts = new Map<string, number>();
  for (const r of rows) for (const id of json<string[]>(r.reasons_json, [])) counts.set(id, (counts.get(id) ?? 0) + 1);
  return FEEDBACK_REASONS[module]
    .filter((r) => r.skill === skill && r.guide && counts.get(r.id))
    .map((r) => ({ reason: r.label.zh, reasonEn: r.label.en, count: counts.get(r.id)!, guide: r.guide!, guideZh: r.guideZh }))
    .sort((a, b) => b.count - a.count)
    .slice(0, MAX_LESSONS);
}

/** Text appended to a skill prompt; empty when there are no thumbs-downs, leaving the prompt unchanged */
export function lessonsBlock(skill: FeedbackSkill) {
  const ls = lessonsOf(skill);
  if (!ls.length) return '';
  const video = skill === 'video';
  const head = video
    ? 'Lessons from recent user feedback on generated videos (follow them strictly):'
    : 'Lessons from recent user complaints about generated results (pay special attention and follow them strictly):';
  return `\n\n${head}\n${ls.map((l, i) => `${i + 1}. ${l.guide}${video ? '' : ` (${l.reasonEn}, ${l.count}×)`}`).join('\n')}`;
}

/** Feedback analysis: up / down counts, thumbs-down reason distribution, recent comments, current lessons injected into each skill */
export function feedbackSummary(module: ModuleKind, scope: { userId: string; admin: boolean }) {
  const where = scope.admin ? 'f.module = ?' : 'f.module = ? AND f.created_by = ?';
  const args = scope.admin ? [module] : [module, scope.userId];
  const rows = all<FeedbackRow & { title: string | null }>(
    `SELECT f.*, t.title FROM feedback f LEFT JOIN tasks t ON t.id = f.task_id WHERE ${where} ORDER BY f.updated_at DESC LIMIT 500`,
    ...args,
  );
  const reasons = new Map<string, number>();
  let up = 0,
    down = 0;
  for (const r of rows) {
    if (r.rating === 'up') up++;
    else {
      down++;
      for (const id of json<string[]>(r.reasons_json, [])) reasons.set(id, (reasons.get(id) ?? 0) + 1);
    }
  }
  const skills: FeedbackSkill[] = module === 'music' ? ['lyrics', 'style'] : [module];
  return {
    module,
    up,
    down,
    reasons: FEEDBACK_REASONS[module]
      .map((r) => ({ id: r.id, label: r.label, count: reasons.get(r.id) ?? 0, improvable: !!r.guide, skill: r.skill ?? null }))
      .sort((a, b) => b.count - a.count),
    recent: rows
      .filter((r) => r.rating === 'down')
      .slice(0, 30)
      .map((r) => ({ ...feedbackView(r), title: r.title })),
    lessons: Object.fromEntries(skills.map((s) => [s, skillLessons(s)])),
  };
}
