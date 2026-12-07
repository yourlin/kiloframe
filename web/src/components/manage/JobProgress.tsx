import { useEffect, useState } from 'react';
import { Collapse, Typography } from 'antd';
import { CheckOutlined, CloseOutlined, DownloadOutlined, ExportOutlined, LoadingOutlined, MinusOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { registerStrings } from '../../lib/i18n';
import '../../i18n/cloud';

registerStrings({
  zh: {
    jp: {
      step: '第 {{n}} / {{total}} 步',
      running: '进行中',
      done: '完成',
      skipped: '已跳过',
      failed: '失败',
      pending: '等待',
      allDone: '全部完成',
      failedAt: '失败于「{{step}}」',
      openConsole: '在 AWS 控制台查看日志',
      showSteps: '步骤',
      deployedIn: '部署完成 · 用时 {{time}} · 日志',
    },
  },
  en: {
    jp: {
      step: 'Step {{n}} of {{total}}',
      running: 'Running',
      done: 'Done',
      skipped: 'Skipped',
      failed: 'Failed',
      pending: 'Pending',
      allDone: 'All done',
      failedAt: 'Failed at "{{step}}"',
      openConsole: 'Open logs in AWS console',
      showSteps: 'Steps',
      deployedIn: 'Deployed in {{time}} · log',
    },
  },
});

export interface ProgressJob {
  id: string;
  status: 'running' | 'succeeded' | 'failed';
  steps: { key: string; status: string }[];
  logs: string[];
  error?: string;
  hint?: string;
  /** Full log of a failed job (admins only, kept for 3 days), sent by the server */
  logUrl?: string;
  startedAt: number;
  finishedAt?: number;
}

const fmt = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
};

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

/** A link target only when it parses as an absolute http(s) URL (never javascript:, data: and the like) */
function httpUrl(u?: string) {
  if (!u) return undefined;
  try {
    const { protocol } = new URL(u);
    return protocol === 'https:' || protocol === 'http:' ? u : undefined;
  } catch {
    return undefined;
  }
}

/** Split an AWS error into body and console link, trimming the verbose prefix from the body */
function splitError(raw = '') {
  const url = httpUrl(raw.match(/https?:\/\/\S+/)?.[0]);
  const text = raw
    .replace(/https?:\/\/\S+/, '')
    .replace(/^An error occurred \((\w+)\) when calling the (\w+) operation:\s*/, '$2 · ')
    .replace(/:\s*An error occurred \((\w+)\) when calling the (\w+) operation:\s*/, ' · $2 · ')
    .trim();
  return { text, url };
}

const Marker = ({ status, n }: { status: string; n: number }) => (
  <span className={`jp-marker is-${status}`} aria-hidden>
    {status === 'done' ? (
      <CheckOutlined />
    ) : status === 'running' ? (
      <LoadingOutlined />
    ) : status === 'failed' ? (
      <CloseOutlined />
    ) : status === 'skipped' ? (
      <MinusOutlined />
    ) : (
      n
    )}
  </span>
);

/** Deploy / prepare job progress: segmented bar + current step + vertical step list + structured error */
export function JobProgress({
  job,
  accent = 'var(--ink)',
  compact,
  logsOpen,
}: {
  job: ProgressJob;
  accent?: string;
  compact?: boolean;
  /** Whether logs start expanded (default: expanded while running); collapsed in popovers to keep them short */
  logsOpen?: boolean;
}) {
  const { t } = useTranslation();
  const now = useNow(job.status === 'running');
  const total = job.steps.length;
  const curIdx = job.steps.findIndex((s) => s.status === 'running' || s.status === 'failed');
  const current = curIdx >= 0 ? job.steps[curIdx] : undefined;
  const finished = job.steps.filter((s) => s.status === 'done' || s.status === 'skipped').length;
  const elapsed = (job.finishedAt ?? now) - job.startedAt;
  const label = (k: string) => t(`cs.steps.${k}`);
  const { text, url } = splitError(job.error);

  if (compact)
    return (
      <Collapse
        ghost
        size="small"
        className="jp-compact"
        items={[
          {
            key: 'log',
            label: (
              <span className="jp-compact-label">
                <CheckOutlined /> {t('ui.jp.deployedIn', { time: fmt(elapsed) })}
                {job.finishedAt && <span className="jp-compact-at">{new Date(job.finishedAt).toLocaleString()}</span>}
              </span>
            ),
            children: <pre className="mono jp-pre">{job.logs.slice(-120).join('\n')}</pre>,
          },
        ]}
      />
    );
  return (
    <div className={`jp is-${job.status}`} style={{ ['--jp-accent' as string]: accent }}>
      <div className="jp-head">
        <span className="jp-count">
          {job.status === 'succeeded'
            ? t('ui.jp.allDone')
            : t('ui.jp.step', { n: Math.min(curIdx >= 0 ? curIdx + 1 : finished, total), total })}
        </span>
        <span className="jp-time">{fmt(elapsed)}</span>
      </div>
      <div className="jp-current">{job.status === 'succeeded' ? t('ui.cs.jobDone') : current ? label(current.key) : '—'}</div>

      <div className="jp-rail" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={finished}>
        {job.steps.map((s) => (
          <span key={s.key} className={`jp-seg is-${s.status}`} title={label(s.key)} />
        ))}
      </div>

      <ol className="jp-list">
        {job.steps.map((s, i) => (
          <li key={s.key} className={`is-${s.status}`}>
            <Marker status={s.status} n={i + 1} />
            <span className="jp-name">{label(s.key)}</span>
            <span className="jp-state">{t(`jp.${s.status}`, { defaultValue: '' })}</span>
          </li>
        ))}
      </ol>

      {job.status === 'failed' && (
        <div className="jp-error" role="alert">
          <div className="jp-error-title">
            <CloseOutlined /> {current ? t('ui.jp.failedAt', { step: label(current.key) }) : t('ui.cs.jobFailed')}
          </div>
          <Typography.Paragraph className="jp-error-text" ellipsis={{ rows: 3, expandable: 'collapsible' }}>
            {text}
          </Typography.Paragraph>
          {job.hint && <div className="jp-error-hint">{job.hint}</div>}
          <div className="jp-error-actions">
            {job.logUrl && (
              <a href={job.logUrl} download>
                <DownloadOutlined /> {t('ui.cs.downloadLog')}
              </a>
            )}
            {url && ( // nosemgrep: react-href-var -- url passed httpUrl() above: only http(s) URLs reach href
              <a href={url} target="_blank" rel="noreferrer noopener">
                <ExportOutlined /> {t('ui.jp.openConsole')}
              </a>
            )}
          </div>
          <div className="jp-error-note">{t('ui.cs.logRetention')}</div>
        </div>
      )}

      <Collapse
        ghost
        size="small"
        className="jp-logs"
        defaultActiveKey={(logsOpen ?? job.status === 'running') ? ['log'] : []}
        items={[
          {
            key: 'log',
            label: t('ui.cs.logs'),
            children: <pre className="mono jp-pre">{job.logs.slice(-120).join('\n')}</pre>,
          },
        ]}
      />
    </div>
  );
}
