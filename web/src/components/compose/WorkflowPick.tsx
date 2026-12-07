import { useState } from 'react';
import { Input, Modal, Segmented } from 'antd';
import { ApartmentOutlined, CloseOutlined, RightOutlined, SearchOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import dayjs from 'dayjs';
import { useTasks, useTemplates, useWorkflows } from '../../lib/hooks';
import { pick, registerStrings } from '../../lib/i18n';
import { thumbUrl, type Task, type Template, type Workflow } from '../../lib/api';
import { defaultWorkflowCover } from '@kiloframe/shared';

registerStrings({
  zh: {
    wfpick: {
      label: '从工作流开始',
      hint: '选一个模板，或沿用你某个作品的工作流，描述只要写这次不一样的地方',
      all: '全部',
      templates: '模板',
      mine: '我的作品的工作流',
      works: '{{n}} 个版本 · 最近 {{at}}',
      search: '搜索工作流',
      based: '基于：{{name}}',
      none: '没有找到',
      missing: '需要先部署：{{what}}',
      ask: '\n\n【基于工作流】在画布「{{name}}」（工作流 {{id}}）上做：先用 get_workflow 读它，按上面的描述填好输入参数，需要时调整节点，再运行；不要另起一个新画布。',
    },
  },
  en: {
    wfpick: {
      label: 'Start from a workflow',
      hint: 'Pick a template or reuse the workflow of one of your works; the brief only needs what is different this time',
      all: 'All',
      templates: 'Templates',
      mine: 'From my works',
      works: '{{n}} versions · last {{at}}',
      search: 'Search workflows',
      based: 'Based on: {{name}}',
      none: 'Nothing found',
      missing: 'Needs a deployment first: {{what}}',
      ask: '\n\n[Based on a workflow] Work on the canvas "{{name}}" (workflow {{id}}): read it with get_workflow, fill its inputs from the brief above, adjust nodes if needed, then run it; do not start a new canvas.',
    },
  },
});

export type WorkflowBase = { kind: 'template' | 'workflow'; id: string; name: string };

/** The workflow a creation starts from: shown as a chip in the composer, removable */
export function WorkflowBaseChip({ base, onClear }: { base: WorkflowBase; onClear(): void }) {
  const { t } = useTranslation();
  return (
    <span className="kf-wfbase">
      <ApartmentOutlined />
      {t('ui.wfpick.based', { name: base.name })}
      <button type="button" aria-label="remove" onClick={onClear}>
        <CloseOutlined />
      </button>
    </span>
  );
}

/** A work's cover: its final picture (the film, else a video or image it made); the default cover when it has none */
function workCover(r: Task) {
  const outs = Object.entries(r.nodeStates ?? {}).flatMap(([nid, st]) =>
    Object.values(st?.outputs ?? {}).map((o) => ({ nid, o: o as { assetId?: string; kind?: string } })),
  );
  const film = r.graph.nodes.find((n) => n.type === 'edit.compose')?.id;
  const media = (x: { o: { assetId?: string; kind?: string } }) => !!x.o?.assetId && (x.o.kind === 'video' || x.o.kind === 'image');
  const pickIt = outs.find((x) => x.nid === film && media(x)) ?? outs.find(media);
  if (pickIt?.o.assetId) return thumbUrl({ id: pickIt.o.assetId });
  const types = r.graph.nodes.map((n) => n.type);
  const modules = [
    r.module ?? (types.some((x) => x.startsWith('music.')) ? 'music' : types.some((x) => x.startsWith('image.')) ? 'image' : 'video'),
  ];
  return defaultWorkflowCover({ modules });
}

function Cover({ url }: { url?: string | null }) {
  return <span className="kf-wfpick-cover">{url ? <img src={url} alt="" loading="lazy" /> : <ApartmentOutlined />}</span>;
}

/**
 * A quiet row under the composer: a few templates and recent workflows to start from (like choosing a template),
 * and "All" for the full list. Picking one simplifies the brief: the agent fills that workflow in.
 */
export function WorkflowPick({ value, onPick }: { value: WorkflowBase | null; onPick(b: WorkflowBase): void }) {
  const { t } = useTranslation();
  const { data: allTemplates = [] } = useTemplates();
  const { data: allWorkflows = [] } = useWorkflows();
  const { data: runs = [] } = useTasks({ status: 'succeeded', limit: 300 });
  // Templates are the built-in ones only; "my workflows" are the workflows behind finished works
  const templates = allTemplates.filter((tp) => !tp.custom);
  const worked = new Map<string, { n: number; last: number; cover: string }>();
  for (const r of runs)
    if (r.workflowId) {
      const w = worked.get(r.workflowId) ?? { n: 0, last: 0, cover: '' };
      const newest = r.createdAt >= w.last;
      worked.set(r.workflowId, { n: w.n + 1, last: Math.max(w.last, r.createdAt), cover: newest ? workCover(r) : w.cover });
    }
  const workflows = allWorkflows.filter((w) => worked.has(w.id));
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'templates' | 'mine'>('templates');
  const [q, setQ] = useState('');
  const recent = [...workflows].sort((a, b) => (worked.get(b.id)?.last ?? 0) - (worked.get(a.id)?.last ?? 0));
  const tplBase = (tp: Template): WorkflowBase => ({ kind: 'template', id: tp.id, name: pick(tp.name) });
  const wfBase = (w: Workflow): WorkflowBase => ({ kind: 'workflow', id: w.id, name: w.name });
  // On the page: templates only (built-in first, then saved ones), with their covers; own workflows are under "All"
  const quick = templates.filter((tp) => !tp.missing?.length).slice(0, 11);
  if (!quick.length && !workflows.length) return null;
  const match = (s: string) => !q.trim() || s.toLowerCase().includes(q.trim().toLowerCase());
  const choose = (b: WorkflowBase) => {
    onPick(b);
    setOpen(false);
  };
  return (
    <div className="kf-wfpick" aria-label={t('ui.wfpick.label')}>
      <span className="kf-wfpick-label">{t('ui.wfpick.label')}</span>
      <div className="kf-wfpick-row">
        {quick.map((tp) => (
          <button
            key={tp.id}
            type="button"
            className={`kf-wfpick-card${value?.id === tp.id ? ' is-on' : ''}`}
            onClick={() => onPick(tplBase(tp))}
            title={pick(tp.description)}
          >
            <Cover url={tp.coverUrl} />
            <span className="kf-wfpick-name">{pick(tp.name)}</span>
          </button>
        ))}
        <button type="button" className="kf-wfpick-card is-all" onClick={() => setOpen(true)}>
          <span className="kf-wfpick-cover">
            <RightOutlined />
          </span>
          <span className="kf-wfpick-name">
            {t('ui.wfpick.all')} · {templates.length + workflows.length}
          </span>
        </button>
      </div>
      <Modal
        open={open}
        onCancel={() => setOpen(false)}
        footer={null}
        centered
        width="min(1440px, calc(100vw - 96px))"
        title={t('ui.wfpick.label')}
        className="kf-wfpick-modal"
      >
        <p className="kf-wfpick-hint">{t('ui.wfpick.hint')}</p>
        <Segmented
          block
          value={tab}
          onChange={(v) => setTab(v as typeof tab)}
          options={[
            { value: 'templates', label: `${t('ui.wfpick.templates')} ${templates.length}` },
            { value: 'mine', label: `${t('ui.wfpick.mine')} ${workflows.length}` },
          ]}
        />
        <Input
          allowClear
          prefix={<SearchOutlined />}
          placeholder={t('ui.wfpick.search')}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          style={{ margin: '12px 0' }}
        />
        <ul className="kf-wfpick-list is-grid">
          {tab === 'templates'
            ? templates
                .filter((tp) => match(`${pick(tp.name)} ${pick(tp.description)}`))
                .map((tp) => (
                  <li key={tp.id}>
                    <button type="button" onClick={() => choose(tplBase(tp))} disabled={!!tp.missing?.length}>
                      <Cover url={tp.coverUrl} />
                      <span className="kf-wfpick-text">
                        <strong>{pick(tp.name)}</strong>
                        <span>{pick(tp.description)}</span>
                        {!!tp.missing?.length && (
                          <em>{t('ui.wfpick.missing', { what: tp.missing.map((m) => pick(m.title)).join('、') })}</em>
                        )}
                      </span>
                    </button>
                  </li>
                ))
            : recent
                .filter((w) => match(`${w.name} ${w.description ?? ''}`))
                .map((w) => (
                  <li key={w.id}>
                    <button type="button" onClick={() => choose(wfBase(w))}>
                      <Cover url={worked.get(w.id)?.cover} />
                      <span className="kf-wfpick-text">
                        <strong>{w.name}</strong>
                        {w.description && <span>{w.description}</span>}
                        <span className="kf-wfpick-meta">
                          {t('ui.wfpick.works', { n: worked.get(w.id)?.n ?? 0, at: dayjs(worked.get(w.id)?.last).format('MM-DD HH:mm') })}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
        </ul>
      </Modal>
    </div>
  );
}
