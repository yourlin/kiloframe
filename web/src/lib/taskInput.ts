import { useEffect } from 'react';
import { useLocation, useSearchParams } from 'react-router';
import { App as AntApp, type FormInstance } from 'antd';
import { useTranslation } from 'react-i18next';
import type { ModuleKind } from '@kiloframe/shared';
import { api, type Task } from './api';

/**
 * Restore the original creative inputs from a task's workflow graph. Module pages write every input into node params on submit,
 * so past works (including failed / running tasks) can be viewed and reused without relying on output files.
 */
export interface TaskInput {
  module: ModuleKind;
  title: string;
  /** Values that can be passed straight to the module form's setFieldsValue */
  values: Record<string, unknown>;
}

const nodeOf = (task: Task, id: string) => task.graph?.nodes?.find((n) => n.id === id);
const paramsOf = (task: Task, id: string) => (nodeOf(task, id)?.data?.params ?? {}) as Record<string, any>;
const typeOf = (task: Task, type: string) => task.graph?.nodes?.find((n) => n.type === type);

export function taskInput(task: Task): TaskInput | null {
  const mod = task.module;
  if (mod !== 'music' && mod !== 'image' && mod !== 'video') return null;
  const out = paramsOf(task, 'out');
  const title = String(out.name ?? task.title ?? '');
  if (mod === 'music') {
    const gen = nodeOf(task, 'gen');
    const g = (gen?.data?.params ?? {}) as Record<string, any>;
    const style = String((typeOf(task, 'input.style')?.data?.params as any)?.style ?? '');
    return {
      module: mod,
      title,
      values: {
        title,
        style: style
          .split(/[,，]/)
          .map((s) => s.trim())
          .filter(Boolean),
        lyrics: String((typeOf(task, 'input.lyrics')?.data?.params as any)?.lyrics ?? ''),
        abc: (typeOf(task, 'input.abc')?.data?.params as any)?.abc ?? undefined,
        cot: g.cot ?? 'full',
        seed: g.seed,
        duration_seconds: Number(g.duration_seconds) || 0,
        output_format: g.output_format ?? 'flac',
        cfg_scale: typeof g.cfg_scale === 'number' ? g.cfg_scale : undefined,
        abc_sampling: g.abc_sampling ?? {},
        semantic_sampling: g.semantic_sampling ?? {},
        plan_only: gen?.type === 'music.plan',
      },
    };
  }
  const g = paramsOf(task, 'gen');
  if (mod === 'image') {
    return {
      module: mod,
      title,
      values: {
        title,
        prompt: g.prompt ?? '',
        model_id: g.model_id,
        aspect: g.aspect,
        long_edge: Number(g.long_edge) || undefined,
        num_images: g.num_images,
        seed: g.seed,
        negative_prompt: g.negative_prompt || undefined,
        steps: g.steps ?? 0,
        guidance_scale: typeof g.guidance_scale === 'number' ? g.guidance_scale : undefined,
        editAssetId: paramsOf(task, 'src').assetId ?? null,
      },
    };
  }
  return {
    module: mod,
    title,
    values: {
      title,
      prompt: g.prompt ?? '',
      task: g.task ?? 'auto',
      duration_seconds: g.duration_seconds,
      aspect_ratio: g.aspect_ratio,
      seed: g.seed,
      firstFrameAssetId: paramsOf(task, 'first_frame').assetId ?? null,
      lastFrameAssetId: paramsOf(task, 'last_frame').assetId ?? null,
      refImageAssetId: paramsOf(task, 'ref_image').assetId ?? null,
      refVideoAssetId: paramsOf(task, 'ref_video').assetId ?? null,
      refAudioAssetId: paramsOf(task, 'ref_audio').assetId ?? null,
    },
  };
}

/** Module page: /music?from=<taskId> → refill the form with that work's original inputs */
export function useReuseFromTask(module: ModuleKind, form: FormInstance) {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const creativeBrief = (location.state as { creativeBrief?: string } | null)?.creativeBrief;
  useEffect(() => {
    if (!creativeBrief) return;
    form.setFieldsValue(module === 'music' ? { title: creativeBrief } : { prompt: creativeBrief });
  }, [creativeBrief, form, module]);
  const { message } = AntApp.useApp();
  const { t } = useTranslation();
  const from = params.get('from');
  useEffect(() => {
    if (!from) return;
    let alive = true;
    api<{ task: Task }>(`/api/tasks/${from}`)
      .then(({ task }) => {
        if (!alive) return;
        const input = taskInput(task);
        if (input?.module !== module) return;
        const clean = Object.fromEntries(Object.entries(input.values).filter(([, v]) => v !== undefined));
        form.setFieldsValue(clean);
        message.success(t('ui.works.reused', { title: input.title || task.title }));
      })
      .catch((e) => message.error((e as Error).message))
      .finally(() => {
        params.delete('from');
        setParams(params, { replace: true });
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from]);
}
