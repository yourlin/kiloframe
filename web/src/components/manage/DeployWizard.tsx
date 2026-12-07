import { useState } from 'react';
import { Alert, Button, Checkbox, Descriptions, Flex, Radio, Rate, Space, Steps, Tag, Tooltip, Typography } from 'antd';
import { ExperimentOutlined, ThunderboltFilled } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import {
  betterAtSamePrice,
  fitInstances,
  fallbackCandidates,
  defaultFallbacks,
  sameInstanceFamily,
  MAX_FALLBACK_INSTANCES,
  COLD_START_MINUTES,
  type KeepWarm,
  INSTANCE_MAP,
  recommendInstance,
  recommendVariant,
  variantsOf,
  profileAllowsVariant,
  nativeResolution,
  type ModelVariant,
  type ModuleKind,
} from '@kiloframe/shared';
import { pick, registerStrings } from '../../lib/i18n';
import '../../i18n/cloud';
import { PALETTE } from '../../theme';

registerStrings({
  zh: {
    dm: {
      variant: '选择模型版本',
      instance: '机型（已按所选版本自动选择最省钱的可用机型）',
      instanceShort: '推荐机型',
      nativeRes: '原生分辨率',
      nativeResHint: '「原生分辨率」是模型直接生成的最高分辨率，更高分辨率可生成后在作品集里超分（视频最高 4K、图片最高 8K）。',
      vram: '显存',
      perGpu: '/卡',
      gpus: '{{n}} 卡',
      quality: '质量',
      experimental: '实验性',
      recommended: '推荐',
      samePrice: '同机型同价位下「{{name}}」质量更高。',
      useCase: '适用场景：',
      auto: '自动推荐',
      cost: '费用',
      unavailable: '不可用',
      more: '显示更多机型',
      stepVariant: '选择模型版本',
      requires: '「{{name}}」的运行要求',
      ram: '主机内存',
      arch: '{{q}} 需要 Ada / Hopper / Blackwell 架构 GPU（L4、L40S、H100、RTX PRO）',
      replaceOld: '新 Endpoint 部署成功后，自动删除当前的 {{name}}（避免同一模块留下多个 Endpoint；若仍有任务在运行则保留）',
      usableCount: '下面列出 {{n}} 个满足要求的机型，按价格从低到高排序',
      stepInstance: '选择机型',
      stepConfirm: '空闲策略与确认',
      warmShort: { none: '空闲缩到 0', workhours: '工作时间常驻', always: '始终常驻' },
      title: '部署{{name}}',
      warm: '空闲策略',
      warmNone: '空闲缩到 0（推荐）：不用时不计实例费，冷启动约 {{a}}–{{b}} 分钟',
      warmWork: '工作时间常驻：工作日 9:00–19:00 保持 1 台（即时响应），其余时间缩到 0',
      warmAlways: '始终常驻 1 台：随时即时响应，按 7×24 小时计费',
      firstTime: '首次部署会额外准备运行时镜像（约 15–30 分钟），并把模型权重缓存到 S3（约 10–30 分钟）；之后再部署或冷启动都直接复用。',
      perHour: '/小时（{{region}} 按需价）',
      new: '新机型',
      quantHint: '已按「最便宜的可用机型 → 该价位下质量最高」自动推荐；量化版用更少显存运行同一模型，可换到更便宜的机型。',
      fallback: '备选机型（可选，最多 {{n}} 个）',
      fallbackHint:
        '首选机型没有空闲容量时，SageMaker 会在同一个 Endpoint 里按价格从低到高依次改用勾选的机型；之后每次从 0 扩容也一样生效。只列出 GPU 数与首选相同、显存和内存够用的机型（不会切到多卡机型），可以跨系列降级。',
      fallbackNone: '没有可用的备选机型',
      otherFamily: '其他系列 · {{gpu}}',
      fallbackCount: '+{{n}} 个备选',
      fallbackShort: '备选机型',
    },
  },
  en: {
    dm: {
      variant: 'Model version',
      instance: 'Instance (cheapest compatible one is pre-selected)',
      instanceShort: 'Instance',
      nativeRes: 'Native res',
      nativeResHint:
        '“Native res” is the highest resolution the model generates directly; upscale in Works for more (video up to 4K, images up to 8K).',
      vram: 'VRAM',
      perGpu: '/GPU',
      gpus: '{{n}} GPUs',
      quality: 'Quality',
      experimental: 'Experimental',
      recommended: 'Recommended',
      samePrice: '"{{name}}" has higher quality at the same price.',
      useCase: 'Use when: ',
      auto: 'Auto pick',
      cost: 'Cost',
      unavailable: 'Unavailable',
      more: 'Show more instances',
      stepVariant: 'Model version',
      requires: 'Requirements of "{{name}}"',
      ram: 'Host RAM',
      arch: '{{q}} needs an Ada / Hopper / Blackwell GPU (L4, L40S, H100, RTX PRO)',
      replaceOld:
        'After the new endpoint is live, delete the current {{name}} (keeps one endpoint per module; kept if tasks are still running)',
      usableCount: '{{n}} compatible instances below, cheapest first',
      stepInstance: 'Instance',
      stepConfirm: 'Idle policy & confirm',
      warmShort: { none: 'Scale to 0', workhours: 'Work hours', always: 'Always on' },
      title: 'Deploy {{name}}',
      warm: 'Idle policy',
      warmNone: 'Scale to 0 when idle (recommended): no instance cost when unused; cold start ~{{a}}–{{b}} min',
      warmWork: 'Warm during work hours: 1 instance Mon–Fri 9:00–19:00, scale to 0 otherwise',
      warmAlways: 'Always keep 1 instance: instant, billed 24×7',
      firstTime:
        'The first deploy also builds the runtime image (~15–30 min) and caches weights in S3 (~10–30 min); later deploys and cold starts reuse them.',
      perHour: '/h ({{region}} on-demand)',
      new: 'New',
      quantHint:
        'Recommended = cheapest compatible instance, then the highest quality at that price. Quantized versions need less VRAM and can move to cheaper instances.',
      fallback: 'Fallback instances (optional, up to {{n}})',
      fallbackHint:
        'When the primary type has no free capacity, SageMaker switches to the checked types inside the same endpoint, cheapest first; this also applies on every scale-out from zero. Only types with the same GPU count and enough VRAM / RAM are listed (never a multi-GPU instance); other families are allowed as a downgrade.',
      fallbackNone: 'No compatible fallback instances',
      otherFamily: 'Other family · {{gpu}}',
      fallbackCount: '+{{n}} fallback',
      fallbackShort: 'Fallbacks',
    },
  },
});

const costLabel = (tier: number) => '$'.repeat(tier);

export interface DeployChoice {
  variantId: string;
  instanceType: string;
  autoscaleToZero: boolean;
  keepWarm: KeepWarm;
  replaceOld: boolean;
  /** Fallback instance types in priority order (SageMaker instance pools) */
  fallbackInstanceTypes: string[];
}

export function DeployWizard({
  module,
  currentEndpoint,
  onClose,
  onSubmit,
  profile,
}: {
  module: ModuleKind;
  /** Capability configs: the Wan2.2 config lists only Wan models; other video configs exclude Wan */
  profile?: string;
  /** Endpoint currently used by this module (can be deleted automatically after a successful redeploy) */
  currentEndpoint?: string;
  onClose(): void;
  onSubmit(c: DeployChoice): Promise<void>;
}) {
  const { t } = useTranslation();
  const variants = variantsOf(module).filter((v) => profileAllowsVariant(profile, v));
  const rec = recommendVariant(module);
  const recommended = rec && variants.includes(rec) ? rec : undefined;
  const initial = recommended ?? variants[0];
  const [variant, setVariant] = useState<ModelVariant>(initial);
  const [instanceType, setInstanceTypeRaw] = useState(recommendInstance(initial)?.type ?? '');
  const [fallbacks, setFallbacks] = useState<string[]>(() => defaultFallbacks(initial, recommendInstance(initial)?.type ?? ''));
  const [keepWarm, setKeepWarm] = useState<KeepWarm>('none');
  const [ack, setAck] = useState(false);
  const [replaceOld, setReplaceOld] = useState(true);
  const [showAll, setShowAll] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [step, setStep] = useState(0);

  const fits = fitInstances(variant);
  const best = recommendInstance(variant);
  // Only usable instance types are listed: by default single-GPU (or the GPU count the variant needs);
  // "Show more" adds usable multi-GPU types. Types that do not meet the requirements are never shown.
  const usable = fits.filter((f) => f.fits);
  const shown = showAll ? usable : usable.filter((f) => f.instance.gpus <= Math.max(1, variant.gpus) || f.instance.type === best?.type);
  // Changing the primary (or the version) re-selects the default fallbacks for it
  const setInstanceType = (type: string, v: ModelVariant = variant) => {
    setInstanceTypeRaw(type);
    setFallbacks(defaultFallbacks(v, type));
  };
  const pickVariant = (v: ModelVariant) => {
    setVariant(v);
    setInstanceType(recommendInstance(v)?.type ?? '', v);
  };
  const candidates = instanceType ? fallbackCandidates(variant, instanceType) : [];
  // Priority = price order of the checked candidates (cheapest first); the primary always comes first
  const orderedFallbacks = candidates.filter((c) => fallbacks.includes(c.type)).map((c) => c.type);
  const expensive = (fits.find((f) => f.instance.type === instanceType)?.instance.costTier ?? 0) >= 4 || keepWarm === 'always';

  const steps = [t('ui.dm.stepVariant'), t('ui.dm.stepInstance'), t('ui.dm.stepConfirm')];
  const canNext = step === 0 ? !!variant : step === 1 ? !!instanceType : ack;
  const submit = async () => {
    setSubmitting(true);
    try {
      await onSubmit({
        variantId: variant.id,
        instanceType,
        autoscaleToZero: true,
        keepWarm,
        replaceOld: !!currentEndpoint && replaceOld,
        fallbackInstanceTypes: orderedFallbacks,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <Steps
        current={step}
        onChange={(n) => (n <= 1 || instanceType ? setStep(n) : undefined)}
        items={steps.map((title, n) => ({
          title,
          description:
            n === 0
              ? pick(variant.title)
              : n === 1
                ? instanceType
                  ? instanceType + (orderedFallbacks.length ? ' ' + t('ui.dm.fallbackCount', { n: orderedFallbacks.length }) : '')
                  : '—'
                : n === 2 && step === 2
                  ? t(`dm.warmShort.${keepWarm}`)
                  : undefined,
        }))}
        style={{ marginBottom: 24 }}
      />
      <div className="paper-card" style={{ padding: 20 }}>
        {step === 0 && (
          <>
            <Typography.Paragraph strong style={{ marginBottom: 6 }}>
              {t('ui.dm.variant')}
            </Typography.Paragraph>
            <Typography.Paragraph type="secondary" style={{ fontSize: 12 }}>
              {t('ui.dm.quantHint')}
              {module !== 'music' && <> {t('ui.dm.nativeResHint')}</>}
            </Typography.Paragraph>
            <Radio.Group
              value={variant.id}
              onChange={(e) => pickVariant(variants.find((v) => v.id === e.target.value)!)}
              style={{ display: 'block', width: '100%' }}
            >
              {[...new Set(variants.map((v) => v.family))].map((fam) => {
                const group = variants.filter((v) => v.family === fam);
                return (
                  <section key={fam} className="vg">
                    <div className="vg-head">
                      <span className="vg-name">{pick(group[0].title).split(' · ')[0]}</span>
                      <span className="vg-count mono">{group.length}</span>
                    </div>
                    <div className="vg-grid">
                      {group.map((v) => {
                        const rec = recommendInstance(v);
                        const same = betterAtSamePrice(v);
                        const sel = v.id === variant.id;
                        const ver = pick(v.title).split(' · ').slice(1).join(' · ') || pick(v.title);
                        return (
                          <Radio key={v.id} value={v.id} className={`vcard${sel ? ' is-selected' : ''}`}>
                            <div className="vcard-top">
                              <strong className="vcard-title">{ver}</strong>
                              <Tag variant="filled" className="mono" style={{ marginInlineEnd: 0 }}>
                                {v.quant.toUpperCase()}
                              </Tag>
                            </div>
                            {(v.id === recommended?.id || v.experimental) && (
                              <div className="vcard-tags">
                                {v.id === recommended?.id && (
                                  <Tag color="red" variant="filled" icon={<ThunderboltFilled />}>
                                    {t('ui.dm.recommended')}
                                  </Tag>
                                )}
                                {v.experimental && (
                                  <Tag color="gold" variant="filled" icon={<ExperimentOutlined />}>
                                    {t('ui.dm.experimental')}
                                  </Tag>
                                )}
                              </div>
                            )}
                            <div className="vcard-note">{pick(v.note)}</div>
                            <dl className="vcard-spec">
                              <dt>{t('ui.dm.vram')}</dt>
                              <dd className="mono">
                                ~{v.vramGB}GB{v.gpus > 1 ? ` × ${v.gpus}` : ''}
                              </dd>
                              <dt>{t('ui.dm.quality')}</dt>
                              <dd>
                                <Rate disabled count={5} value={v.quality} style={{ fontSize: 10 }} />
                              </dd>
                              {nativeResolution(v) && (
                                <>
                                  <dt>{t('ui.dm.nativeRes')}</dt>
                                  <dd className="mono">{pick(nativeResolution(v)!)}</dd>
                                </>
                              )}
                              <dt>{t('ui.dm.instanceShort')}</dt>
                              <dd className="mono">
                                {rec?.type.replace(/^ml\./, '') ?? '—'}{' '}
                                <span style={{ color: PALETTE.gold }}>{rec ? costLabel(rec.costTier) : ''}</span>
                              </dd>
                            </dl>
                            {(same || v.limits) && (
                              <div className="vcard-foot">
                                {same && (
                                  <Typography.Text type="secondary">
                                    {t('ui.dm.samePrice', { name: pick(same.title) })}
                                    {v.useCase ? ` ${t('ui.dm.useCase')}${pick(v.useCase)}` : ''}
                                  </Typography.Text>
                                )}
                                {v.limits && <Typography.Text type="warning">{pick(v.limits)}</Typography.Text>}
                              </div>
                            )}
                          </Radio>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </Radio.Group>
          </>
        )}
        {step === 1 && (
          <>
            <Typography.Paragraph strong style={{ margin: '0 0 8px' }}>
              {t('ui.dm.instance')}
            </Typography.Paragraph>
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: 12 }}
              title={t('ui.dm.requires', { name: pick(variant.title) })}
              description={
                <Space size={16} wrap>
                  <span>
                    {t('ui.dm.vram')} ≥ <b className="mono">{variant.vramGB}GB</b>
                    {t('ui.dm.perGpu')}
                    {variant.gpus > 1 ? ` × ${t('ui.dm.gpus', { n: variant.gpus })}` : ''}
                  </span>
                  <span>
                    {t('ui.dm.ram')} ≥ <b className="mono">{variant.ramGB}GB</b>
                  </span>
                  {variant.archs && <span>{t('ui.dm.arch', { q: variant.quant.toUpperCase() })}</span>}
                  <span style={{ color: PALETTE.ink3 }}>{t('ui.dm.usableCount', { n: usable.length })}</span>
                </Space>
              }
            />
            <Radio.Group value={instanceType} onChange={(e) => setInstanceType(e.target.value)} style={{ display: 'grid', gap: 6 }}>
              {shown.map(({ instance: i, fits: ok, reasons }) => (
                <Tooltip key={i.type} title={ok ? undefined : reasons.map((r) => pick(r)).join('；')}>
                  <Radio value={i.type} disabled={!ok}>
                    <span className="mono">{i.type}</span>
                    <span style={{ marginLeft: 8, color: PALETTE.ink2 }}>
                      {i.gpus > 1 ? `${i.gpus}×` : ''}
                      {i.gpu} · {i.vramGB}GB · RAM {i.ramGB}GB
                    </span>
                    <span style={{ marginLeft: 8, color: PALETTE.gold }} className="mono">
                      {costLabel(i.costTier)} ${i.pricePerHour.toFixed(2)}
                      {t('ui.dm.perHour', { region: 'us-west-2' })}
                    </span>
                    {i.isNew && (
                      <Tag variant="filled" style={{ marginLeft: 6 }}>
                        {t('ui.dm.new')}
                      </Tag>
                    )}
                    {ok && i.type === best?.type && (
                      <Tag color="green" variant="filled" style={{ marginLeft: 8 }}>
                        {t('ui.dm.auto')}
                      </Tag>
                    )}
                    {!ok && (
                      <Typography.Text type="secondary" style={{ marginLeft: 8, fontSize: 12 }}>
                        {reasons.map((r) => pick(r)).join('；')}
                      </Typography.Text>
                    )}
                  </Radio>
                </Tooltip>
              ))}
            </Radio.Group>
            {!showAll && shown.length < usable.length && (
              <Typography.Link style={{ display: 'inline-block', marginTop: 6, fontSize: 12 }} onClick={() => setShowAll(true)}>
                {t('ui.dm.more')}
              </Typography.Link>
            )}
            <Typography.Paragraph strong style={{ margin: '20px 0 4px' }}>
              {t('ui.dm.fallback', { n: MAX_FALLBACK_INSTANCES })}
            </Typography.Paragraph>
            <Typography.Paragraph type="secondary" style={{ fontSize: 12, marginBottom: 8 }}>
              {t('ui.dm.fallbackHint')}
            </Typography.Paragraph>
            {candidates.length === 0 ? (
              <Typography.Text type="secondary">{t('ui.dm.fallbackNone')}</Typography.Text>
            ) : (
              <Checkbox.Group value={fallbacks} onChange={(v) => setFallbacks(v as string[])} style={{ display: 'grid', gap: 6 }}>
                {candidates.map((i) => {
                  const checked = fallbacks.includes(i.type);
                  return (
                    <Checkbox key={i.type} value={i.type} disabled={!checked && fallbacks.length >= MAX_FALLBACK_INSTANCES}>
                      <span className="mono">{i.type}</span>
                      <span style={{ marginLeft: 8, color: PALETTE.ink2 }}>
                        {i.gpu} · {i.vramGB}GB · RAM {i.ramGB}GB
                      </span>
                      <span style={{ marginLeft: 8, color: PALETTE.gold }} className="mono">
                        {costLabel(i.costTier)} ${i.pricePerHour.toFixed(2)}
                        {t('ui.dm.perHour', { region: 'us-west-2' })}
                      </span>
                      {checked && (
                        <Tag variant="filled" className="mono" style={{ marginLeft: 8 }}>
                          #{orderedFallbacks.indexOf(i.type) + 2}
                        </Tag>
                      )}
                      {!sameInstanceFamily(i.type, instanceType) && (
                        <Tag color="gold" variant="filled" style={{ marginLeft: 6 }}>
                          {t('ui.dm.otherFamily', { gpu: i.gpu })}
                        </Tag>
                      )}
                    </Checkbox>
                  );
                })}
              </Checkbox.Group>
            )}
          </>
        )}
        {step === 2 && (
          <>
            <Typography.Paragraph strong style={{ margin: '0 0 8px' }}>
              {t('ui.dm.warm')}
            </Typography.Paragraph>
            <Radio.Group value={keepWarm} onChange={(e) => setKeepWarm(e.target.value)} style={{ display: 'grid', gap: 6 }}>
              <Radio value="none">{t('ui.dm.warmNone', { a: COLD_START_MINUTES[module][0], b: COLD_START_MINUTES[module][1] })}</Radio>
              <Radio value="workhours">{t('ui.dm.warmWork')}</Radio>
              <Radio value="always">{t('ui.dm.warmAlways')}</Radio>
            </Radio.Group>
            <Typography.Paragraph type="secondary" style={{ fontSize: 12, margin: '8px 0 16px' }}>
              {t('ui.dm.firstTime')}
            </Typography.Paragraph>
            <Alert
              type={expensive ? 'error' : 'warning'}
              showIcon
              title={t('ui.cs.cost')}
              description={expensive ? t('ui.cs.videoCost') : undefined}
            />
            {currentEndpoint && (
              <Checkbox style={{ marginTop: 12, display: 'flex' }} checked={replaceOld} onChange={(e) => setReplaceOld(e.target.checked)}>
                {t('ui.dm.replaceOld', { name: currentEndpoint })}
              </Checkbox>
            )}
            <Checkbox style={{ marginTop: 12 }} checked={ack} onChange={(e) => setAck(e.target.checked)}>
              {t('ui.cs.ack')}
            </Checkbox>
            <Descriptions
              size="small"
              column={1}
              style={{ marginTop: 16 }}
              items={[
                { key: 'v', label: t('ui.dm.stepVariant'), children: pick(variant.title) },
                {
                  key: 'i',
                  label: t('ui.dm.stepInstance'),
                  children: (
                    <span className="mono">
                      {instanceType} · ${INSTANCE_MAP[instanceType]?.pricePerHour.toFixed(2)}/h
                    </span>
                  ),
                },
                ...(orderedFallbacks.length
                  ? [
                      {
                        key: 'f',
                        label: t('ui.dm.fallbackShort'),
                        children: (
                          <span className="mono">
                            {orderedFallbacks.map((x) => x + ' · $' + INSTANCE_MAP[x]?.pricePerHour.toFixed(2) + '/h').join(' → ')}
                          </span>
                        ),
                      },
                    ]
                  : []),
              ]}
            />
          </>
        )}
      </div>
      <Flex justify="space-between" style={{ marginTop: 16 }}>
        <Button onClick={() => (step === 0 ? onClose() : setStep(step - 1))}>
          {step === 0 ? t('ui.common.cancel') : t('ui.common.back')}
        </Button>
        {step < 2 ? (
          <Button type="primary" disabled={!canNext} onClick={() => setStep(step + 1)}>
            {t('ui.common.next')}
          </Button>
        ) : (
          <Button type="primary" loading={submitting} disabled={!ack || !instanceType} onClick={submit}>
            {t('ui.cs.start')}
          </Button>
        )}
      </Flex>
    </div>
  );
}
