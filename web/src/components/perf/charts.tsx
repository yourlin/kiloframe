// Performance charts: the stage colours (a validated categorical order, fixed per stage), a 100% stage bar with its
// table, a per-day bar chart, KPI tiles and a run's node timeline. Values always sit in a table or a label beside the
// colour (three of the hues are under 3:1 on the paper surface), and every mark has a hover tooltip.
import type { ReactNode } from 'react';
import { Tooltip } from 'antd';
import { useTranslation } from 'react-i18next';
import { registerStrings } from '../../lib/i18n';
import { fmtDuration } from '../manage/util';

export const STAGES = ['plan', 'wait', 'generate', 'render', 'voice', 'music', 'compose', 'other', 'idle'] as const;
export type Stage = (typeof STAGES)[number];
/** Categorical slots 1–7 in order (validated: adjacent CVD ΔE ≥ 9.1, normal-vision ≥ 19.6 on #fbf8f1); other / idle are neutral */
export const STAGE_COLOR: Record<Stage, string> = {
  plan: '#2a78d6',
  wait: '#eb6834',
  generate: '#1baf7a',
  render: '#eda100',
  voice: '#e87ba4',
  music: '#008300',
  compose: '#6250d6',
  other: '#9a948a',
  idle: '#d9d2c4',
};

registerStrings({
  zh: {
    perf: {
      stage: {
        plan: 'Agent 规划与写稿',
        wait: '云端排队（含冷启动）',
        generate: '生成图像 / 视频',
        render: '本机渲染',
        voice: '配音',
        music: '配乐',
        compose: '合成',
        other: '其他',
        idle: '空闲（等确认等）',
      },
      share: '占比',
      time: '用时',
    },
  },
  en: {
    perf: {
      stage: {
        plan: 'Agent planning and writing',
        wait: 'Cloud queue (incl. cold start)',
        generate: 'Image / video generation',
        render: 'Local rendering',
        voice: 'Voice-over',
        music: 'Music',
        compose: 'Composing',
        other: 'Other',
        idle: 'Idle (waiting for approval…)',
      },
      share: 'Share',
      time: 'Time',
    },
  },
});

export const ms = (v?: number | null) => (v == null ? '—' : fmtDuration(v));
export const usd = (v?: number | null) => (v ? `$${v < 0.01 ? v.toFixed(4) : v.toFixed(2)}` : '—');

export function Kpi({ label, value, foot }: { label: string; value: ReactNode; foot?: ReactNode }) {
  return (
    <div className="kf-kpi">
      <span className="kf-kpi-l">{label}</span>
      <span className="kf-kpi-v">{value}</span>
      {foot && <span className="kf-kpi-f">{foot}</span>}
    </div>
  );
}

export const Dot = ({ stage }: { stage: Stage }) => <i className="kf-dot" style={{ background: STAGE_COLOR[stage] }} />;

/** The stages of some time as one 100% bar (2px gaps between segments), then a table of every stage with its time and share */
export function StageSplit({ stages, table = true, thin }: { stages: Partial<Record<Stage, number>>; table?: boolean; thin?: boolean }) {
  const { t } = useTranslation();
  const rows = STAGES.map((s) => [s, stages[s] ?? 0] as const).filter(([, v]) => v >= 1000);
  const total = rows.reduce((a, [, v]) => a + v, 0);
  if (!total) return <div className="kf-muted">—</div>;
  return (
    <div className="kf-split">
      <div
        className={`kf-split-bar${thin ? ' is-thin' : ''}`}
        role="img"
        aria-label={rows.map(([s, v]) => `${t(`perf.stage.${s}`)} ${ms(v)}`).join(', ')}
      >
        {rows.map(([s, v]) => (
          <Tooltip key={s} title={`${t(`perf.stage.${s}`)} · ${ms(v)} · ${Math.round((v / total) * 100)}%`}>
            <span style={{ flexGrow: v, background: STAGE_COLOR[s] }} />
          </Tooltip>
        ))}
      </div>
      {table && (
        <table className="kf-ptable">
          <thead>
            <tr>
              <th />
              <th className="n">{t('ui.perf.time')}</th>
              <th className="n">{t('ui.perf.share')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([s, v]) => (
              <tr key={s}>
                <td>
                  <Dot stage={s} /> {t(`perf.stage.${s}`)}
                </td>
                <td className="n mono">{ms(v)}</td>
                <td className="n mono">{Math.round((v / total) * 100)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

/** One measure per day as bars from a zero baseline (a single series: the title names it, no legend) */
export function DayBars({
  data,
  value,
  label,
  fmt,
}: {
  data: { day: string }[];
  value: (d: any) => number | null;
  label: (d: any) => string;
  fmt: (v: number) => string;
}) {
  const vals = data.map((d) => value(d) ?? 0);
  const max = Math.max(1, ...vals);
  const step = Math.max(1, Math.ceil(data.length / 8));
  return (
    <div className="kf-days">
      <div className="kf-days-plot">
        <span className="kf-days-max mono">{fmt(max)}</span>
        {data.map((d, i) => (
          <Tooltip key={d.day} title={label(d)}>
            <span className="kf-days-col" tabIndex={0} aria-label={label(d)}>
              <span className="kf-days-bar" style={{ height: `${(vals[i] / max) * 100}%` }} />
            </span>
          </Tooltip>
        ))}
      </div>
      <div className="kf-days-axis mono">
        {data.map((d, i) => (
          <span key={d.day}>
            {i % step === 0 && i <= data.length - 1 - Math.ceil(step / 2) ? d.day : i === data.length - 1 ? d.day : ''}
          </span>
        ))}
      </div>
    </div>
  );
}

export interface TimelineRow {
  key: string;
  label: string;
  sub?: string;
  stage: Stage;
  from: number;
  to: number;
  waitMs?: number;
  reused?: boolean;
}

/** A run's steps on one time axis: each row a bar from its start to its end (the cloud queue part lighter), reused steps as a tick */
export function Timeline({ rows, start, end }: { rows: TimelineRow[]; start: number; end: number }) {
  const { t } = useTranslation();
  const span = Math.max(1, end - start);
  const pct = (x: number) => `${((x - start) / span) * 100}%`;
  return (
    <div className="kf-gantt">
      {rows.map((r) => (
        <div key={r.key} className="kf-gantt-row">
          <span className="kf-gantt-l" title={r.sub ? `${r.label} · ${r.sub}` : r.label}>
            <Dot stage={r.stage} /> {r.label}
            {r.sub && <small>{r.sub}</small>}
          </span>
          <span className="kf-gantt-track">
            {r.reused ? (
              <Tooltip title={t('ui.perfpage.reused')}>
                <span className="kf-gantt-reused" />
              </Tooltip>
            ) : (
              <Tooltip title={`${r.label} · ${ms(r.to - r.from)}${r.waitMs ? ` · ${t('perf.stage.wait')} ${ms(r.waitMs)}` : ''}`}>
                <span className="kf-gantt-bar" style={{ left: pct(r.from), width: `max(3px, calc(${pct(r.to)} - ${pct(r.from)}))` }}>
                  {!!r.waitMs && (
                    <span
                      className="kf-gantt-wait"
                      style={{ width: `${(r.waitMs / Math.max(1, r.to - r.from)) * 100}%`, background: STAGE_COLOR.wait }}
                    />
                  )}
                  <span className="kf-gantt-run" style={{ background: STAGE_COLOR[r.stage] }} />
                </span>
              </Tooltip>
            )}
          </span>
          <span className="kf-gantt-t mono">{r.reused ? t('ui.perfpage.reusedShort') : ms(r.to - r.from)}</span>
        </div>
      ))}
      <div className="kf-gantt-row is-axis">
        <span />
        <span className="kf-gantt-track mono">
          <span>0</span>
          <span>{ms(span / 2)}</span>
          <span>{ms(span)}</span>
        </span>
        <span />
      </div>
    </div>
  );
}
