import { useState } from 'react';
import { Alert, Button, Popover } from 'antd';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { COLD_START_MINUTES, MODEL_VARIANTS, type ModuleKind } from '@kiloframe/shared';
import { api } from '../lib/api';
import { pick, registerStrings } from '../lib/i18n';
import '../i18n/cloud';

registerStrings({
  zh: {
    cap: {
      compactZero: '{{name}}实例空闲，提交后自动启动（首个任务约需额外 {{a}}–{{b}} 分钟）',
      compactStarting: '{{name}}实例正在启动，任务将在就绪后自动开始',
      compactDeploying: '{{name}}正在部署 · {{n}}/{{total}} · {{step}}',
      zero: '{{name}}模块已缩容到 0 台（空闲时自动关机，不产生实例费用）。提交任务后会自动启动实例，首个任务需额外等待约 {{a}}–{{b}} 分钟冷启动。',
      starting: '{{name}}模块的实例正在启动（冷启动约 {{a}}–{{b}} 分钟），排队中的任务会在实例就绪后自动开始。',
      deploying: '{{name}}模块正在部署{{what}}：第 {{n}}/{{total}} 步「{{step}}」，已用 {{min}} 分钟。',
      deployingDemo: '完成前生成仍为演示模式（占位内容）。',
      deployingOld: '完成前仍使用当前的 Endpoint。',
    },
  },
  en: {
    cap: {
      compactZero: '{{name}} is idle; submission starts it (~{{a}}–{{b}} extra min for the first task)',
      compactStarting: '{{name}} is starting; queued tasks begin when it is ready',
      compactDeploying: '{{name}} deployment · {{n}}/{{total}} · {{step}}',
      zero: 'The {{name}} endpoint is scaled to 0 (idle, no instance cost). Submitting a task starts an instance automatically; the first task waits ~{{a}}–{{b}} min for the cold start.',
      starting: 'The {{name}} instance is starting (cold start ~{{a}}–{{b}} min); queued tasks begin automatically once it is ready.',
      deploying: 'The {{name}} module is being deployed{{what}}: step {{n}}/{{total}} "{{step}}", {{min}} min so far.',
      deployingDemo: 'Until it finishes, generation stays in demo mode (placeholders).',
      deployingOld: 'Until it finishes, the current endpoint keeps serving.',
    },
  },
});

export interface Capacity {
  provider: string;
  status?: string;
  current?: number;
  desired?: number;
  error?: string;
  deploying?: {
    startedAt: number;
    step?: string;
    stepIndex?: number;
    totalSteps: number;
    variantId?: string;
    instanceType?: string;
  };
}

export function useCapacity(module: ModuleKind | null) {
  return useQuery({
    queryKey: ['capacity', module],
    enabled: !!module,
    queryFn: () => api<Capacity>(`/api/modules/${module}/capacity`).catch(() => null),
    refetchInterval: (q) => {
      const d = q.state.data;
      if (d?.deploying) return 15_000;
      return d?.provider === 'sagemaker' && (d.current ?? 0) < Math.max(1, d.desired ?? 0) ? 20_000 : 60_000;
    },
  });
}

/** Top of module pages: notice while deploying / scaled to 0 / cold-starting */
export function CapacityBanner({ module }: { module: ModuleKind }) {
  const { t } = useTranslation();
  const { data, dataUpdatedAt } = useCapacity(module);
  // The floating notice can be dismissed; it reappears when the state changes (e.g. "idle" → "starting")
  const [closed, setClosed] = useState<string | null>(null);
  const stateKey = data ? `${module}:${data.deploying ? 'deploying' : (data.desired ?? 0) > 0 ? 'starting' : 'zero'}` : '';
  if (!data || closed === stateKey) return null;
  const name = t(`nav.${module}`);

  if (data.deploying) {
    const d = data.deploying;
    const v = MODEL_VARIANTS.find((x) => x.id === d.variantId);
    const what = [v ? pick(v.title) : '', d.instanceType ?? ''].filter(Boolean).join(' → ');
    const detail = `${t('ui.cap.deploying', {
      name,
      what: what ? `（${what}）` : '',
      n: d.stepIndex ?? 1,
      total: d.totalSteps,
      step: d.step ? t(`cs.steps.${d.step}`) : '…',
      min: Math.max(0, Math.round((dataUpdatedAt - d.startedAt) / 60000)),
    })}${data.provider === 'sagemaker' ? t('ui.cap.deployingOld') : t('ui.cap.deployingDemo')}`;
    return (
      <Alert
        className="capacity-banner is-floating"
        type="info"
        showIcon
        closable={{ onClose: () => setClosed(stateKey) }}
        title={
          <span className="compact-banner-title">
            {t('ui.cap.compactDeploying', { name, n: d.stepIndex ?? 1, total: d.totalSteps, step: d.step ? t(`cs.steps.${d.step}`) : '…' })}
          </span>
        }
        action={
          <Popover trigger="click" content={<div className="capacity-detail">{detail}</div>}>
            <Button type="text" size="small">
              {t('ui.common.details')}
            </Button>
          </Popover>
        }
      />
    );
  }
  if (data.provider !== 'sagemaker' || data.error || data.current === undefined || data.current > 0) return null;
  const [a, b] = COLD_START_MINUTES[module];
  const starting = (data.desired ?? 0) > 0;
  return (
    <Alert
      className="capacity-banner is-floating"
      type={starting ? 'info' : 'warning'}
      showIcon
      closable={{ onClose: () => setClosed(stateKey) }}
      title={<span className="compact-banner-title">{t(starting ? 'cap.compactStarting' : 'cap.compactZero', { name, a, b })}</span>}
      action={
        <Popover
          trigger="click"
          content={<div className="capacity-detail">{t(starting ? 'cap.starting' : 'cap.zero', { name, a, b })}</div>}
        >
          <Button type="text" size="small">
            {t('ui.common.details')}
          </Button>
        </Popover>
      }
    />
  );
}
