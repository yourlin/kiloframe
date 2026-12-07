import { useRef, useState, type ChangeEvent } from 'react';
import { App as AntApp, Button, Space, Tooltip, Typography } from 'antd';
import { AppstoreOutlined, CloseOutlined, DownloadOutlined, ExportOutlined, UploadOutlined } from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { api, type Task } from '../../lib/api';
import { muserBody } from '../../lib/upload';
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
      download: '下载 muser 项目',
      upload: '上传项目',
      uploading: '正在检查并生成…',
      fileHint: '下载这一版的 song.muser.json，在自己电脑上用 muser studio 编辑、保存后点「上传项目」，这里会检查并渲染成新的一版',
      uploaded: '已按上传的项目生成新的一版',
      badTitle: '上传的项目不能用',
      badHint: '把第三方插件、SFZ 和引用外部文件的音色换成 muser 内置音色；或者在本机用 muser 导出音频，作为普通素材上传',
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
      download: 'Download the muser project',
      upload: 'Upload the project',
      uploading: 'Checking and rendering…',
      fileHint:
        "Download this version's song.muser.json, edit it with muser studio on your own computer, save, then upload it: it is checked here and rendered as the next version",
      uploaded: 'A new version was made from the uploaded project',
      badTitle: 'The uploaded project cannot be used',
      badHint:
        'Replace third-party plugins, SFZ and file-based sounds with built-in muser instruments, or render the song with muser on your own machine and upload the audio as an ordinary asset',
    },
  },
});

interface Desk {
  open: boolean;
  url?: string;
  lastRun?: string | null;
  error?: string | null;
  /** Cloud deployment: no desk, the project is downloaded and uploaded instead */
  cloud?: boolean;
}

/** Download a version's song.muser.json and upload an edited one (the next version); both on this machine and in the cloud */
function useProjectFile(task: Task) {
  const { t } = useTranslation();
  const { message, modal } = AntApp.useApp();
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [made, setMade] = useState<string | null>(null);
  const download = async () => {
    try {
      const r = await api<{ url: string; name: string }>(`/api/motion/muser/${task.id}`);
      const a = document.createElement('a');
      a.href = r.url;
      a.download = r.name;
      a.click();
    } catch (e) {
      message.error((e as Error).message);
    }
  };
  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      // Plain fetch: a refused project comes back with its list of problems
      const res = await fetch(`/api/motion/muser/${task.id}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(await muserBody(task.id, file)),
        credentials: 'same-origin',
      });
      const data = (await res.json().catch(() => ({}))) as { taskId?: string; error?: string; problems?: string[] };
      if (res.ok && data.taskId) {
        setMade(data.taskId);
        message.success(t('ui.desk.uploaded'));
      } else if (data.problems?.length)
        modal.error({
          title: t('ui.desk.badTitle'),
          width: 560,
          content: (
            <>
              <ul style={{ paddingLeft: 18, margin: '8px 0' }}>
                {data.problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
              <Typography.Text type="secondary">{t('ui.desk.badHint')}</Typography.Text>
            </>
          ),
        });
      else message.error(data.error ?? res.statusText);
    } catch (err) {
      message.error((err as Error).message);
    } finally {
      setUploading(false);
    }
  };
  const picker = <input ref={input} type="file" accept=".json,application/json" hidden onChange={(e) => void onFile(e)} />;
  const buttons = (size?: 'small') => (
    <>
      <Button size={size} icon={<DownloadOutlined />} onClick={() => void download()}>
        {t('ui.desk.download')}
      </Button>
      <Button size={size} icon={<UploadOutlined />} loading={uploading} onClick={() => input.current?.click()}>
        {uploading ? t('ui.desk.uploading') : t('ui.desk.upload')}
      </Button>
      {picker}
    </>
  );
  return { buttons, made };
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
  const file = useProjectFile(task);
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
  const cloud = !!desk?.cloud;
  const made = file.made && file.made !== task.id && (
    <Button type="link" onClick={() => nav(`/works/${file.made}`)}>
      {t('ui.desk.uploaded')} · {t('ui.desk.openRun')}
    </Button>
  );
  if (compact)
    return (
      <>
        {made}
        {!cloud && desk?.lastRun && desk.lastRun !== task.id && (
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
          {!cloud && (
            <Tooltip title={desk?.error ? t('ui.desk.failed', { error: desk.error }) : `${t('ui.desk.sub')}。${t('ui.desk.plugins')}`}>
              <Button icon={<AppstoreOutlined />} loading={busy} danger={!!desk?.error} onClick={() => void open()}>
                {busy ? t('ui.desk.opening') : t('ui.desk.title')}
              </Button>
            </Tooltip>
          )}
          {cloud && file.buttons()}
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
          {file.buttons('small')}
          {!cloud && desk?.open && (
            <Button size="small" type="text" icon={<CloseOutlined />} onClick={() => void close()}>
              {t('ui.desk.close')}
            </Button>
          )}
          {!cloud && (
            <Button size="small" type="primary" icon={<ExportOutlined />} loading={busy} onClick={() => void open()}>
              {busy ? t('ui.desk.opening') : desk?.open ? t('ui.desk.reopen') : t('ui.desk.open')}
            </Button>
          )}
        </span>
      </div>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        {cloud ? t('ui.desk.fileHint') : desk?.open ? t('ui.desk.live') : t('ui.desk.sub')}
      </Typography.Text>
      {!cloud && (
        <Typography.Text type="secondary" style={{ fontSize: 11 }}>
          {t('ui.desk.fileHint')}
        </Typography.Text>
      )}
      {made}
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
      {!cloud && !desk?.open && (
        <Typography.Text type="secondary" style={{ fontSize: 11 }}>
          {t('ui.desk.plugins')}
        </Typography.Text>
      )}
    </section>
  );
}
