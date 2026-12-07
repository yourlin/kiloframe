import { Progress, Tooltip } from 'antd';
import { WarningOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '../lib/api';
import { registerStrings } from '../lib/i18n';

registerStrings({
  zh: {
    res: {
      fonts: '正在下载字体 {{done}}/{{count}} · {{mb}} / {{total}} MB',
      current: '当前：{{name}}',
      failed: '{{n}} 款字体下载失败，第一次用到时会再试：{{names}}',
      muser: '正在下载配乐引擎 muser · {{mb}} / {{total}} MB',
      muserFailed: '配乐引擎 muser 下载失败，第一次配乐时会再试：{{error}}',
    },
  },
  en: {
    res: {
      fonts: 'Downloading fonts {{done}}/{{count}} · {{mb}} / {{total}} MB',
      current: 'Now: {{name}}',
      failed: '{{n}} font(s) failed to download and will be retried on first use: {{names}}',
      muser: 'Downloading the music engine muser · {{mb}} / {{total}} MB',
      muserFailed: 'The music engine muser failed to download and will be retried on first use: {{error}}',
    },
  },
});

interface FontState {
  total: number;
  received: number;
  done: number;
  count: number;
  active: boolean;
  current: string | null;
  failed: { name: string; error?: string }[];
}

interface MuserState {
  total: number;
  received: number;
  status: 'missing' | 'downloading' | 'done' | 'failed' | 'unsupported';
  error?: string;
}

const mb = (b: number) => (b / 1e6).toFixed(b < 10e6 ? 1 : 0);

/** Rail indicator for background resource downloads (fonts at startup); hidden when there is nothing to show */
export function ResourceDownloads() {
  const { t } = useTranslation();
  const { data } = useQuery({
    queryKey: ['motion-resources'],
    queryFn: () =>
      api<{ fonts: FontState; muser?: MuserState }>('/api/motion/resources')
        .then((r) => ({ fonts: r.fonts, muser: r.muser ?? null }))
        .catch(() => null),
    // Poll while downloading; after that only occasionally (a restart starts a new round)
    refetchInterval: (q) => (q.state.data?.fonts.active || q.state.data?.muser?.status === 'downloading' ? 1500 : 60_000),
    retry: false,
  });
  if (!data) return null;
  const { fonts, muser } = data;
  const muserActive = muser?.status === 'downloading';
  const muserFailed = muser?.status === 'failed';
  const active = fonts.active || muserActive;
  if (!active && !fonts.failed.length && !muserFailed) return null;
  const total = (fonts.active ? fonts.total : 0) + (muserActive ? muser.total : 0);
  const received = (fonts.active ? fonts.received : 0) + (muserActive ? muser.received : 0);
  const pct = total ? Math.min(100, Math.round((received / total) * 100)) : 0;
  const title = (
    <div style={{ fontSize: 12 }}>
      {fonts.active && (
        <div>{t('ui.res.fonts', { done: fonts.done, count: fonts.count, mb: mb(fonts.received), total: mb(fonts.total) })}</div>
      )}
      {fonts.active && fonts.current && <div>{t('ui.res.current', { name: fonts.current })}</div>}
      {muserActive && <div>{t('ui.res.muser', { mb: mb(muser.received), total: mb(muser.total) })}</div>}
      {fonts.failed.length > 0 && (
        <div>{t('ui.res.failed', { n: fonts.failed.length, names: fonts.failed.map((f) => f.name).join('、') })}</div>
      )}
      {muserFailed && <div>{t('ui.res.muserFailed', { error: muser.error ?? '' })}</div>}
    </div>
  );
  return (
    <Tooltip title={title} placement="right">
      <div className="kf-res-dl" role="status" aria-label={typeof title === 'string' ? title : 'downloads'}>
        {active ? (
          <Progress type="circle" percent={pct} size={26} strokeWidth={10} format={() => ''} />
        ) : (
          <WarningOutlined style={{ color: 'var(--danger)', fontSize: 18 }} />
        )}
        <span>{active ? `${pct}%` : '!'}</span>
      </div>
    </Tooltip>
  );
}
