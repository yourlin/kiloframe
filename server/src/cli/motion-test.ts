// Installs the animation renderer if needed, then runs its own tests (static scan + browser isolation) in
// data/motion-runtime:  pnpm --filter server test:motion
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ensureRuntime, RUNTIME_DIR, RUNTIME_SRC } from '../motion/runtime.ts';

const { browser } = await ensureRuntime(console.log);
fs.cpSync(path.join(RUNTIME_SRC, 'test'), path.join(RUNTIME_DIR, 'test'), { recursive: true });
const r = spawnSync(process.execPath, ['--test', 'test/'], {
  cwd: RUNTIME_DIR,
  stdio: 'inherit',
  env: { ...process.env, MOTION_REAL_BROWSER: browser },
});
process.exit(r.status ?? 1);
