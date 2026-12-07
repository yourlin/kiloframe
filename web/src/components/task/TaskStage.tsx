import { useState, type ReactNode } from 'react';
import { Button, Progress, Space, Typography } from 'antd';
import { DownloadOutlined, PictureOutlined, SoundOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { fileUrl, taskRunMs, type Asset, type Task } from '../../lib/api';
import { MediaPreview } from '../MediaPreview';
import { currentStage } from '../taskStatus';
import { fmtDuration } from '../manage/util';
import { orderAssets } from './taskUtil';
import { ThumbPager } from './ThumbPager';
import { SafeOverlay, SafePreviewControl, useSafePreview } from '../SafeZone';

/** Big preview on the left: the chosen output (video > image > audio), thumbnails to switch, a status overlay while running */
export function TaskStage({
  task,
  assets,
  now,
  downloads = true,
  versions,
  onVersion,
  controls,
}: {
  task: Task;
  assets: Asset[];
  now: number;
  /** The download row under the picture (off where the page lists the files itself) */
  downloads?: boolean;
  /** Versions of the work (runs of its workflow): shown beside the picture instead of the outputs; click opens one */
  versions?: { id: string; n: number; label?: string | null; assetId?: string; seconds?: number; current: boolean; audio?: boolean }[];
  onVersion?(id: string): void;
  /** Buttons on the row under the picture, left of the safe-zone switch (e.g. change cover) */
  controls?: ReactNode;
}) {
  const { t } = useTranslation();
  const media = assets.filter((a) => ['video', 'image', 'audio'].includes(a.kind));
  const ordered = orderAssets(task, media);
  const [pickId, setPickId] = useState<string | null>(null);
  const main = ordered.find((a) => a.id === pickId) ?? ordered[0];
  const active = task.status === 'running' || task.status === 'queued';
  const stage = currentStage(task);
  // `now` ticks every second while running so this re-renders
  const elapsed = now ? fmtDuration(taskRunMs(task)) : '';
  // Vertical (and 4:5 / 3:4) outputs: the stage takes the picture's own shape at screen height, thumbnails go beside it
  const w = Number(main?.meta?.width) || 0;
  const h = Number(main?.meta?.height) || 0;
  const portrait = !!main && main.kind !== 'audio' && w > 0 && h > w;
  // Safe-zone preview for vertical pictures: the film's own platform when it was made for one
  const madeFor = task.graph.nodes.map((n) => n.data?.params?.safe_zone).find((z) => typeof z === 'string' && z !== 'none') as
    string | undefined;
  const safe = useSafePreview(madeFor);
  return (
    <div
      className={`kf-stage-col${portrait ? ' is-portrait' : ''}`}
      style={portrait ? { ['--kf-ar' as string]: `${w} / ${h}` } : undefined}
    >
      <div className={`kf-stage${main ? ` is-${main.kind}` : ' is-empty'}`}>
        {main ? (
          main.kind === 'audio' ? (
            <div className="kf-stage-audio">
              <img src="/brand/music-cover.png" alt="" />
              <div>
                <Typography.Text strong>{main.name}</Typography.Text>
                <MediaPreview asset={main} />
              </div>
            </div>
          ) : (
            <MediaPreview asset={main} />
          )
        ) : (
          <div className="kf-stage-empty">
            <PictureOutlined />
            <span>
              {task.status === 'failed'
                ? t('ui.taskpage.failed')
                : task.status === 'cancelled'
                  ? t('ui.taskpage.cancelled')
                  : t('ui.taskpage.waiting')}
            </span>
            {task.status === 'failed' && task.error && (
              <Typography.Paragraph type="danger" ellipsis={{ rows: 4, expandable: true }} className="kf-stage-error">
                {task.error}
              </Typography.Paragraph>
            )}
          </div>
        )}
        {portrait && safe.on && <SafeOverlay zone={safe.zone} />}
        {active && (
          <div className="kf-stage-overlay" role="status">
            <strong>{task.status === 'queued' ? t('ui.taskpage.queued') : t('ui.taskpage.making')}</strong>
            <span>{Math.round(task.progress * 100)}%</span>
            {stage && (
              <span className="kf-stage-overlay-msg">
                {stage.title}
                {stage.message ? ` · ${stage.message}` : ''}
              </span>
            )}
            <span>{t('ui.taskpage.elapsed', { t: elapsed })}</span>
          </div>
        )}
      </div>
      {active && (
        <Progress className="groove-progress" percent={Math.round(task.progress * 100)} size="small" status="active" showInfo={false} />
      )}
      {versions && versions.length > 1 && (
        <ThumbPager
          vertical={portrait}
          className="kf-stage-thumbs is-versions"
          label={t('ui.taskpage.versions')}
          current={Math.max(
            0,
            versions.findIndex((v) => v.current),
          )}
        >
          {versions.map((v) => (
            <button
              key={v.id}
              type="button"
              className={`kf-stage-thumb${v.current ? ' is-on' : ''}`}
              onClick={() => !v.current && onVersion?.(v.id)}
              title={t('ui.taskpage.version', { n: v.n })}
            >
              {v.audio ? (
                <span className="kf-stage-thumb-audio">
                  <SoundOutlined />
                  {v.seconds ? <span className="mono">{fmtDuration(v.seconds * 1000)}</span> : null}
                </span>
              ) : v.assetId ? (
                <video
                  src={`${fileUrl({ id: v.assetId })}#t=${Math.max(0.5, (v.seconds || 4) * 0.6).toFixed(1)}`}
                  preload="metadata"
                  muted
                  playsInline
                />
              ) : (
                <span>—</span>
              )}
              <span className="kf-stage-ver">{v.label || t('ui.taskpage.version', { n: v.n })}</span>
            </button>
          ))}
        </ThumbPager>
      )}
      {!versions && ordered.length > 1 && (
        <ThumbPager
          vertical={portrait}
          className="kf-stage-thumbs"
          current={Math.max(
            0,
            ordered.findIndex((a) => a.id === main?.id),
          )}
        >
          {ordered.map((a) => (
            <button
              key={a.id}
              type="button"
              className={`kf-stage-thumb${a.id === main?.id ? ' is-on' : ''}`}
              onClick={() => setPickId(a.id)}
              title={a.name}
            >
              {a.kind === 'image' ? (
                <img src={fileUrl(a)} alt="" />
              ) : a.kind === 'video' ? (
                <video
                  src={`${fileUrl(a)}#t=${Math.max(0.5, Number(a.meta?.seconds ?? 4) * 0.6).toFixed(1)}`}
                  preload="metadata"
                  muted
                  playsInline
                />
              ) : (
                <span>♪</span>
              )}
            </button>
          ))}
        </ThumbPager>
      )}
      {(controls || portrait) && (
        <div className="kf-stage-ctls">
          {controls}
          {portrait && <SafePreviewControl s={safe} />}
        </div>
      )}
      {downloads && ordered.length > 0 && (
        <Space size={4} wrap className="kf-stage-downloads">
          {ordered.map((a, i) => (
            <Button key={a.id} size="small" type="text" icon={<DownloadOutlined />} href={fileUrl(a, true)}>
              {ordered.length > 1 ? `#${i + 1} ` : ''}
              {(a.meta?.format ?? a.mime?.split('/')[1] ?? a.kind).toUpperCase()}
            </Button>
          ))}
        </Space>
      )}
    </div>
  );
}
