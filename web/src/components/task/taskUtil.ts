import { useEffect, useState } from 'react';
import type { Asset, Task } from '../../lib/api';
import { registerStrings } from '../../lib/i18n';

registerStrings({
  zh: {
    taskPage: {
      back: '任务',
      version: '第 {{n}} 版',
      versions: '版本',
      brief: '你的描述',
      steps: '步骤',
      logs: '日志',
      outputs: '产出',
      openCanvas: '打开画布',
      making: '制作中',
      queued: '排队中',
      waiting: '还没有可以预览的结果',
      failed: '没有做完',
      cancelled: '已取消',
      notFound: '找不到这个任务',
      elapsed: '已用 {{t}}',
      total: '共 {{t}}',
      render: '制作 {{t}}',
      wall: '从提需求到完成 {{t}}',
      agentStep: 'Agent 规划与写稿',
      agentStepSub: '从你发出需求到开始制作：理解需求、查资料、写文案和场景代码、准备素材',
      reused: '复用「{{title}}」，当时生成用了 {{t}}',
      reusedShort: '原 {{t}}',
    },
  },
  en: {
    taskPage: {
      back: 'Tasks',
      version: 'v{{n}}',
      versions: 'Versions',
      brief: 'Your brief',
      steps: 'Steps',
      logs: 'Logs',
      outputs: 'Outputs',
      openCanvas: 'Open canvas',
      making: 'In progress',
      queued: 'Queued',
      waiting: 'Nothing to preview yet',
      failed: 'Did not finish',
      cancelled: 'Cancelled',
      notFound: 'Task not found',
      elapsed: '{{t}} so far',
      total: '{{t}} in total',
      render: 'made in {{t}}',
      wall: '{{t}} from request to done',
      agentStep: 'Agent planning and writing',
      agentStepSub:
        'From your request to the start of the run: understanding it, research, writing the script and scene code, preparing media',
      reused: 'Reused from "{{title}}", which took {{t}} to make',
      reusedShort: 'took {{t}}',
    },
  },
});

/** Clock ticking every second while running, for elapsed time of in-progress nodes */
export function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

/**
 * The user's words: the brief / prompt / lyrics written on the graph (input nodes first); style tags only from a style input.
 * A param with an edge into the same-named input is not what ran (the engine takes the wired value), so it is skipped.
 */
export function briefOf(task: Task) {
  const nodes = [...task.graph.nodes].sort((a, b) => Number(!a.type.startsWith('input.')) - Number(!b.type.startsWith('input.')));
  const wired = new Set(task.graph.edges.map((e) => `${e.target}\0${e.targetHandle}`));
  for (const k of ['brief', 'prompt', 'text', 'narration', 'lyrics'])
    for (const n of nodes) {
      if (wired.has(`${n.id}\0${k}`)) continue;
      const v = n.data?.params?.[k];
      if (typeof v === 'string' && v.trim()) return v.trim();
    }
  const style = nodes.find((n) => n.type === 'input.style')?.data?.params?.style;
  return typeof style === 'string' ? style.trim() : '';
}

/** Progress-only messages ("rendering", "downloading 5.7 MB") are stale once a step is done */
export const PROGRESS_STAGES = new Set([
  'downloading',
  'rendering',
  'running',
  'queued',
  'submitting',
  'denoising',
  'uploading',
  'waiting_resource',
]);

/** Final results first: assets of nodes nothing else consumes (the film, the saved song), then by kind, newest first */
export function orderAssets(task: Task, media: Asset[]) {
  const consumed = new Set(task.graph.edges.map((e) => e.source));
  const rank = (a: Asset) => (a.nodeId && !consumed.has(a.nodeId) ? 0 : 1);
  const kind = (a: Asset) => ['video', 'image', 'audio'].indexOf(a.kind);
  return [...media].sort((a, b) => rank(a) - rank(b) || kind(a) - kind(b) || b.createdAt - a.createdAt);
}
