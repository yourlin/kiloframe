// Render task entry for scenes longer than one Lambda invocation (task definition: entryPoint
// ["node", "/var/task/render/fargate.mjs"]). The event comes in RENDER_EVENT; the result is written to S3.
import { runTask } from '../server/src/motion/lambda.ts';

try {
  const r = await runTask();
  process.exit(r.ok ? 0 : 1);
} catch (e) {
  console.error(e);
  process.exit(2);
}
