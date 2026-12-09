// Builds the studio's HTTP app and its startup jobs for one mode, so index.ts only wires them up and tests can build the
// cloud variant without listening on a port.
//   local: loopback Fastify that also serves the web app (WEB_DIST) and /media/*, and runs its background loops.
//   cloud: the API Lambda (Fastify behind the AWS Lambda Web Adapter, reached through CloudFront -> internal ALB). The web
//          app and /media/* come from S3 through CloudFront, and nothing long-running starts in the process.
import fs from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import { registerRoutes } from './routes.ts';
import { registerExtraRoutes } from './routes-extra.ts';
import { registerWorkflowCoverRoutes } from './workflow-covers.ts';
import { registerUiRoutes } from './routes-ui.ts';
import { registerUploadRoutes } from './uploads.ts';
import { refreshSettings } from './settings.ts';
import { bus } from './events.ts';
import type { Mode } from './mode.ts';

/** Liveness route for the ALB target group and the Lambda Web Adapter readiness check (cloud mode only) */
export const HEALTH_PATH = '/api/health';
const DEV_PORT = 5173; // vite dev server (proxies /api here)
/** Traffic port of the Lambda Web Adapter when neither AWS_LWA_PORT nor PORT is set (the adapter's own default) */
export const LWA_DEFAULT_PORT = 8080;

/** Comma-separated host[:port] list (KILOFRAME_ALLOWED_HOSTS) */
export const parseHosts = (v: string | undefined) =>
  (v ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

/**
 * Where the server listens. Local: KILOFRAME_HOST / KILOFRAME_PORT (loopback 8787 by default). Cloud: 127.0.0.1 on the
 * Lambda Web Adapter's traffic port, which the adapter reads from AWS_LWA_PORT, falling back to PORT, then 8080; reading
 * the same variables keeps the two in step whatever the function configuration sets.
 */
export function listenAddress(mode: Mode, local: { host: string; port: number }, env: NodeJS.ProcessEnv = process.env) {
  if (mode === 'local') return local;
  const raw = env.AWS_LWA_PORT?.trim() || env.PORT?.trim() || String(LWA_DEFAULT_PORT);
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`AWS_LWA_PORT / PORT is not a port: ${raw}`);
  return { host: '127.0.0.1', port };
}

/**
 * Host header values (host[:port]) requests may carry: a DNS-rebinding guard, and the set the CSRF Origin check compares
 * against. Local: loopback on `port`, the vite dev server, plus KILOFRAME_ALLOWED_HOSTS. Cloud: loopback on `port` (the
 * adapter's readiness check) plus KILOFRAME_ALLOWED_HOSTS, which must then name the public host CloudFront forwards
 * (the /api/* origin request policy passes the viewer's Host) and, for in-VPC callers, the internal ALB's DNS name.
 */
export function allowedHosts(mode: Mode, port: number, configured: string[]): Set<string> {
  if (mode === 'cloud' && !configured.length)
    throw new Error('KILOFRAME_MODE=cloud needs KILOFRAME_ALLOWED_HOSTS (the public host CloudFront forwards)');
  const loopback = [`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`];
  const dev = mode === 'local' ? [`localhost:${DEV_PORT}`, `127.0.0.1:${DEV_PORT}`] : [];
  // Host names are case-insensitive: an ELB DNS name is configured as AWS returns it (mixed case) and arrives lower-cased
  return new Set([...loopback, ...dev, ...configured].map((h) => h.toLowerCase()));
}

export interface AppOptions {
  mode: Mode;
  hosts: Set<string>;
  /** Built web app, served in local mode when it exists */
  webDist: string;
  logger?: boolean;
}

export async function buildApp(opts: AppOptions): Promise<FastifyInstance> {
  const { mode, hosts } = opts;
  const app = Fastify({
    logger: opts.logger === false ? false : { level: process.env.LOG_LEVEL ?? 'info' },
    bodyLimit: 5 * 1024 * 1024,
    trustProxy: false,
  });

  app.addHook('onRequest', async (req, reply) => {
    const pathname = req.url.split('?')[0];
    // The health route answers whatever the Host: ALB health checks to a Lambda target need not carry the public host,
    // and the response says nothing beyond "up"
    if (mode === 'cloud' && pathname === HEALTH_PATH && (req.method === 'GET' || req.method === 'HEAD')) return;
    if (!hosts.has(String(req.headers.host).toLowerCase())) return reply.code(421).send({ error: 'host not allowed' });
    // CSRF hardening on top of SameSite=strict: state-changing browser requests must be same-origin.
    const origin = req.headers.origin;
    if (req.method !== 'GET' && req.method !== 'HEAD' && origin && !hosts.has(origin.replace(/^https?:\/\//, '').toLowerCase())) {
      return reply.code(403).send({ error: 'cross-origin request blocked' });
    }
    // CloudFront serves /media/* from S3 (signed cookies); the API never hands out files itself
    if (mode === 'cloud' && (pathname === '/media' || pathname.startsWith('/media/'))) return reply.code(404).send({ error: 'not found' });
  });

  // Cloud: instances share the settings; a change made on another one arrives within a few seconds
  if (mode === 'cloud') {
    app.addHook('onRequest', async (req) => {
      if (req.url.split('?')[0] !== HEALTH_PATH) await refreshSettings(5000);
    });
    // The events a request emitted are stored before its response goes out: the Lambda may be frozen right after it
    app.addHook('onSend', async () => {
      await bus.flush().catch(() => {});
    });
  }

  app.setErrorHandler((err: any, req, reply) => {
    const code = err.statusCode ?? 500;
    if (code >= 500) req.log.error(err);
    reply.code(code).send({ error: err.message, issues: err.issues });
  });

  if (mode === 'cloud') app.get(HEALTH_PATH, async (_req, reply) => reply.header('Cache-Control', 'no-store').send({ ok: true }));

  await app.register(cookie);
  await app.register(multipart);
  await registerRoutes(app);
  await registerExtraRoutes(app);
  registerUiRoutes(app);
  registerWorkflowCoverRoutes(app);
  registerUploadRoutes(app);
  // Code-generated animation (./motion, not part of the public sample): optional, non-literal specifier
  const MOTION_ROUTES = './motion/routes.ts';
  if (fs.existsSync(path.join(import.meta.dirname, 'motion', 'routes.ts'))) (await import(MOTION_ROUTES)).registerMotionRoutes(app);
  // External generation services (./saas, not part of the public sample): optional
  const SAAS_ROUTES = './saas/routes.ts';
  if (fs.existsSync(path.join(import.meta.dirname, 'saas', 'routes.ts'))) (await import(SAAS_ROUTES)).registerSaasRoutes(app);

  // Cloud: the web app is in the frontend bucket behind CloudFront (scripts/upload-web.sh), so nothing is mounted here
  if (mode === 'local' && fs.existsSync(opts.webDist)) {
    // wildcard mode looks files up per request, so a rebuild needs no restart; hashed assets are cached long-term, index.html is not cached
    await app.register(fastifyStatic, {
      root: opts.webDist,
      setHeaders: (res, filePath) => {
        res.header('Cache-Control', filePath.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache');
      },
    });
    app.setNotFoundHandler((req, reply) => {
      const pathname = req.url.split('?')[0];
      // API and missing static assets return 404; other paths go to the frontend router (SPA)
      if (pathname.startsWith('/api/') || /\.[a-z0-9]+$/i.test(pathname)) return reply.code(404).send({ error: 'not found' });
      return reply.header('Cache-Control', 'no-cache').sendFile('index.html');
    });
  }
  return app;
}

/** What index.ts runs once before listening */
export interface StartupJobs {
  ensureDefaultAdmin(): Promise<void>;
  recoverTasks(): Promise<void>;
  startNotificationLoop(): void;
  resumeInterruptedDeploys(): void;
  startIdleSweep(): void;
}

/**
 * Local: every job, as before. Cloud: none, because a Lambda instance starts per concurrent request, is frozen between
 * requests and may stop at any time, so nothing may assume it is the one process that owns the work:
 *   ensureDefaultAdmin       a well-known admin/password on a public endpoint; cloud sign-in is Cognito
 *   recoverTasks             re-queueing "running" tasks on every cold start would restart work another instance holds;
 *                            the task's Step Functions execution owns its run (retries and redrive) once tasks move there
 *   startNotificationLoop    SQS long-poll loop; in the cloud SQS invokes the notify Lambda (handleNotificationBatch).
 *                            It is a no-op in cloud mode already
 *   resumeInterruptedDeploys deploy jobs run Python scripts, which the API image does not have; cloud deploys need their
 *                            own runner (Step Functions + a job Lambda or CodeBuild)
 *   startIdleSweep           would call SageMaker on every cold start; the EventBridge-scheduled Lambda registers it and
 *                            runs it with runScheduled('resources.idleSweep')
 */
export async function startup(mode: Mode, jobs: StartupJobs): Promise<void> {
  if (mode === 'cloud') return;
  await jobs.ensureDefaultAdmin();
  await jobs.recoverTasks();
  jobs.startNotificationLoop();
  jobs.resumeInterruptedDeploys();
  jobs.startIdleSweep();
}
