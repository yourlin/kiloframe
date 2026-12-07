// HTTP routes for code-generated animation (registered only when this module is present). All behind login; the
// server binds 127.0.0.1 by default (config.ts HOST).
import fs from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { requireAdmin, requireUser } from '../auth.ts';
import { DATA_DIR } from '../config.ts';
import { blobs, userKey } from '../blob.ts';
import { finishedUpload, uploadText } from '../uploads.ts';
import { MODE } from '../mode.ts';
import { renderScene } from './render.ts';
import { fontDownloads, prefetchFonts } from './fonts.ts';
import { pruneBundleCache } from './runtime.ts';
import {
  cleanWork,
  defaultPluginDirs,
  isolationLevel,
  muserDownload,
  muserInfo,
  pluginSettings,
  prefetchMuser,
  projectProblems,
  savePluginSettings,
  scannedPlugins,
  scanPlugins,
} from './muser.ts';
import { demoCode, getStyle, listStyles, styleDemos } from './styles.ts';
import { repo } from '../repo/index.ts';
import { createTask } from '../tasks.ts';
import { emit } from '../events.ts';
import type { WorkflowGraph } from '@kiloframe/shared';
import { deskStatus, openDesk, stopDesk } from './muser-view.ts';
import { projectSeconds } from './music.ts';

/** A work the user may open: its task and project (owner or admin), else null */
async function ownTask(user: { id: string; role?: string }, taskId: string) {
  const t = await repo.tasks.get(taskId);
  if (!t) return null;
  const p = await repo.projects.get(t.project_id);
  return p && (p.owner_id === user.id || user.role === 'admin') ? { ...t, owner: p.owner_id } : null;
}

/**
 * Media URL of a rendered style demo for one user. The render cache is shared by every user and project, so the clip is
 * hard-linked (else copied) into the user's own blob space and served from there (/media/u/<userId>/style-previews/);
 * no URL reaches the shared cache. Demos are built-in code, so the clip holds nothing of another user.
 */
export async function stylePreviewUrl(userId: string, cacheFile: string) {
  const key = userKey(userId, 'style-previews', path.basename(cacheFile));
  if (!(await blobs.exists(key))) await blobs.putFile(key, cacheFile, { link: true });
  return blobs.url(key);
}

type OwnTask = NonNullable<Awaited<ReturnType<typeof ownTask>>>;

/** The procedural-music node of a work and the arrangement file its version was rendered from (next to its audio) */
async function arrangementOf(t: OwnTask) {
  const graph = JSON.parse(t.graph_json) as WorkflowGraph;
  const node = graph.nodes.find((n) => n.type === 'music.procedural');
  if (!node) return { error: 'not a procedural-music work' } as const;
  const states = JSON.parse(t.node_states_json || '{}') as Record<string, { outputs?: { audio?: { assetId?: string } } }>;
  const assetId = states[node.id]?.outputs?.audio?.assetId;
  const a = assetId ? await repo.assets.get(assetId) : undefined;
  const file = a?.file_path ? path.join(path.dirname(a.file_path), 'music.muser.json') : '';
  if (!file || !fs.existsSync(file)) return { error: 'this version has no arrangement file' } as const;
  return { graph, node, file };
}

/** Problems shown when an uploaded project cannot be used: what to change */
const UPLOAD_HINT =
  'Replace plugin, SFZ and file-based sounds with built-in muser instruments, or render the song on your own machine and upload the audio as an ordinary asset.';

export interface MotionRouteDeps {
  /** Starts a run of a workflow graph (tests stub it so no render starts) */
  createTask?: typeof createTask;
}

export function registerMotionRoutes(app: FastifyInstance, deps: MotionRouteDeps = {}) {
  const startTask = deps.createTask ?? createTask;
  // Fonts live outside the source tree: download the catalog in the background at startup. Not in the cloud: each
  // API Lambda cold start would fetch ~135 MB (fonts + muser) through the NAT into /tmp; rendering happens in the
  // render Lambda, which ships with them
  if (MODE !== 'cloud') prefetchFonts();
  pruneBundleCache(true);

  /** The edited arrangement replaces the node's arrangement; the run is the next version of the work */
  const nextVersion = async (
    t: OwnTask,
    userId: string,
    graph: WorkflowGraph,
    nodeId: string,
    arrangement: Record<string, unknown>,
    seconds?: number,
  ) => {
    const next: WorkflowGraph = structuredClone(graph);
    const n = next.nodes.find((x) => x.id === nodeId)!;
    n.data.params = { ...n.data.params, arrangement: JSON.stringify(arrangement), ...(seconds ? { seconds } : {}) };
    if (t.workflow_id) await repo.workflows.update(t.workflow_id, { graph_json: JSON.stringify(next), updated_at: Date.now() });
    const id = await startTask({
      projectId: t.project_id,
      graph: next,
      title: t.title,
      source: 'workflow',
      userId,
      workflowId: t.workflow_id,
    });
    emit({ type: 'workflow', userId: t.owner, projectId: t.project_id, data: { id: t.workflow_id, source: 'user' } });
    return id;
  };

  // ---- The muser desk for a procedural-music work: tracks, sounds (VST too), mix, effects; saving makes a new version ----
  // Not in the cloud (it is a page on this machine's loopback): there the project is downloaded and uploaded instead
  app.get('/api/motion/desk/:taskId', { preHandler: requireUser }, async (req, reply) => {
    const t = await ownTask(req.user!, (req.params as { taskId: string }).taskId);
    if (!t) return reply.code(404).send({ error: 'not found' });
    return { ...deskStatus(t.id), cloud: MODE === 'cloud' };
  });
  app.delete('/api/motion/desk/:taskId', { preHandler: requireUser }, async (req, reply) => {
    const t = await ownTask(req.user!, (req.params as { taskId: string }).taskId);
    if (!t) return reply.code(404).send({ error: 'not found' });
    stopDesk(t.id);
    return { ok: true };
  });
  app.post('/api/motion/desk/:taskId', { preHandler: requireUser }, async (req, reply) => {
    const user = req.user!;
    const t = await ownTask(user, (req.params as { taskId: string }).taskId);
    if (!t) return reply.code(404).send({ error: 'not found' });
    if (MODE === 'cloud') return reply.code(400).send({ error: 'desk_unavailable' });
    const src = await arrangementOf(t);
    if ('error' in src) return reply.code(400).send({ error: src.error });
    const project = JSON.parse(fs.readFileSync(src.file, 'utf8'));
    try {
      return await openDesk(t.id, project, (arrangement) => nextVersion(t, user.id, src.graph, src.node.id, arrangement));
    } catch (e) {
      return reply.code(500).send({ error: (e as Error).message });
    }
  });

  // ---- The muser project of a version, to edit with `muser studio` on the user's own machine, and back ----
  app.get('/api/motion/muser/:taskId', { preHandler: requireUser }, async (req, reply) => {
    const t = await ownTask(req.user!, (req.params as { taskId: string }).taskId);
    if (!t) return reply.code(404).send({ error: 'not found' });
    const src = await arrangementOf(t);
    if ('error' in src) return reply.code(400).send({ error: src.error });
    const key = blobs.keyOf(src.file);
    if (!key) return reply.code(400).send({ error: 'this version has no arrangement file' });
    return { name: 'song.muser.json', url: blobs.url(key, { download: 'song.muser.json' }) };
  });
  /** Upload an edited song.muser.json ({ text }): checked like make_music (no plugins in the cloud), then the next version */
  app.post('/api/motion/muser/:taskId', { preHandler: requireUser }, async (req, reply) => {
    const user = req.user!;
    const t = await ownTask(user, (req.params as { taskId: string }).taskId);
    if (!t) return reply.code(404).send({ error: 'not found' });
    const src = await arrangementOf(t);
    if ('error' in src) return reply.code(400).send({ error: src.error });
    const body = (req.body ?? {}) as { text?: unknown; uploadId?: unknown };
    let text = body.text;
    // Cloud: the file was PUT to S3 after POST /api/uploads (purpose muser), not sent in the request body
    if (body.uploadId !== undefined) {
      const up = await finishedUpload(user, String(body.uploadId), { purpose: 'muser', taskId: t.id });
      text = await uploadText(up.file);
      await blobs.delete(up.key);
    }
    if (typeof text !== 'string' || !text.trim())
      return reply.code(400).send({ error: 'invalid_project', problems: ['the file is empty'] });
    let project: unknown;
    try {
      project = JSON.parse(text);
    } catch (e) {
      return reply.code(400).send({ error: 'invalid_project', problems: [`not valid JSON: ${(e as Error).message}`] });
    }
    const problems = projectProblems(project);
    if (problems.length) return reply.code(400).send({ error: 'invalid_project', problems: problems.slice(0, 20), hint: UPLOAD_HINT });
    const arrangement = project as Record<string, unknown>;
    // As make_music: as long as the song plays, when its length can be read
    const natural = projectSeconds(arrangement);
    const seconds = natural ? Math.min(900, Math.max(6, Math.round(natural))) : undefined;
    try {
      return { ok: true, taskId: await nextVersion(t, user.id, src.graph, src.node.id, arrangement, seconds) };
    } catch (e) {
      const err = e as Error & { statusCode?: number };
      return reply.code(err.statusCode === 400 ? 400 : 500).send({ error: err.message });
    }
  });
  /** Background resource downloads (fonts), for the progress indicator */
  if (MODE !== 'cloud') prefetchMuser();
  cleanWork();
  app.get('/api/motion/resources', { preHandler: requireUser }, async () => ({ fonts: fontDownloads(), muser: muserDownload() }));
  // Third-party plugins muser may use (only when enabled in settings): counts for the create page's suggestion
  app.get('/api/motion/music/plugins', { preHandler: requireUser }, async () => {
    const ps = pluginSettings();
    const list = ps.enabled ? scannedPlugins().plugins.filter((x) => x.ok) : [];
    const isFx = (k: string) => /effect|fx/i.test(k);
    return {
      enabled: ps.enabled,
      instruments: list.filter((x) => !isFx(String(x.kind))).length,
      effects: list.filter((x) => isFx(String(x.kind))).length,
    };
  });

  // Third-party audio plugins for muser (admin only, off by default)
  const pluginState = () => ({
    ...pluginSettings(),
    platform: process.platform,
    isolation: isolationLevel(),
    defaultDirs: defaultPluginDirs(),
    scan: scannedPlugins(),
    muser: muserInfo(),
  });
  app.get('/api/motion/audio-plugins', { preHandler: requireAdmin }, async () => pluginState());
  app.put('/api/motion/audio-plugins', { preHandler: requireAdmin }, async (req, reply) => {
    const b = (req.body ?? {}) as { enabled?: unknown; dirs?: unknown; acknowledge?: unknown };
    if (b.dirs !== undefined && (!Array.isArray(b.dirs) || b.dirs.some((d) => typeof d !== 'string')))
      return reply.code(400).send({ error: 'dirs must be a list of folder paths' });
    try {
      await savePluginSettings({
        enabled: typeof b.enabled === 'boolean' ? b.enabled : undefined,
        dirs: b.dirs as string[] | undefined,
        acknowledge: b.acknowledge === true,
      });
    } catch (e) {
      return reply.code(400).send({ error: (e as Error).message });
    }
    return pluginState();
  });
  let scanning: Promise<unknown> | null = null;
  app.post('/api/motion/audio-plugins/scan', { preHandler: requireAdmin }, async (_req, reply) => {
    try {
      scanning ??= scanPlugins().finally(() => (scanning = null));
      await scanning;
    } catch (e) {
      return reply.code(400).send({ error: (e as Error).message });
    }
    return pluginState();
  });
  app.get('/api/motion/styles', { preHandler: requireUser }, async () => ({
    styles: listStyles().map((s) => ({
      id: s.id,
      name: s.name,
      cat: s.cat,
      summary: s.summary,
      fit: s.fit,
      kit: s.kit,
      demos: styleDemos(s).map(({ id, title, seconds }) => ({ id, title, seconds })),
    })),
  }));

  // Built-in style thumbnails are read-only files of the repository (server/motion-styles/<id>/thumb.jpg), the same for
  // every user and not user data, so they stay on this route rather than in the blob store
  app.get('/api/motion/styles/:id/thumb', { preHandler: requireUser }, async (req, reply) => {
    const s = getStyle((req.params as { id: string }).id);
    const f = s && path.join(s.dir, 'thumb.jpg');
    if (!f || !fs.existsSync(f)) return reply.code(404).send({ error: 'not found' });
    return reply.header('Content-Type', 'image/jpeg').header('Cache-Control', 'private, max-age=86400').send(fs.createReadStream(f));
  });

  app.get('/api/motion/styles/:id/demos/:demo/code', { preHandler: requireUser }, async (req, reply) => {
    const { id, demo } = req.params as { id: string; demo: string };
    const s = getStyle(id);
    const d = s && styleDemos(s).find((x) => x.id === demo);
    if (!s || !d) return reply.code(404).send({ error: 'not found' });
    return { code: demoCode(s, demo), seconds: d.seconds, style: s.id };
  });

  // Renders a style demo (720p; cached by content) and returns its preview URL
  app.post('/api/motion/styles/:id/demos/:demo/preview', { preHandler: requireUser }, async (req, reply) => {
    const { id, demo } = req.params as { id: string; demo: string };
    const s = getStyle(id);
    const d = s && styleDemos(s).find((x) => x.id === demo);
    if (!s || !d) return reply.code(404).send({ error: 'not found' });
    const ac = new AbortController();
    req.raw.on('close', () => req.raw.destroyed && !reply.sent && ac.abort());
    const r = await renderScene(
      { engine: 'remotion', code: demoCode(s, demo), width: 1280, height: 720, fps: 30, seconds: d.seconds, style: s.id },
      { signal: ac.signal },
    );
    return { url: await stylePreviewUrl(req.user!.id, r.file), cached: r.cached, seconds: r.seconds };
  });

  // Scene preview stills (motion_preview) for the guided view: only still-N.png files inside the stills cache
  app.get('/api/motion/still', { preHandler: requireUser }, async (req, reply) => {
    const q = String((req.query as { path?: string }).path ?? '');
    // Remotion stills sit in the render cache, HTML / review stills in tmp/motion-stills
    const roots = [path.join(DATA_DIR, 'tmp', 'motion-stills'), path.join(DATA_DIR, 'motion-cache')]
      .filter((d) => fs.existsSync(d))
      .map((d) => fs.realpathSync(d));
    let f: string;
    try {
      f = fs.realpathSync(q);
    } catch {
      return reply.code(404).send({ error: 'not found' });
    }
    if (!roots.some((r) => f.startsWith(r + path.sep)) || !/^still-\d+\.png$/.test(path.basename(f)))
      return reply.code(404).send({ error: 'not found' });
    return reply.header('Content-Type', 'image/png').header('Cache-Control', 'private, max-age=86400').send(fs.createReadStream(f));
  });
}
