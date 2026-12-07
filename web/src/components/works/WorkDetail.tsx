import { useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  App as AntApp,
  Button,
  Collapse,
  Drawer,
  Dropdown,
  Image,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Popover,
  Segmented,
  Select,
  Space,
  Tag,
  Tooltip,
  Typography,
  Upload,
  type MenuProps,
} from 'antd';
import {
  AppstoreAddOutlined,
  ArrowLeftOutlined,
  ExpandAltOutlined,
  CameraOutlined,
  PictureOutlined,
  CopyOutlined,
  DownloadOutlined,
  FileTextOutlined,
  RedoOutlined,
  VideoCameraAddOutlined,
  ExperimentOutlined,
  CloudOutlined,
  SoundOutlined,
  EllipsisOutlined,
  EditOutlined,
  DeleteOutlined,
  LoadingOutlined,
  StopOutlined,
  ExpandOutlined,
  BorderOutlined,
  ClockCircleOutlined,
  DashboardOutlined,
  FileOutlined,
  DatabaseOutlined,
  AppstoreOutlined as ScenesOutlined,
  CodeOutlined,
  ThunderboltOutlined,
  DownOutlined,
  ScissorOutlined,
  InfoCircleOutlined,
  ApartmentOutlined,
  RollbackOutlined,
  StarOutlined,
} from '@ant-design/icons';
import { SafeZoneIcon } from '../compose/Platforms';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import {
  IMAGE_MODELS,
  LIPSYNC_LICENSE,
  NODE_TYPES,
  SAFE_ZONES,
  UPSCALE_MODELS,
  upscaleMaxEdge,
  UPSCALE_SIZES,
  upscaleSizeOf,
  type ModuleKind,
} from '@kiloframe/shared';
import { api, fileUrl, taskRunMs, thumbUrl, type Asset, type Task } from '../../lib/api';
import { useAssets, useTasks } from '../../lib/hooks';
import { useProject } from '../../lib/project';
import { taskInput } from '../../lib/taskInput';
import { pick } from '../../lib/i18n';
import { taskCanvas } from '../../lib/openOnCanvas';
import { TaskStage } from '../task/TaskStage';
import { ReviseBox, ReviseFeed, SceneBoard, useFilmRevise } from '../task/FilmRevise';
import { RunSteps } from '../task/RunSteps';
import { TaskPerf } from '../perf/TaskPerf';
import { JianyingExport, useJianyingAvailable } from './JianyingExport';
import { MuserDesk } from './MuserDesk';
import { RunDetails, useTimeline } from '../task/RunDetails';
import { briefOf, useNow } from '../task/taskUtil';
import { ReviewPanel, waitingReviews } from '../ReviewPanel';
import { fmtDuration } from '../manage/util';
import { AudioWave } from '../MediaPreview';
import { StatusTag } from '../TaskProgressCard';
import { MODULE_COLOR } from '../../theme';
import './strings';
import { FeedbackBar } from './Feedback';
import { InlineTitle } from '../InlineTitle';
import { StarRating } from './Stars';

const fmtSize = (b: number) => (b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);
const extOf = (a: Asset) => (a.meta?.format as string) || a.mime?.split('/')[1] || a.kind;

const PARAM_KEYS: Record<ModuleKind, string[]> = {
  music: ['cot', 'seed', 'output_format', 'cfg_scale', 'plan_only', 'abc_sampling', 'semantic_sampling'],
  image: ['model_id', 'aspect', 'long_edge', 'num_images', 'seed', 'steps', 'guidance_scale'],
  video: ['task', 'duration_seconds', 'aspect_ratio', 'seed'],
};
const REF_KEYS = ['editAssetId', 'firstFrameAssetId', 'lastFrameAssetId', 'refImageAssetId', 'refVideoAssetId', 'refAudioAssetId'];

function showValue(k: string, v: unknown) {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v === 'boolean') return v ? '✓' : '—';
  if (typeof v === 'object') return Object.keys(v as object).length ? JSON.stringify(v) : null;
  if (k === 'model_id') return IMAGE_MODELS.find((m) => m.id === v)?.name ?? String(v);
  if (k === 'steps' && v === 0) return 'auto';
  return String(v);
}

/** Lyrics rendered as a "manuscript": section tags like [Verse] become subheadings */
function LyricsSheet({ text }: { text: string }) {
  const blocks = text.split('\n');
  return (
    <div className="lyrics-sheet">
      {blocks.map((ln, i) => {
        const tag = ln.trim().match(/^\[(.+)\]$/);
        if (tag)
          return (
            <div key={i} className="lyrics-tag mono">
              {tag[1]}
            </div>
          );
        return ln.trim() ? (
          <div key={i} className="lyrics-line">
            {ln}
          </div>
        ) : (
          <div key={i} className="lyrics-gap" />
        );
      })}
    </div>
  );
}

/** One-click lip-sync: video + an audio clip from this project (song / voice), run on the "Video · generate + upscale + lip-sync" endpoint */
function LipsyncButtons({ video }: { video: Asset }) {
  const { t } = useTranslation();
  const { message } = AntApp.useApp();
  const qc = useQueryClient();
  const { projectId } = useProject();
  const { data: audios = [] } = useAssets({ kind: 'audio' });
  const [audioId, setAudioId] = useState<string>();
  const [fit, setFit] = useState<'video' | 'audio'>('video');
  const [offset, setOffset] = useState<number>(0);
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    try {
      await api(`/api/projects/${projectId}/lipsync`, { body: { assetId: video.id, audioId, fit, audioOffset: offset } });
      message.success(t('ui.works.lipsyncStarted'));
      qc.invalidateQueries({ queryKey: ['tasks'] });
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="wd-upscale">
      <div className="wd-upscale-row">
        <span className="eyebrow">{t('ui.works.lipsync')}</span>
        <Select
          size="small"
          value={audioId}
          onChange={setAudioId}
          placeholder={t('ui.works.lipsyncAudio')}
          style={{ minWidth: 200, maxWidth: 280 }}
          showSearch
          optionFilterProp="label"
          notFoundContent={t('ui.works.lipsyncNoAudio')}
          options={audios.map((a) => ({
            value: a.id,
            label: `${a.name}${a.meta?.seconds ? ` · ${Math.round(Number(a.meta.seconds))}s` : ''}`,
          }))}
        />
        <Segmented
          size="small"
          value={fit}
          onChange={(v) => setFit(v as 'video' | 'audio')}
          options={[
            { value: 'video', label: t('ui.works.lipsyncFitVideo') },
            { value: 'audio', label: t('ui.works.lipsyncFitAudio') },
          ]}
        />
        <Tooltip title={t('ui.works.lipsyncOffset')}>
          <InputNumber
            size="small"
            min={0}
            max={600}
            step={0.5}
            value={offset}
            onChange={(v) => setOffset(Number(v) || 0)}
            style={{ width: 84 }}
            suffix="s"
          />
        </Tooltip>
        <Button size="small" type="primary" ghost icon={<SoundOutlined />} loading={busy} disabled={!audioId} onClick={go}>
          {t('ui.works.lipsyncGo')}
        </Button>
        {(['first', 'last'] as const).map((at) => (
          <Button
            key={at}
            size="small"
            icon={<CameraOutlined />}
            onClick={async () => {
              try {
                await api(`/api/projects/${projectId}/frame`, { body: { assetId: video.id, at } });
                message.success(t('ui.works.frameSaved'));
                qc.invalidateQueries({ queryKey: ['assets'] });
              } catch (e) {
                message.error((e as Error).message);
              }
            }}
          >
            {t(at === 'first' ? 'works.frameFirst' : 'works.frameLast')}
          </Button>
        ))}
      </div>
      <div className="wd-poster-hint">
        {t('ui.works.lipsyncHint')} {pick(LIPSYNC_LICENSE)}
      </div>
    </div>
  );
}

/** One-click upscale: pick model + output size (×2/×4 or 2K/4K/8K; video up to 4K); the result appears as a new work in the gallery */
function UpscaleButtons({ media }: { media: Asset[] }) {
  const { t } = useTranslation();
  const { message } = AntApp.useApp();
  const qc = useQueryClient();
  const { projectId } = useProject();
  const items = media.filter((a) => a.kind === 'image' || a.kind === 'video');
  const kind = (items[0]?.kind ?? 'image') as 'image' | 'video';
  const models = UPSCALE_MODELS.filter((m) => m.kinds.includes(kind));
  const [model, setModel] = useState(models[0]?.id);
  const [size, setSize] = useState('x2');
  const [busy, setBusy] = useState(false);
  const cur = UPSCALE_MODELS.find((m) => m.id === model);
  const preview = (a: Asset) => {
    const w = a.meta?.width,
      h = a.meta?.height;
    if (!w || !h) return '';
    const sz = upscaleSizeOf(size);
    const cap = upscaleMaxEdge(kind, model);
    const L = Math.min(sz.target ?? Math.max(w, h) * (sz.scale ?? 2), cap);
    const f = L / Math.max(w, h);
    return `${w}×${h} → ${Math.round(w * f)}×${Math.round(h * f)}`;
  };
  async function go() {
    setBusy(true);
    try {
      for (const a of items) await api(`/api/projects/${projectId}/upscale`, { body: { assetId: a.id, size, model } });
      message.success(t('ui.works.upscaleStarted'));
      qc.invalidateQueries({ queryKey: ['tasks'] });
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="wd-upscale">
      <div className="wd-upscale-row">
        <span className="eyebrow">{t('ui.works.upscale')}</span>
        <Select
          size="small"
          value={model}
          onChange={setModel}
          style={{ minWidth: 190 }}
          options={models.map((m) => ({ value: m.id, label: `${pick(m.title)} · ${m.name}` }))}
        />
        <Segmented
          size="small"
          value={size}
          onChange={(v) => setSize(String(v))}
          options={UPSCALE_SIZES[kind].map((o) => ({ value: o.value, label: pick(o.label).replace(/（.*）| \(.*\)/, '') }))}
        />
        <Button size="small" type="primary" ghost icon={<ExpandAltOutlined />} loading={busy} onClick={go}>
          {t('ui.works.upscaleGo')}
        </Button>
      </div>
      <div className="wd-poster-hint">
        {items.map((a, i) => (
          <span key={a.id} className="mono" style={{ marginRight: 12 }}>
            {items.length > 1 ? `#${i + 1} ` : ''}
            {preview(a)}
          </span>
        ))}
        {cur && `${pick(cur.note)} · ${cur.license}`}
      </div>
    </div>
  );
}

/** Video in details: with a cover; set the current frame as cover or upload a custom one */
function VideoWithPoster({ asset }: { asset: Asset }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { message } = AntApp.useApp();
  const ref = useRef<HTMLVideoElement>(null);
  const done = () => {
    message.success(t('ui.works.posterSet'));
    qc.invalidateQueries({ queryKey: ['assets'] });
  };
  return (
    <div className="wd-video-wrap">
      <video ref={ref} className="wd-video" src={fileUrl(asset)} poster={thumbUrl(asset)} controls playsInline preload="metadata" />
      <Space size={6} wrap className="wd-poster-actions">
        <Button
          size="small"
          icon={<CameraOutlined />}
          onClick={() =>
            api(`/api/assets/${asset.id}/poster`, { body: { time: ref.current?.currentTime ?? 0 } }).then(done, (e) =>
              message.error((e as Error).message),
            )
          }
        >
          {t('ui.works.posterFromFrame')}
        </Button>
        <Upload
          accept="image/png,image/jpeg,image/webp"
          showUploadList={false}
          customRequest={async ({ file, onSuccess, onError }) => {
            const fd = new FormData();
            fd.append('file', file as Blob);
            try {
              const res = await fetch(`/api/assets/${asset.id}/poster`, { method: 'POST', body: fd, credentials: 'same-origin' });
              const j = await res.json();
              if (!res.ok) throw new Error(j.error ?? res.statusText);
              done();
              onSuccess?.(j);
            } catch (e) {
              message.error((e as Error).message);
              onError?.(e as Error);
            }
          }}
        >
          <Button size="small" icon={<PictureOutlined />}>
            {t('ui.works.posterUpload')}
          </Button>
        </Upload>
        <span className="wd-poster-hint">{asset.meta?.posterCustom ? t('ui.works.posterCustom') : t('ui.works.posterDefault')}</span>
      </Space>
    </div>
  );
}

function Section({ title, extra, children }: { title: ReactNode; extra?: ReactNode; children: ReactNode }) {
  return (
    <section className="wd-section">
      <div className="wd-section-head">
        <span className="eyebrow">{title}</span>
        {extra}
      </div>
      {children}
    </section>
  );
}

/**
 * A task may produce several files (e.g. generate → upscale): those wired to the Save / Output node are finals, the rest are intermediates.
 * Older tasks without an output node treat everything as final.
 */
function classifyMedia(task: Task | undefined, media: Asset[]) {
  const nodes = task?.graph?.nodes ?? [];
  const outputs = new Set(nodes.filter((n) => n.type.startsWith('output.')).map((n) => n.id));
  const finalNodes = new Set((task?.graph?.edges ?? []).filter((e) => outputs.has(e.target)).map((e) => e.source));
  // A film without an output node: the compose node's cut is the work, the scene clips are intermediate
  if (!finalNodes.size) for (const n of nodes) if (n.type === 'edit.compose') finalNodes.add(n.id);
  const nodeTitle = (id: string | null) => {
    const n = nodes.find((x) => x.id === id);
    if (!n) return '';
    const label = (n.data as { label?: string })?.label;
    return label || pick(NODE_TYPES.find((tp) => tp.type === n.type)?.title ?? { zh: n.type, en: n.type });
  };
  const isFinal = (a: Asset) => !finalNodes.size || (a.nodeId != null && finalNodes.has(a.nodeId));
  const sorted = [...media].sort((a, b) => Number(isFinal(b)) - Number(isFinal(a)));
  return { sorted, isFinal, nodeTitle, mixed: finalNodes.size > 0 && media.some((a) => !isFinal(a)) };
}

export function WorkDetail({
  task,
  media: rawMedia,
  onClose,
  variant = 'drawer',
}: {
  task?: Task;
  media: Asset[];
  onClose: () => void;
  variant?: 'drawer' | 'page';
}) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const { message } = AntApp.useApp();
  const { data: allAssets } = useAssets();
  const { sorted: media, isFinal, nodeTitle, mixed } = classifyMedia(task, rawMedia);
  const now = useNow(task?.status === 'running');
  const [coverOf, setCoverOf] = useState<string | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const { data: runs = [] } = useTasks({ workflowId: task?.workflowId ?? undefined, status: 'succeeded', limit: 30 });
  // The node whose output is the work: a film's compose node, or a muser track
  const composeId =
    task?.graph.nodes.find((n) => n.type === 'edit.compose')?.id ?? task?.graph.nodes.find((n) => n.type === 'music.procedural')?.id;
  const audioWork = !!composeId && task?.graph.nodes.find((n) => n.id === composeId)?.type === 'music.procedural';
  const versionList =
    task?.workflowId && composeId
      ? [...runs]
          .filter((r) => r.workflowId === task.workflowId)
          .sort((a, b) => a.createdAt - b.createdAt)
          .map((r, i) => {
            const outs = r.nodeStates?.[composeId]?.outputs;
            const out = (outs?.video ?? outs?.audio) as { assetId?: string; seconds?: number } | undefined;
            return {
              id: r.id,
              n: i + 1,
              label: r.label,
              assetId: out?.assetId,
              seconds: out?.seconds,
              current: r.id === task.id,
              at: r.createdAt,
              audio: audioWork,
            };
          })
          .reverse()
      : undefined;
  const badge = (a: Asset) =>
    mixed && (
      <div className="wd-media-badge">
        <Tag color={isFinal(a) ? 'success' : 'default'} variant="filled">
          {t(isFinal(a) ? 'works.final' : 'works.intermediate')}
        </Tag>
        {nodeTitle(a.nodeId) && <span>{t('ui.works.fromNode', { node: nodeTitle(a.nodeId) })}</span>}
        {a.meta?.width ? <span className="mono">{`${a.meta.width}×${a.meta.height}`}</span> : null}
      </div>
    );
  const input = task ? taskInput(task) : null;
  // Multi-module workflows (module = workflow) are classified by output media: video first, then image, then audio
  const kinds = new Set(media.map((x) => x.kind));
  const m: ModuleKind =
    task?.module === 'music' || task?.module === 'image' || task?.module === 'video'
      ? task.module
      : kinds.has('video')
        ? 'video'
        : kinds.has('image')
          ? 'image'
          : 'music';
  const v = input?.values ?? {};
  const copy = (text: string) => navigator.clipboard.writeText(text).then(() => message.success(t('ui.works.copied')));
  const lyrics = String(v.lyrics ?? '');
  const prompt = String(v.prompt ?? '');
  // A muser (procedural) track has no song-model inputs: its arrangement lives in the desk
  const procedural = !!task?.graph.nodes.some((n) => n.type === 'music.procedural');
  const params = (input && !procedural ? PARAM_KEYS[m] : [])
    .map((k) => [k, showValue(k, v[k])] as const)
    .filter(([, x]) => x !== null && x !== '' && x !== 'auto') as [string, string][];
  const refs = REF_KEYS.map((k) => [k, v[k] as string | null] as const).filter(([, id]) => !!id);
  const assetById = new Map((allAssets ?? []).map((a) => [a.id, a]));
  const hasInputs =
    !procedural &&
    (!!prompt.trim() || !!lyrics.trim() || !!(v.style as string[] | undefined)?.length || !!v.abc || refs.length > 0 || params.length > 0);
  const providers = Object.values(task?.providers ?? {});
  const isMock = providers.length > 0 && providers.every((p) => p === 'mock');

  const dlLyrics = () => {
    const blob = new Blob([lyrics], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${task?.title || 'lyrics'}.txt`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const main =
    (mixed ? media.filter(isFinal) : media).find((a) => a.kind === 'video') ??
    media.find((a) => a.kind === 'image') ??
    media.find((a) => a.kind === 'audio');
  // Codecs and bit rate (probed on the server once)
  const mediaId = main && (main.kind === 'video' || main.kind === 'audio') ? main.id : null;
  const { data: mi } = useQuery({
    queryKey: ['media-info', mediaId],
    queryFn: () =>
      api<{ bitrate?: number; video?: { codec: string; profile?: string }; audio?: { codec: string; bitrate?: number } }>(
        `/api/assets/${mediaId}/media-info`,
      ),
    enabled: !!mediaId,
    staleTime: Infinity,
    retry: false,
  });
  const codec = [mi?.video && `${mi.video.codec}${mi.video.profile ? ` ${mi.video.profile}` : ''}`, mi?.audio?.codec]
    .filter(Boolean)
    .join(' · ');
  const rate = (b?: number) => (!b ? '' : b >= 1e6 ? `${(b / 1e6).toFixed(1)} Mbps` : `${Math.round(b / 1000)} kbps`);

  const { data: timeline } = useTimeline(task);
  const wallMs = timeline?.totalMs ?? 0;
  if (!task) return variant === 'page' ? null : <Drawer open={false} onClose={onClose} />;
  const showWall = wallMs > (taskRunMs(task) ?? 0) + 5000;
  const stageEl = (
    <>
      {/* The work itself */}
      {media.length > 0 && (
        <div className="wd-stage">
          {media.map((a) =>
            a.kind === 'audio' ? (
              <div key={a.id} className="wd-audio">
                <AudioWave src={fileUrl(a)} height={72} color={MODULE_COLOR[m]} />
              </div>
            ) : a.kind === 'video' ? (
              <div key={a.id} className={`wd-media${mixed && !isFinal(a) ? ' is-intermediate' : ''}`}>
                {badge(a)}
                <VideoWithPoster asset={a} />
              </div>
            ) : null,
          )}
          {media.some((a) => a.kind === 'image') && (
            <Image.PreviewGroup>
              <div className={`wd-images n${Math.min(4, media.filter((a) => a.kind === 'image').length)}`}>
                {media
                  .filter((a) => a.kind === 'image')
                  .map((a) => (
                    <Image key={a.id} src={fileUrl(a)} alt={a.name} />
                  ))}
              </div>
            </Image.PreviewGroup>
          )}
        </div>
      )}
      {task.status === 'failed' && task.error && (
        <div className="wd-error">
          <b>{t('ui.works.failedReason')}</b>
          <div className="mono">{task.error}</div>
        </div>
      )}
    </>
  );
  const W = Number(main?.meta?.width) || 0;
  const H = Number(main?.meta?.height) || 0;
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
  const ratio = W && H ? `${W / gcd(W, H)}:${H / gcd(W, H)}` : '';
  // Cloud time of the work: every cloud call's run time, and its wait (queue + cold start), from the async results
  const clouds = [...new Map(media.map((a) => [JSON.stringify(a.meta?.cloud ?? null), a.meta?.cloud])).values()].filter(
    (c): c is { runSeconds?: number; waitSeconds?: number } => !!c && c.runSeconds !== undefined,
  );
  const cloudRun = clouds.reduce((x, c) => x + (c.runSeconds ?? 0), 0);
  const cloudWait = clouds.reduce((x, c) => x + (c.waitSeconds ?? 0), 0);
  const scenesN = task?.graph.nodes.filter((n) => n.type === 'motion.scene').length ?? 0;
  const safeId = task?.graph.nodes.map((n) => n.data?.params?.safe_zone).find((z) => typeof z === 'string' && z !== 'none') as
    string | undefined;
  const spec: [string, string, ReactNode][] = main
    ? ([
        [t('works.spec.resolution'), W && H ? `${W}×${H}` : '', <ExpandOutlined key="i" />],
        [t('works.spec.ratio'), ratio === '135:76' ? '16:9' : ratio, <BorderOutlined key="i" />],
        [
          t('works.spec.duration'),
          main.meta?.seconds ? fmtDuration(Number(main.meta.seconds) * 1000) : '',
          <ClockCircleOutlined key="i" />,
        ],
        [t('works.spec.fps'), main.meta?.fps ? `${main.meta.fps} fps` : '', <DashboardOutlined key="i" />],
        [t('works.spec.format'), extOf(main).toUpperCase(), <FileOutlined key="i" />],
        [t('works.spec.codec'), codec, <CodeOutlined key="i" />],
        [t('works.spec.bitrate'), rate(mi?.bitrate), <ThunderboltOutlined key="i" />],
        [
          t('works.spec.cloud'),
          clouds.length ? t('works.spec.cloudV', { run: fmtDuration(cloudRun * 1000), wait: fmtDuration(cloudWait * 1000) }) : '',
          <CloudOutlined key="i" />,
        ],
        [t('works.spec.size'), main.size ? fmtSize(main.size) : '', <DatabaseOutlined key="i" />],
        [t('works.spec.scenes'), scenesN ? t('works.spec.scenesN', { n: scenesN }) : '', <ScenesOutlined key="i" />],
        [
          t('works.spec.safe'),
          safeId ? pick(SAFE_ZONES.find((z) => z.id === safeId)?.label ?? { zh: safeId, en: safeId }) : '',
          safeId ? <SafeZoneIcon key="i" zone={safeId} /> : null,
        ],
        [t('works.spec.loudness'), main.meta?.lufs != null ? `${Number(main.meta.lufs).toFixed(1)} LUFS` : '', <SoundOutlined key="i" />],
      ].filter(([, v]) => !!v) as [string, string, ReactNode][])
    : [];
  const specEl = spec.length > 0 && (
    <dl className="wd-spec" aria-label={t('works.spec.title')}>
      {spec.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd className="mono">{v}</dd>
        </div>
      ))}
    </dl>
  );
  const barEl = (
    <>
      <div className="wd-bar">
        <StatusTag status={task.status} />
        <Tooltip title={isMock ? t('ui.common.demo') : 'Amazon SageMaker Async'}>
          {isMock ? <ExperimentOutlined style={{ color: 'var(--gold)' }} /> : <CloudOutlined style={{ color: 'var(--video)' }} />}
        </Tooltip>
        <span className="wd-when mono">
          {t('ui.works.created')} {dayjs(task.createdAt).format('YYYY-MM-DD HH:mm')}
          {task.finishedAt &&
            task.startedAt &&
            ` · ${t('ui.works.took')} ${Math.max(1, Math.round((taskRunMs(task) ?? task.finishedAt - task.startedAt) / 1000))}s`}
        </span>
        {((mixed ? media.filter(isFinal) : media).length > 1 || task.batchId) && (
          <Button
            icon={<AppstoreAddOutlined />}
            onClick={() => nav(task.batchId ? `/works/pick?batch=${task.batchId}` : `/works/pick?task=${task.id}`)}
          >
            {t('ui.works.pick')}
          </Button>
        )}
        <Button type="primary" icon={<RedoOutlined />} onClick={() => nav(`/${m}?from=${task.id}`)}>
          {t('ui.works.reuse')}
        </Button>
      </div>
      {variant !== 'page' && specEl}
      {task.status === 'succeeded' && <FeedbackBar key={task.id} taskId={task.id} module={m} />}
      {task.status === 'succeeded' && (
        <div className="wd-stars">
          <StarRating type="task" id={task.id} />
        </div>
      )}
    </>
  );
  const toolsEl = (
    <>
      {media
        .filter((a) => a.kind === 'video')
        .slice(0, 1)
        .map((a) => (
          <LipsyncButtons key={a.id} video={a} />
        ))}
      {media.some((a) => a.kind === 'image' || a.kind === 'video') && <UpscaleButtons media={media} />}
      {m === 'image' && media.some((a) => a.kind === 'image') && (
        <Space wrap style={{ marginTop: 10 }}>
          {media
            .filter((a) => a.kind === 'image')
            .map((a, i, arr) => (
              <Button key={a.id} size="small" icon={<VideoCameraAddOutlined />} onClick={() => nav(`/video?first=${a.id}`)}>
                {t('ui.works.asFirstFrame')}
                {arr.length > 1 ? ` #${i + 1}` : ''}
              </Button>
            ))}
        </Space>
      )}
    </>
  );
  const inputsEl = (
    <>
      {/* Original inputs: only when there is something to show (a film made by the agent has none of its own) */}
      {hasInputs && (
        <>
          <div className="wd-inputs-head">
            <span className="composer-no">✎</span>
            <span className="display">{t('ui.works.inputs')}</span>
            <Button
              size="small"
              type="text"
              icon={<CopyOutlined />}
              onClick={() => copy(JSON.stringify({ title: task.title, ...v }, null, 2))}
            >
              {t('ui.works.copyAll')}
            </Button>
          </div>
          {m === 'music' && (
            <>
              {(v.style as string[] | undefined)?.length ? (
                <Section title={t('ui.works.style')}>
                  <div className="wd-tags">
                    {(v.style as string[]).map((s) => (
                      <Tag key={s} variant="filled">
                        {s}
                      </Tag>
                    ))}
                  </div>
                </Section>
              ) : null}
              <Section
                title={t('ui.works.lyrics')}
                extra={
                  lyrics && (
                    <Button size="small" type="text" icon={<CopyOutlined />} onClick={() => copy(lyrics)}>
                      {t('ui.works.copyLyrics')}
                    </Button>
                  )
                }
              >
                <LyricsSheet text={lyrics} />
              </Section>
              {v.abc ? (
                <Section title={t('ui.works.abc')}>
                  <pre className="mono wd-pre">{String(v.abc)}</pre>
                </Section>
              ) : null}
            </>
          )}
          {m !== 'music' && prompt && (
            <Section
              title={t('ui.works.prompt')}
              extra={
                prompt && (
                  <Button size="small" type="text" icon={<CopyOutlined />} onClick={() => copy(prompt)}>
                    {t('ui.works.copyPrompt')}
                  </Button>
                )
              }
            >
              <div className={`wd-prompt${m === 'video' ? ' mono' : ''}`}>{prompt}</div>
              {v.negative_prompt ? (
                <div className="wd-negative">
                  <span className="eyebrow">{t('ui.works.negative')}</span> {String(v.negative_prompt)}
                </div>
              ) : null}
            </Section>
          )}
          {refs.length > 0 && (
            <Section title={t('ui.works.refs')}>
              <div className="wd-refs">
                {refs.map(([k, id]) => {
                  const a = assetById.get(id!);
                  return (
                    <div key={k} className="wd-ref">
                      {a?.kind === 'image' ? <img src={fileUrl(a)} alt={a.name} /> : <div className="wd-ref-ph mono">{a?.kind ?? '?'}</div>}
                      <span className="mono">{k.replace(/AssetId$/, '')}</span>
                    </div>
                  );
                })}
              </div>
            </Section>
          )}
          {params.length > 0 && (
            <Section title={t('ui.works.params')}>
              <dl className="wd-params">
                {params.map(([k, x]) => (
                  <div key={k}>
                    <dt>{t(`works.p.${k}`, { defaultValue: k })}</dt>
                    <dd className="mono">{x}</dd>
                  </div>
                ))}
              </dl>
            </Section>
          )}
        </>
      )}

    </>
  );
  const restEl = (
    <>
      {/* Downloads */}
      <Section title={t('ui.works.files')}>
        {media.length === 0 && !lyrics ? (
          <div className="wd-muted">{t('ui.works.noFiles')}</div>
        ) : (
          <div className="wd-files">
            {(mixed ? media.filter(isFinal) : media).map((a) => (
              <a key={a.id} className="wd-file" href={fileUrl(a, true)} download>
                <DownloadOutlined />
                <span className="wd-file-name">
                  {a.name}
                  {mixed && <span className="wd-file-role"> · {t(isFinal(a) ? 'works.final' : 'works.intermediate')}</span>}
                </span>
                <span className="mono wd-file-meta">
                  {extOf(a).toUpperCase()} · {fmtSize(a.size)}
                  {a.meta?.width ? ` · ${a.meta.width}×${a.meta.height}` : ''}
                  {a.meta?.seconds ? ` · ${Math.round(a.meta.seconds)}s` : ''}
                </span>
              </a>
            ))}
            {mixed && media.some((a) => !isFinal(a)) && (
              <Collapse
                ghost
                size="small"
                items={[
                  {
                    key: 'parts',
                    label: t('ui.works.parts', { n: media.filter((a) => !isFinal(a)).length }),
                    children: (
                      <div className="wd-files">
                        {media
                          .filter((a) => !isFinal(a))
                          .map((a) => (
                            <a key={a.id} className="wd-file" href={fileUrl(a, true)} download>
                              <DownloadOutlined />
                              <span className="wd-file-name">{nodeTitle(a.nodeId) || a.name}</span>
                              <span className="mono wd-file-meta">
                                {extOf(a).toUpperCase()} · {fmtSize(a.size)}
                                {a.meta?.seconds ? ` · ${Math.round(a.meta.seconds)}s` : ''}
                              </span>
                            </a>
                          ))}
                      </div>
                    ),
                  },
                ]}
              />
            )}
            {m === 'music' && lyrics && (
              <button type="button" className="wd-file" onClick={dlLyrics}>
                <FileTextOutlined />
                <span className="wd-file-name">{t('ui.works.dlLyrics')}</span>
                {/* nosemgrep: jsx-not-internationalized -- file format label (TXT), not language text */}
                <span className="mono wd-file-meta">TXT</span>
              </button>
            )}
          </div>
        )}
        {/* The finished film of every other version, downloadable without switching to it */}
        {(versionList?.filter((v) => !v.current && v.assetId).length ?? 0) > 0 && (
          <Collapse
            ghost
            size="small"
            items={[
              {
                key: 'versions',
                label: t('ui.works.otherVersions', { n: versionList!.filter((v) => !v.current && v.assetId).length }),
                children: (
                  <div className="wd-files">
                    {versionList!
                      .filter((v) => !v.current && v.assetId)
                      .map((v) => (
                        <a key={v.id} className="wd-file" href={fileUrl({ id: v.assetId! }, true)} download>
                          <DownloadOutlined />
                          <span className="wd-file-name">
                            {t('ui.works.version', { n: v.n })}
                            {v.label ? ` · ${v.label}` : ''}
                          </span>
                          {/* nosemgrep: jsx-not-internationalized -- file format label (MP4), seconds and a date; no language text */}
                          <span className="mono wd-file-meta">
                            MP4{v.seconds ? ` · ${Math.round(v.seconds)}s` : ''} · {dayjs(v.at).format('MM-DD HH:mm')}
                          </span>
                        </a>
                      ))}
                  </div>
                ),
              },
            ]}
          />
        )}
        {media.some((a) => a.kind === 'video') && <JianyingExport task={task} />}
        {toolsEl}
      </Section>

      {inputsEl}
      {(task.status === 'failed' || task.status === 'cancelled') && (
        <Button
          icon={<RedoOutlined />}
          onClick={() => api(`/api/tasks/${task.id}/retry`, { method: 'POST' }).then(() => qc.invalidateQueries({ queryKey: ['tasks'] }))}
        >
          {t('ui.works.retry')}
        </Button>
      )}
    </>
  );
  if (variant === 'page') {
    const active = task.status === 'running' || task.status === 'queued';
    const ended = task.status === 'failed' || task.status === 'cancelled';
    const reviews = waitingReviews(task);
    const brief = briefOf(task);
    const editable =
      task.status === 'succeeded' && ((!!task.workflowId && task.graph.nodes.some((n) => n.type === 'motion.scene')) || procedural);
    const isFilm =
      task.status === 'succeeded' &&
      !!task.workflowId &&
      task.graph.nodes.some((n) => n.type === 'motion.scene') &&
      task.graph.nodes.some((n) => n.type === 'edit.compose');
    const refresh = () => {
      void qc.invalidateQueries({ queryKey: ['task', task.id] });
      void qc.invalidateQueries({ queryKey: ['tasks'] });
    };
    const finals = mixed ? media.filter(isFinal) : media;
    // One line of facts next to the title: frame, length, platform
    const summary = [
      ratio === '135:76' ? '16:9' : ratio,
      main?.meta?.seconds ? fmtDuration(Number(main.meta.seconds) * 1000) : '',
      safeId ? pick(SAFE_ZONES.find((z) => z.id === safeId)?.label ?? { zh: safeId, en: safeId }) : '',
    ].filter(Boolean);
    const runT = fmtDuration(taskRunMs(task) ?? 0);
    const infoEl = (
      <div className="wd-info">
        {specEl}
        <div className="wd-when mono">
          {t('ui.works.created')} {dayjs(task.createdAt).format('YYYY-MM-DD HH:mm')} · {t('ui.taskpage.total', { t: runT })}
          {showWall && ` · ${t('ui.taskpage.wall', { t: fmtDuration(wallMs) })}`}
          {isMock && ` · ${t('ui.common.demo')}`}
        </div>
        {task.status === 'succeeded' && <FeedbackBar key={task.id} taskId={task.id} module={m} />}
        {task.status === 'succeeded' && (
          <div className="wd-stars">
            <StarRating type="task" id={task.id} />
          </div>
        )}
        {toolsEl}
        {inputsEl}
      </div>
    );
    const head = (extra?: ReactNode, more?: ReactNode) => (
        <header className="kf-task-head">
          <Link to="/works" className="kf-task-back" aria-label={t('ui.nav.works')} title={t('ui.nav.works')}>
            <ArrowLeftOutlined />
          </Link>
          <WorkTitle task={task} />
          {summary.length > 0 && (
            <span className="kf-task-spec">
              <Popover content={specEl || null} placement="bottomLeft" arrow={false} overlayClassName="kf-spec-pop">
                <span className="kf-spec-tag" tabIndex={0}>
                  <InfoCircleOutlined />
                  {[W && H ? `${W}×${H}` : '', ...summary].filter(Boolean).join(' · ')}
                </span>
              </Popover>
            </span>
          )}
          <Tooltip
            title={
              active
                ? undefined
                : [t('ui.taskpage.total', { t: runT }), showWall ? t('ui.taskpage.wall', { t: fmtDuration(wallMs) }) : ''].filter(Boolean).join(' · ')
            }
          >
            <span className={`kf-task-pill is-${task.status}`}>
              {active && <LoadingOutlined />}
              {t(`status.${task.status}`)}
              <span className="mono">{fmtDuration(active ? taskRunMs(task, now) : showWall ? wallMs : (taskRunMs(task) ?? 0))}</span>
            </span>
          </Tooltip>
          <span className="kf-task-tools">
            {active && (
              <Popconfirm
                title={t('ui.tasks.cancelConfirm')}
                onConfirm={() => api(`/api/tasks/${task.id}/cancel`, { method: 'POST' }).then(refresh)}
              >
                <Button icon={<StopOutlined />}>{t('ui.works.stop')}</Button>
              </Popconfirm>
            )}
            {ended && (
              <Button icon={<RedoOutlined />} onClick={() => api(`/api/tasks/${task.id}/retry`, { method: 'POST' }).then(refresh)}>
                {t('ui.works.retry')}
              </Button>
            )}
            {more}
            {extra}
            <WorkDownloads
              primary={isFilm}
              task={task}
              finals={finals}
              parts={mixed ? media.filter((a) => !isFinal(a)) : []}
              others={versionList?.filter((v) => !v.current && v.assetId) ?? []}
              lyrics={m === 'music' && lyrics ? dlLyrics : undefined}
              nodeTitle={nodeTitle}
            />
            <WorkMenu
              task={task}
              active={active}
              onInfo={editable ? () => setInfoOpen(true) : undefined}
              onReuse={() => nav(`/${m}?from=${task.id}`)}
              onPick={
                finals.length > 1 || task.batchId
                  ? () => nav(task.batchId ? `/works/pick?batch=${task.batchId}` : `/works/pick?task=${task.id}`)
                  : undefined
              }
            />
          </span>
        </header>
    );
    const stageNode = (
            <TaskStage
              task={task}
              assets={finals}
              now={now}
              downloads={false}
              versions={versionList}
              onVersion={(vid) => nav(`/works/${vid}`)}
              controls={
                <>
                  {media
                    .filter((a) => a.kind === 'video' && isFinal(a))
                    .slice(0, 1)
                    .map((a) => (
                      <span key={a.id} className="wd-page-cover">
                        <Button size="small" icon={<PictureOutlined />} onClick={() => setCoverOf(a.id)}>
                          {t('ui.works.coverEdit')}
                        </Button>
                        <Modal
                          open={coverOf === a.id}
                          onCancel={() => setCoverOf(null)}
                          footer={null}
                          destroyOnHidden
                          centered
                          width={Number(a.meta?.height) > Number(a.meta?.width) ? 440 : 820}
                          className="wd-cover-modal"
                          styles={{ body: { maxHeight: 'calc(100vh - 140px)', overflowY: 'auto' } }}
                          title={t('ui.works.coverTools')}
                        >
                          <VideoWithPoster asset={a} />
                        </Modal>
                      </span>
                    ))}
                </>
              }
            />
    );
    const drawer = editable && (
      <Drawer open={infoOpen} onClose={() => setInfoOpen(false)} width={560} title={t('ui.works.info')} className="wd-info-drawer">
        {infoEl}
      </Drawer>
    );
    if (isFilm || (procedural && task.status === 'succeeded' && !!task.workflowId))
      return (
        <div className={`kf-task kf-work is-film${isFilm ? '' : ' is-music'}`} style={{ ['--mc' as string]: MODULE_COLOR[m] }}>
          <FilmLayout
            task={task}
            assets={rawMedia}
            head={head}
            stage={stageNode}
            brief={brief}
            briefAt={versionList?.at(-1)?.at ?? task.createdAt}
            chips={summary}
            version={versionList?.find((v) => v.current)?.n}
            tools={procedural ? <MuserDesk task={task} compact /> : undefined}
          />
          {drawer}
        </div>
      );
    return (
      <div className="kf-task kf-work" style={{ ['--mc' as string]: MODULE_COLOR[m] }}>
        {head()}
        {brief && (active || ended || !media.length) && (
          <div className="kf-task-brief">
            <span>{t('ui.taskpage.brief')}</span>
            <Typography.Paragraph ellipsis={{ rows: 2, expandable: 'collapsible' }}>{brief}</Typography.Paragraph>
          </div>
        )}
        <div className="kf-task-grid kf-work-grid">
          <div className="kf-stage-col wd wd-page-stage" style={{ ['--mc' as string]: MODULE_COLOR[m] }}>
            {stageNode}
          </div>
          <aside className="kf-task-side wd wd-page-info" style={{ ['--mc' as string]: MODULE_COLOR[m] }}>
            {reviews.map(([nodeId, st]) => (
              <ReviewPanel key={nodeId} task={task} nodeId={nodeId} state={st} assets={rawMedia} />
            ))}
            {/* Still making it (or it failed): how the run is going is all there is to show */}
            {(active || ended) && <RunDetails task={task} assets={rawMedia} initialTab={ended ? 'logs' : 'steps'} />}
            {/* Done: change it (films, muser tracks) or, for the rest, its details; how it was made folded below */}
            {!active && !ended && (
              <>
                {procedural && <MuserDesk task={task} />}
                {!editable && infoEl}
                <Collapse
                  ghost
                  size="small"
                  className="wd-run"
                  items={[
                    {
                      key: 'run',
                      label: `${t('works.tabs.run')} · ${showWall ? fmtDuration(wallMs) : runT}`,
                      children: <RunDetails task={task} assets={rawMedia} />,
                    },
                  ]}
                />
              </>
            )}
          </aside>
        </div>
        {drawer}
      </div>
    );
  }
  return (
    <Drawer
      open={!!task}
      onClose={onClose}
      width={760}
      className="work-drawer"
      styles={{ header: { borderBottom: `3px solid ${MODULE_COLOR[m]}` } }}
      title={
        task && (
          <div className="wd-title">
            <span className={`seal ${m}`} style={{ width: 30, height: 30, fontSize: 17, flex: 'none' }}>
              {t(`nav.${m}`).slice(0, 1)}
            </span>
            <span className="display wd-title-text" title={task.title}>
              {task.title}
            </span>
          </div>
        )
      }
    >
      <div className="wd" style={{ ['--mc' as string]: MODULE_COLOR[m] }}>
        {barEl}
        {stageEl}
        {restEl}
      </div>
    </Drawer>
  );
}

/** A finished film: the player and its storyboard on the left; on the right the feed of asks, changes and steps over the request box */
function FilmLayout({
  task,
  assets,
  head,
  stage,
  brief,
  briefAt,
  chips,
  version,
  tools,
}: {
  /** More buttons in the header beside Polish (a muser track: its arrangement desk) */
  tools?: ReactNode;
  task: Task;
  assets: Asset[];
  head: (extra?: ReactNode, more?: ReactNode) => ReactNode;
  stage: ReactNode;
  brief: string;
  briefAt: number;
  chips: string[];
  version?: number;
}) {
  const { t } = useTranslation();
  const r = useFilmRevise(task, assets);
  const [details, setDetails] = useState(false);
  return (
    <>
      {head(
        <Button icon={<StarOutlined />} onClick={() => void r.send(true)} disabled={r.sending || r.busy} title={t('ui.revise.polishHint')}>
          {t('ui.revise.polish')}
        </Button>,
        tools,
      )}
      <div className="kf-task-grid kf-work-grid kf-film-grid">
        <div className="kf-film-left wd wd-page-stage">
          {stage}
          <SceneBoard r={r} />
        </div>
        <aside className="kf-feed">
          <ReviseFeed
            r={r}
            brief={brief}
            briefAt={briefAt}
            chips={chips}
            version={version}
            steps={<RunSteps task={task} />}
            onDetails={() => setDetails(true)}
          />
          <ReviseBox r={r} />
        </aside>
      </div>
      <Drawer open={details} onClose={() => setDetails(false)} width={560} title={t('ui.revise.details')} destroyOnHidden>
        <RunDetails task={task} assets={assets} />
      </Drawer>
    </>
  );
}

type OtherVersion = { id: string; n: number; label?: string | null; assetId?: string; seconds?: number; at: number };

/** Download ▾ on the work page: the finished files, the other versions' films, the scene clips, and the JianYing draft */
function WorkDownloads({
  primary,
  task,
  finals,
  parts,
  others,
  lyrics,
  nodeTitle,
}: {
  primary?: boolean;
  task: Task;
  finals: Asset[];
  parts: Asset[];
  others: OtherVersion[];
  lyrics?: () => void;
  nodeTitle: (id: string | null) => string;
}) {
  const { t } = useTranslation();
  const jy = useJianyingAvailable() && task.status === 'succeeded' && finals.some((a) => a.kind === 'video');
  const [jyOpen, setJyOpen] = useState(false);
  const file = (a: Asset, name = a.name) => ({
    key: `f:${a.id}`,
    icon: <DownloadOutlined />,
    label: (
      <a href={fileUrl(a, true)} download className="wd-dl-item">
        <span>{name}</span>
        <span className="mono">
          {extOf(a).toUpperCase()} · {fmtSize(a.size)}
          {a.meta?.seconds ? ` · ${Math.round(Number(a.meta.seconds))}s` : ''}
        </span>
      </a>
    ),
  });
  const items: NonNullable<MenuProps['items']> = [
    ...finals.map((a) => file(a)),
    ...(lyrics ? [{ key: 'lyrics', icon: <FileTextOutlined />, label: t('ui.works.dlLyrics'), onClick: lyrics }] : []),
    ...(others.length
      ? [
          {
            key: 'others',
            label: t('ui.works.otherVersions', { n: others.length }),
            children: others.map((v) => ({
              key: `v:${v.id}`,
              label: (
                <a href={fileUrl({ id: v.assetId! }, true)} download className="wd-dl-item">
                  <span>
                    {t('ui.works.version', { n: v.n })}
                    {v.label ? ` · ${v.label}` : ''}
                  </span>
                  {/* nosemgrep: jsx-not-internationalized -- file format label (MP4), seconds and a date; no language text */}
                  <span className="mono">
                    MP4{v.seconds ? ` · ${Math.round(v.seconds)}s` : ''} · {dayjs(v.at).format('MM-DD HH:mm')}
                  </span>
                </a>
              ),
            })),
          },
        ]
      : []),
    ...(parts.length
      ? [{ key: 'parts', label: t('ui.works.parts', { n: parts.length }), children: parts.map((a) => file(a, nodeTitle(a.nodeId) || a.name)) }]
      : []),
    ...(jy ? [{ type: 'divider' as const }, { key: 'jy', icon: <ScissorOutlined />, label: t('ui.jy.export'), onClick: () => setJyOpen(true) }] : []),
  ];
  if (!items.length) return null;
  return (
    <>
      <Dropdown trigger={['click']} menu={{ items }} placement="bottomRight">
        <Button type={primary ? 'primary' : 'default'} icon={<DownloadOutlined />}>
          {t('ui.works.download')} <DownOutlined style={{ fontSize: 10 }} />
        </Button>
      </Dropdown>
      {jy && <JianyingExport task={task} open={jyOpen} onClose={() => setJyOpen(false)} />}
    </>
  );
}

/** ⋯ on the work page: details, open in the workflow editor, make again; name / continue from this version; delete */
function WorkMenu({
  task,
  active,
  onInfo,
  onReuse,
  onPick,
}: {
  task: Task;
  active: boolean;
  onInfo?: () => void;
  onReuse: () => void;
  onPick?: () => void;
}) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const { message, modal } = AntApp.useApp();
  const { data: runs = [] } = useTasks({ workflowId: task.workflowId ?? undefined, status: 'succeeded', limit: 30 });
  const list = task.workflowId ? [...runs].filter((r) => r.workflowId === task.workflowId).sort((a, b) => a.createdAt - b.createdAt) : [];
  const [naming, setNaming] = useState<string | null>(null);
  const [perf, setPerf] = useState(false);
  const idx = list.findIndex((r) => r.id === task.id);
  const isLatest = idx === list.length - 1;
  const nameOf = (r: Task, i: number) => `${t('ui.works.version', { n: i + 1 })}${r.label ? ` · ${r.label}` : ''}`;
  const gone = () => {
    message.success(t('ui.common.deleted'));
    void qc.invalidateQueries({ queryKey: ['tasks'] });
    nav('/works');
  };
  const rename = async () => {
    await api(`/api/tasks/${task.id}`, { method: 'PATCH', body: { label: (naming ?? '').trim() } });
    setNaming(null);
    void qc.invalidateQueries({ queryKey: ['tasks'] });
    void qc.invalidateQueries({ queryKey: ['task', task.id] });
  };
  const restore = () =>
    modal.confirm({
      title: t('ui.works.restoreTitle', { name: nameOf(task, idx) }),
      content: t('ui.works.restoreBody'),
      okText: t('ui.works.restoreGo'),
      onOk: async () => {
        await api(`/api/tasks/${task.id}/restore`, { method: 'POST' });
        void qc.invalidateQueries({ queryKey: ['workflow', task.workflowId] });
        message.success(t('ui.works.restored', { name: nameOf(task, idx) }));
      },
    });
  const items: NonNullable<MenuProps['items']> = [
    ...(onInfo ? [{ key: 'info', label: t('ui.works.info'), icon: <InfoCircleOutlined /> }] : []),
    { key: 'perf', label: t('ui.perfpage.runTitle'), icon: <DashboardOutlined /> },
    { key: 'canvas', label: t('ui.works.openCanvas'), icon: <ApartmentOutlined /> },
    { key: 'reuse', label: t('ui.works.reuse'), icon: <RedoOutlined /> },
    ...(onPick ? [{ key: 'pick', label: t('ui.works.pick'), icon: <AppstoreAddOutlined /> }] : []),
    ...(idx >= 0
      ? [
          { type: 'divider' as const },
          { key: 'name', label: t('ui.works.rename'), icon: <EditOutlined /> },
          ...(!isLatest ? [{ key: 'restore', label: t('ui.works.restoreGo'), icon: <RollbackOutlined /> }] : []),
        ]
      : []),
    ...(!active
      ? [
          { type: 'divider' as const },
          ...(list.length > 1 ? [{ key: 'delete', label: t('ui.works.deleteVersion'), icon: <DeleteOutlined />, danger: true }] : []),
          { key: 'deleteWork', label: t('ui.works.deleteWork'), icon: <DeleteOutlined />, danger: true },
        ]
      : []),
  ];
  const onClick = ({ key }: { key: string }) => {
    if (key === 'info') onInfo?.();
    if (key === 'perf') setPerf(true);
    if (key === 'canvas')
      void taskCanvas(task).then(
        (to) => nav(to),
        () => {},
      );
    if (key === 'reuse') onReuse();
    if (key === 'pick') onPick?.();
    if (key === 'name') setNaming(task.label ?? '');
    if (key === 'restore') restore();
    if (key === 'delete')
      modal.confirm({
        title: t('ui.tasks.deleteConfirm'),
        okButtonProps: { danger: true },
        onOk: () => api(`/api/tasks/${task.id}`, { method: 'DELETE' }).then(gone),
      });
    if (key === 'deleteWork')
      modal.confirm({
        title: t('ui.works.deleteWorkConfirm'),
        content: t('ui.works.deleteWorkSub'),
        okText: t('ui.works.deleteWork'),
        okButtonProps: { danger: true },
        onOk: () =>
          api(`/api/works/${task.id}`, { method: 'DELETE' }).then(gone, (e: Error) =>
            message.error(/task_active/.test(e.message) ? t('ui.works.deleteWorkActive') : e.message),
          ),
      });
  };
  return (
    <>
      <Dropdown trigger={['click']} menu={{ items, onClick }} placement="bottomRight">
        <Button icon={<EllipsisOutlined />} aria-label={t('ui.works.more')} />
      </Dropdown>
      {perf && <TaskPerf taskId={task.id} open onClose={() => setPerf(false)} />}
      <Modal open={naming !== null} title={t('ui.works.rename')} onCancel={() => setNaming(null)} onOk={() => void rename()} destroyOnHidden>
        <Input
          autoFocus
          value={naming ?? ''}
          maxLength={40}
          placeholder={t('ui.works.renamePh')}
          onChange={(e) => setNaming(e.target.value)}
          onPressEnter={() => void rename()}
        />
      </Modal>
    </>
  );
}

/** The work's title in the header, edited in place (renames the work: its workflow and every version) */
function WorkTitle({ task }: { task: Task }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  return (
    <InlineTitle
      value={task.title}
      label={t('ui.works.renameWork')}
      onSave={async (v) => {
        await api(`/api/tasks/${task.id}/title`, { body: { title: v } });
        void qc.invalidateQueries({ queryKey: ['tasks'] });
        void qc.invalidateQueries({ queryKey: ['task'] });
        void qc.invalidateQueries({ queryKey: ['workflows'] });
        void qc.invalidateQueries({ queryKey: ['workflow'] });
      }}
    />
  );
}
