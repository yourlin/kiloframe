/**
 * Director personas: user-imported .md methodologies (like LibTV's "director avatar" / skill).
 * Stored in the project's agent workspace at .claude/skills/<slug>/SKILL.md: Claude Code discovers it as a skill, other ACP
 * agents are told to read the file by the per-turn <studio-director> hint. The content is plain text and is never executed.
 *
 * Where the workspace is: on this machine the agent's working directory (workspaces/<projectId>); in the cloud the blob
 * store under p/<projectId>/workspace/, the prefix an AgentCore session restores its working directory from
 * (agentcore/src/workspace-sync.ts). A Lambda's disk is neither shared nor kept.
 */
import fs from 'node:fs';
import path from 'node:path';
import { workspaceDir } from './acp/manager.ts';
import { blobs, type BlobStore } from './blob.ts';
import { MODE } from './mode.ts';
import { repo } from './repo/index.ts';
import { ll, userIdLang } from './lang.ts';

const MAX_BYTES = 200_000;
const SKILLS = ['.claude', 'skills'] as const;

/** The SKILL.md files of a project's workspace, by director slug */
export interface DirectorFiles {
  /** Slugs that have a SKILL.md */
  slugs(projectId: string): Promise<string[]>;
  read(projectId: string, slug: string): Promise<{ text: string; bytes: number; updatedAt: number } | null>;
  write(projectId: string, slug: string, text: string): Promise<void>;
  /** Remove the director's folder */
  remove(projectId: string, slug: string): Promise<void>;
}

/** This machine: the agent's working directory */
export const localDirectorFiles: DirectorFiles = {
  async slugs(projectId) {
    const root = path.join(workspaceDir(projectId), ...SKILLS);
    if (!fs.existsSync(root)) return [];
    return fs
      .readdirSync(root, { withFileTypes: true })
      .filter((d) => d.isDirectory() && fs.existsSync(path.join(root, d.name, 'SKILL.md')))
      .map((d) => d.name);
  },
  async read(projectId, slug) {
    const file = path.join(workspaceDir(projectId), ...SKILLS, slug, 'SKILL.md');
    if (!fs.existsSync(file)) return null;
    const st = fs.statSync(file);
    return { text: fs.readFileSync(file, 'utf8'), bytes: st.size, updatedAt: st.mtimeMs };
  },
  async write(projectId, slug, text) {
    const dir = path.join(workspaceDir(projectId), ...SKILLS, slug);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'SKILL.md'), text);
  },
  async remove(projectId, slug) {
    fs.rmSync(path.join(workspaceDir(projectId), ...SKILLS, slug), { recursive: true, force: true });
  },
};

/** The cloud: the project's workspace in the blob store (p/<projectId>/workspace/.claude/skills/<slug>/SKILL.md) */
export function blobDirectorFiles(store: BlobStore): DirectorFiles {
  const folder = (projectId: string) => `p/${projectId}/workspace/${SKILLS.join('/')}/`;
  const key = (projectId: string, slug: string) => `${folder(projectId)}${slug}/SKILL.md`;
  return {
    async slugs(projectId) {
      const base = folder(projectId);
      return (await store.list(base))
        .map((e) => /^([^/]+)\/SKILL\.md$/.exec(e.key.slice(base.length))?.[1])
        .filter((x): x is string => !!x);
    },
    async read(projectId, slug) {
      const st = await store.stat(key(projectId, slug));
      if (!st) return null;
      return { text: fs.readFileSync(await store.localPath(key(projectId, slug)), 'utf8'), bytes: st.size, updatedAt: st.mtimeMs };
    },
    async write(projectId, slug, text) {
      await store.put(key(projectId, slug), text);
    },
    async remove(projectId, slug) {
      for (const e of await store.list(`${folder(projectId)}${slug}/`)) await store.delete(e.key);
    },
  };
}

let files: DirectorFiles = MODE === 'cloud' ? blobDirectorFiles(blobs) : localDirectorFiles;
/** For tests: where director files go */
export function setDirectorFiles(f: DirectorFiles) {
  files = f;
}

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

export async function listDirectors(projectId: string): Promise<Director[]> {
  const all = await Promise.all((await files.slugs(projectId)).map((slug) => directorOf(projectId, slug)));
  return all.filter((x): x is Director => !!x).sort((a, b) => b.updatedAt - a.updatedAt);
}

const validSlug = (slug: string) => /^[a-z0-9-]{1,64}$/.test(slug);

export async function directorOf(projectId: string, slug: string): Promise<Director | null> {
  if (!validSlug(slug)) return null;
  const f = await files.read(projectId, slug);
  if (!f) return null;
  const { meta, heading } = parse(f.text);
  return {
    slug,
    name: meta.name || heading || slug,
    description: meta.description || '',
    relPath: path.join(...SKILLS, slug, 'SKILL.md'),
    bytes: f.bytes,
    updatedAt: f.updatedAt,
  };
}

/** Import / overwrite a director persona. Adds name / description frontmatter when missing (required by Claude Code skills) */
export async function saveDirector(projectId: string, input: { name?: string; content: string }) {
  const lang = await userIdLang((await repo.projects.get(projectId))?.owner_id);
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
  const fm = `---\nname: ${JSON.stringify(name)}\ndescription: ${JSON.stringify(description)}\n---\n\n`;
  await files.write(projectId, slug, fm + body.trimStart());
  return (await directorOf(projectId, slug))!;
}

export async function deleteDirector(projectId: string, slug: string) {
  if (!(await directorOf(projectId, slug))) return false;
  await files.remove(projectId, slug);
  return true;
}
