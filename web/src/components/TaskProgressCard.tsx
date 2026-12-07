import { Button, Popconfirm, Progress, Space, Tag, Tooltip, Typography } from 'antd';
import { StopOutlined, RedoOutlined, CloudOutlined, ExperimentOutlined, DownloadOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { api, fileUrl, type Task } from '../lib/api';
import { useTask, useTaskAssets } from '../lib/hooks';
import { MediaPreview } from './MediaPreview';
import { ReviewPanel, waitingReviews } from './ReviewPanel';
import { STATUS_COLOR, currentStage } from './taskStatus';
import { PALETTE, MODULE_COLOR } from '../theme';

export function StatusTag({ status }: { status: string }) {
  const { t } = useTranslation();
  return (
    <Tag color={STATUS_COLOR[status]} variant="filled">
      {t(`status.${status}`)}
    </Tag>
  );
}

/** Live task card: progress + current stage + result preview + cancel / retry. Pass either taskId or task. */
export function TaskProgressCard({
  taskId,
  task: given,
  showResults = true,
  compact = false,
}: {
  taskId?: string;
  task?: Task;
  showResults?: boolean;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data: fetched } = useTask(given ? undefined : taskId);
  const task = given ?? fetched;
  const done = task?.status === 'succeeded';
  const reviews = task ? waitingReviews(task) : [];
  const { data: assets } = useTaskAssets(task?.id, (showResults && done) || reviews.length > 0);
  if (!task)
    return (
      <div className="paper-card" style={{ padding: 14 }}>
        {t('ui.common.loading')}
      </div>
    );
  const stage = currentStage(task);
  const mod = task.module && task.module !== 'workflow' ? task.module : null;
  const color = mod ? MODULE_COLOR[mod] : PALETTE.ink;
  const providers = Object.values(task.providers ?? {});
  const isMock = providers.length > 0 && providers.every((p) => p === 'mock');
  const active = task.status === 'running' || task.status === 'queued';
  const media = (assets ?? []).filter((a) => ['image', 'video', 'audio'].includes(a.kind));
  const visual = media.filter((a) => a.kind !== 'audio');
  return (
    <div className="paper-card" style={{ padding: compact ? 12 : 16, borderLeft: `3px solid ${color}` }}>
      <div className="tpc-head">
        <div className="tpc-head-main">
          {mod && (
            <span className={`seal ${mod}`} style={{ width: 24, height: 24, fontSize: 14 }}>
              {t(`nav.${mod}`).slice(0, 1)}
            </span>
          )}
          <Typography.Text strong ellipsis className="tpc-title" title={task.title}>
            {task.title}
          </Typography.Text>
          <StatusTag status={task.status} />
          {reviews.length > 0 && (
            <Tag color="purple" variant="filled">
              {t('ui.rv.title')}
            </Tag>
          )}
          <Tooltip title={isMock ? t('ui.common.demo') : 'Amazon SageMaker Async'}>
            {isMock ? <ExperimentOutlined style={{ color: PALETTE.gold }} /> : <CloudOutlined style={{ color: PALETTE.video }} />}
          </Tooltip>
        </div>
        <div className="tpc-head-side">
          <span className="mono tpc-time">{dayjs(task.createdAt).format('MM-DD HH:mm')}</span>
          {active && (
            <Popconfirm title={t('ui.tasks.cancelConfirm')} onConfirm={() => api(`/api/tasks/${task.id}/cancel`, { method: 'POST' })}>
              <Button size="small" type="text" icon={<StopOutlined />} aria-label="cancel" />
            </Popconfirm>
          )}
          {(task.status === 'failed' || task.status === 'cancelled') && (
            <Button
              size="small"
              type="text"
              icon={<RedoOutlined />}
              aria-label="retry"
              onClick={() =>
                api(`/api/tasks/${task.id}/retry`, { method: 'POST' }).then(() => qc.invalidateQueries({ queryKey: ['tasks'] }))
              }
            />
          )}
        </div>
      </div>
      {reviews.map(([nodeId, st]) => (
        <ReviewPanel key={nodeId} task={task} nodeId={nodeId} state={st} assets={assets ?? []} />
      ))}
      {active && (
        <>
          <Progress
            className="groove-progress"
            percent={Math.round(task.progress * 100)}
            strokeColor={color}
            size="small"
            status="active"
          />
          {stage && (
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {stage.title} · {stage.message}
              {task.nodeStates[stage.id]?.route && (
                <span className="mono" style={{ marginLeft: 6, color: PALETTE.ink3 }}>
                  → {task.nodeStates[stage.id]!.route!.endpointName}
                </span>
              )}
              {stage.detail?.tokens_per_second ? ` · ${stage.detail.tokens_per_second} tok/s` : ''}
            </Typography.Text>
          )}
        </>
      )}
      {task.status === 'failed' && task.error && (
        <Typography.Paragraph type="danger" style={{ fontSize: 12, margin: '8px 0 0' }} ellipsis={{ rows: 3, expandable: true }}>
          {task.error}
        </Typography.Paragraph>
      )}
      {done && media.some((a) => a.kind === 'audio') && (
        <div style={{ marginTop: 12, display: 'grid', gap: 8 }}>
          {media
            .filter((a) => a.kind === 'audio')
            .map((a) => (
              <MediaPreview key={a.id} asset={a} compact={compact} />
            ))}
        </div>
      )}
      {done && media.length > 0 && !compact && (
        <Space size={4} wrap style={{ marginTop: 10 }}>
          {media.map((a, i) => (
            <Button key={a.id} size="small" type="text" icon={<DownloadOutlined />} href={fileUrl(a, true)}>
              {t('ui.common.download')}
              {media.length > 1 ? ` #${i + 1}` : ''}
              <span className="mono" style={{ color: PALETTE.ink3, marginLeft: 4 }}>
                {(a.meta?.format ?? a.mime?.split('/')[1] ?? '').toUpperCase()}
              </span>
            </Button>
          ))}
        </Space>
      )}
      {done && visual.length > 0 && (
        <div
          style={{
            marginTop: 12,
            display: 'grid',
            gap: 10,
            // Single work: cap the max width; multiple works: responsive grid
            gridTemplateColumns: `repeat(auto-fill, minmax(${compact ? 140 : 200}px, ${visual.length === 1 ? (visual[0].kind === 'video' ? '560px' : '360px') : '1fr'}))`,
          }}
        >
          {visual.map((a) => (
            <MediaPreview key={a.id} asset={a} compact={compact} />
          ))}
        </div>
      )}
    </div>
  );
}
