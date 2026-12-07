/**
 * Pluggable model catalog: the built-in catalog (shared) only holds permissively licensed models that can ship with the sample;
 * users' own models live in YAML and are merged in at startup.
 *
 *   Reads <repo root>/config/models.local.yaml by default (git-ignored, never committed)
 *   or one or more comma-separated files from KILOFRAME_MODELS_FILE (legacy name MUSE_MODELS_FILE)
 *
 * See config/models.example.yaml for the format. Local models must declare a license; the UI asks users to verify it themselves.
 */
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import {
  CAPABILITIES,
  MODULES,
  registerModels,
  type EndpointProfile,
  type ImageModelPreset,
  type ModelCatalogExtension,
  type ModelGuide,
  type ModelVariant,
} from '@kiloframe/shared';
import { ROOT_DIR, envVar } from './config.ts';

export const MODEL_FILES = (envVar('MODELS_FILE') ?? path.join(ROOT_DIR, 'config', 'models.local.yaml'))
  .split(',')
  .map((f) => f.trim())
  .filter(Boolean)
  .map((f) => path.resolve(ROOT_DIR, f));

export interface LoadReport {
  file: string;
  profiles: string[];
  variants: string[];
  imageModels: string[];
  guides: string[];
  warnings: string[];
}

const MODULE_IDS = new Set(MODULES.map((m) => m.id));
/** Image flavors (the flavor in sagemaker/infra/build_image.py). */
// Built-in images + extension images (sagemaker/extensions/) + pre-rename legacy names (h3-sdcpp -> video ...)
// Built-in images, their pre-rename aliases, and any extension image (sagemaker/extensions/*/flavors.py) by name
const FLAVORS = new Set(['image', 'video', 'video-plus', 'avatar', 'music', 'h3-sdcpp', 'h3-sdcpp-plus']);
const EXTENSION_FLAVOR_RE = /^[a-z][a-z0-9-]{1,40}$/;
const isFlavor = (f: unknown) => typeof f === 'string' && (FLAVORS.has(f) || EXTENSION_FLAVOR_RE.test(f));
const KEY_RE = /^[a-z0-9][a-z0-9-]{0,60}$/;
const REQUIRED: (keyof ModelVariant)[] = ['id', 'module', 'family', 'model', 'title', 'note', 'vramGB', 'gpus', 'ramGB', 'quality'];

/** Validate and normalise one YAML document; invalid entries are skipped with a reason (one bad entry must not break startup). */
export function parseCatalog(text: string, file = '<inline>'): { ext: ModelCatalogExtension; report: LoadReport } {
  const report: LoadReport = { file, profiles: [], variants: [], imageModels: [], guides: [], warnings: [] };
  const doc = (YAML.parse(text) ?? {}) as { profiles?: unknown; variants?: unknown; imageModels?: unknown; guides?: unknown };
  // Profiles: tags may only be capabilities the image actually has inference code for.
  const profiles: EndpointProfile[] = [];
  for (const [i, raw] of (Array.isArray(doc.profiles) ? doc.profiles : []).entries()) {
    const p = raw as EndpointProfile;
    const bad = (msg: string) => report.warnings.push(`profiles[${i}] ${p?.id ?? ''}: ${msg}; skipped`);
    if (!p?.id || !p.module || !p.title || !Array.isArray(p.capabilities) || !p.capabilities.length) {
      bad('id, module, title and capabilities are required');
      continue;
    }
    if (!MODULE_IDS.has(p.module)) {
      bad(`module must be ${[...MODULE_IDS].join(' / ')}`);
      continue;
    }
    const unknown = p.capabilities.filter((c) => !CAPABILITIES.includes(c));
    if (unknown.length) {
      bad(`unknown capabilities ${unknown.join(', ')} (allowed: ${CAPABILITIES.join(', ')})`);
      continue;
    }
    if (p.flavor && !isFlavor(p.flavor)) {
      bad(`flavor must be ${[...FLAVORS].join(' / ')}`);
      continue;
    }
    profiles.push({ ...p, note: p.note ?? { zh: '', en: '' }, available: p.available ?? true, source: 'local' });
    report.profiles.push(p.id);
  }
  const variants: ModelVariant[] = [];
  for (const [i, raw] of (Array.isArray(doc.variants) ? doc.variants : []).entries()) {
    const v = raw as ModelVariant;
    const missing = REQUIRED.filter((k) => v?.[k] === undefined || v?.[k] === null || v?.[k] === '');
    if (missing.length) {
      report.warnings.push(`variants[${i}] ${v?.id ?? ''}: missing fields ${missing.join(', ')}; skipped`);
      continue;
    }
    if (!MODULE_IDS.has(v.module)) {
      report.warnings.push(`variants[${i}] ${v.id}: module must be ${[...MODULE_IDS].join(' / ')}; skipped`);
      continue;
    }
    if (v.deploy && (!isFlavor(v.deploy.flavor) || !KEY_RE.test(v.deploy.weightsKey ?? ''))) {
      report.warnings.push(`variants[${i}] ${v.id}: invalid deploy.flavor / deploy.weightsKey; skipped`);
      continue;
    }
    if (v.weights && (!Array.isArray(v.weights.sources) || !v.weights.sources.length || v.weights.sources.some((x) => !x?.repo))) {
      report.warnings.push(`variants[${i}] ${v.id}: weights.sources needs at least one { repo }; skipped`);
      continue;
    }
    if (v.capabilities && (!Array.isArray(v.capabilities) || v.capabilities.some((c) => !CAPABILITIES.includes(c)))) {
      report.warnings.push(`variants[${i}] ${v.id}: capabilities must be chosen from ${CAPABILITIES.join(', ')}; skipped`);
      continue;
    }
    if (!v.license?.id) report.warnings.push(`variants[${i}] ${v.id}: no license given; please add the license of the model weights`);
    if (v.weights && !v.deploy) report.warnings.push(`variants[${i}] ${v.id}: when weights is set, also set deploy (flavor + weightsKey)`);
    for (const src of v.weights?.sources ?? [])
      if (!src.revision || !/^[0-9a-f]{40}$/.test(src.revision))
        report.warnings.push(`variants[${i}] ${v.id}: ${src.repo} has no pinned 40-char revision; each deploy may get different weights`);
    variants.push({ ...v, deployArgs: v.deployArgs ?? [], source: 'local' });
    report.variants.push(v.id);
  }
  const imageModels: ImageModelPreset[] = [];
  for (const [i, raw] of (Array.isArray(doc.imageModels) ? doc.imageModels : []).entries()) {
    const m = raw as ImageModelPreset;
    if (!m?.id || !m.name) {
      report.warnings.push(`imageModels[${i}]: missing id / name; skipped`);
      continue;
    }
    imageModels.push({
      ...m,
      steps: m.steps ?? 30,
      guidance: m.guidance ?? null,
      maxEdge: m.maxEdge ?? 1536,
      supportsEdit: m.supportsEdit ?? false,
      note: m.note ?? { zh: '', en: '' },
      license: m.license ?? '',
      source: 'local',
    });
    report.imageModels.push(m.id);
  }
  const guides: ModelGuide[] = [];
  for (const [i, raw] of (Array.isArray(doc.guides) ? doc.guides : []).entries()) {
    const g = raw as ModelGuide;
    if (!g?.family || !g.module || !MODULE_IDS.has(g.module) || !g.title) {
      report.warnings.push(`guides[${i}]: family, module and title are required; skipped`);
      continue;
    }
    for (const f of [g.director?.file, g.director?.refFile])
      if (f && (path.isAbsolute(f) || f.split(/[\\/]/).includes('..')))
        report.warnings.push(`guides[${i}] ${g.family}: the director file path must be relative to the repo root and must not contain ..`);
    guides.push({ ...g, text: g.text ?? '', source: 'local' });
    report.guides.push(g.family);
  }
  return { ext: { profiles, variants, imageModels, guides }, report };
}

/** Called at startup: read all config files and merge them into the catalog; does nothing when no file exists (the public default). */
export function loadModelConfig(files = MODEL_FILES): LoadReport[] {
  const reports: LoadReport[] = [];
  for (const file of files) {
    if (!fs.existsSync(file)) continue;
    try {
      const { ext, report } = parseCatalog(fs.readFileSync(file, 'utf8'), file);
      registerModels(ext);
      reports.push(report);
    } catch (e) {
      reports.push({ file, profiles: [], variants: [], imageModels: [], guides: [], warnings: [`cannot parse: ${(e as Error).message}`] });
    }
  }
  return reports;
}

export const MODEL_CONFIG_REPORTS = loadModelConfig();
for (const r of MODEL_CONFIG_REPORTS) {
  console.log(
    `  Local model config ${path.relative(ROOT_DIR, r.file)}: ${r.profiles.length} profile(s), ${r.variants.length} deploy version(s), ${r.imageModels.length} image model(s)`,
  );
  for (const w of r.warnings) console.warn(`    ⚠ ${w}`);
}
