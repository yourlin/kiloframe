import { useState } from 'react';
import { Empty, Segmented, Spin } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import dayjs from 'dayjs';
import { api } from '../lib/api';
import { registerStrings } from '../lib/i18n';
import { useProject } from '../lib/project';
import { DayBars, Kpi, StageSplit, ms, usd, type Stage } from '../components/perf/charts';
import { CallsTable, TaskPerf, ToolsTable, type PerfCallRow, type PerfToolRow } from '../components/perf/TaskPerf';

registerStrings({
  zh: {
    perfProj: {
      sub: '这个项目最近的每一次运行：时间都花在哪、调用了哪些平台和模型、哪几次最慢。点一行看它的时间线',
      days: '{{n}} 天',
      runs: '运行',
      runsFoot: '成功 {{ok}} · 没完成 {{bad}}',
      works: '作品',
      avg: '平均出片用时',
      avgFoot: '中位数 {{m}}',
      cost: '花费',
      wait: '云端排队',
      waitFoot: '排队和冷启动，全部运行加起来',
      perDay: '每天的运行次数',
      perDayAvg: '每天的平均出片用时',
      dayRuns: '{{day}} · {{n}} 次运行（没完成 {{bad}}）',
      dayAvg: '{{day}} · 平均 {{t}}',
      where: '时间都花在哪',
      whereHint: '全部运行按墙钟加起来；同时在跑的步骤平分那段时间',
      calls: '调用的平台和模型',
      slow: '最慢的运行',
      when: '时间',
      work: '作品',
      total: '用时',
      split: '分布',
      tools: 'Agent 用的工具',
      truncated: '只统计了最近 400 次运行',
    },
  },
  en: {
    perfProj: {
      sub: 'Every recent run of this project: where the time went, which platforms and models were called, the slowest ones. Click a row for its timeline',
      days: '{{n}} days',
      runs: 'Runs',
      runsFoot: '{{ok}} done · {{bad}} not finished',
      works: 'Works',
      avg: 'Average time to a result',
      avgFoot: 'median {{m}}',
      cost: 'Cost',
      wait: 'Cloud queue',
      waitFoot: 'queue and cold start, all runs together',
      perDay: 'Runs per day',
      perDayAvg: 'Average time to a result per day',
      dayRuns: '{{day}} · {{n}} runs ({{bad}} not finished)',
      dayAvg: '{{day}} · average {{t}}',
      where: 'Where the time went',
      whereHint: 'All runs on the wall clock; steps running at once share that time',
      calls: 'Platforms and models called',
      slow: 'Slowest runs',
      when: 'When',
      work: 'Work',
      total: 'Time',
      split: 'Split',
      tools: "The agent's tools",
      truncated: 'Only the latest 400 runs are counted',
    },
  },
});

interface ProjectPerf {
  days: number;
  truncated: boolean;
  kpi: {
    runs: number;
    succeeded: number;
    failed: number;
    works: number;
    avgWallMs: number | null;
    medianWallMs: number | null;
    costUsd: number;
    cloudWaitMs: number;
  };
  daily: { day: string; runs: number; failed: number; avgWallMs: number | null }[];
  stages: Partial<Record<Stage, number>>;
  calls: PerfCallRow[];
  tools: PerfToolRow[];
  slow: { id: string; title: string; createdAt: number; wallMs: number; costUsd: number; stages: Partial<Record<Stage, number>> }[];
}

/** A project's performance: headline numbers, per day, where the time went, platforms / models, slowest runs, tools */
export default function Perf() {
  const { t } = useTranslation();
  const { projectId } = useProject();
  const [days, setDays] = useState(30);
  const [open, setOpen] = useState<string | null>(null);
  const { data, isLoading } = useQuery({
    queryKey: ['perf-project', projectId, days],
    queryFn: () => api<ProjectPerf>(`/api/projects/${projectId}/perf?days=${days}`),
    enabled: !!projectId,
  });
  const k = data?.kpi;
  return (
    <div className="kf-perf-page">
      <header className="kf-perf-head">
        <div>
          <h1>{t('ui.perfpage.title')}</h1>
          <p>{t('ui.perfproj.sub')}</p>
        </div>
        <Segmented
          value={days}
          onChange={(v) => setDays(Number(v))}
          options={[7, 30, 90].map((n) => ({ value: n, label: t('ui.perfproj.days', { n }) }))}
        />
      </header>
      {isLoading ? (
        <Spin />
      ) : !data || !k?.runs ? (
        <Empty description={t('ui.perfpage.none')} />
      ) : (
        <div className="kf-perf">
          <div className="kf-kpis">
            <Kpi label={t('ui.perfproj.runs')} value={k.runs} foot={t('ui.perfproj.runsFoot', { ok: k.succeeded, bad: k.failed })} />
            <Kpi label={t('ui.perfproj.works')} value={k.works} />
            <Kpi label={t('ui.perfproj.avg')} value={ms(k.avgWallMs)} foot={t('ui.perfproj.avgFoot', { m: ms(k.medianWallMs) })} />
            <Kpi label={t('ui.perfproj.cost')} value={usd(k.costUsd)} foot={t('ui.perfpage.costFoot')} />
            <Kpi label={t('ui.perfproj.wait')} value={ms(k.cloudWaitMs || null)} foot={t('ui.perfproj.waitFoot')} />
          </div>
          <div className="kf-perf-two">
            <section>
              <h3>{t('ui.perfproj.perDay')}</h3>
              <DayBars
                data={data.daily}
                value={(d) => d.runs}
                fmt={(v) => String(v)}
                label={(d) => t('ui.perfproj.dayRuns', { day: d.day, n: d.runs, bad: d.failed })}
              />
            </section>
            <section>
              <h3>{t('ui.perfproj.perDayAvg')}</h3>
              <DayBars
                data={data.daily}
                value={(d) => d.avgWallMs}
                fmt={(v) => ms(v)}
                label={(d) => t('ui.perfproj.dayAvg', { day: d.day, t: ms(d.avgWallMs) })}
              />
            </section>
          </div>
          <section>
            <h3>{t('ui.perfproj.where')}</h3>
            <p className="kf-muted">{t('ui.perfproj.whereHint')}</p>
            <StageSplit stages={data.stages} />
          </section>
          <section>
            <h3>{t('ui.perfproj.calls')}</h3>
            <CallsTable rows={data.calls} />
          </section>
          <section>
            <h3>{t('ui.perfproj.slow')}</h3>
            <table className="kf-ptable is-click">
              <thead>
                <tr>
                  <th>{t('ui.perfproj.work')}</th>
                  <th>{t('ui.perfproj.when')}</th>
                  <th className="n">{t('ui.perfproj.total')}</th>
                  <th className="kf-ptable-split">{t('ui.perfproj.split')}</th>
                  <th className="n">{t('ui.perfproj.cost')}</th>
                </tr>
              </thead>
              <tbody>
                {data.slow.map((r) => (
                  <tr key={r.id} tabIndex={0} onClick={() => setOpen(r.id)} onKeyDown={(e) => e.key === 'Enter' && setOpen(r.id)}>
                    <td className="kf-ptable-title" title={r.title}>
                      {r.title}
                    </td>
                    <td className="mono">{dayjs(r.createdAt).format('MM-DD HH:mm')}</td>
                    <td className="n mono">{ms(r.wallMs)}</td>
                    <td className="kf-ptable-split">
                      <StageSplit stages={r.stages} table={false} thin />
                    </td>
                    <td className="n mono">{usd(r.costUsd)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <section>
            <h3>{t('ui.perfproj.tools')}</h3>
            <ToolsTable rows={data.tools} />
          </section>
          {data.truncated && <p className="kf-muted">{t('ui.perfproj.truncated')}</p>}
        </div>
      )}
      {open && <TaskPerf taskId={open} open onClose={() => setOpen(null)} />}
    </div>
  );
}
