import fs from 'node:fs';

/** Removes the run's data directories and fixtures (KILOFRAME_E2E_KEEP=1 keeps them to look at) */
export default function globalTeardown() {
  const root = process.env.KILOFRAME_E2E_ROOT;
  if (!root || process.env.KILOFRAME_E2E_KEEP === '1') return;
  fs.rmSync(root, { recursive: true, force: true });
}
