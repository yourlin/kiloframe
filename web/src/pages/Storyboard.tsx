import { useMemo, useState, type DragEvent } from 'react';
import { useNavigate, useParams } from 'react-router';
import { App as AntApp, Button, Checkbox, Empty, Progress, Segmented, Skeleton, Space, Tag, Tooltip, Typography } from 'antd';
import {
  ApartmentOutlined,
  CustomerServiceFilled,
  DownloadOutlined,
  DragOutlined,
  EditOutlined,
  PictureOutlined,
  RedoOutlined,
  SwapOutlined,
  VideoCameraOutlined,
} from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, apiPages, fileUrl, thumbUrl, type Asset, type Task, type Workflow } from '../lib/api';
import { registerStrings } from '../lib/i18n';
import { PageHead } from '../components/PageHead';
import { HoverVideo } from '../components/HoverVideo';
import { StarBadge } from '../components/works/Stars';
import { useRatings } from '../components/works/ratings';
import {
  advancedNodeCount,
  buildStoryboard,
  imageCategory,
  mergeStates,
  partialGraph,
  reorderClips,
  shotRerunIds,
  swapScene,
  videoCategory,
  type ImageCat,
  type Shot,
  type VideoCat,
} from '../components/assets/storyboardModel';
import { AgentDock } from '../components/chat/AgentDock';
import { MotionShotEditor, type MotionEdit } from '../components/motion/MotionShotEditor';
import { MOTION_STYLES, type WorkflowNode } from '@kiloframe/shared';
import { pick } from '../lib/i18n';
import { setWorkflowView } from '../lib/viewPref';
import { ModeSwitch } from '../components/ModeSwitch';
import '../styles/outside.css';

registerStrings({
  zh: {
    story: {
      eyebrow: 'Storyboard · 故事板',
      title: '故事板',
      sub: '按镜头顺序查看每一镜的首帧、视频、台词和时长；拖动卡片调整顺序（即成片的拼接顺序）。',
      canvas: '工作流视图',
      shots: '镜头',
      shot: '镜头 {{n}}',
      film: '成片',
      filmNone: '成片还没有生成：在画布里运行成片节点后显示在这里',
      compose: '成片节点',
      noShots: '这个工作流里还没有「首帧图片 → 视频」的镜头支路',
      noShotsSub: '在画布里用「Agent 分镜脚本」节点运行后点「按镜头展开」，或手动把图片节点连到视频节点的首帧端口。',
      toCanvas: '去画布',
      frame: '首帧',
      video: '视频',
      noFrame: '暂无首帧',
      noVideo: '暂无视频',
      line: '台词',
      prompt: '提示词',
      seconds: '{{n}} 秒',
      total: '共 {{n}} 镜 · 约 {{s}} 秒',
      dragHint: '拖动卡片调整镜头顺序',
      reordered: '已更新成片的拼接顺序（重新运行成片节点后生效）',
      reorderNoCompose: '没有成片节点，无法调整顺序',
      selectAll: '全选',
      selected: '已选 {{n}}',
      download: '下载',
      downloadSel: '批量下载',
      advanced: '另有 {{n}} 个高级节点没有显示在这里。',
      rerun: '重抽',
      rerunSel: '批量重抽',
      rerunTitle: '重抽 {{n}} 个镜头？',
      rerunBody:
        '只重新生成这些镜头的视频（换随机种子），首帧图和提示词沿用上次结果；会提交云端生成任务并产生费用。完成后到画布重新运行成片节点即可更新成片。',
      rerunOk: '已提交重抽任务',
      rerunGo: '提交重抽',
      recompose: '重新拼成片',
      recomposeTitle: '用当前片段重新拼成片？',
      recomposeBody: '只运行成片节点（本地拼接，不调用云端模型），片段沿用每个镜头最近一次的结果。',
      recomposeOk: '已提交拼接任务',
      openCanvas: '在画布中编辑',
      materials: '项目素材',
      materialsSub: '本项目的图片按 角色 / 场景 / 物品 / 其他，视频按 片段 / 成片 分类；可批量选中下载或发给 Agent。',
      images: '图片',
      videos: '视频',
      cat: { character: '角色', scene: '场景', prop: '物品', other: '其他', clip: '片段', film: '成片' },
      empty: '这一类还没有素材',
      toAgent: '发给 Agent',
      toAgentMsg: '请参考以下项目素材：\n{{list}}',
      running: '生成中',
      failed: '失败',
      none: '无',
    },
  },
  en: {
    story: {
      eyebrow: 'Storyboard',
      title: 'Storyboard',
      sub: 'Every shot in order with its first frame, video, line and length; drag cards to reorder (this is the film’s cut order).',
      canvas: 'Workflow view',
      shots: 'Shots',
      shot: 'Shot {{n}}',
      film: 'Film',
      filmNone: 'No film yet: run the Compose node on the canvas and it shows up here',
      compose: 'Compose node',
      noShots: 'This workflow has no “first frame → video” shot branches yet',
      noShotsSub: 'Run an “Agent · Storyboard” node and click “Expand shots”, or connect an image node to a video node’s first-frame port.',
      toCanvas: 'Open canvas',
      frame: 'First frame',
      video: 'Video',
      noFrame: 'No first frame',
      noVideo: 'No video yet',
      line: 'Line',
      prompt: 'Prompt',
      seconds: '{{n}} s',
      total: '{{n}} shots · ~{{s}} s',
      dragHint: 'Drag cards to reorder shots',
      reordered: 'Film cut order updated (re-run the Compose node to apply)',
      reorderNoCompose: 'No Compose node, order cannot be changed',
      selectAll: 'Select all',
      selected: '{{n}} selected',
      download: 'Download',
      downloadSel: 'Download selected',
      rerun: 'Re-roll',
      rerunSel: 'Re-roll selected',
      rerunTitle: 'Re-roll {{n}} shots?',
      rerunBody:
        'Only these shots’ videos are regenerated (new random seed); first frames and prompts are reused. This submits cloud generation jobs and costs money. Re-run the Compose node afterwards to update the film.',
      rerunOk: 'Re-roll submitted',
      rerunGo: 'Submit',
      recompose: 'Re-compose film',
      recomposeTitle: 'Re-compose the film from the current clips?',
      recomposeBody: 'Runs only the Compose node (local, no cloud model), using each shot’s latest clip.',
      recomposeOk: 'Compose submitted',
      openCanvas: 'Edit on canvas',
      advanced: '{{n}} more advanced nodes are not shown here.',
      materials: 'Project assets',
      materialsSub: 'Images by character / scene / prop / other, videos by clip / film; select several to download or send to the agent.',
      images: 'Images',
      videos: 'Videos',
      cat: { character: 'Characters', scene: 'Scenes', prop: 'Props', other: 'Other', clip: 'Clips', film: 'Films' },
      empty: 'Nothing in this category yet',
      toAgent: 'Send to agent',
      toAgentMsg: 'Please use these project assets:\n{{list}}',
      running: 'Generating',
      failed: 'Failed',
      none: 'None',
    },
  },
});

const stub = (id: string): Asset => ({
  id,
  projectId: '',
  taskId: null,
  nodeId: null,
  kind: 'image',
  name: id,
  mime: null,
  size: 0,
  text: null,
  meta: {},
  favorite: false,
  createdAt: 0,
  url: `/api/assets/${id}/file`,
});

/** Trigger browser downloads one by one (spaced out so the browser does not block them as multi-file downloads) */
function downloadAll(ids: string[]) {
  ids.forEach((id, i) =>
    setTimeout(() => {
      const a = document.createElement('a');
      a.href = fileUrl({ id }, true);
      a.download = '';
      document.body.appendChild(a);
      a.click();
      a.remove();
    }, i * 350),
  );
}

/** Storyboard view (U15 / U16): a per-shot view of the same workflow, sharing data with the canvas */
export default function Storyboard() {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const { message, modal } = AntApp.useApp();

  const { data: wf, isLoading } = useQuery({
    queryKey: ['workflow', id],
    enabled: !!id,
    queryFn: () => api<{ workflow: Workflow }>(`/api/workflows/${id}`).then((r) => r.workflow),
  });
  const pid = wf?.projectId;
  const { data: tasks = [] } = useQuery({
    queryKey: ['tasks', pid, `workflowId=${id}&storyboard`],
    enabled: !!pid,
    queryFn: () => apiPages<Task>(`/api/projects/${pid}/tasks?workflowId=${id}&limit=40`, 'tasks').then((r) => r.tasks),
    refetchInterval: (q) => (q.state.data?.some((x) => x.status === 'running' || x.status === 'queued') ? 4000 : false),
  });
  const { data: assets = [] } = useQuery({
    queryKey: ['assets', pid, 'storyboard'],
    enabled: !!pid,
    queryFn: () => apiPages<Asset>(`/api/projects/${pid}/assets`, 'assets').then((r) => r.assets),
    refetchInterval: tasks.some((x) => x.status === 'running' || x.status === 'queued') ? 6000 : false,
  });
  const { data: ratings } = useRatings(pid);
  const assetMap = useMemo(() => new Map(assets.map((a) => [a.id, a])), [assets]);
  const assetOf = (aid: string) => assetMap.get(aid) ?? stub(aid);

  const states = useMemo(() => mergeStates(tasks), [tasks]);
  const [composeId, setComposeId] = useState<string | null>(null);
  const model = useMemo(() => (wf ? buildStoryboard(wf.graph, states, composeId) : null), [wf, states, composeId]);
  const shots = model?.shots ?? [];
  const keyOf = (s: Shot) => `${s.clipNode.id}:${s.index}`;
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const sel = shots.filter((s) => selected.has(keyOf(s)));
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  // Duration: prefer the actual video asset duration, then the node param
  const secondsOf = (s: Shot) => {
    const v = s.videoAssetId ? assetMap.get(s.videoAssetId) : undefined;
    const real = Number(v?.meta?.seconds);
    return Number.isFinite(real) && real > 0 ? Math.round(real * 10) / 10 : s.seconds;
  };
  const totalSeconds = shots.reduce((a, s) => a + (secondsOf(s) ?? 0), 0);

  async function saveOrder(order: Shot[]) {
    if (!wf || !model?.compose) return message.warning(t('ui.story.reorderNoCompose'));
    const graph = reorderClips(wf.graph, model.compose, order);
    // Optimistic update; roll back on failure
    qc.setQueryData(['workflow', id], { ...wf, graph });
    try {
      const r = await api<{ workflow: Workflow }>(`/api/workflows/${id}`, { method: 'PUT', body: { graph } });
      qc.setQueryData(['workflow', id], r.workflow);
      qc.invalidateQueries({ queryKey: ['workflows'] });
      message.success(t('ui.story.reordered'));
    } catch (e) {
      qc.setQueryData(['workflow', id], wf);
      message.error((e as Error).message);
    }
  }
  function onDrop(e: DragEvent, to: number) {
    e.preventDefault();
    if (dragFrom === null || dragFrom === to) return setDragFrom(null);
    const next = shots.slice();
    const [moved] = next.splice(dragFrom, 1);
    next.splice(to, 0, moved);
    setDragFrom(null);
    void saveOrder(next);
  }

  async function submitPartial(graph: ReturnType<typeof partialGraph>, okText: string) {
    setBusy(true);
    try {
      await api(`/api/workflows/${id}/run`, { method: 'POST', body: { graph } });
      message.success(okText);
      qc.invalidateQueries({ queryKey: ['tasks'] });
    } catch (e: any) {
      message.error(e.issues?.map((i: any) => i.message).join('；') || e.message);
    } finally {
      setBusy(false);
    }
  }
  function rerun(list: Shot[]) {
    if (!wf || !list.length) return;
    modal.confirm({
      title: t('ui.story.rerunTitle', { n: list.length }),
      content: t('ui.story.rerunBody'),
      okText: t('ui.story.rerunGo'),
      onOk: () =>
        submitPartial(
          partialGraph(wf.graph, states, shotRerunIds(wf.graph, list), new Set(list.map((s) => s.genNode.id))),
          t('ui.story.rerunOk'),
        ),
    });
  }
  // Code animation scene: edit code / duration / style, then re-render just this scene and the film
  const [editing, setEditing] = useState<WorkflowNode | null>(null);
  async function saveMotion(edit: MotionEdit) {
    if (!wf || !editing) return;
    const graph = {
      ...wf.graph,
      nodes: wf.graph.nodes.map((n) => (n.id === editing.id ? { ...n, data: { ...n.data, params: { ...n.data.params, ...edit } } } : n)),
    };
    try {
      const r = await api<{ workflow: Workflow }>(`/api/workflows/${id}`, { method: 'PUT', body: { graph } });
      qc.setQueryData(['workflow', id], r.workflow);
    } catch (e) {
      message.error((e as Error).message);
      return;
    }
    const ids = new Set([editing.id, ...(model?.compose ? [model.compose.id] : [])]);
    setEditing(null);
    await submitPartial(partialGraph(graph, states, ids, new Set()), t('ui.motion.editSaved'));
  }
  // P4: swap a scene between code animation and an AI shot (the other node is kept for swapping back)
  async function swap(sh: Shot) {
    if (!wf) return;
    const toAi = !!sh.motion;
    let graph: Workflow['graph'];
    try {
      graph = swapScene(wf.graph, sh, sh.line || sh.label).graph;
    } catch (e) {
      return message.error((e as Error).message);
    }
    modal.confirm({
      title: t(toAi ? 'motion.toAiTitle' : 'motion.toCodeTitle'),
      content: t(toAi ? 'motion.toAiBody' : 'motion.toCodeBody'),
      onOk: async () => {
        try {
          const r = await api<{ workflow: Workflow }>(`/api/workflows/${id}`, { method: 'PUT', body: { graph } });
          qc.setQueryData(['workflow', id], r.workflow);
          message.success(t(toAi ? 'motion.toAiOk' : 'motion.toCodeOk'));
        } catch (e) {
          message.error((e as Error).message);
        }
      },
    });
  }
  const styleName = (sid: string) => {
    const m = MOTION_STYLES.find((x) => x.id === sid);
    return m ? pick(m.label) : t('ui.motion.noStyle');
  };

  function recompose() {
    if (!wf || !model?.compose) return;
    const c = model.compose;
    modal.confirm({
      title: t('ui.story.recomposeTitle'),
      content: t('ui.story.recomposeBody'),
      onOk: () => submitPartial(partialGraph(wf.graph, states, new Set([c.id]), new Set()), t('ui.story.recomposeOk')),
    });
  }

  // ---------- U16 project assets ----------
  const [matKind, setMatKind] = useState<'image' | 'video'>('image');
  const [imgCat, setImgCat] = useState<ImageCat>('character');
  const [vidCat, setVidCat] = useState<VideoCat>('clip');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const grouped = useMemo(() => {
    const img: Record<ImageCat, Asset[]> = { character: [], scene: [], prop: [], other: [] };
    const vid: Record<VideoCat, Asset[]> = { clip: [], film: [] };
    for (const a of assets) {
      if (!a.url) continue;
      if (a.kind === 'image') img[imageCategory(a)].push(a);
      else if (a.kind === 'video') vid[videoCategory(a)].push(a);
    }
    return { img, vid };
  }, [assets]);
  const matList = matKind === 'image' ? grouped.img[imgCat] : grouped.vid[vidCat];
  const pickedList = assets.filter((a) => picked.has(a.id));
  const [agentText, setAgentText] = useState<{ text: string; n: number } | null>(null);

  if (isLoading || !wf) return <Skeleton active style={{ padding: 32 }} />;

  return (
    <div className="collection-page story-page">
      <PageHead
        eyebrow={t('ui.story.eyebrow')}
        title={`${t('ui.story.title')} · ${wf.name}`}
        sub={t('ui.story.sub')}
        extra={
          <ModeSwitch
            value="wizard"
            onChange={(m) => {
              if (m !== 'workflow' || !id) return;
              setWorkflowView(id, 'canvas');
              nav(`/workflows/${id}`);
            }}
          />
        }
      />

      {/* Final film */}
      {model?.compose && (
        <section className="story-film">
          <div className="story-film-media">
            {model.filmAssetId ? (
              <video src={fileUrl({ id: model.filmAssetId })} poster={thumbUrl(assetOf(model.filmAssetId))} controls preload="none" />
            ) : (
              <div className="story-empty-media">{t('ui.story.filmNone')}</div>
            )}
          </div>
          <div className="story-film-meta">
            <span className="eyebrow">{t('ui.story.film')}</span>
            <b className="display">{model.compose.data.label || wf.name}</b>
            <span className="mono story-dim">{t('ui.story.total', { n: shots.length, s: Math.round(totalSeconds) })}</span>
            {model.composes.length > 1 && (
              <Segmented
                size="small"
                value={model.compose.id}
                onChange={(v) => setComposeId(String(v))}
                options={model.composes.map((c) => ({ value: c.id, label: c.data.label || c.id }))}
              />
            )}
            <Space wrap>
              {model.filmAssetId && (
                <Button icon={<DownloadOutlined />} onClick={() => downloadAll([model.filmAssetId!])}>
                  {t('ui.story.download')}
                </Button>
              )}
              <Button icon={<RedoOutlined />} loading={busy} disabled={!shots.length} onClick={recompose}>
                {t('ui.story.recompose')}
              </Button>
            </Space>
          </div>
        </section>
      )}

      {/* Shots */}
      <div className="story-bar">
        <span className="eyebrow">{t('ui.story.shots')}</span>
        {shots.length > 0 && (
          <>
            <Checkbox
              checked={sel.length === shots.length}
              indeterminate={sel.length > 0 && sel.length < shots.length}
              onChange={(e) => setSelected(e.target.checked ? new Set(shots.map(keyOf)) : new Set())}
            >
              {t('ui.story.selectAll')}
            </Checkbox>
            {sel.length > 0 && <span className="story-dim">{t('ui.story.selected', { n: sel.length })}</span>}
            <span style={{ flex: 1 }} />
            {model?.compose && (
              <span className="story-dim">
                <DragOutlined /> {t('ui.story.dragHint')}
              </span>
            )}
            <Button
              icon={<DownloadOutlined />}
              disabled={!sel.some((s) => s.videoAssetId)}
              onClick={() => downloadAll(sel.flatMap((s) => (s.videoAssetId ? [s.videoAssetId] : [])))}
            >
              {t('ui.story.downloadSel')}
            </Button>
            <Button icon={<RedoOutlined />} loading={busy} disabled={!sel.length} onClick={() => rerun(sel)}>
              {t('ui.story.rerunSel')}
            </Button>
          </>
        )}
      </div>
      {shots.length === 0 ? (
        <Empty description={t('ui.story.noShots')} style={{ padding: '32px 0' }}>
          <Typography.Paragraph type="secondary">{t('ui.story.noShotsSub')}</Typography.Paragraph>
          <Button type="primary" onClick={() => nav(`/workflows/${id}`)}>
            {t('ui.story.toCanvas')}
          </Button>
        </Empty>
      ) : (
        <>
          {wf && advancedNodeCount(wf.graph, model?.compose) > 0 && (
            <p className="story-dim" style={{ margin: '0 0 8px' }}>
              {t('ui.story.advanced', { n: advancedNodeCount(wf.graph, model?.compose) })}{' '}
              <Button size="small" type="link" onClick={() => nav(`/workflows/${id}?view=canvas`)}>
                {t('ui.story.toCanvas')}
              </Button>
            </p>
          )}
          <div className="story-shots">
            {shots.map((s, i) => {
              const secs = secondsOf(s);
              const active = s.status === 'running';
              return (
                <article
                  key={keyOf(s)}
                  className={`story-shot${selected.has(keyOf(s)) ? ' is-selected' : ''}${dragFrom === i ? ' is-dragging' : ''}`}
                  draggable={!!model?.compose}
                  onDragStart={(e) => {
                    setDragFrom(i);
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onDragEnd={() => setDragFrom(null)}
                  onDragOver={(e) => dragFrom !== null && e.preventDefault()}
                  onDrop={(e) => onDrop(e, i)}
                >
                  <header className="story-shot-head">
                    <Checkbox
                      checked={selected.has(keyOf(s))}
                      onChange={(e) => {
                        const next = new Set(selected);
                        if (e.target.checked) next.add(keyOf(s));
                        else next.delete(keyOf(s));
                        setSelected(next);
                      }}
                    />
                    <b className="mono story-no">{String(i + 1).padStart(2, '0')}</b>
                    <span className="story-label" title={s.label}>
                      {s.label}
                    </span>
                    {s.motion && <Tag color="cyan">{t('ui.motion.badge')}</Tag>}
                    {secs ? <Tag variant="filled">{t('ui.story.seconds', { n: secs })}</Tag> : null}
                    {active && <Tag color="processing">{t('ui.story.running')}</Tag>}
                    {s.status === 'failed' && <Tag color="error">{t('ui.story.failed')}</Tag>}
                  </header>
                  <div className={`story-media${s.motion ? ' is-single' : ''}`}>
                    {!s.motion && (
                      <figure>
                        {s.frameAssetId ? (
                          <img src={thumbUrl(assetOf(s.frameAssetId))} alt={t('ui.story.frame')} loading="lazy" draggable={false} />
                        ) : (
                          <div className="story-empty-media">
                            <PictureOutlined /> {t('ui.story.noFrame')}
                          </div>
                        )}
                        <figcaption>{t('ui.story.frame')}</figcaption>
                      </figure>
                    )}
                    <figure>
                      {s.videoAssetId ? (
                        <HoverVideo asset={assetOf(s.videoAssetId)} />
                      ) : (
                        <div className="story-empty-media">
                          <VideoCameraOutlined /> {t('ui.story.noVideo')}
                        </div>
                      )}
                      {s.videoAssetId && <StarBadge stars={ratings?.get(`asset:${s.videoAssetId}`) ?? 0} />}
                      <figcaption>{t('ui.story.video')}</figcaption>
                    </figure>
                  </div>
                  {active && <Progress percent={Math.round((s.progress ?? 0) * 100)} size="small" status="active" />}
                  {s.line && (
                    <p className="story-line">
                      <span className="eyebrow">{t('ui.story.line')}</span>「{s.line}」
                    </p>
                  )}
                  {s.motion ? (
                    <p className="story-prompt">
                      <span className="eyebrow">{t('ui.motion.styleOf')}</span>
                      {s.motion.engine === 'html' ? 'HTML + GSAP' : styleName(s.motion.style)}
                    </p>
                  ) : (
                    <Tooltip title={<div style={{ whiteSpace: 'pre-wrap', maxHeight: 360, overflow: 'auto' }}>{s.prompt}</div>}>
                      <p className="story-prompt">
                        <span className="eyebrow">{t('ui.story.prompt')}</span>
                        {s.prompt || t('ui.story.none')}
                      </p>
                    </Tooltip>
                  )}
                  <footer className="story-shot-actions">
                    {s.motion ? (
                      <Button size="small" icon={<EditOutlined />} disabled={busy || active} onClick={() => setEditing(s.genNode)}>
                        {t('ui.motion.edit')}
                      </Button>
                    ) : (
                      <Button size="small" icon={<RedoOutlined />} disabled={busy || active} onClick={() => rerun([s])}>
                        {t('ui.story.rerun')}
                      </Button>
                    )}
                    {(!!s.motion || !!s.genNode.data.params.swap_of) && !!model?.compose && (
                      <Button size="small" icon={<SwapOutlined />} disabled={busy || active} onClick={() => swap(s)}>
                        {t(s.motion ? 'motion.toAi' : 'motion.toCode')}
                      </Button>
                    )}
                    <Button
                      size="small"
                      icon={<DownloadOutlined />}
                      disabled={!s.videoAssetId}
                      onClick={() => s.videoAssetId && downloadAll([s.videoAssetId])}
                    >
                      {t('ui.story.download')}
                    </Button>
                    <Button size="small" type="link" onClick={() => nav(`/workflows/${id}?node=${encodeURIComponent(s.genNode.id)}`)}>
                      {t('ui.story.openCanvas')}
                    </Button>
                  </footer>
                </article>
              );
            })}
          </div>
        </>
      )}

      {/* U16 project assets */}
      <section className="story-materials">
        <div className="story-bar">
          <span className="eyebrow">{t('ui.story.materials')}</span>
          <span className="story-dim">{t('ui.story.materialsSub')}</span>
        </div>
        <div className="story-bar">
          <Segmented
            value={matKind}
            onChange={(v) => setMatKind(v as 'image' | 'video')}
            options={[
              { value: 'image', label: t('ui.story.images'), icon: <PictureOutlined /> },
              { value: 'video', label: t('ui.story.videos'), icon: <VideoCameraOutlined /> },
            ]}
          />
          {matKind === 'image' ? (
            <Segmented
              value={imgCat}
              onChange={(v) => setImgCat(v as ImageCat)}
              options={(['character', 'scene', 'prop', 'other'] as ImageCat[]).map((c) => ({
                value: c,
                label: `${t(`story.cat.${c}`)} ${grouped.img[c].length}`,
              }))}
            />
          ) : (
            <Segmented
              value={vidCat}
              onChange={(v) => setVidCat(v as VideoCat)}
              options={(['clip', 'film'] as VideoCat[]).map((c) => ({
                value: c,
                label: `${t(`story.cat.${c}`)} ${grouped.vid[c].length}`,
              }))}
            />
          )}
          <Checkbox
            checked={matList.length > 0 && matList.every((a) => picked.has(a.id))}
            indeterminate={matList.some((a) => picked.has(a.id)) && !matList.every((a) => picked.has(a.id))}
            onChange={(e) => {
              const next = new Set(picked);
              for (const a of matList) {
                if (e.target.checked) next.add(a.id);
                else next.delete(a.id);
              }
              setPicked(next);
            }}
          >
            {t('ui.story.selectAll')}
          </Checkbox>
          <span style={{ flex: 1 }} />
          {picked.size > 0 && <span className="story-dim">{t('ui.story.selected', { n: picked.size })}</span>}
          <Button icon={<DownloadOutlined />} disabled={!picked.size} onClick={() => downloadAll([...picked])}>
            {t('ui.story.downloadSel')}
          </Button>
          <Button
            disabled={!picked.size}
            onClick={() =>
              setAgentText({
                n: Date.now(),
                text: t('ui.story.toAgentMsg', {
                  list: pickedList
                    .map((a) => `- [${t(a.kind === 'video' ? 'story.videos' : 'story.images')}] ${a.name}（assetId: ${a.id}）`)
                    .join('\n'),
                }),
              })
            }
          >
            {t('ui.story.toAgent')}
          </Button>
        </div>
        {matList.length === 0 ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('ui.story.empty')} />
        ) : (
          <div className="story-mat-grid">
            {matList.map((a) => (
              <button
                key={a.id}
                type="button"
                className={`ab-item${picked.has(a.id) ? ' is-selected' : ''}`}
                draggable
                onDragStart={(e) => e.dataTransfer.setData('application/x-muse-asset', JSON.stringify({ assetId: a.id, kind: a.kind }))}
                onClick={() => {
                  const next = new Set(picked);
                  if (next.has(a.id)) next.delete(a.id);
                  else next.add(a.id);
                  setPicked(next);
                }}
              >
                <div className="ab-thumb">
                  {a.kind === 'video' ? (
                    <HoverVideo asset={a} />
                  ) : a.kind === 'image' ? (
                    <img src={thumbUrl(a)} alt={a.name} loading="lazy" draggable={false} />
                  ) : (
                    <CustomerServiceFilled className="ab-audio" />
                  )}
                  <StarBadge stars={ratings?.get(`asset:${a.id}`) ?? 0} />
                  <Checkbox className="story-mat-check" checked={picked.has(a.id)} />
                </div>
                <div className="ab-name" title={a.name}>
                  {a.name}
                </div>
              </button>
            ))}
          </div>
        )}
      </section>
      <AgentDock workflowId={id} prefill={agentText} />
      <MotionShotEditor node={editing} onCancel={() => setEditing(null)} onSave={saveMotion} />
    </div>
  );
}
