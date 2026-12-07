import { Drawer, Empty, Spin } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '../../lib/api';
import { registerStrings } from '../../lib/i18n';
import { Kpi, StageSplit, Timeline, usd, ms, Dot, type Stage, type TimelineRow } from './charts';

registerStrings({
  zh: {
    perfPage: {
      title: '性能',
      runTitle: '性能明细',
      total: '从提需求到完成',
      agent: 'Agent 规划与写稿',
      run: '运行',
      idle: '空闲',
      idleFoot: '没有步骤在跑（等确认、排队前）',
      cost: '花费',
      costFoot: '云端实例时间 × 单价，外部平台按目录价',
      where: '时间都花在哪',
      whereHint: '按墙钟算：同时在跑的步骤平分这段时间，加起来就是总用时',
      timeline: '时间线',
      calls: '调用的平台和模型',
      platform: '平台',
      model: '模型 / 配置',
      n: '次数',
      time: '用时',
      costCol: '花费',
      tools: 'Agent 用的工具',
      tool: '工具',
      toolTimeNa: '这之前的对话没有记录工具用时',
      reused: '沿用上一版的结果，这次没有重新生成',
      reusedShort: '沿用',
      planRow: 'Agent 规划与写稿',
      none: '还没有数据',
    },
  },
  en: {
    perfPage: {
      title: 'Performance',
      runTitle: 'Performance',
      total: 'Request to done',
      agent: 'Agent planning and writing',
      run: 'Run',
      idle: 'Idle',
      idleFoot: 'nothing running (waiting for approval, before a queue)',
      cost: 'Cost',
      costFoot: 'cloud instance time × price; external services at catalog price',
      where: 'Where the time went',
      whereHint: 'On the wall clock: steps running at once share that time, so the parts add up to the total',
      timeline: 'Timeline',
      calls: 'Platforms and models called',
      platform: 'Platform',
      model: 'Model / setup',
      n: 'Calls',
      time: 'Time',
      costCol: 'Cost',
      tools: "The agent's tools",
      tool: 'Tool',
      toolTimeNa: 'Tool times were not recorded for chats before this',
      reused: 'Kept from the last version, not made again',
      reusedShort: 'kept',
      planRow: 'Agent planning and writing',
      none: 'No data yet',
    },
  },
});

export interface PerfCallRow {
  platform: string;
  model: string;
  stage: Stage;
  calls: number;
  ms: number;
  costUsd: number;
}
export interface PerfToolRow {
  title: string;
  calls: number;
  ms: number;
}
interface RunPerf {
  id: string;
  title: string;
  status: string;
  createdAt: number;
  requestedAt: number | null;
  wallMs: number;
  runMs: number;
  agentMs: number;
  idleMs: number;
  costUsd: number;
  stages: Partial<Record<Stage, number>>;
  nodes: {
    id: string;
    title: string;
    stage: Stage;
    platform: string;
    model: string;
    startedAt: number | null;
    finishedAt: number | null;
    ms: number;
    waitMs: number;
    reused: boolean;
  }[];
  calls: PerfCallRow[];
  tools: PerfToolRow[];
}

/** Platforms / models called: one row each, with calls, time and cost */
export function CallsTable({ rows }: { rows: PerfCallRow[] }) {
  const { t } = useTranslation();
  const max = Math.max(1, ...rows.map((r) => r.ms));
  if (!rows.length) return <div className="kf-muted">{t('ui.perfpage.none')}</div>;
  return (
    <table className="kf-ptable">
      <thead>
        <tr>
          <th>{t('ui.perfpage.platform')}</th>
          <th>{t('ui.perfpage.model')}</th>
          <th className="n">{t('ui.perfpage.n')}</th>
          <th className="n">{t('ui.perfpage.time')}</th>
          <th className="n">{t('ui.perfpage.costCol')}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={`${r.platform}|${r.model}`}>
            <td>
              <Dot stage={r.stage} /> {r.platform}
            </td>
            <td className="kf-ptable-model" title={r.model}>
              {r.model}
            </td>
            <td className="n mono">{r.calls}</td>
            <td className="n mono">
              <span className="kf-inbar" style={{ width: `${(r.ms / max) * 56}px` }} />
              {ms(r.ms)}
            </td>
            <td className="n mono">{usd(r.costUsd)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function ToolsTable({ rows }: { rows: PerfToolRow[] }) {
  const { t } = useTranslation();
  if (!rows.length) return <div className="kf-muted">{t('ui.perfpage.none')}</div>;
  const timed = rows.some((r) => r.ms > 0);
  return (
    <>
      <table className="kf-ptable">
        <thead>
          <tr>
            <th>{t('ui.perfpage.tool')}</th>
            <th className="n">{t('ui.perfpage.n')}</th>
            <th className="n">{t('ui.perfpage.time')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.title}>
              <td className="mono">{r.title}</td>
              <td className="n mono">{r.calls}</td>
              <td className="n mono">{r.ms ? ms(r.ms) : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!timed && <div className="kf-muted kf-ptable-note">{t('ui.perfpage.toolTimeNa')}</div>}
    </>
  );
}

/** One run's performance in a drawer: the headline numbers, where the time went, its timeline, platforms, the agent's tools */
export function TaskPerf({ taskId, open, onClose }: { taskId: string; open: boolean; onClose(): void }) {
  const { t } = useTranslation();
  const { data, isLoading } = useQuery({
    queryKey: ['perf-task', taskId],
    queryFn: () => api<RunPerf>(`/api/tasks/${taskId}/perf`),
    enabled: open,
  });
  const start = data ? (data.requestedAt ?? data.createdAt) : 0;
  const end = data ? start + data.wallMs : 0;
  const rows: TimelineRow[] = data
    ? [
        ...(data.requestedAt
          ? [{ key: 'plan', label: t('ui.perfpage.planRow'), stage: 'plan' as Stage, from: data.requestedAt, to: data.createdAt }]
          : []),
        ...data.nodes
          .filter((n) => n.startedAt || n.reused)
          .map((n) => ({
            key: n.id,
            label: n.title,
            sub: n.model ? `${n.platform} · ${n.model}` : n.platform,
            stage: n.stage,
            from: n.startedAt ?? start,
            to: n.finishedAt ?? end,
            waitMs: n.waitMs,
            reused: n.reused,
          })),
      ]
    : [];
  return (
    <Drawer
      open={open}
      onClose={onClose}
      width="min(860px, 96vw)"
      title={t('ui.perfpage.runTitle')}
      destroyOnHidden
      className="kf-perf-drawer"
    >
      {isLoading ? (
        <Spin />
      ) : !data ? (
        <Empty />
      ) : (
        <div className="kf-perf">
          <div className="kf-kpis">
            <Kpi label={t('ui.perfpage.total')} value={ms(data.wallMs)} />
            <Kpi label={t('ui.perfpage.agent')} value={ms(data.agentMs || null)} />
            <Kpi label={t('ui.perfpage.run')} value={ms(data.runMs || null)} />
            <Kpi label={t('ui.perfpage.idle')} value={ms(data.idleMs || null)} foot={t('ui.perfpage.idleFoot')} />
            <Kpi label={t('ui.perfpage.cost')} value={usd(data.costUsd)} foot={t('ui.perfpage.costFoot')} />
          </div>
          <section>
            <h3>{t('ui.perfpage.where')}</h3>
            <p className="kf-muted">{t('ui.perfpage.whereHint')}</p>
            <StageSplit stages={{ ...data.stages, idle: data.idleMs }} />
          </section>
          <section>
            <h3>{t('ui.perfpage.timeline')}</h3>
            <Timeline rows={rows} start={start} end={end} />
          </section>
          <section>
            <h3>{t('ui.perfpage.calls')}</h3>
            <CallsTable rows={data.calls} />
          </section>
          <section>
            <h3>{t('ui.perfpage.tools')}</h3>
            <ToolsTable rows={data.tools} />
          </section>
        </div>
      )}
    </Drawer>
  );
}
