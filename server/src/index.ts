import { HOST, PORT, WEB_DIST, DATA_DIR, envVar } from './config.ts';
// Merge the local model config (YAML) first so modules that read the model catalog see it
import './models-config.ts';
import './db.ts';
import { MODE } from './mode.ts';
import { allowedHosts, buildApp, listenAddress, parseHosts, startup } from './app.ts';
import { ensureDefaultAdmin } from './auth.ts';
import { recoverTasks } from './tasks.ts';
import { startNotificationLoop } from './providers/notifications.ts';
import { moduleDeploying, resumeInterruptedDeploys } from './deploy.ts';
import { startIdleSweep } from './resources.ts';

// Cloud: listen where the Lambda Web Adapter forwards to (see listenAddress)
const listen = listenAddress(MODE, { host: HOST, port: PORT });
const app = await buildApp({ mode: MODE, hosts: allowedHosts(MODE, listen.port, parseHosts(envVar('ALLOWED_HOSTS'))), webDist: WEB_DIST });

// Local only: the cloud runs none of these in the API process (see startup)
await startup(MODE, {
  ensureDefaultAdmin,
  recoverTasks,
  startNotificationLoop,
  resumeInterruptedDeploys,
  // GPU Endpoints that are up with nothing to do are scaled to 0 after scaleDownAfterMin (default 1 min)
  startIdleSweep: () => startIdleSweep((m) => app.log.info(m), moduleDeploying),
});
await app.listen(listen);
console.log(`\n  Kiloframe → http://${listen.host === '127.0.0.1' ? 'localhost' : listen.host}:${listen.port}   (data: ${DATA_DIR})\n`);
