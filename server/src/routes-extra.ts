import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { FastifyInstance } from 'fastify';
import { all, get, run } from './db.ts';
import { requireUser, requireAdmin, type User } from './auth.ts';
import { ul, userLang } from './lang.ts';
import { discoverAws } from './providers/discover.ts';
import { detectAgents } from './acp/detect.ts';
import {
  listJobs,
  startPrepare,
  startDeploy,
  startDelete,
  startAdopt,
  endpointStatus,
  cacheCatalog,
  cacheUsage,
  listCache,
  startStage,
  startPurge,
  failedLogPath,
  endpointCapacity,
  moduleDeploying,
} from './deploy.ts';
import { createAsset, mimeOf } from './tasks.ts';
import { ENDPOINT_PROFILES } from '@kiloframe/shared';
import { instanceQuota } from './resources.ts';
import { feedbackSummary, feedbackView, setFeedback, type FeedbackRow } from './feedback.ts';
import { getSettings } from './settings.ts';

/** Only accept profiles that are available for this module. */
const profileOk = (m: string, p: unknown) => ENDPOINT_PROFILES.find((x) => x.id === p && x.module === m && x.available)?.id ?? undefined;
const keepWarmOf = (v: unknown): 'none' | 'workhours' | 'always' => (v === 'workhours' || v === 'always' ? v : 'none');
const getSettingsEndpoint = (m: 'image' | 'video' | 'music') => getSettings().modules[m].endpointName;
import { ASSETS_DIR } from './config.ts';
import { agentComplete } from './acp/manager.ts';
import { lyricsPrompt, stylePrompt, imagePrompt, videoDirectorPrompt, stripFences } from './acp/prompts.ts';

const KIND_BY_MIME = (mime: string) =>
  mime.startsWith('image/') ? 'image' : mime.startsWith('video/') ? 'video' : mime.startsWith('audio/') ? 'audio' : null;
const ALLOWED_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.mp4', '.mov', '.webm', '.mp3', '.wav', '.flac', '.m4a', '.ogg']);

function ownProject(user: User, id: string) {
  const p = get<{ id: string; owner_id: string }>('SELECT id, owner_id FROM projects WHERE id = ?', id);
  if (!p || (p.owner_id !== user.id && user.role !== 'admin')) throw Object.assign(new Error('project not found'), { statusCode: 404 });
  return p;
}

export async function registerExtraRoutes(app: FastifyInstance) {
  // ---------- Upload assets (first/last frames, reference video/audio, images to edit) ----------
  app.post('/api/projects/:pid/assets/upload', { preHandler: requireUser }, async (req, reply) => {
    const p = ownProject(req.user!, (req.params as any).pid);
    const file = await (req as any).file({ limits: { fileSize: 300 * 1024 * 1024 } });
    if (!file) return reply.code(400).send({ error: 'no file' });
    const ext = path.extname(file.filename || '').toLowerCase();
    const kind = KIND_BY_MIME(file.mimetype);
    if (!kind || !ALLOWED_EXT.has(ext)) {
      file.file.resume();
      return reply
        .code(400)
        .send({ error: ul(req.user, '仅支持图片 / 视频 / 音频文件', 'Only image / video / audio files are supported') });
    }
    const dir = path.join(ASSETS_DIR, p.id, 'uploads');
    fs.mkdirSync(dir, { recursive: true });
    const dest = path.join(dir, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`);
    await pipeline(file.file, fs.createWriteStream(dest));
    if (file.file.truncated) {
      fs.rmSync(dest, { force: true });
      return reply.code(413).send({ error: ul(req.user, '文件过大（上限 300MB）', 'File too large (300 MB max)') });
    }
    const id = createAsset({
      projectId: p.id,
      kind,
      name: path.basename(file.filename, ext).slice(0, 120) || kind,
      filePath: dest,
      mime: mimeOf(ext.slice(1)),
      meta: { uploaded: true, originalName: file.filename },
    });
    return { assetId: id, kind };
  });

  // ---------- AI assist: "AI lyrics / AI style / AI expand / AI director" in module forms ----------
  app.post('/api/projects/:pid/assist', { preHandler: requireUser }, async (req, reply) => {
    const p = ownProject(req.user!, (req.params as any).pid);
    const b = (req.body ?? {}) as Record<string, any>;
    const prompts: Record<string, () => string> = {
      lyrics: () =>
        lyricsPrompt({
          theme: String(b.input ?? ''),
          language: b.language ?? 'zh',
          structure: b.structure ?? 'Intro, Verse, Pre-Chorus, Chorus, Verse, Chorus, Bridge, Chorus, Outro',
        }),
      music_style: () => stylePrompt(String(b.input ?? '')),
      image_prompt: () => imagePrompt(String(b.input ?? ''), b.style),
      video_director: () =>
        videoDirectorPrompt({
          brief: String(b.input ?? ''),
          duration: Number(b.duration) || 8,
          mode: b.mode ?? 'auto',
          lyrics: b.lyrics,
          hasFirstFrame: !!b.hasFirstFrame,
          language: b.language ?? 'Chinese',
        }),
    };
    const build = Object.hasOwn(prompts, b.kind) ? prompts[b.kind] : undefined;
    if (!build) return reply.code(400).send({ error: 'unknown assist kind' });
    if (!String(b.input ?? '').trim())
      return reply.code(400).send({ error: ul(req.user, '请先输入创意描述', 'Please enter a description first') });
    const ac = new AbortController();
    req.raw.on('close', () => {
      if (!reply.sent) ac.abort();
    });
    try {
      const text = stripFences(await agentComplete(build(), { projectId: p.id, signal: ac.signal }));
      return { text: b.kind === 'music_style' ? text.split('\n')[0] : text };
    } catch (e) {
      return reply
        .code(502)
        .send({ error: ul(req.user, `本地 Agent 调用失败：${(e as Error).message}`, `Local agent call failed: ${(e as Error).message}`) });
    }
  });

  // ---------- Module endpoint instance count (read-only, any signed-in user): hints scaled-to-zero / cold start ----------
  app.get('/api/modules/:module/capacity', { preHandler: requireUser }, async (req, reply) => {
    const m = (req.params as any).module;
    if (!['image', 'video', 'music'].includes(m)) return reply.code(400).send({ error: 'unknown module' });
    return { ...(await endpointCapacity(m)), deploying: moduleDeploying(m) };
  });

  // ---------- Local coding agent detection (read-only: which / --version / whoami) ----------
  app.get('/api/settings/agents-detect', { preHandler: requireAdmin }, async (req) => ({ agents: await detectAgents(userLang(req.user)) }));

  // ---------- Auto-discover the local AWS environment (read-only) ----------
  app.post('/api/settings/aws-discover', { preHandler: requireAdmin }, async (req) => {
    const { profile, region } = (req.body ?? {}) as { profile?: string; region?: string };
    return discoverAws({ profile: profile?.trim() || undefined, region: region?.trim() || undefined });
  });

  // ---------- One-click deploy (creates/deletes resources in the AWS account; admin only; UI asks to confirm) ----------
  app.get('/api/deploy/jobs', { preHandler: requireAdmin }, async () => ({ jobs: listJobs() }));
  // Full log of a failed job (kept for 3 days)
  app.get('/api/deploy/jobs/:id/log', { preHandler: requireAdmin }, async (req, reply) => {
    const file = failedLogPath((req.params as any).id);
    if (!file || !fs.existsSync(file))
      return reply
        .code(404)
        .send({ error: ul(req.user, '日志不存在或已超过 3 天保留期', 'Log not found or older than the 3-day retention period') });
    return reply
      .type('text/plain; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="kiloframe-deploy-${(req.params as any).id}.log"`)
      .send(fs.readFileSync(file, 'utf8'));
  });
  // Instance quotas (Service Quotas "<type> for endpoint usage"; overrides in settings win): used for multi-endpoint scheduling
  app.get('/api/deploy/quotas', { preHandler: requireAdmin }, async (req) => {
    const types = String((req.query as any).types ?? '')
      .split(',')
      .map((x) => x.trim())
      .filter((x) => /^ml\.[\w.-]+$/.test(x))
      .slice(0, 30);
    const out: Record<string, number | null> = {};
    for (const t of types) {
      const q = await instanceQuota(t);
      out[t] = Number.isFinite(q) ? q : null;
    }
    return { quotas: out };
  });
  app.get('/api/deploy/status', { preHandler: requireAdmin }, async () => ({ status: await endpointStatus() }));
  app.post('/api/deploy/prepare', { preHandler: requireAdmin }, async () => ({ job: startPrepare() }));
  app.post('/api/deploy/:module', { preHandler: requireAdmin }, async (req, reply) => {
    const module = (req.params as any).module;
    if (!['image', 'video', 'music'].includes(module)) return reply.code(400).send({ error: 'unknown module' });
    const b = (req.body ?? {}) as {
      variantId?: string;
      instanceType?: string;
      autoscaleToZero?: boolean;
      keepWarm?: string;
      timezone?: string;
      replaceOld?: boolean;
      profile?: string;
      fallbackInstanceTypes?: unknown;
      confirm?: boolean;
    };
    if (b.confirm !== true)
      return reply
        .code(400)
        .send({ error: ul(req.user, '需要确认部署（会产生 AWS 费用）', 'Deployment must be confirmed (it incurs AWS charges)') });
    return {
      job: startDeploy(module, {
        variantId: String(b.variantId),
        instanceType: String(b.instanceType),
        autoscaleToZero: b.autoscaleToZero !== false,
        keepWarm: keepWarmOf(b.keepWarm),
        timezone: b.timezone,
        replaceOld: b.replaceOld !== false,
        profile: profileOk(module, b.profile),
        // validated against fallbackCandidates() in startDeploy; anything else is dropped
        fallbackInstanceTypes: Array.isArray(b.fallbackInstanceTypes)
          ? b.fallbackInstanceTypes.filter((x): x is string => typeof x === 'string' && /^ml\.[a-z0-9]+\.[a-z0-9]+$/.test(x)).slice(0, 4)
          : undefined,
      }),
    };
  });
  app.post('/api/deploy/:module/adopt', { preHandler: requireAdmin }, async (req, reply) => {
    const module = (req.params as any).module;
    if (!['image', 'video', 'music'].includes(module)) return reply.code(400).send({ error: 'unknown module' });
    const b = (req.body ?? {}) as {
      endpointName?: string;
      autoscaleToZero?: boolean;
      keepWarm?: string;
      timezone?: string;
      profile?: string;
    };
    return {
      job: startAdopt(module, {
        endpointName: String(b.endpointName ?? ''),
        autoscaleToZero: b.autoscaleToZero !== false,
        keepWarm: keepWarmOf(b.keepWarm),
        timezone: b.timezone,
        profile: profileOk(module, b.profile),
      }),
    };
  });
  app.delete('/api/deploy/:module', { preHandler: requireAdmin }, async (req, reply) => {
    const module = (req.params as any).module;
    if (!['image', 'video', 'music'].includes(module)) return reply.code(400).send({ error: 'unknown module' });
    // ?endpoint= picks which one to delete (multi-endpoint); defaults to the primary endpoint. The confirm value must equal the endpoint name
    const target = String((req.query as any).endpoint ?? '') || getSettingsEndpoint(module);
    if ((req.query as any).confirm !== (target || '__none__'))
      return reply.code(400).send({ error: ul(req.user, '请输入 Endpoint 名称确认删除', 'Enter the endpoint name to confirm deletion') });
    return { job: startDelete(module, target) };
  });

  // ---------- S3 model-weight cache (list is read-only; staging/deleting is admin-only, delete requires typing the key) ----------
  app.get('/api/models/cache', { preHandler: requireAdmin }, async (req) => {
    let items: any[] = [];
    let error: string | undefined;
    try {
      items = await listCache((req.query as any).refresh === '1');
    } catch (e) {
      error = (e as Error).message;
    }
    return { catalog: cacheCatalog(), items, usage: cacheUsage(), error };
  });
  app.post('/api/models/cache', { preHandler: requireAdmin }, async (req) => {
    const b = (req.body ?? {}) as { key?: string; repo?: string; module?: string };
    if (b.repo) {
      const slug = String(b.repo)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 60);
      return {
        job: startStage(`custom-${slug}`, {
          repo: String(b.repo),
          module: (b.module === 'music' || b.module === 'video' ? b.module : 'image') as any,
        }),
      };
    }
    return { job: startStage(String(b.key ?? '')) };
  });
  app.delete('/api/models/cache/:key', { preHandler: requireAdmin }, async (req, reply) => {
    const key = (req.params as any).key;
    if ((req.query as any).confirm !== key)
      return reply.code(400).send({ error: ul(req.user, '请输入缓存键名确认删除', 'Enter the cache key to confirm deletion') });
    return { job: startPurge(key) };
  });

  // ---------- Feedback on results (thumbs up / down + reason + comment) -> improves generation skills ----------
  const ownTask = (user: User, id: string) => {
    const t = get<{ id: string; project_id: string; module: string | null; graph_json: string }>(
      'SELECT id, project_id, module, graph_json FROM tasks WHERE id = ?',
      id,
    );
    if (!t) throw Object.assign(new Error('task not found'), { statusCode: 404 });
    ownProject(user, t.project_id);
    return t;
  };
  app.get('/api/tasks/:id/feedback', { preHandler: requireUser }, async (req) => {
    const t = ownTask(req.user!, (req.params as any).id);
    const f = get<FeedbackRow>('SELECT * FROM feedback WHERE task_id = ? AND created_by = ?', t.id, req.user!.id);
    return { feedback: f ? feedbackView(f) : null };
  });
  app.put('/api/tasks/:id/feedback', { preHandler: requireUser }, async (req) => {
    const t = ownTask(req.user!, (req.params as any).id);
    return { feedback: setFeedback(t, req.user!.id, (req.body ?? {}) as any) };
  });
  app.get('/api/projects/:pid/feedback', { preHandler: requireUser }, async (req) => {
    const p = ownProject(req.user!, (req.params as any).pid);
    return {
      feedback: all<FeedbackRow>('SELECT * FROM feedback WHERE project_id = ? AND created_by = ?', p.id, req.user!.id).map(feedbackView),
    };
  });
  app.get('/api/feedback/summary', { preHandler: requireUser }, async (req, reply) => {
    const m = (req.query as any).module;
    if (!['image', 'video', 'music'].includes(m)) return reply.code(400).send({ error: 'unknown module' });
    return feedbackSummary(m, { userId: req.user!.id, admin: req.user!.role === 'admin' });
  });

  // ---------- Notification center ----------
  app.get('/api/notifications', { preHandler: requireUser }, async (req) => ({
    notifications: all(
      'SELECT id, project_id AS projectId, task_id AS taskId, level, title, body, read, created_at AS createdAt FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 100',
      req.user!.id,
    ).map((n: any) => ({ ...n, read: !!n.read })),
    unread: get<{ c: number }>('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND read = 0', req.user!.id)!.c,
  }));
  app.post('/api/notifications/read', { preHandler: requireUser }, async (req) => {
    const { ids } = (req.body ?? {}) as { ids?: string[] };
    if (ids?.length) for (const id of ids) run('UPDATE notifications SET read = 1 WHERE id = ? AND user_id = ?', id, req.user!.id);
    else run('UPDATE notifications SET read = 1 WHERE user_id = ?', req.user!.id);
    return { ok: true };
  });
  app.delete('/api/notifications', { preHandler: requireUser }, async (req) => {
    run('DELETE FROM notifications WHERE user_id = ?', req.user!.id);
    return { ok: true };
  });
}
