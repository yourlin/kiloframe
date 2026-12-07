// Downloads MiniMax's official H3 prompt-writing guide (used by the video director when an H3 endpoint is deployed; referenced from config/models.local.yaml guides).
// Not vendored in this repo; review its terms at https://github.com/MiniMax-AI/MiniMax-H3.
import fs from 'node:fs';
import path from 'node:path';
const base = 'https://raw.githubusercontent.com/MiniMax-AI/MiniMax-H3/main/.claude/skills/h3-prompt-writing';
const dir = path.join(import.meta.dirname, '..', '..', '..', 'server', 'prompts', 'h3');
fs.mkdirSync(dir, { recursive: true });
for (const f of ['SKILL.md', 'references/base-en.txt', 'references/ref-en.txt']) {
  const r = await fetch(`${base}/${f}`);
  if (!r.ok) {
    console.error(`failed ${f}: ${r.status}`);
    process.exitCode = 1;
    continue;
  }
  fs.writeFileSync(path.join(dir, path.basename(f)), await r.text());
  console.log(`saved ${path.basename(f)}`);
}
