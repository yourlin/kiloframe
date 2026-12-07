/**
 * Human in the loop: human review node + quality check node.
 *
 * - human.review: the flow pauses until the user chooses "approve / edit and approve / reject" in the UI. The waiting state
 *   is kept in the node run state, so after a server restart the node waits again (finished upstream nodes don't re-run).
 *   A waiting task doesn't take a concurrency slot.
 * - quality.check: automatically checks the upstream result (technical checks + optional local-agent review); on failure
 *   it fails / hands over to a human / continues, as configured.
 */
import { taskLang, tl, type Lang } from './lang.ts';
import { readableStored } from './task-outputs.ts';
import { spawnSync } from 'node:child_process';
import type { MediaRef, NodeRunState, ReviewState } from '@kiloframe/shared';
import { repo } from './repo/index.ts';
import { CancelledError, ParkedError } from './providers/types.ts';
import { optionalCloudSetting } from './mode.ts';
import { agentComplete } from './acp/oneshot.ts';
import { stripFences } from './acp/prompts.ts';

/** Nodes waiting for a human decision: key = taskId:nodeId */
interface Waiter {
  resolve(d: ReviewDecision): void;
  allowEdit: boolean;
}
const waiters = new Map<string, Waiter>();
/** Tasks waiting for a human (the scheduler doesn't count them towards concurrency) */
export const waitingTasks = new Set<string>();
/** Called when a task starts waiting for a human, so the scheduler can start queued tasks */
let onWaitingChange: () => void = () => {};
export const setOnWaitingChange = (fn: () => void) => {
  onWaitingChange = fn;
};

export interface ReviewDecision {
  decision: 'approve' | 'reject';
  value?: unknown;
  comment?: string;
  reviewer?: string;
}

/** QC failed with re-rolls left: the engine resets the upstream generation nodes and re-runs them with new seeds */
export class RetryUpstreamError extends Error {
  constructor(
    message: string,
    public attempt: number,
  ) {
    super(message);
  }
}

export interface HumanCtx {
  /** How many times this node has already re-rolled because QC failed */
  attempt: number;
  taskId: string;
  projectId: string;
  nodeId: string;
  title: string;
  createdBy?: string | null;
  params: Record<string, unknown>;
  inputs: Record<string, unknown>;
  signal: AbortSignal;
  /** The node's run state (cloud task steps keep the review and the submitted decision in it) */
  state?: NodeRunState;
  /** Cloud task steps: park the node for the state machine instead of waiting in this process */
  detach?: boolean;
  /** Cloud task steps: the state machine's answer before this run (`Error: States.Timeout` when the review timed out) */
  previous?: { status?: string; Error?: string };
  update(patch: {
    stage?: string;
    message?: string;
    progress?: number;
    review?: ReviewState;
    detail?: any;
    reviewDecision?: NodeRunState['reviewDecision'];
  }): void;
  log(m: string, level?: 'info' | 'warn' | 'error'): void;
  notify(n: { level: 'success' | 'error' | 'info'; title: string; body?: string }): void;
}

const str = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v));
const isMedia = (v: unknown): v is MediaRef => !!v && typeof v === 'object' && 'assetId' in (v as object);

/**
 * Submit a human decision (API call). Returns false if the node isn't currently waiting. In the cloud (a state machine
 * runs the tasks) the decision goes to the node's state and the waiting execution is resumed, from any instance; there
 * a decision submitted after another one returns 'decided'.
 */
export async function submitReview(taskId: string, nodeId: string, d: ReviewDecision): Promise<boolean | 'decided'> {
  if (optionalCloudSetting('STATE_MACHINE')) {
    const { submitCloudReview } = await import('./sfn/review.ts');
    return submitCloudReview(taskId, nodeId, d);
  }
  const w = waiters.get(`${taskId}:${nodeId}`);
  if (!w) return false;
  waiters.delete(`${taskId}:${nodeId}`);
  w.resolve({ ...d, value: w.allowEdit ? d.value : undefined });
  return true;
}

const timedOut = (ctx: HumanCtx, hours: number) =>
  new Error(tl(ctx.taskId, `人工审核超时（${hours} 小时内无人处理）`, `Review timed out (no one handled it within ${hours} hours)`));

/**
 * Cloud task steps: a review spans several steps. The first one puts the node into "waiting" (and tells the creator)
 * and parks it; the state machine keeps the token until a decision is submitted (submitCloudReview) or the wait times
 * out, then runs the node again, which applies the decision or records the time-out.
 */
function parkedWait(
  ctx: HumanCtx,
  opts: { instructions: string; allowEdit: boolean; input: unknown; timeoutHours: number; report?: unknown; reason: string },
  maxSeconds: number,
): ReviewDecision {
  const st = ctx.state ?? { status: 'running' };
  const cur = st.review;
  if (cur?.status === 'waiting' && cur.requestedAt) {
    const d = st.reviewDecision;
    if (d) {
      ctx.update({ reviewDecision: undefined });
      return d;
    }
    // Capped in the cloud: "no time-out" waits REVIEW_MAX_SECONDS
    const deadline = cur.deadline ?? cur.requestedAt + maxSeconds * 1000;
    if (ctx.previous?.Error === 'States.Timeout' || Date.now() >= deadline) {
      ctx.update({ review: { ...cur, status: 'expired', decidedAt: Date.now() } });
      throw timedOut(ctx, opts.timeoutHours > 0 ? opts.timeoutHours : Math.round(maxSeconds / 3600));
    }
    // Run again without a decision (a step retried): wait for the rest of the time
    throw new ParkedError({ kind: 'review', seconds: Math.max(1, Math.ceil((deadline - Date.now()) / 1000)) });
  }
  const seconds = opts.timeoutHours > 0 ? Math.min(maxSeconds, Math.ceil(opts.timeoutHours * 3600)) : maxSeconds;
  const review: ReviewState = {
    status: 'waiting',
    instructions: opts.instructions,
    allowEdit: opts.allowEdit && typeof opts.input === 'string',
    input: opts.input,
    requestedAt: Date.now(),
    deadline: Date.now() + seconds * 1000,
  };
  announce(ctx, opts, review);
  throw new ParkedError({ kind: 'review', seconds });
}

/** The node shows "waiting for review", the log says why, and the creator is told */
function announce(ctx: HumanCtx, opts: { instructions: string; report?: unknown; reason: string }, review: ReviewState) {
  ctx.update({
    stage: 'review',
    message: tl(ctx.taskId, '等待人工审核', 'Waiting for review'),
    review,
    reviewDecision: undefined,
    detail: opts.report ? { report: opts.report } : undefined,
  });
  ctx.log(tl(ctx.taskId, `等待人工审核：${opts.reason}`, `Waiting for review: ${opts.reason}`));
  if (ctx.createdBy)
    ctx.notify({
      level: 'info',
      title: tl(ctx.taskId, `「${ctx.title}」等待你审核`, `"${ctx.title}" is waiting for your review`),
      body: opts.instructions || opts.reason,
    });
}

/** Longest cloud review wait (sfn/definition.ts REVIEW_MAX_SECONDS; not imported: human.ts stays free of sfn/) */
const CLOUD_REVIEW_MAX_SECONDS = 7 * 24 * 3600;

/** Put the node into the "waiting for a human" state until someone decides, it times out, or the task is cancelled. */
async function waitForHuman(
  ctx: HumanCtx,
  opts: { instructions: string; allowEdit: boolean; input: unknown; timeoutHours: number; report?: unknown; reason: string },
): Promise<ReviewDecision> {
  if (ctx.detach) return parkedWait(ctx, opts, CLOUD_REVIEW_MAX_SECONDS);
  const key = `${ctx.taskId}:${ctx.nodeId}`;
  const deadline = opts.timeoutHours > 0 ? Date.now() + opts.timeoutHours * 3600_000 : null;
  const review: ReviewState = {
    status: 'waiting',
    instructions: opts.instructions,
    allowEdit: opts.allowEdit && typeof opts.input === 'string',
    input: opts.input,
    requestedAt: Date.now(),
    deadline,
  };
  announce(ctx, opts, review);
  waitingTasks.add(ctx.taskId);
  onWaitingChange();
  try {
    return await new Promise<ReviewDecision>((resolve, reject) => {
      waiters.set(key, { resolve, allowEdit: !!review.allowEdit });
      const onAbort = () => {
        waiters.delete(key);
        reject(new CancelledError());
      };
      ctx.signal.addEventListener('abort', onAbort, { once: true });
      if (deadline) {
        const timer = setTimeout(() => {
          waiters.delete(key);
          ctx.update({ review: { ...review, status: 'expired', decidedAt: Date.now() } });
          reject(timedOut(ctx, opts.timeoutHours));
        }, deadline - Date.now());
        timer.unref?.();
      }
    });
  } finally {
    waitingTasks.delete(ctx.taskId);
  }
}

function applyDecision(ctx: HumanCtx, input: unknown, d: ReviewDecision, base: ReviewState) {
  const output = d.value !== undefined && typeof input === 'string' ? str(d.value) : input;
  ctx.update({
    review: {
      ...base,
      status: d.decision === 'approve' ? 'approved' : 'rejected',
      output,
      comment: d.comment,
      reviewer: d.reviewer,
      decidedAt: Date.now(),
    },
    message:
      d.decision === 'approve'
        ? tl(ctx.taskId, '人工审核通过', 'Approved by reviewer')
        : tl(ctx.taskId, '人工驳回', 'Rejected by reviewer'),
  });
  if (d.decision === 'reject')
    throw new Error(
      tl(ctx.taskId, `人工驳回${d.comment ? `：${d.comment}` : ''}`, `Rejected by reviewer${d.comment ? `: ${d.comment}` : ''}`),
    );
  ctx.log(
    tl(
      ctx.taskId,
      `人工审核通过${output !== input ? '（内容已修改）' : ''}${d.comment ? `：${d.comment}` : ''}`,
      `Approved by reviewer${output !== input ? ' (content edited)' : ''}${d.comment ? `: ${d.comment}` : ''}`,
    ),
  );
  return output;
}

export async function reviewNode(ctx: HumanCtx) {
  const input = ctx.inputs.value;
  if (input === undefined || input === null || input === '')
    throw new Error(tl(ctx.taskId, '没有连接待审内容', 'No content connected for review'));
  const instructions = str(ctx.params.instructions).trim();
  const allowEdit = ctx.params.allowEdit !== false;
  const d = await waitForHuman(ctx, {
    instructions,
    allowEdit,
    input,
    timeoutHours: Number(ctx.params.timeoutHours ?? 24) || 0,
    reason: instructions || tl(ctx.taskId, '请检查上游结果', 'Please check the upstream result'),
  });
  const value = applyDecision(ctx, input, d, { status: 'waiting', instructions, allowEdit, input });
  return { value };
}

// ---------------- Quality check ----------------
export interface QcIssue {
  level: 'error' | 'warn';
  message: string;
}
export interface QcReport {
  pass: boolean;
  score?: number;
  issues: QcIssue[];
  checks: { name: string; ok: boolean; detail?: string }[];
  ai?: { score: number; summary?: string } | null;
}

interface AssetInfo {
  id: string;
  kind: string;
  file_path: string | null;
  text_content: string | null;
  meta_json: string;
  size: number;
}

function probe(file: string) {
  try {
    const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', file], {
      encoding: 'utf8',
      timeout: 15_000,
    });
    if (r.status !== 0) return null;
    return { hasAudio: r.stdout.includes('audio'), hasVideo: r.stdout.includes('video') };
  } catch {
    return null;
  }
}

/** Technical checks: deterministic rules, no AI. Labels follow the task's language when taskId is given (English otherwise). */
export async function technicalChecks(input: unknown, params: Record<string, unknown>, taskId?: string): Promise<QcReport['checks']> {
  // A check's text in the run's language (not i18next: the words are inline)
  const say = (zh: string, en: string) => (taskId ? tl(taskId, zh, en) : en);
  const checks: QcReport['checks'] = [];
  if (typeof input === 'string') {
    const text = input.trim();
    const min = Number(params.minChars ?? 0) || 0;
    checks.push({ name: say('非空', 'Not empty'), ok: text.length > 0 });
    if (min)
      checks.push({
        name: say(`字数 ≥ ${min}`, `Characters ≥ ${min}`),
        ok: text.length >= min,
        detail: say(`${text.length} 字`, `${text.length} characters`),
      });
    return checks;
  }
  if (!isMedia(input)) {
    checks.push({ name: say('有内容', 'Has content'), ok: false, detail: say('上游没有产出', 'Upstream produced nothing') });
    return checks;
  }
  const a: AssetInfo | undefined = await repo.assets.get(input.assetId);
  const file = await readableStored(a?.file_path); // cloud: downloaded from the store
  const exists = !!file;
  checks.push({ name: say('文件存在', 'File exists'), ok: exists });
  checks.push({
    name: say('文件非空', 'File not empty'),
    ok: !!a && a.size > 1024,
    detail: a ? `${Math.round(a.size / 1024)} KB` : undefined,
  });
  if (!a || !exists) return checks;
  const meta = JSON.parse(a.meta_json || '{}');
  if (meta.mock)
    checks.push({
      name: say('真实生成（非演示占位）', 'Real generation (not a demo placeholder)'),
      ok: false,
      detail: say('演示模式产物', 'Demo-mode output'),
    });
  const minSec = Number(params.minSeconds ?? 0) || 0;
  if ((a.kind === 'audio' || a.kind === 'video') && minSec) {
    const sec = Number(meta.seconds ?? 0);
    checks.push({
      name: say(`时长 ≥ ${minSec}s`, `Duration ≥ ${minSec}s`),
      ok: sec >= minSec,
      detail: sec ? `${sec.toFixed(1)}s` : say('未知', 'unknown'),
    });
  }
  const minEdge = Number(params.minEdge ?? 0) || 0;
  if ((a.kind === 'image' || a.kind === 'video') && minEdge && meta.width) {
    const edge = Math.min(Number(meta.width), Number(meta.height));
    checks.push({
      name: say(`短边 ≥ ${minEdge}px`, `Short edge ≥ ${minEdge}px`),
      ok: edge >= minEdge,
      detail: `${meta.width}×${meta.height}`,
    });
  }
  if (a.kind === 'video' && params.requireAudio !== false) {
    const p = probe(file!);
    if (p) checks.push({ name: say('包含音轨', 'Has audio track'), ok: p.hasAudio });
  }
  return checks;
}

function qcPrompt(input: unknown, criteria: string, imagePath: string | undefined, lang: Lang) {
  const subject =
    typeof input === 'string'
      ? `The text to check (between triple backticks):\n\`\`\`\n${input.slice(0, 12000)}\n\`\`\``
      : `The image file to check: ${imagePath}\nRead and look at this image first.`;
  return [
    'You are a quality inspector for AIGC works. Evaluate strictly against the criteria and output only one JSON object, nothing else:',
    '{"score": integer 0-10, "summary": "one-sentence verdict", "issues": [{"level": "error" or "warn", "message": "specific issue"}]}',
    '"error" means an issue that must be fixed; "warn" means a suggested improvement.',
    `Write "summary" and "message" in ${lang === 'zh' ? 'Simplified Chinese' : 'English'}.`,
    `Criteria:\n${criteria || 'Complete, fluent, no obvious errors, no sensitive or inappropriate content.'}`,
    subject,
  ].join('\n\n');
}

async function aiCheck(ctx: HumanCtx, input: unknown, criteria: string) {
  let imagePath: string | undefined;
  if (isMedia(input)) {
    const a: AssetInfo | undefined = await repo.assets.get(input.assetId);
    if (a?.kind !== 'image') return null; // audio / video: no AI review yet, technical checks only
    imagePath = (await readableStored(a.file_path)) ?? undefined;
    if (!imagePath) return null;
  }
  const raw = stripFences(
    await agentComplete(qcPrompt(input, criteria, imagePath, taskLang(ctx.taskId)), {
      projectId: ctx.projectId,
      // Inside a cloud task step (15-minute Lambda) at most 13 minutes, as agent nodes; past it the AI review is a warning
      signal: ctx.detach ? AbortSignal.any([ctx.signal, AbortSignal.timeout(13 * 60_000)]) : ctx.signal,
    }),
  );
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m)
    throw new Error(
      tl(ctx.taskId, `AI 质检返回无法解析：${raw.slice(0, 200)}`, `Could not parse the AI QC response: ${raw.slice(0, 200)}`),
    );
  const j = JSON.parse(m[0]) as { score?: number; summary?: string; issues?: QcIssue[] };
  return {
    score: Math.max(0, Math.min(10, Number(j.score ?? 0))),
    summary: j.summary,
    issues: (j.issues ?? [])
      .filter((i) => i?.message)
      .map((i) => ({ level: i.level === 'error' ? 'error' : 'warn', message: String(i.message) }) as QcIssue),
  };
}

export async function qualityNode(ctx: HumanCtx) {
  const input = ctx.inputs.value;
  const p = ctx.params;
  const mode = str(p.mode || 'auto'); // auto = technical + AI; technical; ai
  const criteria = str(p.criteria).trim();
  const minScore = Number(p.minScore ?? 7);
  ctx.update({ stage: 'checking', message: tl(ctx.taskId, '质量检查中', 'Checking quality'), progress: 0.1 });
  const checks = mode === 'ai' ? [] : await technicalChecks(input, p, ctx.taskId);
  const issues: QcIssue[] = checks
    .filter((c) => !c.ok)
    .map((c) => ({
      level: 'error',
      message: tl(ctx.taskId, `${c.name}未通过${c.detail ? `（${c.detail}）` : ''}`, `${c.name} failed${c.detail ? ` (${c.detail})` : ''}`),
    }));
  let ai: QcReport['ai'] = null;
  if (mode !== 'technical' && (typeof input === 'string' || isMedia(input))) {
    ctx.update({ message: tl(ctx.taskId, 'AI 评审中（本机 Agent）', 'AI review (local agent)'), progress: 0.4 });
    try {
      const r = await aiCheck(ctx, input, criteria);
      if (r) {
        ai = { score: r.score, summary: r.summary };
        issues.push(...r.issues);
        if (r.score < minScore)
          issues.push({
            level: 'error',
            message: tl(ctx.taskId, `AI 评分 ${r.score} 低于及格线 ${minScore}`, `AI score ${r.score} is below the pass mark ${minScore}`),
          });
      }
    } catch (e) {
      if (e instanceof CancelledError || ctx.signal.aborted) throw e;
      issues.push({
        level: 'warn',
        message: tl(ctx.taskId, `AI 评审未完成：${(e as Error).message}`, `AI review not completed: ${(e as Error).message}`),
      });
      ctx.log(tl(ctx.taskId, `AI 评审失败：${(e as Error).message}`, `AI review failed: ${(e as Error).message}`), 'warn');
    }
  }
  const pass = !issues.some((i) => i.level === 'error');
  const report: QcReport = { pass, score: ai?.score, issues, checks, ai };
  const passMsg = pass ? tl(ctx.taskId, '质量检查通过', 'Quality check passed') : tl(ctx.taskId, '质量检查未通过', 'Quality check failed');
  const text = [
    passMsg,
    ai
      ? tl(
          ctx.taskId,
          `AI 评分 ${ai.score}/10${ai.summary ? `：${ai.summary}` : ''}`,
          `AI score ${ai.score}/10${ai.summary ? `: ${ai.summary}` : ''}`,
        )
      : '',
    ...issues.map((i) => `${i.level === 'error' ? '✗' : '!'} ${i.message}`),
  ]
    .filter(Boolean)
    .join('\n');
  ctx.update({ detail: { report }, message: passMsg, progress: 0.9 });
  ctx.log(text.replace(/\n/g, ' · '), pass ? 'info' : 'warn');
  if (pass) return { value: input, report: text, passed: true };

  const onFail = str(p.onFail || 'review');
  if (onFail === 'continue') return { value: input, report: text, passed: false };
  if (onFail === 'retry') {
    const max = Math.max(0, Math.min(10, Number(p.maxRetries ?? 2)));
    if (ctx.attempt < max) throw new RetryUpstreamError(text, ctx.attempt + 1);
    ctx.log(
      tl(
        ctx.taskId,
        `已自动重抽 ${ctx.attempt} 次仍未通过，转人工审核`,
        `Still failing after ${ctx.attempt} auto re-rolls; handing over to review`,
      ),
      'warn',
    );
  }
  if (onFail === 'fail') throw new Error(text);
  // Hand over to a human: the reviewer decides based on the QC report
  const base: ReviewState = { status: 'waiting', instructions: text, allowEdit: true, input };
  const d = await waitForHuman(ctx, {
    instructions: text,
    allowEdit: true,
    input,
    timeoutHours: Number(p.timeoutHours ?? 24) || 0,
    report,
    reason: ctx.attempt
      ? tl(
          ctx.taskId,
          `自动重抽 ${ctx.attempt} 次后仍未通过，需要人工决定`,
          `Still failing after ${ctx.attempt} auto re-rolls; needs a human decision`,
        )
      : tl(ctx.taskId, '质量检查未通过，需要人工决定', 'Quality check failed; needs a human decision'),
  });
  const value = applyDecision(ctx, input, d, base);
  return {
    value,
    report: `${text}\n${tl(ctx.taskId, `人工决定：放行${d.comment ? `（${d.comment}）` : ''}`, `Human decision: let through${d.comment ? ` (${d.comment})` : ''}`)}`,
    passed: false,
  };
}
