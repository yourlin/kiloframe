import { Button, Flex, InputNumber, Space, Tooltip, Typography } from 'antd';
import { RobotOutlined, ReloadOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import type { Sampling } from '@kiloframe/shared';
import { randomSeed } from './utils';

/** Seed input + dice randomizer */
export function SeedInput({ value, onChange }: { value?: number | null; onChange?: (v: number | null) => void }) {
  const { t } = useTranslation();
  return (
    <Space.Compact style={{ width: '100%' }}>
      <InputNumber
        value={value}
        onChange={(v) => onChange?.(v as number | null)}
        min={0}
        precision={0}
        style={{ width: '100%' }}
        className="mono"
      />
      <Tooltip title={t('ui.mod.randomSeed')}>
        <Button icon={<ReloadOutlined />} onClick={() => onChange?.(randomSeed())} aria-label={t('ui.mod.randomSeed')} />
      </Tooltip>
    </Space.Compact>
  );
}

/** "AI write" button (calls the local ACP Agent) */
export function AssistButton({
  label,
  loading,
  onClick,
  disabled,
}: {
  label: string;
  loading?: boolean;
  onClick(): void;
  disabled?: boolean;
}) {
  return (
    <Button size="small" icon={<RobotOutlined />} loading={loading} disabled={disabled} onClick={onClick}>
      {label}
    </Button>
  );
}

const SAMPLING_KEYS: { key: keyof Sampling; step: number; precision: number }[] = [
  { key: 'temperature', step: 0.05, precision: 2 },
  { key: 'top_p', step: 0.01, precision: 2 },
  { key: 'top_k', step: 1, precision: 0 },
  { key: 'repetition_penalty', step: 0.005, precision: 3 },
  { key: 'penalty_window', step: 1, precision: 0 },
  { key: 'min_tokens', step: 10, precision: 0 },
  { key: 'max_tokens', step: 100, precision: 0 },
];

/** Sampling parameter editor: placeholders show defaults; only changed keys are returned */
export function SamplingEditor({
  value,
  onChange,
  defaults,
}: {
  value?: Sampling;
  onChange?: (v: Sampling) => void;
  defaults: Required<Sampling>;
}) {
  const { t } = useTranslation();
  const v = value ?? {};
  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        {SAMPLING_KEYS.map(({ key, step, precision }) => (
          <Flex key={key} vertical gap={2}>
            <span className="mono" style={{ fontSize: 11, color: 'var(--ink-3)' }}>
              {key}
            </span>
            <InputNumber
              size="small"
              step={step}
              precision={precision}
              placeholder={String(defaults[key])}
              value={v[key] ?? null}
              style={{ width: '100%' }}
              onChange={(n) => {
                const next = { ...v };
                if (n === null || n === undefined || n === defaults[key]) delete next[key];
                else (next as any)[key] = n;
                onChange?.(next);
              }}
            />
          </Flex>
        ))}
      </div>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        {t('ui.mod.samplingHint')}
      </Typography.Text>
    </div>
  );
}
