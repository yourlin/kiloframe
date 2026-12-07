/**
 * User templates: save a canvas (built by the user, or by the agent in a chat) into the template library for one-click reuse in any project.
 * Same shape as the built-in TEMPLATES, with ids starting with "u:" and category = 'mine'; visible only to their creator.
 */
import type { ModuleKind, WorkflowGraph } from '@kiloframe/shared';
import { NODE_TYPES, defaultWorkflowCover } from '@kiloframe/shared';
import { repo, json, now, uid, type UserTemplateRow as Row } from './repo/index.ts';
import { templatesFor, type Template, type WizardField } from './templates.ts';
import { ll, userIdLang } from './lang.ts';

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

export const userTemplates = async (userId: string) => (await repo.userTemplates.listByUser(userId)).map(view);

/** Built-in templates follow the account language (sample copy / prompts on the canvas follow it); English when no language was chosen. */
export function templateLang(userId: string): Promise<'zh' | 'en'> {
  return userIdLang(userId);
}

/** Built-in + own templates (own ones first). */
export const allTemplates = async (userId: string): Promise<Template[]> => {
  const overrides = new Map((await repo.templateCovers.listByUser(userId)).map((row) => [row.template_id, row.cover_url]));
  return [
    ...(await userTemplates(userId)),
    ...templatesFor(await templateLang(userId)).map((template) => ({
      ...template,
      coverUrl: overrides.get(template.id) ?? defaultWorkflowCover(template),
    })),
  ];
};

export async function findTemplate(userId: string, id: string): Promise<Template | undefined> {
  if (id.startsWith('u:')) {
    const r = await repo.userTemplates.get(id);
    return r && r.user_id === userId ? view(r) : undefined;
  }
  return (await allTemplates(userId)).find((t) => t.id === id);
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
export async function saveTemplate(
  userId: string,
  body: { id?: string; name?: string; description?: string; icon?: string; graph: WorkflowGraph; sourceWorkflowId?: string },
): Promise<string> {
  const name = String(body.name ?? '')
    .trim()
    .slice(0, NAME_MAX);
  if (!name) throw new TemplateError(400, 'template name is required');
  if (!body.graph?.nodes?.length) throw new TemplateError(400, 'template needs at least one node');
  const graph = JSON.stringify(templateGraph(body.graph));
  const description = String(body.description ?? '').slice(0, DESC_MAX);
  const icon = String(body.icon ?? '').slice(0, 8);
  // Unique names, the per-user limit and "one template per source canvas" are checked by the repository in the same
  // step as the write (two saves at once, on any instance, cannot both take a name or the last place)
  for (let round = 0; round < 3; round++) {
    const mine = await repo.userTemplates.listByUser(userId);
    // Only "the same template" (id) or "the same source canvas" updates an existing template; a canvas opened from a template is new,
    // and its name may equal the original's, but a name clash must never overwrite the original -> on a clash, save a copy with an auto-numbered name
    const existing = body.id
      ? mine.find((r) => r.id === body.id)
      : body.sourceWorkflowId
        ? mine.find((r) => r.source_workflow_id === body.sourceWorkflowId)
        : undefined;
    if (body.id && !existing) throw new TemplateError(404, 'template not found');
    if (existing) {
      const stored = await repo.userTemplates.updateUnique(
        existing.id,
        {
          name,
          description: description || existing.description,
          icon: icon || existing.icon,
          graph_json: graph,
          source_workflow_id: body.sourceWorkflowId ?? existing.source_workflow_id,
          updated_at: now(),
        },
        { nameMax: NAME_MAX },
      );
      if (stored === undefined) throw new TemplateError(404, 'template not found');
      return existing.id;
    }
    const made = await repo.userTemplates.createUnique(
      {
        id: `u:${uid()}`,
        user_id: userId,
        name,
        description,
        icon,
        graph_json: graph,
        source_workflow_id: body.sourceWorkflowId ?? null,
        cover_url: null,
        created_at: now(),
        updated_at: now(),
      },
      { max: MAX_PER_USER, nameMax: NAME_MAX },
    );
    if (made === 'limit') throw new TemplateError(400, `template limit reached (${MAX_PER_USER})`);
    if ('id' in made) return made.id;
    // Another save of the same canvas made its template first: update that one
    body = { ...body, id: made.existing };
  }
  throw new TemplateError(409, 'template changed while saving, try again');
}

export async function deleteTemplate(userId: string, id: string) {
  return repo.userTemplates.delete(id, userId);
}

/** Custom workflows the agent builds / modifies go into the template library automatically (at least 2 nodes count as a "flow"; canvases from applied templates are not saved again). */
export async function autoSaveFromWorkflow(userId: string, workflowId: string, name: string, description: string, graph: WorkflowGraph) {
  if (graph.nodes.length < 2) return null;
  try {
    return await saveTemplate(userId, {
      name: name || ll(await userIdLang(userId), 'Agent 工作流', 'Agent workflow'),
      description,
      graph,
      sourceWorkflowId: workflowId,
    });
  } catch {
    return null; // e.g. limit reached: does not affect saving the workflow itself
  }
}

/** After any canvas change (auto-save), sync the template saved from this canvas (update existing only, never create). */
export async function syncTemplateFromWorkflow(
  userId: string,
  workflowId: string,
  name: string,
  graph: WorkflowGraph,
): Promise<string | null> {
  const r = (await repo.userTemplates.listByUser(userId)).find((x) => x.source_workflow_id === workflowId);
  if (!r || !graph.nodes.length) return null;
  // A name another template has keeps the old name (no numbered copy on every autosave)
  const stored = await repo.userTemplates.updateUnique(
    r.id,
    {
      ...(name.trim() ? { name: name.trim().slice(0, NAME_MAX) } : {}),
      graph_json: JSON.stringify(templateGraph(graph)),
      updated_at: now(),
    },
    { nameMax: NAME_MAX, keepNameOnClash: true },
  );
  return stored === undefined ? null : r.id;
}
