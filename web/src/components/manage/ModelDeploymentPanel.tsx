import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  App as AntApp,
  Button,
  Collapse,
  Dropdown,
  Empty,
  Form,
  Input,
  InputNumber,
  Modal,
  Popover,
  Row,
  Col,
  Segmented,
  Tag,
  Tooltip,
  Typography,
  type FormInstance,
  Skeleton,
} from 'antd';
import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  CloseCircleOutlined,
  DeleteOutlined,
  ExclamationCircleOutlined,
  PlusOutlined,
  RedoOutlined,
  RocketOutlined,
  SearchOutlined,
  SyncOutlined,
} from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { ENDPOINT_PROFILES, MODEL_VARIANTS, defaultProfile, profilesOf, type EndpointEntry } from '@kiloframe/shared';
import { api } from '../../lib/api';
import { pick, registerStrings } from '../../lib/i18n';
import { useCloudJobs, type CloudJob as Job, type DeploymentStatus as Status } from '../../lib/cloudManagement';
import { MODULE_COLOR, PALETTE } from '../../theme';
import { JobProgress } from './JobProgress';
import '../../i18n/cloud';
import '../../i18n/cloudManagement';

registerStrings({
  zh: {
    dp: {
      search: '搜索 Endpoint、能力、模型或机型',
      all: '全部',
      count: '{{n}} 个 Endpoint',
      add: '添加 Endpoint',
      addTip: '部署一个新的能力组合',
      soon: '即将支持',
      none: '还没有部署 Endpoint',
      noMatch: '没有匹配的 Endpoint',
      deploying: '部署中 · 第 {{n}} / {{total}} 步',
      deleting: '删除中',
      failedDeploy: '部署失败',
      running: '{{n}} 台运行中',
      idle: '空闲（0 台）',
      creating: '创建中',
      updating: '更新中',
      error: '异常',
      pending: '待部署',
      redeploy: '重新部署',
      retry: '重新部署',
      dismissHint: '这个能力组合上次部署失败，还没有可用的 Endpoint',
      hoverHint: '最近一次部署',
      pinHint: '点击固定，可展开日志',
      unpin: '关闭',
      noJob: '没有部署记录（可能是在别处创建后接管的）',
      quota: '配额 {{n}}',
      quotaUnknown: '配额未知',
      maxParallel: '最大并行度',
      maxParallelHint: '本模块最多同时开启几台实例（不同 Endpoint 同时冷启动的上限）。超出时任务进入资源队列，等有实例释放再启动。',
      scaleDown: '空闲缩容',
      scaleDownUnit: '分钟',
      scaleDownHint:
        'Endpoint 空闲（没有任务在用，包括不是由任务启动的机器）这么多分钟后，主动把实例缩到 0（确认 CloudWatch 上没有积压才缩）。设为 0 则关闭，交给 AWS 自动缩容（约 15–25 分钟）。',
      routeHint:
        '同一模块可以部署多个能力组合的 Endpoint；提交任务时按需要的能力自动分配，优先已在运行的。空闲时都会缩到 0，不产生实例费用。',
      del: '删除这个 Endpoint',
      delTitle: '删除 Endpoint {{name}}',
      delDesc: '会删除这个 Endpoint 及其配置、模型和扩缩容策略（S3 数据保留）。请输入 Endpoint 名称确认：',
      delStarted: '已开始删除',
      cap: {
        generate: '生成',
        upscale: '超分',
        lipsync: '对口型',
        tts: '配音',
        asr: '语音识别',
        cutout: '抠图',
        separate: '音源分离',
        wan: '视频生成',
        avatar: '数字人',
        score: '乐谱规划',
      },
    },
  },
  en: {
    dp: {
      search: 'Search endpoints, capabilities, models or instance types',
      all: 'All',
      count: '{{n}} endpoints',
      add: 'Add endpoint',
      addTip: 'Deploy another capability profile',
      soon: 'Coming soon',
      none: 'No endpoints deployed yet',
      noMatch: 'No matching endpoints',
      deploying: 'Deploying · step {{n}}/{{total}}',
      deleting: 'Deleting',
      failedDeploy: 'Deploy failed',
      running: '{{n}} running',
      idle: 'Idle (0)',
      creating: 'Creating',
      updating: 'Updating',
      error: 'Error',
      pending: 'Not deployed',
      redeploy: 'Redeploy',
      retry: 'Redeploy',
      dismissHint: 'The last deploy of this profile failed; there is no endpoint for it yet',
      hoverHint: 'Latest deployment',
      pinHint: 'Click to pin (then open the log)',
      unpin: 'Close',
      noJob: 'No deployment record (probably adopted from elsewhere)',
      quota: 'Quota {{n}}',
      quotaUnknown: 'Quota unknown',
      maxParallel: 'Max parallel',
      maxParallelHint: 'How many instances this module may run at once. Extra tasks wait in the resource queue.',
      scaleDown: 'Idle scale-down',
      scaleDownUnit: 'min',
      scaleDownHint:
        'Once the endpoint has been idle this many minutes (no task using it, including machines not started by a task), it is scaled to 0 (only if CloudWatch shows no backlog). 0 = off; AWS autoscaling then takes ~15–25 min.',
      routeHint:
        'A module can have several endpoints with different capability profiles; tasks are routed by the capabilities they need, preferring running ones. All scale to 0 when idle.',
      del: 'Delete this endpoint',
      delTitle: 'Delete endpoint {{name}}',
      delDesc: 'Deletes the endpoint, its config, model and scaling policies (S3 data is kept). Type the endpoint name to confirm:',
      delStarted: 'Deletion started',
      cap: {
        generate: 'Generate',
        upscale: 'Upscale',
        lipsync: 'Lip-sync',
        tts: 'Speech',
        asr: 'Transcribe',
        cutout: 'Cutout',
        separate: 'Stem separation',
        wan: 'Video generation',
        avatar: 'Avatar',
        score: 'Score planning',
      },
    },
  },
});

type Mod = 'image' | 'video' | 'music';
/** Video first: most capability combinations and most viewed */
const MODS: Mod[] = ['video', 'image', 'music'];
type Live = EndpointEntry & { status?: string; instances?: number; error?: string };
type ModStatus = Status & { endpoints?: Live[] };

/** One card = one capability combination: an existing endpoint, or a config that is deploying / last failed to deploy */
interface CardModel {
  key: string;
  module: Mod;
  profile: string;
  endpoint?: Live;
  job?: Job;
}

const profileOfJob = (j: Job) => String(j.params?.profile ?? defaultProfile(j.module as Mod));
const stepInfo = (j: Job) => {
  const total = j.steps.length;
  const idx = j.steps.findIndex((s) => s.status === 'running' || s.status === 'failed');
  const done = j.steps.filter((s) => s.status === 'done' || s.status === 'skipped').length;
  return { n: Math.min(idx >= 0 ? idx + 1 : done, total), total };
};

/** deployable = false (cloud): new deploys and redeploys are made from a local studio; adopting an Endpoint still works */
export function ModelDeploymentPanel({ prepared, deployable = true }: { form?: FormInstance; prepared: boolean; deployable?: boolean }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { message } = AntApp.useApp();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [adopting, setAdopting] = useState('');
  const [filter, setFilter] = useState<'all' | Mod>('all');
  const [del, setDel] = useState<{ module: Mod; name: string } | null>(null);
  const [confirm, setConfirm] = useState('');
  const { data: jobs = [] } = useCloudJobs();
  const { data: status } = useQuery({
    queryKey: ['deployStatus'],
    queryFn: () => api<{ status: Record<Mod, ModStatus> }>('/api/deploy/status').then((r) => r.status),
    refetchInterval: 20000,
  });
  const types = useMemo(
    () => [...new Set(MODS.flatMap((m) => (status?.[m]?.endpoints ?? []).map((e) => e.instanceType)).filter(Boolean))].sort(),
    [status],
  );
  const { data: quotas = {} } = useQuery({
    queryKey: ['quotas', types.join(',')],
    enabled: types.length > 0,
    staleTime: 3600_000,
    queryFn: () => api<{ quotas: Record<string, number | null> }>(`/api/deploy/quotas?types=${types.join(',')}`).then((r) => r.quotas),
  });

  /** Cards per module: deployed endpoints (with the latest deployment of that combination) + in-progress / failed deployments that have no endpoint yet */
  const cardsOf = (m: Mod): CardModel[] => {
    const endpoints = status?.[m]?.endpoints ?? [];
    const deploys = jobs.filter((j) => j.module === m && (j.kind === 'deploy' || j.kind === 'adopt')); // Newest first
    const latestFor = (profile: string) => deploys.find((j) => profileOfJob(j) === profile);
    const cards: CardModel[] = endpoints.map((e) => ({
      key: e.endpointName,
      module: m,
      profile: e.profile,
      endpoint: e,
      job: latestFor(e.profile),
    }));
    const covered = new Set(endpoints.map((e) => e.profile));
    for (const p of profilesOf(m)) {
      if (covered.has(p.id)) continue;
      const j = latestFor(p.id);
      if (j && (j.status === 'running' || j.status === 'failed')) cards.push({ key: `job:${j.id}`, module: m, profile: p.id, job: j });
    }
    return cards;
  };

  const q = query.trim().toLowerCase();
  const matches = (c: CardModel) => {
    if (!q) return true;
    const prof = ENDPOINT_PROFILES.find((p) => p.id === c.profile);
    const variantId = c.endpoint?.variantId ?? (c.job?.params?.variantId as string | undefined);
    const v = MODEL_VARIANTS.find((x) => x.id === variantId);
    const hay = [
      c.endpoint?.endpointName,
      c.job?.params?.endpointName,
      c.endpoint?.instanceType,
      c.job?.params?.currentInstanceType ?? c.job?.params?.instanceType,
      prof && pick(prof.title),
      prof?.id,
      v && pick(v.title),
      v?.model,
      t(`mg.moduleNames.${c.module}`),
      ...(prof?.capabilities ?? []).map((cap) => t(`dp.cap.${cap}`)),
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  };

  const visibleMods = MODS.filter((m) => filter === 'all' || filter === m);
  const anyRunning = (m: Mod) => jobs.some((j) => j.module === m && j.status === 'running');

  return (
    <section className="deployment-models dp" aria-label={t('ui.cloudmanage.modelConfig')}>
      <div className="dp-toolbar">
        <Input
          allowClear
          prefix={<SearchOutlined />}
          placeholder={t('ui.dp.search')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="dp-search"
          aria-label={t('ui.dp.search')}
        />
        <Segmented
          value={filter}
          onChange={(v) => setFilter(v as 'all' | Mod)}
          options={[
            { value: 'all', label: t('ui.dp.all') },
            ...MODS.map((m) => ({
              value: m,
              label: (
                <span className="dp-filter-opt">
                  <span className={`dp-dot ${m}`} />
                  {t(`nav.${m}`)}
                </span>
              ),
            })),
          ]}
        />
      </div>
      <Typography.Paragraph className="deployment-models-intro" type="secondary">
        {t('ui.dp.routeHint')}
      </Typography.Paragraph>

      {visibleMods.map((m) => {
        const st = status?.[m];
        const cards = cardsOf(m);
        const shown = cards.filter(matches);
        const deployed = (st?.endpoints?.length ?? 0) > 0 || st?.state === 'ok';
        const addable = profilesOf(m);
        // When searching, show only modules with results (a single filtered module is still shown, with a no-results hint)
        if (q && !shown.length && filter === 'all') return null;
        return (
          <div key={m} className="dp-module" style={{ ['--mc' as string]: MODULE_COLOR[m] }}>
            <div className="dp-module-head">
              <span className={`seal ${m}`} style={{ width: 26, height: 26, fontSize: 15 }}>
                {t(`nav.${m}`).slice(0, 1)}
              </span>
              <strong className="dp-module-name">{t(`mg.moduleNames.${m}`)}</strong>
              {status && <span className="dp-module-count">{t('ui.dp.count', { n: st?.endpoints?.length ?? 0 })}</span>}
              <Form.Item name={['modules', m, 'provider']} noStyle>
                <Segmented
                  size="small"
                  options={[
                    { value: 'sagemaker', label: t('ui.cs.cloud'), disabled: !deployed },
                    { value: 'mock', label: t('ui.cs.demo') },
                  ]}
                />
              </Form.Item>
              <span className="dp-spacer" />
              <Tooltip title={t('ui.dp.maxParallelHint')}>
                <span className="dp-setting">
                  {t('ui.dp.maxParallel')}
                  <Form.Item name={['modules', m, 'maxParallel']} noStyle initialValue={1}>
                    <InputNumber size="small" min={1} max={20} precision={0} style={{ width: 58 }} />
                  </Form.Item>
                </span>
              </Tooltip>
              <Tooltip title={t('ui.dp.scaleDownHint')}>
                <span className="dp-setting">
                  {t('ui.dp.scaleDown')}
                  <Form.Item name={['modules', m, 'scaleDownAfterMin']} noStyle initialValue={1}>
                    <InputNumber size="small" min={0} max={120} precision={0} style={{ width: 58 }} />
                  </Form.Item>
                  {t('ui.dp.scaleDownUnit')}
                </span>
              </Tooltip>
              <Dropdown
                disabled={!prepared || !deployable}
                menu={{
                  items: addable.map((p) => ({
                    key: p.id,
                    disabled: !p.available,
                    label: (
                      <div className="dp-add-item">
                        <b>{pick(p.title)}</b>
                        <span>{p.available ? pick(p.note) : t('ui.dp.soon')}</span>
                      </div>
                    ),
                  })),
                  onClick: ({ key }) => navigate(`/settings/deploy/${m}?profile=${key}`),
                }}
              >
                <Button
                  size="small"
                  icon={<PlusOutlined />}
                  disabled={!deployable}
                  title={!deployable ? t('ui.cs.cloudDeployLocal') : !prepared ? t('ui.cloudmanage.prerequisite') : t('ui.dp.addTip')}
                >
                  {t('ui.dp.add')}
                </Button>
              </Dropdown>
            </div>

            {!anyRunning(m) &&
              // Cloud lists every Endpoint not connected yet; locally the newest one while the module has none
              (st?.candidates ?? (st?.state === 'found' && st.name ? [{ name: st.name, status: st.status ?? '' }] : [])).map((c) => (
                <Alert
                  key={c.name}
                  className="dp-adopt"
                  type="info"
                  showIcon
                  title={t('ui.cs.found', { name: c.name, status: c.status })}
                  description={t('ui.cs.adoptHint')}
                  action={
                    <Button
                      size="small"
                      type="primary"
                      loading={adopting === c.name}
                      onClick={async () => {
                        setAdopting(c.name);
                        try {
                          await api(`/api/deploy/${m}/adopt`, { body: { endpointName: c.name, autoscaleToZero: true } });
                          await Promise.all([
                            qc.invalidateQueries({ queryKey: ['deployJobs'] }),
                            qc.invalidateQueries({ queryKey: ['deployStatus'] }),
                            qc.invalidateQueries({ queryKey: ['settings'] }),
                          ]);
                        } catch (e) {
                          message.error((e as Error).message);
                        } finally {
                          setAdopting('');
                        }
                      }}
                    >
                      {t('ui.cs.adopt')}
                    </Button>
                  }
                />
              ))}

            {shown.length ? (
              <div className="dp-grid">
                {shown.map((c) => (
                  <div key={c.key} className="dp-cell">
                    <EndpointCard
                      card={c}
                      quota={c.endpoint ? quotas[c.endpoint.instanceType] : undefined}
                      prepared={prepared}
                      deployable={deployable}
                      busy={anyRunning(m)}
                      onDelete={(name) => {
                        setConfirm('');
                        setDel({ module: m, name });
                      }}
                      onDeploy={() => navigate(`/settings/deploy/${m}?profile=${c.profile}`)}
                    />
                  </div>
                ))}
              </div>
            ) : !status ? (
              // Status not loaded yet: show loading instead of flashing "not deployed"
              <Skeleton active paragraph={{ rows: 2 }} className="dp-empty" />
            ) : (
              <Empty className="dp-empty" image={Empty.PRESENTED_IMAGE_SIMPLE} description={q ? t('ui.dp.noMatch') : t('ui.dp.none')} />
            )}

            <Collapse
              ghost
              size="small"
              className="dp-manual"
              items={[
                {
                  key: 'adv',
                  label: <span style={{ color: PALETTE.ink3 }}>{t('ui.cs.manual')}</span>,
                  forceRender: true,
                  children: (
                    <Row gutter={8}>
                      <Col xs={24} md={10}>
                        <Form.Item name={['modules', m, 'endpointName']} label={t('ui.cs.endpointName')}>
                          <Input placeholder={`kiloframe-${m}-…`} />
                        </Form.Item>
                      </Col>
                      <Col xs={12} md={7}>
                        <Form.Item name={['modules', m, 'prefix']} label={t('ui.cs.prefix')}>
                          <Input />
                        </Form.Item>
                      </Col>
                      <Col xs={12} md={7}>
                        <Form.Item name={['modules', m, 'expectedSeconds']} label={t('ui.cs.expected')}>
                          <InputNumber min={10} style={{ width: '100%' }} />
                        </Form.Item>
                      </Col>
                    </Row>
                  ),
                },
              ]}
            />
          </div>
        );
      })}

      <Modal
        open={!!del}
        title={del && t('ui.dp.delTitle', { name: del.name })}
        okText={t('ui.cs.delete')}
        okButtonProps={{ danger: true, disabled: !del || confirm !== del.name }}
        onCancel={() => setDel(null)}
        onOk={async () => {
          if (!del) return;
          try {
            await api(`/api/deploy/${del.module}?endpoint=${encodeURIComponent(del.name)}&confirm=${encodeURIComponent(confirm)}`, {
              method: 'DELETE',
            });
            message.success(t('ui.dp.delStarted'));
            await qc.invalidateQueries({ queryKey: ['deployJobs'] });
            setDel(null);
          } catch (e) {
            message.error((e as Error).message);
          }
        }}
      >
        <p>{t('ui.dp.delDesc')}</p>
        <Typography.Paragraph code copyable>
          {del?.name}
        </Typography.Paragraph>
        <Input className="mono" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder={del?.name ?? ''} />
      </Modal>
    </section>
  );
}

function EndpointCard({
  card,
  quota,
  prepared,
  deployable,
  busy,
  onDelete,
  onDeploy,
}: {
  card: CardModel;
  quota: number | null | undefined;
  prepared: boolean;
  deployable: boolean;
  busy: boolean;
  onDelete: (name: string) => void;
  onDeploy: () => void;
}) {
  const { t } = useTranslation();
  const { endpoint: e, job } = card;
  const prof = ENDPOINT_PROFILES.find((p) => p.id === card.profile);
  const deploying = job?.status === 'running';
  // Hover previews the job; a click pins the popover so its contents (the log) can be used, until × / Esc / another click
  const [hover, setHover] = useState(false);
  const [pinned, setPinned] = useState(false);
  useEffect(() => {
    if (!pinned) return;
    const onKey = (ev: KeyboardEvent) => ev.key === 'Escape' && setPinned(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pinned]);
  const variantId = (deploying ? job?.params?.variantId : e?.variantId) ?? job?.params?.variantId;
  const v = MODEL_VARIANTS.find((x) => x.id === variantId);
  const instanceType = deploying ? (job?.params?.currentInstanceType ?? job?.params?.instanceType) : e?.instanceType;
  const name = deploying ? (job?.params?.endpointName ?? e?.endpointName) : (e?.endpointName ?? job?.params?.endpointName);

  // Status priority: deploying > endpoint status > last deployment failed
  let tone: 'live' | 'idle' | 'busy' | 'error' | 'pending';
  let icon: React.ReactNode;
  let label: string;
  if (deploying && job) {
    tone = 'busy';
    icon = <SyncOutlined spin />;
    label = t('ui.dp.deploying', stepInfo(job));
  } else if (e) {
    const s = e.status ?? '';
    if (s === 'InService') {
      tone = e.instances ? 'live' : 'idle';
      icon = e.instances ? <CheckCircleOutlined /> : <ClockCircleOutlined />;
      label = e.instances ? t('ui.dp.running', { n: e.instances }) : t('ui.dp.idle');
    } else if (s === 'Creating' || s === 'Updating') {
      tone = 'busy';
      icon = <SyncOutlined spin />;
      label = t(s === 'Creating' ? 'dp.creating' : 'dp.updating');
    } else if (s === 'Deleting') {
      tone = 'busy';
      icon = <SyncOutlined spin />;
      label = t('ui.dp.deleting');
    } else {
      tone = 'error';
      icon = <ExclamationCircleOutlined />;
      label = s && s !== 'error' ? s : t('ui.dp.error');
    }
  } else if (job?.status === 'failed') {
    tone = 'error';
    icon = <CloseCircleOutlined />;
    label = t('ui.dp.failedDeploy');
  } else {
    tone = 'pending';
    icon = <ClockCircleOutlined />;
    label = t('ui.dp.pending');
  }

  const popover = job ? (
    <div className="dp-pop">
      <div className="dp-pop-title" style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
        <span>{!deploying ? t('ui.dp.hoverHint') : ''}</span>
        {pinned ? (
          <Typography.Link onClick={() => setPinned(false)}>× {t('ui.dp.unpin')}</Typography.Link>
        ) : (
          <span>{t('ui.dp.pinHint')}</span>
        )}
      </div>
      <JobProgress job={job} accent={MODULE_COLOR[card.module]} logsOpen={false} />
    </div>
  ) : (
    <div className="dp-pop dp-pop-empty">{e?.error ?? t('ui.dp.noJob')}</div>
  );

  return (
    <div className={`paper-card dp-card is-${tone}`} style={{ ['--mc' as string]: MODULE_COLOR[card.module] }}>
      <div className="dp-card-head">
        <b className="dp-card-title">{prof ? pick(prof.title) : card.profile}</b>
        <Popover
          content={popover}
          placement="leftTop"
          autoAdjustOverflow
          trigger={['hover', 'focus']}
          open={pinned || hover}
          onOpenChange={(o) => setHover(o)}
          mouseEnterDelay={0.15}
          mouseLeaveDelay={0.3}
          arrow={false}
        >
          <span
            className={`dp-status is-${tone}`}
            tabIndex={0}
            role="status"
            style={{ cursor: 'pointer' }}
            onClick={() => setPinned((x) => !x)}
            onKeyDown={(ev) => (ev.key === 'Enter' || ev.key === ' ') && setPinned((x) => !x)}
          >
            {icon} {label}
          </span>
        </Popover>
      </div>
      <div className="dp-caps">
        {(prof?.capabilities ?? []).map((c) => (
          <Tag key={c} variant="filled">
            {t(`dp.cap.${c}`)}
          </Tag>
        ))}
      </div>
      <div className="dp-model">{v ? pick(v.title) : (variantId ?? '—')}</div>
      <div className="dp-meta">
        {instanceType && <span className="mono">{instanceType}</span>}
        {e && quota !== undefined && <span>{quota === null ? t('ui.dp.quotaUnknown') : t('ui.dp.quota', { n: quota })}</span>}
      </div>
      {name && (
        <div className="mono dp-name" title={String(name)}>
          {String(name)}
        </div>
      )}
      {!e && job?.status === 'failed' && <div className="dp-fail-hint">{t('ui.dp.dismissHint')}</div>}
      <div className="dp-actions">
        <Button
          size="small"
          icon={e ? <RocketOutlined /> : <RedoOutlined />}
          disabled={busy || !prepared || !deployable || !prof?.available}
          title={!deployable ? t('ui.cs.cloudDeployLocal') : !prepared ? t('ui.cloudmanage.prerequisite') : undefined}
          onClick={onDeploy}
        >
          {e ? t('ui.dp.redeploy') : t('ui.dp.retry')}
        </Button>
        {e && (
          <Tooltip title={t('ui.dp.del')}>
            <Button
              size="small"
              type="text"
              danger
              icon={<DeleteOutlined />}
              disabled={busy || !deployable}
              aria-label={`${t('ui.dp.del')} · ${e.endpointName}`}
              onClick={() => onDelete(e.endpointName)}
            />
          </Tooltip>
        )}
      </div>
    </div>
  );
}
