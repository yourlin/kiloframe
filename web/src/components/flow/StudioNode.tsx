import { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Tag, Tooltip, Typography } from 'antd';
import { useTranslation } from 'react-i18next';
import { NODE_TYPE_MAP, IMAGE_MODELS, genericOf } from '@kiloframe/shared';
import { pick, registerStrings } from '../../lib/i18n';
import { STATUS_COLOR } from '../taskStatus';
import { CATEGORY_COLOR, PORT_COLOR, type StudioFlowNode } from './graph';
import { NodeQuickBar } from './QuickActions';
import { NodePreview } from '../canvas/NodePreview';
import { FloatingPanel } from '../canvas/FloatingPanel';
import { ModeSelect, NodeTries } from '../canvas/NodeMode';

registerStrings({
  zh: { studioNode: { unknown: 'unknown: {{type}}' } },
  en: { studioNode: { unknown: 'unknown: {{type}}' } },
});

const ROW = 26;

function summary(type: string, p: Record<string, unknown>): string[] {
  const s = (v: unknown, n = 42) => {
    const x = String(v ?? '')
      .replace(/\s+/g, ' ')
      .trim();
    return x.length > n ? x.slice(0, n) + '…' : x;
  };
  switch (type) {
    case 'input.text':
      return [s(p.text)];
    case 'input.style':
      return [s(p.style)];
    case 'input.lyrics':
      return [s(p.lyrics)];
    case 'input.abc':
      return [s(p.abc)];
    case 'input.seed':
      return [p.randomize ? 'random' : `seed ${p.seed}`];
    case 'agent.lyrics':
      return [s(p.theme), `${p.language}`];
    case 'agent.style':
    case 'agent.image_prompt':
      return [s(p.brief)];
    case 'agent.video_director':
      return [s(p.brief), `${p.mode} · ${p.duration}s`];
    case 'agent.abc_edit':
      return [s(p.instruction)];
    case 'image.generate':
      return [
        IMAGE_MODELS.find((m) => m.id === p.model_id)?.name ?? String(p.model_id),
        `${p.aspect} · ${p.long_edge}px · ×${p.num_images}`,
      ];
    case 'video.generate':
      return [`${p.task} · ${p.duration_seconds}s · ${p.aspect_ratio}`, `seed ${p.seed}`];
    case 'music.generate':
    case 'music.plan':
      return [`cot ${p.cot} · seed ${p.seed}`, ...(p.output_format ? [String(p.output_format)] : [])];
    case 'output.save':
      return [s(p.name)];
    case 'output.text':
      return [p.save ? 'save ✓' : ''];
    case 'text.template':
      return [s(p.template)];
    default:
      return [];
  }
}

/** Mixing-console channel-strip node: colored header + typed ports (inputs left, outputs right) + param summary + run state */
export const StudioNode = memo(function StudioNode({ id, data, selected }: NodeProps<StudioFlowNode>) {
  const { t } = useTranslation();
  const spec = NODE_TYPE_MAP[data.type];
  if (!spec)
    return (
      <div className="paper-card" style={{ padding: 10 }}>
        {t('ui.studionode.unknown', { type: data.type })}
      </div>
    );
  const color = CATEGORY_COLOR[spec.category] ?? '#BBC5BD';
  const generic = genericOf(data.type);
  const run = data.run;
  const rows = Math.max(spec.inputs.length, spec.outputs.length);
  const lines = summary(data.type, data.params).filter(Boolean);
  return (
    <div
      style={{
        width: 260,
        background: 'var(--card)',
        borderRadius: 10,
        border: `1px solid ${data.invalid ? 'var(--danger)' : selected ? color : 'var(--rule)'}`,
        boxShadow: selected
          ? `0 0 0 3px color-mix(in srgb, ${color} 20%, transparent), 0 14px 30px -18px rgba(28,26,23,.5)`
          : '0 6px 18px -14px rgba(28,26,23,.5)',
        overflow: 'visible',
      }}
    >
      <NodeQuickBar nodeId={id} nodeType={data.type} selected={!!selected} />
      <FloatingPanel id={id} data={data} />
      <div
        style={{
          background: color,
          color: ['image', 'video', 'music', 'agent'].includes(spec.category) ? 'var(--on-accent)' : '#151719',
          padding: '7px 12px',
          borderRadius: '9px 9px 0 0',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 6,
        }}
      >
        <span
          title={pick(spec.title)}
          style={{ fontWeight: 600, fontSize: 13, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
        >
          {data.label || pick(generic ? generic.label : spec.title)}
        </span>
        <span className="mono" style={{ opacity: 0.7, fontSize: 10 }}>
          {generic ? id : t(`wf.categories.${spec.category}`)}
        </span>
      </div>
      {generic && (
        <div className="cv-node-mode">
          <ModeSelect nodeId={id} type={data.type} params={data.params} />
        </div>
      )}
      <NodePreview nodeId={id} type={data.type} params={data.params} run={run} color={color} />
      {data.fresh && <NodeTries nodeId={id} type={data.type} />}
      {/* Ports: input on the left, output on the right of each row */}
      <div
        style={{
          position: 'relative',
          padding: '6px 0',
          height: rows * ROW + 12,
          borderBottom: lines.length || run ? '1px dashed var(--rule)' : undefined,
        }}
      >
        {spec.inputs.map((p, i) => (
          <div
            key={p.id}
            style={{
              position: 'absolute',
              left: 12,
              top: 6 + i * ROW,
              height: ROW,
              display: 'flex',
              alignItems: 'center',
              fontSize: 12,
              color: 'var(--ink-2)',
            }}
          >
            <Handle
              type="target"
              position={Position.Left}
              id={p.id}
              style={{
                // Center the handle vertically in its port row (the row is already positioned at i * ROW; do not offset again)
                top: '50%',
                left: -12, // Row is 12px from the card's left edge: the handle center sits on the card edge
                width: 11,
                height: 11,
                background: PORT_COLOR[p.type],
                border: '2px solid var(--card)',
              }}
            />
            {pick(p.label)}
            {p.optional ? <span style={{ color: 'var(--ink-3)' }}>?</span> : null}
          </div>
        ))}
        {spec.outputs.map((p, i) => (
          <div
            key={p.id}
            style={{
              position: 'absolute',
              right: 12,
              top: 6 + i * ROW,
              height: ROW,
              display: 'flex',
              alignItems: 'center',
              fontSize: 12,
              fontWeight: 500,
            }}
          >
            {pick(p.label)}
            <Handle
              type="source"
              position={Position.Right}
              id={p.id}
              style={{
                // Center the handle vertically in its port row (the row is already positioned at i * ROW; do not offset again)
                top: '50%',
                right: -12,
                width: 11,
                height: 11,
                background: PORT_COLOR[p.type],
                border: '2px solid var(--card)',
              }}
            />
          </div>
        ))}
      </div>
      {lines.length > 0 && (
        <div style={{ padding: '6px 12px' }}>
          {lines.map((l, i) => (
            <div
              key={i}
              className="mono"
              style={{ fontSize: 11, color: 'var(--ink-3)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
            >
              {l}
            </div>
          ))}
        </div>
      )}
      {run && run.status !== 'pending' && (
        <div style={{ padding: '6px 12px 8px' }}>
          <Tag
            color={STATUS_COLOR[run.status === 'skipped' ? 'cancelled' : run.status] ?? 'default'}
            variant="filled"
            style={{ marginRight: 6 }}
          >
            {t(`status.${run.status}`)}
          </Tag>
          {run.message && run.status === 'running' && (
            <Typography.Text type="secondary" style={{ fontSize: 11 }} ellipsis>
              {run.message}
            </Typography.Text>
          )}
          {run.error && (
            <Tooltip title={run.error}>
              <Typography.Text type="danger" style={{ fontSize: 11 }} ellipsis>
                {run.error}
              </Typography.Text>
            </Tooltip>
          )}
        </div>
      )}
    </div>
  );
});
