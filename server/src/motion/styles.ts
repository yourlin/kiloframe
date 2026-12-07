// Visual styles for Remotion scenes (server/motion-styles/<id>/): a component kit (kit/ -> src/kit/<kit>/), public
// assets (kit-public/ -> public/), and the agent-facing docs (SKILL.md, remotion.md, gen.md, demo/).
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, ROOT_DIR } from '../config.ts';
import { sha256 } from './runtime.ts';

export const STYLES_DIR = path.join(ROOT_DIR, 'server', 'motion-styles');
/** Styles made in Studio (e.g. by the agent from a reference video): same layout; their kit code is NOT trusted (scanned) */
export const USER_STYLES_DIR = path.join(DATA_DIR, 'motion-styles-user');

export interface MotionStyle {
  id: string;
  name: string;
  cat?: string;
  summary?: string;
  fit?: string;
  order: number;
  /** Kit folder name: scenes import it as ../../kit/<kit> */
  kit: string;
  dir: string;
  /** Made in Studio: kit code goes through the safety scan like scene code */
  user?: boolean;
}

function readDir(root: string, user: boolean): MotionStyle[] {
  if (!fs.existsSync(root)) return [];
  return fs
    .readdirSync(root)
    .filter((d) => /^[a-z0-9-]+$/.test(d) && fs.existsSync(path.join(root, d, 'meta.json')))
    .map((id) => {
      const meta = JSON.parse(fs.readFileSync(path.join(root, id, 'meta.json'), 'utf8'));
      return { order: 999, ...meta, id, dir: path.join(root, id), user } as MotionStyle;
    })
    .sort((a, b) => a.order - b.order);
}
export function listStyles(): MotionStyle[] {
  return [...readDir(STYLES_DIR, false), ...readDir(USER_STYLES_DIR, true)];
}

/** Save a style made in Studio. Kit files are scanned by the caller before this */
export function saveUserStyle(s: {
  id: string;
  name: string;
  summary: string;
  cat?: string;
  skill: string;
  remotion?: string;
  kit: { name: string; code: string }[];
}): MotionStyle {
  if (!/^u-[a-z0-9-]{1,40}$/.test(s.id)) throw new Error('style id must look like u-my-style');
  if (readDir(STYLES_DIR, false).some((x) => x.id === s.id)) throw new Error('id taken by an official style');
  const dir = path.join(USER_STYLES_DIR, s.id);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(path.join(dir, 'kit'), { recursive: true });
  for (const f of s.kit) {
    const p = path.join(dir, 'kit', f.name);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, f.code);
  }
  fs.writeFileSync(path.join(dir, 'SKILL.md'), s.skill);
  if (s.remotion) fs.writeFileSync(path.join(dir, 'remotion.md'), s.remotion);
  fs.writeFileSync(
    path.join(dir, 'meta.json'),
    JSON.stringify({ name: s.name, summary: s.summary, cat: s.cat ?? '自建画风', order: 1000, kit: s.id }, null, 1),
  );
  return getStyle(s.id)!;
}

export function getStyle(id: string): MotionStyle | null {
  if (!/^[a-z0-9-]+$/.test(id)) return null;
  return listStyles().find((s) => s.id === id) ?? null;
}

function walk(dir: string, out: string[] = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.isFile()) out.push(p);
  }
  return out;
}

/** Content hash of the files a render copies from the style (kit + public assets) */
export function styleHash(s: MotionStyle) {
  return sha256(
    [...walk(path.join(s.dir, 'kit')), ...walk(path.join(s.dir, 'kit-public'))]
      .map((f) => path.relative(s.dir, f) + '\0' + sha256(fs.readFileSync(f)))
      .join('\n'),
  );
}

/** Text of a style's kit code (fonts it names) */
export function styleTexts(s: MotionStyle) {
  return walk(path.join(s.dir, 'kit'))
    .filter((f) => /\.(tsx?|jsx?|css)$/.test(f))
    .map((f) => fs.readFileSync(f, 'utf8'));
}

/** Copy the kit and its public assets into a Remotion project */
export function installStyle(s: MotionStyle, project: string) {
  fs.cpSync(path.join(s.dir, 'kit'), path.join(project, 'src', 'kit', s.kit), { recursive: true });
  const pub = path.join(s.dir, 'kit-public');
  if (fs.existsSync(pub)) fs.cpSync(pub, path.join(project, 'public'), { recursive: true });
}

/** Agent-facing docs of a style (for the director) */
export function styleDocs(s: MotionStyle) {
  const read = (f: string) => (fs.existsSync(path.join(s.dir, f)) ? fs.readFileSync(path.join(s.dir, f), 'utf8') : '');
  return { skill: read('SKILL.md'), remotion: read('remotion.md'), gen: read('gen.md') };
}

/** Demo scenes of a style: id -> files (relative to the demo folder) */
export function styleDemos(s: MotionStyle) {
  const d = path.join(s.dir, 'demo');
  const list = fs.existsSync(path.join(d, 'demos.json'))
    ? (JSON.parse(fs.readFileSync(path.join(d, 'demos.json'), 'utf8')) as { id: string; title: string; seconds: number }[])
    : [];
  return list.map((x) => ({ ...x, dir: path.join(d, x.id) }));
}

const SRC_EXT = ['.tsx', '.ts', '.jsx', '.js'];
/** A demo scene as multi-file scene code (// @file markers). Sibling-demo imports (../D1/x) are pulled in as ./D1/x */
export function demoCode(s: MotionStyle, demoId: string): string {
  if (!/^[A-Z]\d{1,2}$/.test(demoId)) throw new Error(`Invalid demo id: ${demoId}`);
  const root = path.join(s.dir, 'demo');
  const files = new Map<string, string>();
  const add = (dir: string, prefix: string) => {
    for (const f of walk(dir)) {
      if (!SRC_EXT.includes(path.extname(f))) continue;
      const rel = prefix + path.relative(dir, f).split(path.sep).join('/');
      if (files.has(rel)) continue;
      let text = fs.readFileSync(f, 'utf8');
      // A sibling demo's files sit one folder deeper (./D1/...): one more ../ to reach the kit
      if (prefix) text = text.replace(/(from\s+["'])((?:\.\.\/)+)(kit|slate)\//g, '$1../$2$3/');
      text = text.replace(/(from\s+["'])\.\.\/([A-Z]\d{1,2})\//g, (_m, a: string, d: string) => {
        if (d !== demoId && !prefix) pending.add(d);
        return d === demoId ? `${a}./` : `${a}./${d}/`;
      });
      files.set(rel, text);
    }
  };
  const pending = new Set<string>();
  const main = path.join(root, demoId);
  if (!fs.existsSync(path.join(main, 'index.tsx'))) throw new Error(`Demo ${demoId} not found`);
  add(main, '');
  for (const d of pending) add(path.join(root, d), `${d}/`);
  const out = [...files].map(([name, text]) => `// @file ${name}\n${text.trimEnd()}\n`);
  const idx = out.findIndex((x) => x.startsWith('// @file index.tsx\n'));
  out.unshift(...out.splice(idx, 1));
  return out.join('\n');
}
