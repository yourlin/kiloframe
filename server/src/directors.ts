/**
 * Director personas: user-imported .md methodologies (like LibTV's "director avatar" / skill).
 * Stored in the project's agent workspace at .claude/skills/<slug>/SKILL.md: Claude Code discovers it as a skill, other ACP
 * agents are told to read the file by the per-turn <studio-director> hint. The content is plain text and is never executed.
 */
import fs from 'node:fs';
import path from 'node:path';
import { workspaceDir } from './acp/manager.ts';
import { get } from './db.ts';
import { ll, userIdLang } from './lang.ts';

const MAX_BYTES = 200_000;
const skillsRoot = (projectId: string) => path.join(workspaceDir(projectId), '.claude', 'skills');

export interface Director {
  slug: string;
  name: string;
  description: string;
  relPath: string;
  bytes: number;
  updatedAt: number;
}

export function slugify(name: string) {
  const ascii = name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  // Non-ASCII (e.g. all-Chinese) name: use a short hex suffix to keep it unique and safe
  return ascii || `director-${Buffer.from(name).toString('hex').slice(0, 12)}`;
}

function parse(md: string) {
  const fm = /^---\n([\s\S]*?)\n---\n?/.exec(md);
  const meta: Record<string, string> = {};
  if (fm)
    for (const line of fm[1].split('\n')) {
      const m = /^(\w+):\s*(.*)$/.exec(line);
      if (m) meta[m[1]] = m[2].replace(/^["']|["']$/g, '').trim();
    }
  const body = fm ? md.slice(fm[0].length) : md;
  const heading = /^#\s+(.+)$/m.exec(body)?.[1]?.trim();
  return { meta, body, heading };
}

export function listDirectors(projectId: string): Director[] {
  const root = skillsRoot(projectId);
  if (!fs.existsSync(root)) return [];
  return fs
    .readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(path.join(root, d.name, 'SKILL.md')))
    .map((d) => directorOf(projectId, d.name))
    .filter((x): x is Director => !!x)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export function directorOf(projectId: string, slug: string): Director | null {
  if (!/^[a-z0-9-]{1,64}$/.test(slug)) return null;
  const file = path.join(skillsRoot(projectId), slug, 'SKILL.md');
  if (!fs.existsSync(file)) return null;
  const st = fs.statSync(file);
  const { meta, heading } = parse(fs.readFileSync(file, 'utf8'));
  return {
    slug,
    name: meta.name || heading || slug,
    description: meta.description || '',
    relPath: path.join('.claude', 'skills', slug, 'SKILL.md'),
    bytes: st.size,
    updatedAt: st.mtimeMs,
  };
}

/** Import / overwrite a director persona. Adds name / description frontmatter when missing (required by Claude Code skills) */
export function saveDirector(projectId: string, input: { name?: string; content: string }) {
  const lang = userIdLang(get<{ owner_id: string }>('SELECT owner_id FROM projects WHERE id = ?', projectId)?.owner_id);
  const content = String(input.content ?? '');
  if (!content.trim()) throw Object.assign(new Error(ll(lang, '文件内容为空', 'The file is empty')), { statusCode: 400 });
  if (Buffer.byteLength(content) > MAX_BYTES)
    throw Object.assign(new Error(ll(lang, '文件太大（上限 200 KB）', 'File too large (max 200 KB)')), { statusCode: 400 });
  const { meta, body, heading } = parse(content.replace(/\r\n/g, '\n'));
  const name = (input.name || meta.name || heading || 'Director').trim().slice(0, 60);
  const description = (
    meta.description ||
    `Creative methodology of director "${name}": storyboarding, camera language, prompt writing. Use when writing video / image prompts or planning multi-shot sequences.`
  )
    .replace(/\n/g, ' ')
    .slice(0, 300);
  const slug = slugify(name);
  const dir = path.join(skillsRoot(projectId), slug);
  fs.mkdirSync(dir, { recursive: true });
  const fm = `---\nname: ${JSON.stringify(name)}\ndescription: ${JSON.stringify(description)}\n---\n\n`;
  fs.writeFileSync(path.join(dir, 'SKILL.md'), fm + body.trimStart());
  return directorOf(projectId, slug)!;
}

export function deleteDirector(projectId: string, slug: string) {
  if (!directorOf(projectId, slug)) return false;
  fs.rmSync(path.join(skillsRoot(projectId), slug), { recursive: true, force: true });
  return true;
}
