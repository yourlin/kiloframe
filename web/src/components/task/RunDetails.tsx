import { useState } from 'react';
import { Collapse, Empty, Progress, Segmented, Typography } from 'antd';
import { CheckCircleFilled, ClockCircleOutlined, CloseCircleFilled, LoadingOutlined, MinusCircleOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { NODE_TYPE_MAP, topoSort } from '@kiloframe/shared';
import { api, apiPages, type Asset, type Task } from '../../lib/api';
import { useStudioEvent } from '../../lib/events';
import { pick } from '../../lib/i18n';
import { MediaPreview } from '../MediaPreview';
import { fmtDuration } from '../manage/util';
import { PROGRESS_STAGES, useNow } from './taskUtil';
import { RobotOutlined } from '@ant-design/icons';

export interface Timeline {
  requestedAt: number | null;
  agentMs: number | null;
  origins: Record<string, { taskId: string; title: string; runMs: number }>;
  totalMs: number | null;
}
/** The agent's time before the run and media reused from earlier runs (shared with the work header) */
export const useTimeline = (task: Task | undefined | null) =>
  useQuery({
    queryKey: ['timeline', task?.id, task?.status],
    queryFn: () => api<Timeline>(`/api/tasks/${task!.id}/timeline`),
    enabled: !!task,
    staleTime: 60_000,
  });

interface LogLine {
  ts: number;
  level: string;
  nodeId?: string | null;
  message: string;
}

const STEP_ICON: Record<string, React.ReactNode> = {
  succeeded: <CheckCircleFilled className="kf-step-ok" />,
  failed: <CloseCircleFilled className="kf-step-bad" />,
  running: <LoadingOutlined className="kf-step-run" />,
  cancelled: <MinusCircleOutlined className="kf-step-off" />,
  skipped: <MinusCircleOutlined className="kf-step-off" />,
  pending: <ClockCircleOutlined className="kf-step-off" />,
};

/** How a run went: its steps (with progress while running), live logs, every output, the graph it ran */
export function RunDetails({
  task,
  assets,
  initialTab = 'steps',
}: {
  task: Task;
  assets: Asset[];
  initialTab?: 'steps' | 'logs' | 'outputs';
}) {
  const { t } = useTranslation();
  const id = task.id;
  const { data: initial } = useQuery({
    queryKey: ['taskLogs', id],
    queryFn: () => apiPages<LogLine>(`/api/tasks/${id}/logs`, 'logs').then((r) => r.logs),
  });
  const [live, setLive] = useState<LogLine[]>([]);
  const [liveFor, setLiveFor] = useState<unknown[]>([id, initial]);
  if (liveFor[0] !== id || liveFor[1] !== initial) {
    setLiveFor([id, initial]);
    setLive([]);
  }
  const [tab, setTab] = useState<'steps' | 'logs' | 'outputs'>(initialTab);
  const now = useNow(task.status === 'running');
  useStudioEvent(
    'task.log',
    (d) => {
      if (d.taskId === id) setLive((l) => [...l, d]);
    },
    [id],
  );
  const logs = [...(initial ?? []), ...live];
  const order = topoSort(task.graph) ?? task.graph.nodes.map((n) => n.id);
  const { data: tl } = useTimeline(task);
  return (
    <div className="kf-run">
      <Segmented
        block
        value={tab}
        onChange={(v) => setTab(v as typeof tab)}
        options={[
          { value: 'steps', label: t('ui.taskpage.steps') },
          { value: 'logs', label: `${t('ui.taskpage.logs')}${logs.length ? ` ${logs.length}` : ''}` },
          { value: 'outputs', label: `${t('ui.taskpage.outputs')}${assets.length ? ` ${assets.length}` : ''}` },
        ]}
      />
      {tab === 'steps' && (
        <ol className="kf-steps">
          {!!tl?.agentMs && tl.agentMs > 1000 && (
            <li className="kf-step is-succeeded">
              <span className="kf-step-icon">
                <RobotOutlined className="kf-step-ok" />
              </span>
              <div className="kf-step-body">
                <div className="kf-step-head">
                  <strong>{t('ui.taskpage.agentStep')}</strong>
                  <span className="mono kf-step-time">{fmtDuration(tl.agentMs)}</span>
                </div>
                <div className="kf-step-msg">{t('ui.taskpage.agentStepSub')}</div>
              </div>
            </li>
          )}
          {order.map((nid) => {
            const node = task.graph.nodes.find((n) => n.id === nid);
            if (!node) return null;
            const st = task.nodeStates[nid] ?? { status: 'pending' };
            const spec = NODE_TYPE_MAP[node.type];
            const texts =
              st.status === 'succeeded' ? Object.entries(st.outputs ?? {}).filter(([, v]) => typeof v === 'string' && v.trim()) : [];
            const ms = st.startedAt ? (st.finishedAt ?? now) - st.startedAt : 0;
            const origin = tl?.origins[nid];
            // Inputs take no time in the run itself: text is the agent's writing, media come from an earlier run
            const timeEl = origin ? (
              <span className="mono kf-step-time" title={t('ui.taskpage.reused', { title: origin.title, t: fmtDuration(origin.runMs) })}>
                {t('ui.taskpage.reusedShort', { t: fmtDuration(origin.runMs) })}
              </span>
            ) : node.type === 'input.text' ? (
              <span className="kf-step-time kf-step-by">{t('ui.taskpage.byAgent')}</span>
            ) : node.type.startsWith('input.') ? null : (
              ms >= 1000 && <span className="mono kf-step-time">{fmtDuration(ms)}</span>
            );
            return (
              <li key={nid} className={`kf-step is-${st.status}`}>
                <span className="kf-step-icon">{STEP_ICON[st.status] ?? STEP_ICON.pending}</span>
                <div className="kf-step-body">
                  <div className="kf-step-head">
                    <strong>{spec ? pick(spec.title) : node.type}</strong>
                    <span className="mono kf-step-id">{nid}</span>
                    {timeEl}
                  </div>
                  {st.status === 'running' && (
                    <Progress percent={Math.round((st.progress ?? 0) * 100)} size="small" className="groove-progress" />
                  )}
                  {origin && (
                    <div className="kf-step-msg">{t('ui.taskpage.reused', { title: origin.title, t: fmtDuration(origin.runMs) })}</div>
                  )}
                  {st.message && !(st.status === 'succeeded' && PROGRESS_STAGES.has(String(st.stage ?? ''))) && (
                    <div className="kf-step-msg">{st.message}</div>
                  )}
                  {texts.map(([k, v]) => (
                    <Typography.Paragraph key={k} className="kf-step-text" ellipsis={{ rows: 3, expandable: 'collapsible' }}>
                      {v as string}
                    </Typography.Paragraph>
                  ))}
                  {st.error && (
                    <Typography.Paragraph type="danger" className="kf-step-msg" ellipsis={{ rows: 3, expandable: true }}>
                      {st.error}
                    </Typography.Paragraph>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {tab === 'logs' &&
        (logs.length === 0 ? (
          <Empty description={t('ui.mg.noLogs')} />
        ) : (
          <div className="task-log-viewer kf-task-logs">
            {logs.map((l, i) => (
              <div key={i} className={`mono kf-log is-${l.level}`}>
                <span className="kf-log-ts">
                  {dayjs(l.ts).format('HH:mm:ss')} {l.nodeId ? `[${l.nodeId}] ` : ''}
                </span>
                {l.message}
              </div>
            ))}
          </div>
        ))}
      {tab === 'outputs' &&
        (assets.length === 0 ? (
          <Empty description={t('ui.mg.noOutputs')} />
        ) : (
          <div className="kf-task-outputs">
            {assets.map((a) => (
              <div key={a.id} className="paper-card kf-task-output">
                <MediaPreview asset={a} compact />
                <Typography.Text style={{ fontSize: 12 }} ellipsis>
                  {a.name}
                </Typography.Text>
              </div>
            ))}
          </div>
        ))}
      <Collapse
        size="small"
        ghost
        items={[
          {
            key: 'g',
            label: t('ui.mg.graph'),
            children: <pre className="mono kf-task-json">{JSON.stringify(task.graph, null, 2)}</pre>,
          },
        ]}
      />
      <div className="kf-task-meta mono">
        {dayjs(task.createdAt).format('YYYY-MM-DD HH:mm:ss')} · {t(`tasks.sources.${task.source}`, { defaultValue: task.source })}
      </div>
    </div>
  );
}
