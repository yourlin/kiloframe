import { useMemo, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { FeedbackAnalysis, useProjectFeedback } from '../components/works/Feedback';
import { App as AntApp, Button, Input, Popconfirm, Segmented, Select, Skeleton, Space } from 'antd';
import { useQueryClient } from '@tanstack/react-query';
import {
  PlusOutlined,
  PictureOutlined,
  CaretRightFilled,
  CustomerServiceFilled,
  PictureFilled,
  SearchOutlined,
  VideoCameraFilled,
  DislikeFilled,
  DislikeOutlined,
  DeleteOutlined,
  CheckOutlined,
  CheckSquareOutlined,
} from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import dayjs from 'dayjs';
import type { ModuleKind } from '@kiloframe/shared';
import { api, thumbUrl, type Asset, type Task } from '../lib/api';
import { registerStrings } from '../lib/i18n';

registerStrings({
  zh: {
    wsel: {
      start: '选择',
      done: '完成',
      cancel: '取消',
      count: '已选 {{n}} 个作品',
      all: '全选',
      none: '全不选',
      confirm: '删除选中的 {{n}} 个作品（含全部版本）？',
      deleted: '已删除 {{n}} 个作品',
      skipped: '{{n}} 个作品还在制作中，没有删除',
    },
    wdel: {
      title: '删除这个作品？',
      many: '删除这个作品的全部 {{n}} 个版本？',
      sub: '作品记录会删除，生成的文件仍保留在素材库',
      ok: '删除',
      done: '已删除',
      active: '还有版本在制作中，先取消再删除',
      label: '删除作品',
    },
  },
  en: {
    wsel: {
      start: 'Select',
      done: 'Done',
      cancel: 'Cancel',
      count: '{{n}} selected',
      all: 'Select all',
      none: 'Select none',
      confirm: 'Delete the {{n}} selected works (every version)?',
      deleted: '{{n}} works deleted',
      skipped: '{{n}} works are still being made and were not deleted',
    },
    wdel: {
      title: 'Delete this work?',
      many: 'Delete all {{n}} versions of this work?',
      sub: 'The work goes; its files stay in the library',
      ok: 'Delete',
      done: 'Deleted',
      active: 'A version is still being made: cancel it first',
      label: 'Delete work',
    },
  },
});
import { HoverVideo } from '../components/HoverVideo';
import { useAssets, useTasks, useWorkflows } from '../lib/hooks';
import { viewPath, wizardView } from '../lib/viewPref';
import { taskInput } from '../lib/taskInput';
import { PageHead } from '../components/PageHead';
import { PageToolbar, CollectionEmpty } from '../components/PageElements';
import '../components/works/strings';
import { StarBadge } from '../components/works/Stars';
import { useRatings } from '../components/works/ratings';

type ModFilter = 'all' | ModuleKind;
type StatusFilter = 'active' | 'done' | 'failed' | 'all' | 'down';
const STATUS_FILTERS: StatusFilter[] = ['active', 'done', 'failed', 'all', 'down'];

/** Stable hue shift derived from the title so each record sleeve looks slightly different */
const hueOf = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7);

/** Works: browse all generated works by module; open one to see its inputs, download files, reuse params */
export default function Works() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const mod = (params.get('module') as ModFilter) || 'all';
  const openId = params.get('work');
  // Works and runs are one list: in progress / finished / failed / everything (the old task list); ?status= keeps it in the URL
  const qStatus = params.get('status') as StatusFilter | null;
  // Default: everything (in progress, waiting for approval and failed runs too), so a work just started is not hidden
  const status: StatusFilter = qStatus && STATUS_FILTERS.includes(qStatus) ? qStatus : 'all';
  const setStatus = (v: StatusFilter) => {
    const next = new URLSearchParams(params);
    if (v === 'all') next.delete('status');
    else next.set('status', v);
    setParams(next, { replace: true });
  };
  // Drafts: works with a chat in the last two weeks (the cut-off is taken once, not on every render)
  const [draftSince] = useState(() => Date.now() - 14 * 86400_000);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('newest');
  // Multi-module workflow tasks (module = workflow) count as works too, classified by output media, so filter by output below rather than by module here
  const { data: tasks, isLoading } = useTasks({ limit: 300 });
  const { data: workflows = [] } = useWorkflows();
  const { data: assets } = useAssets();
  const { data: ratings } = useProjectFeedback();
  const [showFb, setShowFb] = useState(false);
  // U12: star filter (any = no filter; unrated = not rated; number = at least n stars)
  const [stars, setStars] = useState<string>('any');
  const { data: starMap } = useRatings();
  const starsOf = (id: string) => starMap?.get(`task:${id}`) ?? 0;

  const byTask = useMemo(() => {
    const m = new Map<string, Asset[]>();
    for (const a of assets ?? [])
      if (a.taskId && ['audio', 'image', 'video'].includes(a.kind)) m.set(a.taskId, [...(m.get(a.taskId) ?? []), a]);
    return m;
  }, [assets]);

  const isActive = (x: Task) => x.status === 'running' || x.status === 'queued';
  const isFailed = (x: Task) => x.status === 'failed' || x.status === 'cancelled';
  // Runs still going (or failed) have no media yet: their kind comes from what the graph makes
  const kindOf = (x: Task) => workModule(x, byTask.get(x.id)) ?? (x.status === 'succeeded' ? null : graphModule(x));
  const list = (tasks ?? [])
    .filter((x) => !!kindOf(x))
    .filter((x) => mod === 'all' || kindOf(x) === mod)
    .filter((x) =>
      status === 'done'
        ? x.status === 'succeeded'
        : status === 'active'
          ? isActive(x)
          : status === 'failed'
            ? isFailed(x)
            : status === 'down'
              ? ratings?.get(x.id) === 'down'
              : true,
    )
    .filter((x) =>
      stars === 'any'
        ? true
        : stars === 'down'
          ? ratings?.get(x.id) === 'down'
          : stars === 'unrated'
            ? !starsOf(x.id)
            : starsOf(x.id) >= Number(stars),
    )
    .filter((x) => !q.trim() || `${x.title} ${JSON.stringify(taskInput(x)?.values ?? {})}`.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => (sort === 'newest' ? b.createdAt - a.createdAt : a.createdAt - b.createdAt));

  // Works started with the agent that have no run yet (being planned, waiting for approval, stopped before rendering)
  const ran = new Set((tasks ?? []).map((x) => x.workflowId).filter(Boolean));
  const drafts =
    (status === 'all' || status === 'active') && mod === 'all' && stars === 'any'
      ? workflows
          .filter((w) => w.chatAt && w.chatAt > draftSince && !ran.has(w.id))
          .filter((w) => !q.trim() || `${w.name} ${w.description}`.toLowerCase().includes(q.trim().toLowerCase()))
          .sort((a, b) => (b.chatAt ?? 0) - (a.chatAt ?? 0))
      : [];
  const activeN = (tasks ?? []).filter((x) => isActive(x) && !!kindOf(x)).length;
  const failedN = (tasks ?? []).filter((x) => isFailed(x) && !!kindOf(x)).length;

  // Batches: tasks of one batch collapse into a candidate-stack card that opens the pick page
  const nav = useNavigate();
  const entries: ({ kind: 'task'; task: Task; versions?: Task[] } | { kind: 'batch'; id: string; tasks: Task[] })[] = [];
  const batchSeen = new Map<string, { kind: 'batch'; id: string; tasks: Task[] }>();
  // Runs of one workflow are versions of one work (a film revised several times): one card, the newest run on top
  const versionSeen = new Map<string, { kind: 'task'; task: Task; versions: Task[] }>();
  for (const task of list) {
    if (task.workflowId && !task.batchId) {
      const g = versionSeen.get(task.workflowId);
      if (g) {
        g.versions.push(task);
        if (task.createdAt > g.task.createdAt) g.task = task;
        continue;
      }
      const ng = { kind: 'task' as const, task, versions: [task] };
      versionSeen.set(task.workflowId, ng);
      entries.push(ng);
      continue;
    }
    if (task.batchId) {
      const g = batchSeen.get(task.batchId);
      if (g) {
        g.tasks.push(task);
        continue;
      }
      const ng = { kind: 'batch' as const, id: task.batchId, tasks: [task] };
      batchSeen.set(task.batchId, ng);
      entries.push(ng);
    } else entries.push({ kind: 'task', task });
  }

  const setParam = (k: string, v: string | null) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    setParams(next, { replace: k === 'work' ? false : true });
  };

  // Select several works and delete them together
  const qcSel = useQueryClient();
  const { message: msgSel } = AntApp.useApp();
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [removing, setRemoving] = useState(false);
  const keyOf = (e: (typeof entries)[number]) => (e.kind === 'batch' ? e.id : e.task.id);
  const toggle = (k: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  const stopSelecting = () => {
    setSelecting(false);
    setSelected(new Set());
  };
  const removeSelected = async () => {
    setRemoving(true);
    let ok = 0;
    let busy = 0;
    for (const e of entries.filter((x) => selected.has(keyOf(x)))) {
      try {
        if (e.kind === 'batch' && e.tasks.length > 1) for (const x of e.tasks) await api(`/api/tasks/${x.id}`, { method: 'DELETE' });
        else await api(`/api/works/${e.kind === 'batch' ? e.tasks[0].id : e.task.id}`, { method: 'DELETE' });
        ok++;
      } catch {
        busy++;
      }
    }
    setRemoving(false);
    void qcSel.invalidateQueries({ queryKey: ['tasks'] });
    if (ok) msgSel.success(t('ui.wsel.deleted', { n: ok }));
    if (busy) msgSel.warning(t('ui.wsel.skipped', { n: busy }));
    stopSelecting();
  };
  // Old ?work=<id> links open the work page
  if (openId) return <Navigate to={`/works/${openId}`} replace />;
  return (
    <div className="collection-page works-page">
      <PageHead
        eyebrow={t('ui.works.eyebrow')}
        title={t('ui.works.title')}
        section={t('ui.refine.collection')}
        sub={t('ui.refine.worksSub')}
        extra={
          <Space>
            <Button type="text" icon={<DislikeOutlined />} onClick={() => setShowFb(true)}>
              {t('ui.fb.analysis')}
            </Button>
            <Button type="primary" icon={<PlusOutlined />} onClick={() => nav('/image')}>
              {t('ui.refine.newWork')}
            </Button>
          </Space>
        }
      />
      <PageToolbar
        label={t('ui.common.search')}
        aside={
          <>
            <span className="result-count">{t('ui.refine.results', { n: entries.length })}</span>
            <Button
              type={selecting ? 'primary' : 'text'}
              ghost={selecting}
              icon={<CheckSquareOutlined />}
              onClick={() => (selecting ? stopSelecting() : setSelecting(true))}
            >
              {selecting ? t('ui.wsel.done') : t('ui.wsel.start')}
            </Button>
            <Select
              variant="borderless"
              aria-label={t('ui.refine.newest')}
              value={sort}
              onChange={setSort}
              options={[
                { value: 'newest', label: t('ui.refine.newest') },
                { value: 'oldest', label: t('ui.refine.oldest') },
              ]}
            />
          </>
        }
      >
        <Segmented
          value={mod}
          onChange={(v) => setParam('module', v === 'all' ? null : String(v))}
          options={[
            { value: 'all', label: t('ui.works.all') },
            { value: 'music', label: t('ui.nav.music') },
            { value: 'image', label: t('ui.nav.image') },
            { value: 'video', label: t('ui.nav.video') },
          ]}
        />
        <Select
          aria-label={t('ui.works.statusLabel')}
          value={status === 'down' ? 'done' : status}
          onChange={(v) => setStatus(v as StatusFilter)}
          popupMatchSelectWidth={false}
          options={[
            { value: 'done', label: t('ui.works.done') },
            { value: 'active', label: `${t('ui.works.active')}${activeN ? ` · ${activeN}` : ''}` },
            { value: 'failed', label: `${t('ui.works.failed')}${failedN ? ` · ${failedN}` : ''}` },
            { value: 'all', label: t('ui.works.allStatus') },
          ]}
        />
        <Select
          aria-label={t('ui.stars.label')}
          value={status === 'down' ? 'down' : stars}
          onChange={(v) => {
            if (status === 'down') setStatus('done');
            setStars(v);
          }}
          popupMatchSelectWidth={false}
          options={[
            { value: 'any', label: t('ui.stars.any') },
            ...[5, 4, 3, 2, 1].map((n) => ({ value: String(n), label: n === 5 ? '★★★★★' : t('ui.stars.atLeast', { n }) })),
            { value: 'unrated', label: t('ui.stars.unrated') },
            { value: 'down', label: t('ui.fb.down') },
          ]}
        />
        <Input
          allowClear
          prefix={<SearchOutlined />}
          placeholder={t('ui.works.search')}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          style={{ width: 220 }}
        />
      </PageToolbar>
      {isLoading ? (
        <Skeleton active />
      ) : list.length === 0 && !drafts.length ? (
        <CollectionEmpty
          icon={<PictureOutlined />}
          title={t(q || mod !== 'all' || stars !== 'any' ? 'refine.noMatches' : 'refine.worksEmpty')}
          description={t(q || mod !== 'all' || stars !== 'any' ? 'refine.noMatchesSub' : 'refine.worksEmptySub')}
          action={t(q || mod !== 'all' || stars !== 'any' ? 'refine.reset' : 'refine.newWork')}
          onAction={() => {
            if (q || mod !== 'all' || stars !== 'any') {
              setQ('');
              setParam('module', null);
              setStatus('all');
              setStars('any');
            } else nav('/image');
          }}
        />
      ) : (
        <div className={`works-grid${selecting ? ' is-selecting' : ''}`}>
          {!selecting &&
            drafts.map((w) => (
              <div key={w.id} className="work-card-wrap">
                <button
                  type="button"
                  className="work-card is-video is-unfinished is-draft"
                  onClick={() => nav(viewPath(w.id, wizardView(w.graph)))}
                >
                  <div className="work-art">
                    <div className="work-placeholder mono">{(w.description || w.name).slice(0, 80)}</div>
                    <span className="work-status is-draft">{t('ui.works.draft')}</span>
                  </div>
                  <div className="work-meta">
                    <span className="work-dot" />
                    <span className="work-title">{w.name}</span>
                    <span className="work-date mono">{dayjs(w.chatAt ?? w.updatedAt).format('MM-DD HH:mm')}</span>
                  </div>
                </button>
              </div>
            ))}
          {entries.map((e, i) =>
            e.kind === 'batch' && e.tasks.length > 1 ? (
              <WorkCard
                key={e.id}
                selecting={selecting}
                selected={selected.has(e.id)}
                onToggle={() => toggle(e.id)}
                task={e.tasks[e.tasks.length - 1]}
                media={e.tasks.flatMap((x) => byTask.get(x.id) ?? [])}
                index={i}
                batch={e.tasks.length}
                onOpen={() => nav(`/works/pick?batch=${e.id}`)}
                deleteIds={e.tasks.map((x) => x.id)}
              />
            ) : (
              <WorkCard
                key={e.kind === 'batch' ? e.tasks[0].id : e.task.id}
                selecting={selecting}
                selected={selected.has(keyOf(e))}
                onToggle={() => toggle(keyOf(e))}
                task={e.kind === 'batch' ? e.tasks[0] : e.task}
                media={byTask.get((e.kind === 'batch' ? e.tasks[0] : e.task).id) ?? []}
                index={i}
                versions={e.kind === 'task' ? e.versions?.length : undefined}
                deleteWork={(e.kind === 'batch' ? e.tasks[0] : e.task).id}
                onOpen={() => nav(`/works/${(e.kind === 'batch' ? e.tasks[0] : e.task).id}`)}
              />
            ),
          )}
        </div>
      )}
      {selecting && (
        <div className="works-selbar" role="toolbar" aria-label={t('ui.wsel.start')}>
          <span>{t('ui.wsel.count', { n: selected.size })}</span>
          <Button
            size="small"
            type="text"
            onClick={() => setSelected(selected.size === entries.length ? new Set() : new Set(entries.map(keyOf)))}
          >
            {selected.size === entries.length ? t('ui.wsel.none') : t('ui.wsel.all')}
          </Button>
          <Popconfirm
            title={t('ui.wsel.confirm', { n: selected.size })}
            description={t('ui.wdel.sub')}
            okText={t('ui.wdel.ok')}
            okButtonProps={{ danger: true }}
            disabled={!selected.size}
            onConfirm={() => removeSelected()}
          >
            <Button size="small" danger type="primary" icon={<DeleteOutlined />} disabled={!selected.size} loading={removing}>
              {t('ui.wdel.ok')}
            </Button>
          </Popconfirm>
          <Button size="small" type="text" onClick={stopSelecting}>
            {t('ui.wsel.cancel')}
          </Button>
        </div>
      )}
      <FeedbackAnalysis
        open={showFb}
        onClose={() => setShowFb(false)}
        onOpenWork={(id) => {
          setShowFb(false);
          nav(`/works/${id}`);
        }}
      />
    </div>
  );
}

function WorkCard({
  task,
  media,
  index,
  batch,
  versions,
  onOpen,
  deleteWork,
  deleteIds,
  selecting,
  selected,
  onToggle,
}: {
  task: Task;
  media: Asset[];
  index: number;
  /** Batch candidate count: shown as a stack when > 1 */
  batch?: number;
  /** Runs of the same workflow (versions of this work) */
  versions?: number;
  onOpen: () => void;
  /** Delete the whole work (every version) by one of its runs */
  deleteWork?: string;
  /** Delete these runs (the takes of a batch) */
  deleteIds?: string[];
  /** Multi-select mode: a click selects instead of opening */
  selecting?: boolean;
  selected?: boolean;
  onToggle?: () => void;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { message } = AntApp.useApp();
  const remove = async () => {
    try {
      if (deleteWork) await api(`/api/works/${deleteWork}`, { method: 'DELETE' });
      else for (const id of deleteIds ?? []) await api(`/api/tasks/${id}`, { method: 'DELETE' });
      message.success(t('ui.wdel.done'));
    } catch (e) {
      message.error(/task_active/.test(String((e as Error).message)) ? t('ui.wdel.active') : (e as Error).message);
    } finally {
      void qc.invalidateQueries({ queryKey: ['tasks'] });
    }
  };
  const n = batch ?? versions ?? 1;
  const input = taskInput(task);
  const m = workModule(task, media) ?? graphModule(task) ?? 'image';
  const cover = media.find((a) => a.kind === 'image');
  // A film also keeps every scene clip: show the final cut (the longest video)
  const video = media
    .filter((a) => a.kind === 'video')
    .reduce<Asset | undefined>((b, a) => (!b || Number(a.meta?.seconds ?? 0) > Number(b.meta?.seconds ?? 0) ? a : b), undefined);
  const films = media.filter((a) => a.kind === 'video').length > 1 && m === 'video';
  const audio = media.find((a) => a.kind === 'audio');
  const ok = task.status === 'succeeded';
  const rating = useProjectFeedback().data?.get(task.id);
  const stars = useRatings().data?.get(`task:${task.id}`) ?? 0;
  const style = (input?.values.style as string[] | undefined) ?? [];
  const prompt = String(input?.values.prompt ?? '');
  return (
    <div className="work-card-wrap">
      <button
        type="button"
        className={`work-card is-${m}${ok ? '' : ' is-unfinished'}${batch ? ' is-batch' : ''}`}
        style={{ animationDelay: `${Math.min(index, 12) * 35}ms` }}
        onClick={selecting ? onToggle : onOpen}
        aria-pressed={selecting ? !!selected : undefined}
      >
        {selecting && (
          <span className={`work-check${selected ? ' is-on' : ''}`} aria-hidden>
            <CheckOutlined />
          </span>
        )}
        <div className="work-art">
          {m === 'music' && (
            <div className="sleeve" style={{ ['--hue' as string]: `${hueOf(task.title)}deg` }}>
              <img className="music-cover-art" src="/brand/music-cover.png" alt="" />
              <div className="sleeve-title display">{task.title}</div>
              <div className="sleeve-tags mono">{style.slice(0, 3).join(' · ')}</div>
            </div>
          )}
          {m === 'image' &&
            (cover ? (
              <img src={thumbUrl(cover)} alt={task.title} loading="lazy" />
            ) : (
              <div className="work-placeholder mono">{prompt.slice(0, 80)}</div>
            ))}
          {m === 'video' && (video ? <HoverVideo asset={video} /> : <div className="work-placeholder mono">{prompt.slice(0, 80)}</div>)}
          {ok && m === 'music' && audio && (
            <span className="work-play" aria-hidden>
              <CaretRightFilled />
            </span>
          )}
          {!ok && !batch && <span className={`work-status is-${task.status}`}>{t(`status.${task.status}`)}</span>}
          {(task.status === 'running' || task.status === 'queued') && (
            <span className="work-progress" aria-hidden>
              <i style={{ width: `${Math.round((task.progress ?? 0) * 100)}%` }} />
            </span>
          )}
          <StarBadge stars={stars} />
          {rating === 'down' && (
            <span className="work-rating" title={t('ui.fb.down')}>
              <DislikeFilled />
            </span>
          )}
          <span className={`work-kind is-${m}`}>
            {m === 'music' ? <CustomerServiceFilled /> : m === 'video' ? <VideoCameraFilled /> : <PictureFilled />}
            {t(`works.kind.${m}`)}
          </span>
          {batch ? (
            <span className="work-count is-batch mono">{t('ui.works.batch', { n: batch })}</span>
          ) : versions && versions > 1 ? (
            <span className="work-count mono">{t('ui.works.versions', { n: versions })}</span>
          ) : (
            media.length > 1 && !films && <span className="work-count mono">×{media.length}</span>
          )}
        </div>
        <div className="work-meta">
          <span className={`work-dot is-${m}`} />
          <span className="work-title">{batch ? task.title.replace(/ · (第 \d+\/\d+ 抽|take \d+\/\d+)$/, '') : task.title}</span>
          <span className="work-date mono">{dayjs(task.createdAt).format('MM-DD HH:mm')}</span>
        </div>
      </button>
      {!selecting && (
        <Popconfirm
          title={n > 1 ? t('ui.wdel.many', { n }) : t('ui.wdel.title')}
          description={t('ui.wdel.sub')}
          okText={t('ui.wdel.ok')}
          okButtonProps={{ danger: true }}
          onConfirm={() => remove()}
        >
          <button type="button" className="work-del" aria-label={t('ui.wdel.label')} title={t('ui.wdel.label')}>
            <DeleteOutlined />
          </button>
        </Popconfirm>
      )}
    </div>
  );
}

/** What a run will make, from its graph (before it has produced anything): video, image or music; null for utility runs */
function graphModule(task: Task): ModuleKind | null {
  if (task.module === 'music' || task.module === 'image' || task.module === 'video') return task.module;
  const types = task.graph.nodes.map((n) => n.type);
  if (types.some((x) => /^(video\.|motion\.|edit\.compose|human\.avatar)/.test(x))) return 'video';
  if (types.some((x) => /^image\.(generate|edit)/.test(x))) return 'image';
  if (types.some((x) => /^music\./.test(x))) return 'music';
  return null;
}

/** Module a work belongs to: a single-module task uses its module; a workflow goes by output media (video, then image, then audio); workflows with no media output are not works */
function workModule(task: Task, media: Asset[] | undefined): ModuleKind | null {
  if (task.module === 'music' || task.module === 'image' || task.module === 'video') return task.module;
  const kinds = new Set((media ?? []).map((a) => a.kind));
  return kinds.has('video') ? 'video' : kinds.has('image') ? 'image' : kinds.has('audio') ? 'music' : null;
}
