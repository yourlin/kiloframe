import { useState } from 'react';
import { Alert, App as AntApp, Button, Empty, Flex, Input, Modal, Switch, Table, Tag, Typography } from 'antd';
import { DeleteOutlined, FolderAddOutlined, PlusOutlined, ReloadOutlined, WarningOutlined } from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '../../lib/api';
import { registerStrings } from '../../lib/i18n';

registerStrings({
  zh: {
    aplug: {
      title: '第三方音频插件',
      engine: '配乐引擎：muser {{version}}（{{platform}}）· {{state}}',
      srcManifest: '来自锁定清单（server/motion-muser/manifest.json，已校验 sha256）',
      srcEnv: '来自 KILOFRAME_MUSER_BIN 覆盖：{{bin}}',
      installed: '已安装',
      notInstalled: '未安装（第一次配乐或启动时后台下载）',
      sub: '让程序配乐（muser）使用本机安装的 VST3 / CLAP / LV2 插件。默认关闭，只有管理员能改。',
      enable: '允许使用第三方插件',
      dirs: '扫描目录',
      dirsHint: '只扫描这里列出的目录（不会自动扫描系统默认目录）。填绝对路径，保存前会检查目录是否存在。',
      addPh: '例如 /Library/Audio/Plug-Ins/VST3',
      add: '添加',
      addDefaults: '添加默认路径',
      addDefaultsNone: '这台机器上没有找到标准插件目录',
      addDefaultsDone: '已添加 {{n}} 个目录',
      remove: '删除',
      noDirs: '还没有目录',
      rescan: '重新扫描',
      scanning: '正在扫描…',
      scannedAt: '上次扫描：{{at}} · 可用 {{ok}} 个，失败 {{bad}} 个',
      unsupported: '另有 {{n}} 个 Audio Unit / VST2 插件，muser 不支持，已忽略',
      neverScanned: '还没扫描过',
      colName: '插件',
      colFormat: '格式',
      colVendor: '厂商',
      colPath: '路径',
      failed: '读取失败',
      warnTitle: '开启第三方插件前请确认',
      warnOn: '已开启第三方插件：插件是第三方原生代码，以 Studio 的用户权限运行。只保留来源可信的插件目录。',
      confirm: '我了解风险，开启',
      saved: '已保存',
      warn1: '插件是第三方的原生代码，会以运行 Studio 的这个系统用户的权限运行，理论上能读写这台机器上该用户能访问的文件。',
      warn2: '只添加来源可信的插件目录（官方安装包装到的目录），不要添加下载目录或来历不明的插件。',
      warn3: '渲染仍在断网的沙箱里运行：需要联网校验授权的插件会失败或输出静音，这是预期行为。',
      isoSandbox:
        '本机（macOS）的隔离：sandbox-exec 断网；只能读取 muser 程序目录、本次渲染的工作目录和这里列出的插件目录，不能读你的主目录；只能写工作目录；超时强制结束整个进程组。',
      isoNetns:
        '本机（Linux）的隔离：unshare 独立网络命名空间（断网）、独立工作目录和最小环境变量、超时强制结束整个进程组。没有文件系统沙箱：插件能读写当前用户能访问的文件。',
      isoNone:
        '本机的隔离较弱：没有系统级沙箱（Windows 没有 sandbox-exec；Linux 上用户命名空间不可用时也是如此）。只有独立工作目录、最小环境变量（不含任何密钥）和超时强制结束；插件能联网，也能读写当前用户能访问的文件。请只用你完全信任的插件。',
    },
  },
  en: {
    aplug: {
      title: 'Third-party audio plugins',
      engine: 'Music engine: muser {{version}} ({{platform}}) · {{state}}',
      srcManifest: 'from the pinned manifest (server/motion-muser/manifest.json, sha256-checked)',
      srcEnv: 'from the KILOFRAME_MUSER_BIN override: {{bin}}',
      installed: 'installed',
      notInstalled: 'not installed (downloads in the background at startup or on first use)',
      sub: 'Let procedural music (muser) use VST3 / CLAP / LV2 plugins installed on this machine. Off by default; admins only.',
      enable: 'Allow third-party plugins',
      dirs: 'Scan folders',
      dirsHint:
        'Only the folders listed here are scanned (the system default folders are not, unless you add them). Absolute paths; each is checked before saving.',
      addPh: 'e.g. /Library/Audio/Plug-Ins/VST3',
      add: 'Add',
      addDefaults: 'Add default folders',
      addDefaultsNone: 'No standard plugin folders found on this machine',
      addDefaultsDone: 'Added {{n}} folder(s)',
      remove: 'Remove',
      noDirs: 'No folders yet',
      rescan: 'Rescan',
      scanning: 'Scanning…',
      scannedAt: 'Last scan: {{at}} · {{ok}} usable, {{bad}} failed',
      unsupported: '{{n}} more Audio Unit / VST2 plugin(s) are not supported by muser and were skipped',
      neverScanned: 'Not scanned yet',
      colName: 'Plugin',
      colFormat: 'Format',
      colVendor: 'Vendor',
      colPath: 'Path',
      failed: 'could not be read',
      warnTitle: 'Before enabling third-party plugins',
      warnOn:
        'Third-party plugins are on: they are third-party native code running with Studio’s user permissions. Keep only plugin folders from sources you trust.',
      confirm: 'I understand, enable',
      saved: 'Saved',
      warn1:
        'Plugins are third-party native code. They run with the permissions of the system user running Studio and can, in principle, read and write any file that user can.',
      warn2:
        'Only add plugin folders from trusted sources (where official installers put them); never a downloads folder or plugins of unknown origin.',
      warn3:
        'Rendering still runs in an offline sandbox: plugins that check their licence online will fail or render silence; that is expected.',
      isoSandbox:
        'Isolation on this machine (macOS): sandbox-exec with no network; it can read only the muser program folder, this render’s work folder and the plugin folders listed here (not your home folder), write only the work folder; the whole process group is killed on timeout.',
      isoNetns:
        'Isolation on this machine (Linux): a separate network namespace (offline) via unshare, its own work folder and a minimal environment, the whole process group killed on timeout. There is no file-system sandbox: plugins can read and write files the current user can.',
      isoNone:
        'Isolation on this machine is weaker: no OS sandbox (Windows has no sandbox-exec; the same on Linux without user namespaces). Only a separate work folder, a minimal environment (no keys) and a timeout kill; plugins can reach the network and read / write files the current user can. Use only plugins you fully trust.',
    },
  },
});

interface Plugin {
  path: string;
  format: string;
  name: string;
  vendor: string;
  kind: string;
  ok: boolean;
  error?: string;
}
export interface AudioPluginState {
  enabled: boolean;
  dirs: string[];
  acknowledgedAt: number | null;
  platform: string;
  isolation: 'sandbox' | 'netns' | 'none';
  defaultDirs: string[];
  scan: { scannedAt: number | null; plugins: Plugin[]; unsupported: number };
  muser?: { version: string; source: 'manifest' | 'env'; bin: string | null; installed: boolean; platform: string };
}

/** Present only when the motion module is (the route 404s otherwise) */
export function useAudioPlugins(enabled: boolean) {
  return useQuery({
    queryKey: ['audio-plugins'],
    enabled,
    retry: false,
    queryFn: () => api<AudioPluginState>('/api/motion/audio-plugins').catch(() => null),
  });
}

export function AudioPluginsTab() {
  const { t } = useTranslation();
  const { message } = AntApp.useApp();
  const qc = useQueryClient();
  const { data } = useAudioPlugins(true);
  const [newDir, setNewDir] = useState('');
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [confirming, setConfirming] = useState(false);
  if (!data) return null;

  const put = async (body: Record<string, unknown>) => {
    setBusy(true);
    try {
      const r = await api<AudioPluginState>('/api/motion/audio-plugins', { method: 'PUT', body });
      qc.setQueryData(['audio-plugins'], r);
      message.success(t('ui.aplug.saved'));
      return r;
    } catch (e) {
      message.error((e as Error).message);
      return null;
    } finally {
      setBusy(false);
    }
  };
  const scan = async () => {
    setScanning(true);
    try {
      qc.setQueryData(['audio-plugins'], await api<AudioPluginState>('/api/motion/audio-plugins/scan', { method: 'POST' }));
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setScanning(false);
    }
  };
  const iso = { sandbox: 'aplug.isoSandbox', netns: 'aplug.isoNetns', none: 'aplug.isoNone' }[data.isolation];
  const canDefaults = data.platform === 'darwin' || data.platform === 'win32' || data.platform === 'linux';
  const addDefaults = async () => {
    const add = data.defaultDirs.filter((d) => !data.dirs.includes(d));
    if (!add.length) return message.info(t('ui.aplug.addDefaultsNone'));
    if (await put({ dirs: [...data.dirs, ...add] })) message.success(t('ui.aplug.addDefaultsDone', { n: add.length }));
  };
  const ok = data.scan.plugins.filter((p) => p.ok).length;

  return (
    <section className="appearance-settings">
      <h2>{t('ui.aplug.title')}</h2>
      <p>{t('ui.aplug.sub')}</p>
      <Flex vertical gap={16} style={{ maxWidth: 860 }}>
        {data.muser && (
          <Typography.Text type="secondary">
            {t('ui.aplug.engine', {
              version: data.muser.version,
              platform: data.muser.platform,
              state: data.muser.installed ? t('ui.aplug.installed') : t('ui.aplug.notInstalled'),
            })}
            {' · '}
            {data.muser.source === 'env' ? t('ui.aplug.srcEnv', { bin: data.muser.bin }) : t('ui.aplug.srcManifest')}
          </Typography.Text>
        )}
        <Flex align="center" gap={12}>
          <Switch
            checked={data.enabled}
            loading={busy}
            onChange={(v) => (v ? setConfirming(true) : put({ enabled: false }))}
            aria-label={t('ui.aplug.enable')}
          />
          <Typography.Text strong>{t('ui.aplug.enable')}</Typography.Text>
        </Flex>
        {data.enabled && <Alert type="warning" showIcon icon={<WarningOutlined />} message={t('ui.aplug.warnOn')} description={t(iso)} />}

        <div>
          <Typography.Text strong>{t('ui.aplug.dirs')}</Typography.Text>
          <Typography.Paragraph type="secondary" style={{ margin: '4px 0 8px' }}>
            {t('ui.aplug.dirsHint')}
          </Typography.Paragraph>
          <Flex vertical gap={6}>
            {data.dirs.length === 0 && <Typography.Text type="secondary">{t('ui.aplug.noDirs')}</Typography.Text>}
            {data.dirs.map((d) => (
              <Flex key={d} align="center" gap={8}>
                <Typography.Text code style={{ flex: 1, wordBreak: 'break-all' }}>
                  {d}
                </Typography.Text>
                <Button
                  size="small"
                  type="text"
                  danger
                  icon={<DeleteOutlined />}
                  aria-label={t('ui.aplug.remove')}
                  onClick={() => put({ dirs: data.dirs.filter((x) => x !== d) })}
                />
              </Flex>
            ))}
          </Flex>
          <Flex gap={8} style={{ marginTop: 10 }} wrap>
            <Input
              value={newDir}
              onChange={(e) => setNewDir(e.target.value)}
              placeholder={t('ui.aplug.addPh')}
              style={{ flex: 1, minWidth: 260 }}
              onPressEnter={() => newDir.trim() && put({ dirs: [...data.dirs, newDir.trim()] }).then((r) => r && setNewDir(''))}
            />
            <Button
              icon={<PlusOutlined />}
              disabled={!newDir.trim()}
              loading={busy}
              onClick={() => put({ dirs: [...data.dirs, newDir.trim()] }).then((r) => r && setNewDir(''))}
            >
              {t('ui.aplug.add')}
            </Button>
            {canDefaults && (
              <Button icon={<FolderAddOutlined />} loading={busy} onClick={addDefaults}>
                {t('ui.aplug.addDefaults')}
              </Button>
            )}
          </Flex>
        </div>

        {data.enabled && (
          <div>
            <Flex align="center" gap={12} style={{ marginBottom: 8 }}>
              <Button icon={<ReloadOutlined />} loading={scanning} disabled={!data.dirs.length} onClick={scan}>
                {scanning ? t('ui.aplug.scanning') : t('ui.aplug.rescan')}
              </Button>
              <Typography.Text type="secondary">
                {data.scan.scannedAt
                  ? t('ui.aplug.scannedAt', { at: new Date(data.scan.scannedAt).toLocaleString(), ok, bad: data.scan.plugins.length - ok })
                  : t('ui.aplug.neverScanned')}
              </Typography.Text>
            </Flex>
            {data.scan.unsupported > 0 && (
              <Typography.Paragraph type="secondary">{t('ui.aplug.unsupported', { n: data.scan.unsupported })}</Typography.Paragraph>
            )}
            {data.scan.plugins.length ? (
              <Table
                size="small"
                rowKey="path"
                pagination={{ pageSize: 20, hideOnSinglePage: true }}
                dataSource={data.scan.plugins}
                columns={[
                  {
                    title: t('ui.aplug.colName'),
                    dataIndex: 'name',
                    render: (v: string, p: Plugin) => (
                      <span>
                        {v} {p.kind && <Tag>{p.kind}</Tag>}
                        {!p.ok && (
                          <Typography.Text type="danger" title={p.error}>
                            {t('ui.aplug.failed')}
                          </Typography.Text>
                        )}
                      </span>
                    ),
                  },
                  { title: t('ui.aplug.colFormat'), dataIndex: 'format', width: 80, render: (v: string) => <Tag>{v.toUpperCase()}</Tag> },
                  { title: t('ui.aplug.colVendor'), dataIndex: 'vendor', width: 160 },
                  {
                    title: t('ui.aplug.colPath'),
                    dataIndex: 'path',
                    render: (v: string) => (
                      <Typography.Text type="secondary" style={{ fontSize: 12, wordBreak: 'break-all' }}>
                        {v}
                      </Typography.Text>
                    ),
                  },
                ]}
              />
            ) : (
              data.scan.scannedAt && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} />
            )}
          </div>
        )}
      </Flex>

      <Modal
        open={confirming}
        title={t('ui.aplug.warnTitle')}
        okText={t('ui.aplug.confirm')}
        okButtonProps={{ danger: true, loading: busy }}
        onCancel={() => setConfirming(false)}
        onOk={async () => {
          if (await put({ enabled: true, acknowledge: true })) setConfirming(false);
        }}
      >
        <ul style={{ paddingLeft: 18 }}>
          <li>{t('ui.aplug.warn1')}</li>
          <li>{t('ui.aplug.warn2')}</li>
          <li>{t('ui.aplug.warn3')}</li>
          <li>{t(iso)}</li>
        </ul>
      </Modal>
    </section>
  );
}
