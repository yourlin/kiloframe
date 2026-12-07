import { Button, Collapse, Empty, Form, Input, Space, Tag, Typography } from 'antd';
import { useHiddenParam } from './genSources';
import { CopyOutlined, DeleteOutlined, LinkOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import type { Edge } from '@xyflow/react';
import { NODE_TYPE_MAP, type ParamSpec } from '@kiloframe/shared';
import { pick } from '../../lib/i18n';
import { ParamField } from './ParamField';
import { VariantSelect, useVariantChoices } from './VariantSelect';
import { CATEGORY_COLOR, type StudioFlowNode } from './graph';

/** Right-hand node param panel: params supplied by edges are hidden; advanced params are collapsed */
export function Inspector({
  node,
  edges,
  onParams,
  onLabel,
  onDelete,
  onDuplicate,
  extra,
}: {
  node: StudioFlowNode | null;
  edges: Edge[];
  onParams(id: string, params: Record<string, unknown>): void;
  onLabel(id: string, label: string): void;
  onDelete(id: string): void;
  onDuplicate(id: string): void;
  /** Extra type-specific actions (e.g. "Expand by shot" on storyboard nodes) */
  extra?: React.ReactNode;
}) {
  const { t } = useTranslation();
  const hidden = useHiddenParam();
  if (!node) return <Empty style={{ marginTop: 60 }} description={t('ui.wf.selectNode')} />;
  const spec = NODE_TYPE_MAP[node.data.type];
  if (!spec) return <Empty description={node.data.type} />;
  const connected = new Set(edges.filter((e) => e.target === node.id).map((e) => e.targetHandle));
  const set = (id: string, v: unknown) => onParams(node.id, { ...node.data.params, [id]: v });
  const render = (p: ParamSpec) => {
    const linked = p.overriddenBy && connected.has(p.overriddenBy);
    return (
      <Form.Item key={p.id} label={pick(p.label)} tooltip={p.help ? pick(p.help) : undefined} style={{ marginBottom: 14 }}>
        {linked ? (
          <Tag icon={<LinkOutlined />} variant="filled">
            {t('ui.wf.connectedInput')}
          </Tag>
        ) : (
          <ParamField spec={p} value={node.data.params[p.id]} onChange={(v) => set(p.id, v)} />
        )}
      </Form.Item>
    );
  };
  const basic = spec.params.filter((p) => !p.advanced && !hidden(p));
  const adv = spec.params.filter((p) => p.advanced);
  return (
    <div style={{ padding: '4px 4px 24px' }}>
      <div style={{ borderLeft: `3px solid ${CATEGORY_COLOR[spec.category]}`, paddingLeft: 10, marginBottom: 14 }}>
        <div className="display" style={{ fontSize: 24 }}>
          {pick(spec.title)}
        </div>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {pick(spec.description)}
        </Typography.Text>
        <div className="mono" style={{ color: 'var(--ink-3)', marginTop: 4 }}>
          {node.id} · {spec.type}
        </div>
      </div>
      <Space style={{ marginBottom: 12 }}>
        <Button size="small" icon={<CopyOutlined />} onClick={() => onDuplicate(node.id)}>
          {t('ui.wfx.duplicate')}
        </Button>
        <Button size="small" danger icon={<DeleteOutlined />} onClick={() => onDelete(node.id)}>
          {t('ui.wfx.deleteNode')}
        </Button>
      </Space>
      {extra}
      <Form layout="vertical" size="small">
        <Form.Item label={t('ui.wfx.label')} style={{ marginBottom: 14 }}>
          <Input value={node.data.label ?? ''} placeholder={pick(spec.title)} onChange={(e) => onLabel(node.id, e.target.value)} />
        </Form.Item>
        <VariantFormGate
          type={spec.type}
          value={node.data.params.variant}
          onChange={(v) => set('variant', v)}
          label={t('ui.variantsel.label')}
        />
        {spec.params.length === 0 && <Typography.Text type="secondary">{t('ui.wfx.noParams')}</Typography.Text>}
        {basic.map(render)}
        {adv.length > 0 && (
          <Collapse size="small" ghost items={[{ key: 'adv', label: t('ui.common.advanced'), children: adv.map(render) }]} />
        )}
      </Form>
    </div>
  );
}

/** "Model variant" in the inspector: hidden when only one variant is deployed for the capability */
function VariantFormGate({
  type,
  value,
  onChange,
  label,
}: {
  type: string;
  value: unknown;
  onChange: (v: string | undefined) => void;
  label: string;
}) {
  const choices = useVariantChoices(type);
  if (choices.length < 2 && !value) return null;
  return (
    <Form.Item label={label} style={{ marginBottom: 14 }}>
      <VariantSelect type={type} value={value} onChange={onChange} />
    </Form.Item>
  );
}
