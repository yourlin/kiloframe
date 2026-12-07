import { useState } from 'react';
import {
  Alert,
  App as AntApp,
  Badge,
  Button,
  Form,
  Input,
  Modal,
  Popconfirm,
  Progress,
  Segmented,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import { CloudDownloadOutlined, DeleteOutlined, PlusOutlined, ReloadOutlined, SearchOutlined, SyncOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { registerStrings } from '../../lib/i18n';
import { useStudioEvent } from '../../lib/events';
import { MODULE_COLOR, PALETTE } from '../../theme';

registerStrings({
  zh: {
    mc: {
      intro:
        '模型权重缓存在你自己的 S3 桶里（同区域），部署和冷启动时直接从 S3 读取，比从 Hugging Face 下载快得多。这里可以预先缓存模型、重新同步，或删除不再使用的模型释放存储。',
      model: '模型',
      module: '模块',
      search: '搜索模型名称或 Hugging Face 仓库',
      all: '全部',
      status: '状态',
      size: '大小',
      usedBy: '使用中',
      actions: '操作',
      cached: '已缓存',
      partial: '不完整',
      none: '未缓存',
      staging: '缓存中',
      stage: '缓存到 S3',
      resync: '重新同步',
      delete: '删除',
      inUse: '正被 Endpoint 使用，需先删除对应 Endpoint',
      refresh: '刷新',
      deleteTitle: '删除模型缓存 {{key}}',
      deleteDesc: '将删除 S3 中该模型的全部权重文件（约 {{size}}）。之后部署或冷启动会重新从 Hugging Face 下载。请输入缓存键名确认：',
      addCustom: '添加自定义 Hugging Face 模型',
      repo: 'Hugging Face 仓库 ID',
      repoPh: '例如 black-forest-labs/FLUX.2-klein-4B',
      customHint: '自定义模型会缓存到对应模块的 S3 目录，可用于命令行自定义部署；一键部署目前只使用目录中的模型。',
      cost: '估算存储费约 ${{usd}}/月（S3 标准存储）',
      stageStarted: '已开始缓存，进度见下方',
      custom: '自定义',
      needBucket: '请先在「云端推理」完成「准备基础资源」',
    },
  },
  en: {
    mc: {
      intro:
        'Model weights are cached in your own same-region S3 bucket and loaded from there on deploy and cold start — much faster than downloading from Hugging Face. Pre-cache, re-sync or delete unused models here.',
      model: 'Model',
      module: 'Module',
      search: 'Search models or Hugging Face repos',
      all: 'All',
      status: 'Status',
      size: 'Size',
      usedBy: 'In use',
      actions: 'Actions',
      cached: 'Cached',
      partial: 'Incomplete',
      none: 'Not cached',
      staging: 'Caching',
      stage: 'Cache to S3',
      resync: 'Re-sync',
      delete: 'Delete',
      inUse: 'Used by an endpoint — delete the endpoint first',
      refresh: 'Refresh',
      deleteTitle: 'Delete model cache {{key}}',
      deleteDesc:
        'Deletes all weight files of this model in S3 (~{{size}}). Later deploys / cold starts will download from Hugging Face again. Type the key to confirm:',
      addCustom: 'Add custom Hugging Face model',
      repo: 'Hugging Face repo ID',
      repoPh: 'e.g. black-forest-labs/FLUX.2-klein-4B',
      customHint: "Custom models are cached under the module's S3 prefix for CLI deployments; one-click deploy uses catalog models only.",
      cost: '≈ ${{usd}}/month S3 Standard storage',
      stageStarted: 'Caching started — see progress below',
      custom: 'Custom',
      needBucket: 'Finish "Base resources" in Cloud inference first',
    },
  },
});

interface Item {
  key: string;
  module?: string;
  s3_uri?: string;
  complete?: boolean;
  bytes?: number;
  created?: string;
  repos?: string[];
}
interface Job {
  id: string;
  kind: string;
  status: string;
  params?: any;
  steps: { key: string; status: string }[];
  logs: string[];
  error?: string;
  hint?: string;
}
const gb = (b?: number) => (b ? `${(b / 1e9).toFixed(1)} GB` : '—');

/** Settings → Model cache: manage model weights in S3 (cache / resync / delete / add custom) */
export function ModelCacheTab() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [query, setQuery] = useState('');
  const [modFilter, setModFilter] = useState<'all' | 'video' | 'image' | 'music'>('all');
  const { message } = AntApp.useApp();
  const [deleting, setDeleting] = useState<Item | null>(null);
  const [confirmKey, setConfirmKey] = useState('');
  const [adding, setAdding] = useState(false);
  const [form] = Form.useForm();
  const { data, isFetching, refetch } = useQuery({
    queryKey: ['modelCache'],
    queryFn: () =>
      api<{
        catalog: { key: string; module: string; variants: string[]; titles: string[] }[];
        items: Item[];
        usage: Record<string, { module: string; endpointName: string }[]>;
        error?: string;
      }>('/api/models/cache'),
  });
  const { data: jobs = [] } = useQuery({
    queryKey: ['deployJobs'],
    queryFn: () => api<{ jobs: Job[] }>('/api/deploy/jobs').then((r) => r.jobs),
  });
  useStudioEvent(
    'deploy',
    (job: Job) => {
      qc.setQueryData<Job[]>(['deployJobs'], (list = []) => [job, ...list.filter((j) => j.id !== job.id)]);
      if ((job.kind === 'stage' || job.kind === 'purge') && job.status !== 'running') qc.invalidateQueries({ queryKey: ['modelCache'] });
    },
    [],
  );

  const items = new Map((data?.items ?? []).map((i) => [i.key, i]));
  const rows = [
    ...(data?.catalog ?? []).map((c) => ({
      key: c.key,
      module: c.module,
      title: [...new Set(c.titles.map((x) => x.replace(/ · .*$/, '')))].join(' / '),
      custom: false,
      item: items.get(c.key),
    })),
    ...(data?.items ?? [])
      .filter((i) => !(data?.catalog ?? []).some((c) => c.key === i.key))
      .map((i) => ({ key: i.key, module: i.module ?? 'image', title: i.repos?.join(', ') ?? i.key, custom: true, item: i })),
  ];
  const needle = query.trim().toLowerCase();
  const shownRows = rows.filter(
    (r) =>
      (modFilter === 'all' || r.module === modFilter) &&
      (!needle || [r.title, r.key, ...(r.item?.repos ?? [])].join(' ').toLowerCase().includes(needle)),
  );
  const totalBytes = (data?.items ?? []).reduce((a, i) => a + (i.bytes ?? 0), 0);
  const jobFor = (key: string) => jobs.find((j) => (j.kind === 'stage' || j.kind === 'purge') && j.params?.key === key);
  const run = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      await qc.invalidateQueries({ queryKey: ['deployJobs'] });
    } catch (e) {
      message.error((e as Error).message);
    }
  };

  return (
    <>
      <Typography.Paragraph type="secondary">{t('ui.mc.intro')}</Typography.Paragraph>
      {data?.error && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 12 }}
          title={data.error.includes('bucket') ? t('ui.mc.needBucket') : data.error}
        />
      )}
      <Space wrap style={{ marginBottom: 12 }}>
        <Input
          allowClear
          prefix={<SearchOutlined />}
          placeholder={t('ui.mc.search')}
          aria-label={t('ui.mc.search')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          style={{ width: 320 }}
        />
        <Segmented
          value={modFilter}
          onChange={(v) => setModFilter(v as typeof modFilter)}
          options={[
            { value: 'all', label: t('ui.mc.all') },
            ...(['video', 'image', 'music'] as const).map((m) => ({ value: m, label: t(`nav.${m}`) })),
          ]}
        />
        <Button icon={<ReloadOutlined />} loading={isFetching} onClick={() => api('/api/models/cache?refresh=1').then(() => refetch())}>
          {t('ui.mc.refresh')}
        </Button>
        <Button icon={<PlusOutlined />} onClick={() => setAdding(true)}>
          {t('ui.mc.addCustom')}
        </Button>
        {totalBytes > 0 && (
          <Typography.Text type="secondary">
            {gb(totalBytes)} · {t('ui.mc.cost', { usd: ((totalBytes / 1e9) * 0.023).toFixed(2) })}
          </Typography.Text>
        )}
      </Space>
      <Table
        rowKey="key"
        size="middle"
        pagination={false}
        dataSource={shownRows}
        columns={[
          {
            title: t('ui.mc.model'),
            render: (_, r) => (
              <Space direction="vertical" size={0}>
                <strong>{r.title}</strong>
                <span className="mono" style={{ fontSize: 11, color: PALETTE.ink3 }}>
                  {r.key}
                </span>
              </Space>
            ),
          },
          {
            title: t('ui.mc.module'),
            width: 90,
            render: (_, r) => (
              <Tag color={MODULE_COLOR[r.module as keyof typeof MODULE_COLOR]}>{r.custom ? t('ui.mc.custom') : t(`nav.${r.module}`)}</Tag>
            ),
          },
          {
            title: t('ui.mc.status'),
            width: 200,
            render: (_, r) => {
              const j = jobFor(r.key);
              if (j?.status === 'running')
                return (
                  <Space direction="vertical" size={2} style={{ width: '100%' }}>
                    <Badge status="processing" text={j.kind === 'purge' ? t('ui.mc.delete') : t('ui.mc.staging')} />
                    <Progress size="small" percent={j.steps.filter((s) => s.status === 'done').length * 50} showInfo={false} />
                  </Space>
                );
              if (j?.status === 'failed')
                return (
                  <Tooltip title={`${j.error ?? ''} ${j.hint ?? ''}`}>
                    <Badge status="error" text={j.error?.slice(0, 40)} />
                  </Tooltip>
                );
              if (r.item?.complete)
                return <Badge status="success" text={`${t('ui.mc.cached')}${r.item.created ? ` · ${r.item.created.slice(0, 10)}` : ''}`} />;
              if (r.item) return <Badge status="warning" text={t('ui.mc.partial')} />;
              return <Badge status="default" text={t('ui.mc.none')} />;
            },
          },
          { title: t('ui.mc.size'), width: 100, render: (_, r) => <span className="mono">{gb(r.item?.bytes)}</span> },
          {
            title: t('ui.mc.usedBy'),
            render: (_, r) =>
              (data?.usage?.[r.key] ?? []).map((u) => (
                <Tag key={u.endpointName} className="mono">
                  {u.endpointName}
                </Tag>
              )),
          },
          {
            title: t('ui.mc.actions'),
            width: 220,
            render: (_, r) => {
              const busy = jobFor(r.key)?.status === 'running';
              const used = (data?.usage?.[r.key] ?? []).length > 0;
              return (
                <Space>
                  {!r.custom && (
                    <Popconfirm
                      title={r.item?.complete ? t('ui.mc.resync') : t('ui.mc.stage')}
                      onConfirm={() =>
                        run(() => api('/api/models/cache', { body: { key: r.key } }).then(() => message.success(t('ui.mc.stageStarted'))))
                      }
                    >
                      <Button size="small" icon={r.item?.complete ? <SyncOutlined /> : <CloudDownloadOutlined />} disabled={busy}>
                        {r.item?.complete ? t('ui.mc.resync') : t('ui.mc.stage')}
                      </Button>
                    </Popconfirm>
                  )}
                  {r.item && (
                    <Tooltip title={used ? t('ui.mc.inUse') : undefined}>
                      <Button
                        size="small"
                        danger
                        icon={<DeleteOutlined />}
                        disabled={busy || used}
                        onClick={() => {
                          setConfirmKey('');
                          setDeleting(r.item!);
                        }}
                      >
                        {t('ui.mc.delete')}
                      </Button>
                    </Tooltip>
                  )}
                </Space>
              );
            },
          },
        ]}
        expandable={{
          rowExpandable: (r) => !!jobFor(r.key),
          expandedRowRender: (r) => (
            <pre className="mono" style={{ maxHeight: 200, overflow: 'auto', margin: 0, whiteSpace: 'pre-wrap' }}>
              {jobFor(r.key)?.logs.slice(-60).join('\n')}
            </pre>
          ),
        }}
      />

      <Modal
        open={!!deleting}
        title={deleting && t('ui.mc.deleteTitle', { key: deleting.key })}
        okText={t('ui.mc.delete')}
        okButtonProps={{ danger: true, disabled: confirmKey !== deleting?.key }}
        onCancel={() => setDeleting(null)}
        onOk={() =>
          run(async () => {
            await api(`/api/models/cache/${encodeURIComponent(deleting!.key)}?confirm=${encodeURIComponent(confirmKey)}`, {
              method: 'DELETE',
            });
            setDeleting(null);
          })
        }
      >
        <Typography.Paragraph>{deleting && t('ui.mc.deleteDesc', { size: gb(deleting.bytes) })}</Typography.Paragraph>
        <Typography.Paragraph code copyable>
          {deleting?.key}
        </Typography.Paragraph>
        <Input className="mono" value={confirmKey} onChange={(e) => setConfirmKey(e.target.value)} />
      </Modal>

      <Modal
        open={adding}
        title={t('ui.mc.addCustom')}
        onCancel={() => setAdding(false)}
        onOk={async () => {
          const v = await form.validateFields();
          await run(() => api('/api/models/cache', { body: v }).then(() => message.success(t('ui.mc.stageStarted'))));
          setAdding(false);
          form.resetFields();
        }}
      >
        <Typography.Paragraph type="secondary">{t('ui.mc.customHint')}</Typography.Paragraph>
        <Form form={form} layout="vertical" initialValues={{ module: 'image' }}>
          <Form.Item name="repo" label={t('ui.mc.repo')} rules={[{ required: true, pattern: /^[\w.-]+\/[\w.-]+$/ }]}>
            <Input className="mono" placeholder={t('ui.mc.repoPh')} />
          </Form.Item>
          <Form.Item name="module" label={t('ui.mc.module')}>
            <Select
              options={[
                { value: 'image', label: t('ui.nav.image') },
                { value: 'video', label: t('ui.nav.video') },
                { value: 'music', label: t('ui.nav.music') },
              ]}
            />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
