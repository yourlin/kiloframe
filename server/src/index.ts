import fs from 'node:fs';
import path from 'node:path';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import { HOST, PORT, WEB_DIST, DATA_DIR, envVar } from './config.ts';
// Merge the local model config (YAML) first so modules that read the model catalog see it
import './models-config.ts';
import { repo } from './repo/index.ts';
import { MODE } from './mode.ts';
import { loadSettings, refreshSettings } from './settings.ts';
import { migrateCharacterFiles } from './characters.ts';
import { ensureDefaultAdmin } from './auth.ts';
import { registerRoutes } from './routes.ts';
import { recoverTasks } from './tasks.ts';
import { registerExtraRoutes } from './routes-extra.ts';
import { registerWorkflowCoverRoutes } from './workflow-covers.ts';
import { registerUiRoutes } from './routes-ui.ts';
import { startNotificationLoop } from './providers/notifications.ts';
import { moduleDeploying, resumeInterruptedDeploys } from './deploy.ts';
import { startIdleSweep } from './resources.ts';

// Storage first: migrations (SQLite) and the settings every module reads synchronously
await repo.init();
await loadSettings();

const app = Fastify({ logger: { level: process.env.LOG_LEVEL ?? 'info' }, bodyLimit: 5 * 1024 * 1024, trustProxy: false });

// DNS-rebinding guard: only accept requests addressed to this loopback host.
const DEV_PORT = 5173; // vite dev server (proxies /api here)
const allowedHosts = new Set([
  `127.0.0.1:${PORT}`,
  `localhost:${PORT}`,
  `[::1]:${PORT}`,
  `localhost:${DEV_PORT}`,
  `127.0.0.1:${DEV_PORT}`,
  ...(envVar('ALLOWED_HOSTS')?.split(',') ?? []),
]);
app.addHook('onRequest', async (req, reply) => {
  if (!allowedHosts.has(String(req.headers.host))) return reply.code(421).send({ error: 'host not allowed' });
  // CSRF hardening on top of SameSite=strict: state-changing browser requests must be same-origin.
  const origin = req.headers.origin;
  if (req.method !== 'GET' && req.method !== 'HEAD' && origin && !allowedHosts.has(origin.replace(/^https?:\/\//, ''))) {
    return reply.code(403).send({ error: 'cross-origin request blocked' });
  }
});

// Cloud: several instances share the settings; a change made on another one arrives within a few seconds
if (MODE === 'cloud') app.addHook('onRequest', async () => refreshSettings(5000));

app.setErrorHandler((err: any, req, reply) => {
  const code = err.statusCode ?? 500;
  if (code >= 500) req.log.error(err);
  reply.code(code).send({ error: err.message, issues: err.issues });
});

await app.register(cookie);
await app.register(multipart);
await registerRoutes(app);
await registerExtraRoutes(app);
registerUiRoutes(app);
registerWorkflowCoverRoutes(app);
// Code-generated animation (./motion, not part of the public sample): optional, non-literal specifier
const MOTION_ROUTES = './motion/routes.ts';
if (fs.existsSync(path.join(import.meta.dirname, 'motion', 'routes.ts'))) (await import(MOTION_ROUTES)).registerMotionRoutes(app);
// External generation services (./saas, not part of the public sample): optional
const SAAS_ROUTES = './saas/routes.ts';
if (fs.existsSync(path.join(import.meta.dirname, 'saas', 'routes.ts'))) (await import(SAAS_ROUTES)).registerSaasRoutes(app);

if (fs.existsSync(WEB_DIST)) {
  // wildcard mode looks files up per request, so a rebuild needs no restart; hashed assets are cached long-term, index.html is not cached
  await app.register(fastifyStatic, {
    root: WEB_DIST,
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

await ensureDefaultAdmin();
await migrateCharacterFiles();
await recoverTasks();
startNotificationLoop();
resumeInterruptedDeploys();
// GPU Endpoints that are up with nothing to do are scaled to 0 after scaleDownAfterMin (default 1 min)
startIdleSweep((m) => app.log.info(m), moduleDeploying);
await app.listen({ host: HOST, port: PORT });
console.log(`\n  Kiloframe → http://${HOST === '127.0.0.1' ? 'localhost' : HOST}:${PORT}   (data: ${DATA_DIR})\n`);
