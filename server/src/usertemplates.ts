/**
 * User templates: save a canvas (built by the user, or by the agent in a chat) into the template library for one-click reuse in any project.
 * Same shape as the built-in TEMPLATES, with ids starting with "u:" and category = 'mine'; visible only to their creator.
 */
import type { ModuleKind, WorkflowGraph } from '@kiloframe/shared';
import { NODE_TYPES, defaultWorkflowCover } from '@kiloframe/shared';
import { all, get, json, now, run, uid } from './db.ts';
import { templatesFor, type Template, type WizardField } from './templates.ts';
import { ll, userIdLang } from './lang.ts';

interface Row {
  id: string;
  user_id: string;
  name: string;
  description: string;
  icon: string;
  cover_url: string | null;
  graph_json: string;
  source_workflow_id: string | null;
  created_at: number;
  updated_at: number;
}

const NAME_MAX = 60;
const DESC_MAX = 500;
const MAX_PER_USER = 200;

/** When saving a template, drop what belongs only to the source project: uploaded assets' assetId (unreachable from other projects); keep other params and groups. */
export function templateGraph(g: WorkflowGraph): WorkflowGraph {
  return {
    nodes: g.nodes.map((n) => {
      const params = { ...(n.data?.params ?? {}) };
      if (n.type.startsWith('input.') && 'assetId' in params) params.assetId = null;
      return { id: n.id, type: n.type, position: n.position, data: { params, ...(n.data?.label ? { label: n.data.label } : {}) } };
    }),
    edges: g.edges,
  };
}

function modulesOf(g: WorkflowGraph): ModuleKind[] {
  const m = new Set<ModuleKind>();
  for (const n of g.nodes) {
    if (/^(image|character)\./.test(n.type)) m.add('image');
    if (/^(video|edit)\./.test(n.type)) m.add('video');
    if (/^(music|audio)\./.test(n.type) || n.type === 'agent.lyrics') m.add('music');
  }
  return m.size ? [...m] : ['image'];
}

const labelOf = (type: string) => NODE_TYPES.find((t) => t.type === type)?.title;

/** Guided fill-in: text input nodes (type text) and asset input nodes (swap in your own image / video / audio). */
function wizardOf(g: WorkflowGraph): WizardField[] {
  const out: WizardField[] = [];
  for (const n of g.nodes) {
    const name = n.data?.label ? { zh: n.data.label, en: n.data.label } : (labelOf(n.type) ?? { zh: n.type, en: n.type });
    if (n.type === 'input.text') out.push({ nodeId: n.id, paramId: 'text', label: name, kind: 'textarea' });
    else if (/^input\.(image|video|audio)$/.test(n.type)) out.push({ nodeId: n.id, paramId: 'assetId', label: name, kind: 'asset' });
  }
  return out.slice(0, 8);
}

function view(r: Row): Template & { custom: true; createdAt: number; updatedAt: number } {
  const graph = json<WorkflowGraph>(r.graph_json, { nodes: [], edges: [] });
  return {
    id: r.id,
    coverUrl: r.cover_url ?? defaultWorkflowCover({ modules: modulesOf(graph) }),
    category: 'mine',
    modules: modulesOf(graph),
    icon: r.icon || '⭐',
    name: { zh: r.name, en: r.name },
    description: { zh: r.description, en: r.description },
    wizard: wizardOf(graph),
    graph,
    custom: true,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export const userTemplates = (userId: string) =>
  all<Row>('SELECT * FROM user_templates WHERE user_id = ? ORDER BY updated_at DESC', userId).map(view);

/** Built-in templates follow the account language (sample copy / prompts on the canvas follow it); English when no language was chosen. */
export function templateLang(userId: string): 'zh' | 'en' {
  return userIdLang(userId);
}

/** Built-in + own templates (own ones first). */
export const allTemplates = (userId: string): Template[] => {
  const overrides = new Map(
    all<{ template_id: string; cover_url: string | null }>(
      'SELECT template_id, cover_url FROM template_cover_settings WHERE user_id = ?',
      userId,
    ).map((row) => [row.template_id, row.cover_url]),
  );
  return [
    ...userTemplates(userId),
    ...templatesFor(templateLang(userId)).map((template) => ({
      ...template,
      coverUrl: overrides.get(template.id) ?? defaultWorkflowCover(template),
    })),
  ];
};

export function findTemplate(userId: string, id: string): Template | undefined {
  if (id.startsWith('u:')) {
    const r = get<Row>('SELECT * FROM user_templates WHERE id = ? AND user_id = ?', id, userId);
    return r ? view(r) : undefined;
  }
  return allTemplates(userId).find((t) => t.id === id);
}

export class TemplateError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Create or update one of your own templates. Matches only by id or source canvas (saving the same canvas repeatedly updates that one);
 * a canvas opened from a template is a new canvas, so saving it creates a new template and leaves the original untouched.
 */
export function saveTemplate(
  userId: string,
  body: { id?: string; name?: string; description?: string; icon?: string; graph: WorkflowGraph; sourceWorkflowId?: string },
) {
  const name = String(body.name ?? '')
    .trim()
    .slice(0, NAME_MAX);
  if (!name) throw new TemplateError(400, 'template name is required');
  if (!body.graph?.nodes?.length) throw new TemplateError(400, 'template needs at least one node');
  const graph = JSON.stringify(templateGraph(body.graph));
  const description = String(body.description ?? '').slice(0, DESC_MAX);
  const icon = String(body.icon ?? '').slice(0, 8);
  // Only "the same template" (id) or "the same source canvas" updates an existing template; a canvas opened from a template is new,
  // and its name may equal the original's, but a name clash must never overwrite the original -> on a clash, save a copy with an auto-numbered name
  const existing = body.id
    ? get<Row>('SELECT * FROM user_templates WHERE id = ? AND user_id = ?', body.id, userId)
    : body.sourceWorkflowId
      ? get<Row>('SELECT * FROM user_templates WHERE source_workflow_id = ? AND user_id = ?', body.sourceWorkflowId, userId)
      : undefined;
  if (body.id && !existing) throw new TemplateError(404, 'template not found');
  if (existing) {
    run(
      'UPDATE user_templates SET name = ?, description = ?, icon = ?, graph_json = ?, source_workflow_id = COALESCE(?, source_workflow_id), updated_at = ? WHERE id = ?',
      uniqueName(userId, name, existing.id),
      description || existing.description,
      icon || existing.icon,
      graph,
      body.sourceWorkflowId ?? null,
      now(),
      existing.id,
    );
    return existing.id;
  }
  const finalName = uniqueName(userId, name);
  const count = get<{ c: number }>('SELECT COUNT(*) AS c FROM user_templates WHERE user_id = ?', userId)?.c ?? 0;
  if (count >= MAX_PER_USER) throw new TemplateError(400, `template limit reached (${MAX_PER_USER})`);
  const id = `u:${uid()}`;
  run(
    'INSERT INTO user_templates (id, user_id, name, description, icon, graph_json, source_workflow_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    id,
    userId,
    finalName,
    description,
    icon,
    graph,
    body.sourceWorkflowId ?? null,
    now(),
    now(),
  );
  return id;
}

function uniqueName(userId: string, name: string, exceptId?: string) {
  const taken = (n: string) =>
    !!get<Row>('SELECT id FROM user_templates WHERE name = ? AND user_id = ? AND id <> ?', n, userId, exceptId ?? '');
  if (!taken(name)) return name;
  for (let i = 2; i < 1000; i++) {
    const n = `${name.slice(0, NAME_MAX - 6)}（${i}）`;
    if (!taken(n)) return n;
  }
  return `${name.slice(0, NAME_MAX - 10)}（${Date.now() % 100000}）`;
}

export function deleteTemplate(userId: string, id: string) {
  return run('DELETE FROM user_templates WHERE id = ? AND user_id = ?', id, userId).changes > 0;
}

/** Custom workflows the agent builds / modifies go into the template library automatically (at least 2 nodes count as a "flow"; canvases from applied templates are not saved again). */
export function autoSaveFromWorkflow(userId: string, workflowId: string, name: string, description: string, graph: WorkflowGraph) {
  if (graph.nodes.length < 2) return null;
  try {
    return saveTemplate(userId, {
      name: name || ll(userIdLang(userId), 'Agent 工作流', 'Agent workflow'),
      description,
      graph,
      sourceWorkflowId: workflowId,
    });
  } catch {
    return null; // e.g. limit reached: does not affect saving the workflow itself
  }
}

/** After any canvas change (auto-save), sync the template saved from this canvas (update existing only, never create). */
export function syncTemplateFromWorkflow(userId: string, workflowId: string, name: string, graph: WorkflowGraph) {
  const r = get<Row>('SELECT * FROM user_templates WHERE source_workflow_id = ? AND user_id = ?', workflowId, userId);
  if (!r || !graph.nodes.length) return null;
  const clash = get<Row>('SELECT id FROM user_templates WHERE name = ? AND user_id = ? AND id <> ?', name, userId, r.id);
  run(
    'UPDATE user_templates SET name = ?, graph_json = ?, updated_at = ? WHERE id = ?',
    clash || !name.trim() ? r.name : name.trim().slice(0, NAME_MAX),
    JSON.stringify(templateGraph(graph)),
    now(),
    r.id,
  );
  return r.id;
}
