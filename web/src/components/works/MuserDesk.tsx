import { useState } from 'react';
import { App as AntApp, Button, Space, Tooltip, Typography } from 'antd';
import { AppstoreOutlined, CloseOutlined, ExportOutlined } from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { api, type Task } from '../../lib/api';
import { registerStrings } from '../../lib/i18n';

registerStrings({
  zh: {
    desk: {
      title: '编曲台',
      sub: '在 muser 的多音轨编曲台里换乐器（内置、SFZ，开启第三方插件后还有本机的 VST3 / CLAP / LV2）、调音量和静音独奏、加效果；在那个页面点「Save to project file」，这里会把改好的编曲渲染成新的一版',
      open: '在编曲台打开',
      reopen: '回到编曲台',
      opening: '正在启动编曲台…',
      close: '关闭编曲台',
      live: '编曲台已打开（只在本机可用）。改好后在编曲台点 Save，就会生成新的一版',
      newRun: '已按编曲台的修改生成新的一版',
      openRun: '打开',
      failed: '保存的编曲有问题：{{error}}',
      plugins: '要用 VST 等第三方乐器，先在 设置 → 配乐引擎 里开启第三方插件并扫描插件目录',
      blocked: '浏览器拦截了新窗口，点这里打开编曲台',
    },
  },
  en: {
    desk: {
      title: 'Arrangement desk',
      sub: 'muser\'s multitrack desk: swap instruments (built-in, SFZ and, with third-party plugins on, this machine\'s VST3 / CLAP / LV2), set volume, mute / solo, add effects; press "Save to project file" there and the edited arrangement is rendered here as the next version',
      open: 'Open in the desk',
      reopen: 'Back to the desk',
      opening: 'Starting the desk…',
      close: 'Close the desk',
      live: 'The desk is open (this machine only). Press Save in it and a new version is made',
      newRun: 'A new version was made from the desk',
      openRun: 'Open',
      failed: 'The saved arrangement has a problem: {{error}}',
      plugins:
        'For VST and other third-party instruments, turn on third-party plugins in Settings → Music engine and scan the plugin folders',
      blocked: 'The browser blocked the new window: click to open the desk',
    },
  },
});

interface Desk {
  open: boolean;
  url?: string;
  lastRun?: string | null;
  error?: string | null;
}

/** A procedural (muser) song opens in muser's own multitrack desk; saving there makes the next version of the work */
/** `compact`: just the buttons, for a header (what the card says goes into the tooltip) */
export function MuserDesk({ task, compact }: { task: Task; compact?: boolean }) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const { message } = AntApp.useApp();
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState<string | null>(null);
  const { data: desk, isError } = useQuery({
    queryKey: ['desk', task.id],
    queryFn: () => api<Desk>(`/api/motion/desk/${task.id}`),
    refetchInterval: (q) => (q.state.data?.open ? 3000 : false),
    retry: false,
  });
  const show = (url: string) => {
    const w = window.open(url, `muser-desk-${task.id}`);
    setBlocked(w ? null : url);
  };
  const open = async () => {
    if (desk?.open && desk.url) return show(desk.url);
    setBusy(true);
    try {
      const r = await api<Desk>(`/api/motion/desk/${task.id}`, { method: 'POST' });
      qc.setQueryData(['desk', task.id], r);
      if (r.url) show(r.url);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const close = async () => {
    await api(`/api/motion/desk/${task.id}`, { method: 'DELETE' });
    void qc.invalidateQueries({ queryKey: ['desk', task.id] });
  };
  // No muser module in this build (the desk routes are part of it)
  if (isError) return null;
  if (compact)
    return (
      <>
        {desk?.lastRun && desk.lastRun !== task.id && (
          <Button type="link" onClick={() => nav(`/works/${desk.lastRun}`)}>
            {t('ui.desk.newRun')} · {t('ui.desk.openRun')}
          </Button>
        )}
        {blocked && (
          <Button type="link" onClick={() => show(blocked)}>
            {t('ui.desk.blocked')}
          </Button>
        )}
        <Space.Compact>
          <Tooltip
            title={
              desk?.error
                ? t('ui.desk.failed', { error: desk.error })
                : `${t('ui.desk.sub')}。${t('ui.desk.plugins')}`
            }
          >
            <Button icon={<AppstoreOutlined />} loading={busy} danger={!!desk?.error} onClick={() => void open()}>
              {busy ? t('ui.desk.opening') : t('ui.desk.title')}
            </Button>
          </Tooltip>
        </Space.Compact>
      </>
    );
  return (
    <section className="kf-desk" aria-label={t('ui.desk.title')}>
      <div className="kf-desk-head">
        <h3>
          <AppstoreOutlined /> {t('ui.desk.title')}
        </h3>
        <span className="kf-desk-actions">
          {desk?.open && (
            <Button size="small" type="text" icon={<CloseOutlined />} onClick={() => void close()}>
              {t('ui.desk.close')}
            </Button>
          )}
          <Button size="small" type="primary" icon={<ExportOutlined />} loading={busy} onClick={() => void open()}>
            {busy ? t('ui.desk.opening') : desk?.open ? t('ui.desk.reopen') : t('ui.desk.open')}
          </Button>
        </span>
      </div>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        {desk?.open ? t('ui.desk.live') : t('ui.desk.sub')}
      </Typography.Text>
      {blocked && (
        <Button size="small" type="link" onClick={() => show(blocked)}>
          {t('ui.desk.blocked')}
        </Button>
      )}
      {desk?.error && <Typography.Text type="danger">{t('ui.desk.failed', { error: desk.error })}</Typography.Text>}
      {desk?.lastRun && desk.lastRun !== task.id && (
        <div className="kf-revise-new">
          {t('ui.desk.newRun')}
          <Button size="small" type="primary" ghost onClick={() => nav(`/works/${desk.lastRun}`)}>
            {t('ui.desk.openRun')}
          </Button>
        </div>
      )}
      {!desk?.open && (
        <Typography.Text type="secondary" style={{ fontSize: 11 }}>
          {t('ui.desk.plugins')}
        </Typography.Text>
      )}
    </section>
  );
}
