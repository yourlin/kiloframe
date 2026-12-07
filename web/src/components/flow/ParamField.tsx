import { Button, Input, InputNumber, Select, Slider, Space, Switch, Tooltip, Typography } from 'antd';
import { CloseCircleOutlined, ThunderboltOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { DEFAULT_ABC_SAMPLING, DEFAULT_SEMANTIC_SAMPLING, LYRIC_SECTIONS, STYLE_PRESETS, type ParamSpec } from '@kiloframe/shared';
import { pick } from '../../lib/i18n';
import { AssetPicker } from '../AssetPicker';
import { RefTextArea } from './RefText';
import { CharacterSelect } from '../CharacterSelect';
import { PromptTools } from './PromptTools';
import { RefContext } from './contexts';
import { useContext } from 'react';
import { MotionStyleSelect } from '../motion/MotionStyleSelect';
import { GenSourceSelect } from './GenSourceSelect';

const mono = { fontFamily: 'var(--mono)', fontSize: 12 } as const;

/** Render the control for ParamSpec.kind */
export function ParamField({ spec, value, onChange }: { spec: ParamSpec; value: unknown; onChange(v: unknown): void }) {
  const { t } = useTranslation();
  const refCtx = useContext(RefContext);
  // In the workflow editor, prompt / text fields support @ references to other nodes
  const tools =
    spec.kind === 'prompt' && spec.promptFor ? (
      <PromptTools kind={spec.promptFor} value={(value as string) ?? ''} onChange={onChange} />
    ) : null;
  if (refCtx && (spec.kind === 'prompt' || spec.kind === 'textarea'))
    return (
      <>
        {tools}
        <RefTextArea
          value={(value as string) ?? ''}
          onChange={onChange}
          minRows={spec.kind === 'prompt' ? 5 : 2}
          maxRows={spec.kind === 'prompt' ? 18 : 8}
          mono={spec.kind === 'prompt'}
        />
      </>
    );
  switch (spec.kind) {
    case 'text':
      return <Input value={(value as string) ?? ''} onChange={(e) => onChange(e.target.value)} />;
    case 'textarea':
      return (
        <Input.TextArea value={(value as string) ?? ''} autoSize={{ minRows: 2, maxRows: 8 }} onChange={(e) => onChange(e.target.value)} />
      );
    case 'prompt':
      return (
        <>
          {tools}
          <Input.TextArea
            value={(value as string) ?? ''}
            autoSize={{ minRows: 5, maxRows: 18 }}
            style={mono}
            onChange={(e) => onChange(e.target.value)}
          />
        </>
      );
    case 'code':
      return (
        <Input.TextArea
          value={(value as string) ?? ''}
          autoSize={{ minRows: 10, maxRows: 30 }}
          style={{ ...mono, whiteSpace: 'pre', overflowX: 'auto' }}
          spellCheck={false}
          wrap="off"
          onChange={(e) => onChange(e.target.value)}
        />
      );
    case 'abc':
      return (
        <Input.TextArea
          value={(value as string) ?? ''}
          autoSize={{ minRows: 6, maxRows: 20 }}
          style={mono}
          spellCheck={false}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    case 'lyrics': {
      const v = (value as string) ?? '';
      return (
        <div>
          <Space size={4} wrap style={{ marginBottom: 6 }}>
            {LYRIC_SECTIONS.map((s) => (
              <Button key={s} size="small" onClick={() => onChange(`${v}${v && !v.endsWith('\n') ? '\n' : ''}${v ? '\n' : ''}[${s}]\n`)}>
                [{s}]
              </Button>
            ))}
          </Space>
          <Input.TextArea value={v} autoSize={{ minRows: 6, maxRows: 22 }} onChange={(e) => onChange(e.target.value)} />
        </div>
      );
    }
    case 'number':
      return (
        <InputNumber
          value={value as number}
          min={spec.min}
          max={spec.max}
          step={spec.step ?? 1}
          style={{ width: '100%' }}
          onChange={(v) => onChange(v)}
        />
      );
    case 'slider': {
      const nullable = spec.default === null;
      const isNull = value === null || value === undefined || value === '';
      return (
        <Space.Compact style={{ width: '100%', alignItems: 'center', gap: 8 }}>
          <Slider
            style={{ flex: 1 }}
            min={spec.min}
            max={spec.max}
            step={spec.step}
            value={isNull ? undefined : Number(value)}
            onChange={(v) => onChange(v)}
          />
          <InputNumber
            size="small"
            style={{ width: 80 }}
            min={spec.min}
            max={spec.max}
            step={spec.step}
            value={isNull ? null : Number(value)}
            placeholder={nullable ? 'auto' : undefined}
            onChange={(v) => onChange(v)}
          />
          {nullable && !isNull && (
            <Tooltip title="auto">
              <Button size="small" type="text" icon={<CloseCircleOutlined />} onClick={() => onChange(null)} />
            </Tooltip>
          )}
        </Space.Compact>
      );
    }
    case 'select':
      if (spec.optionsFrom === 'motion-styles') return <MotionStyleSelect spec={spec} value={value} onChange={onChange} />;
      if (spec.optionsFrom?.startsWith('gen-sources:')) return <GenSourceSelect spec={spec} value={value} onChange={onChange} />;
      return (
        <Select
          value={value as string}
          style={{ width: '100%' }}
          options={spec.options?.map((o) => ({ value: o.value, label: pick(o.label) }))}
          onChange={onChange}
        />
      );
    case 'switch':
      return <Switch checked={!!value} onChange={onChange} />;
    case 'seed':
      return (
        <Space.Compact style={{ width: '100%' }}>
          <InputNumber value={value as number} min={0} style={{ width: '100%', ...mono }} onChange={(v) => onChange(v ?? 0)} />
          <Tooltip title={t('ui.common.random')}>
            <Button icon={<ThunderboltOutlined />} onClick={() => onChange(Math.floor(Math.random() * 2 ** 31))} />
          </Tooltip>
        </Space.Compact>
      );
    case 'tags': {
      const tags = String(value ?? '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      return (
        <Select
          mode="tags"
          value={tags}
          style={{ width: '100%' }}
          tokenSeparators={[',', '，']}
          options={STYLE_PRESETS.map((s) => ({ value: s, label: s }))}
          onChange={(v: string[]) => onChange(v.join(', '))}
        />
      );
    }
    case 'sampling': {
      const defaults = spec.id === 'abc_sampling' ? DEFAULT_ABC_SAMPLING : DEFAULT_SEMANTIC_SAMPLING;
      const v = (value as Record<string, number>) ?? {};
      return (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          {(Object.keys(defaults) as (keyof typeof defaults)[]).map((k) => (
            <div key={k}>
              <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                {k}
              </Typography.Text>
              <InputNumber
                size="small"
                style={{ width: '100%', ...mono }}
                placeholder={String(defaults[k])}
                value={v[k] ?? null}
                step={Number.isInteger(defaults[k]) ? 1 : 0.01}
                onChange={(n) => {
                  const next = { ...v };
                  if (n === null || n === undefined) delete next[k];
                  else next[k] = n as number;
                  onChange(next);
                }}
              />
            </div>
          ))}
        </div>
      );
    }
    case 'character':
      return <CharacterSelect value={(value as string) ?? null} onChange={onChange} />;
    case 'asset':
      return (
        <AssetPicker
          kind={(spec.accept?.[0] ?? 'image') as 'image' | 'video' | 'audio'}
          value={(value as string) ?? null}
          onChange={onChange}
        />
      );
    default:
      return <Input value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />;
  }
}
