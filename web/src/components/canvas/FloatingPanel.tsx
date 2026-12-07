import { useContext } from 'react';
import { useHiddenParam } from '../flow/genSources';
import { NodeToolbar, Position } from '@xyflow/react';
import { Button, Tag, Tooltip, Typography } from 'antd';
import { ExpandOutlined, LinkOutlined, SettingOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { NODE_TYPE_MAP, type ParamSpec } from '@kiloframe/shared';
import { pick } from '../../lib/i18n';
import { ParamField } from '../flow/ParamField';
import { VariantSelect, useVariantChoices } from '../flow/VariantSelect';
import type { StudioNodeData } from '../flow/graph';
import { CanvasContext, CanvasMetaContext } from './context';
import { ModeSelect } from './NodeMode';
import { StarRating } from '../works/Stars';
import './strings';

const MAIN_KINDS = ['prompt', 'textarea', 'code', 'lyrics', 'abc', 'tags', 'text'];
const COMPACT_KINDS = ['select', 'number', 'slider', 'switch', 'seed'];

/**
 * Floating param panel (U2): floats below the selected node with mode, prompt and common params;
 * "Expand" opens a large dialog with all params; "Advanced" opens the right-hand inspector.
 */
export function FloatingPanel({ id, data }: { id: string; data: StudioNodeData }) {
  const { t } = useTranslation();
  const api = useContext(CanvasContext);
  const meta = useContext(CanvasMetaContext);
  const spec = NODE_TYPE_MAP[data.type];
  const variantChoices = useVariantChoices(data.type);
  const hidden = useHiddenParam();
  if (!spec || !api) return null;
  const connected = new Set(data.connected ?? []);
  const linked = (p: ParamSpec) => !!p.overriddenBy && connected.has(p.overriddenBy);
  const basic = spec.params.filter((p) => !p.advanced && !hidden(p));
  const main = basic.find((p) => p.kind === 'prompt') ?? basic.find((p) => MAIN_KINDS.includes(p.kind));
  const rest = basic.filter((p) => p !== main);
  const compact = rest.filter((p) => COMPACT_KINDS.includes(p.kind));
  const wide = rest.filter((p) => !COMPACT_KINDS.includes(p.kind));
  const field = (p: ParamSpec) =>
    linked(p) ? (
      <Tag icon={<LinkOutlined />} variant="filled">
        {t('canvas.panel.linked')}
      </Tag>
    ) : (
      <ParamField spec={p} value={data.params[p.id]} onChange={(v) => api.setParam(id, p.id, v)} />
    );
  return (
    <NodeToolbar isVisible={!!data.panel} position={Position.Bottom} offset={14} className="cv-panel nodrag nopan nowheel">
      <div className="cv-panel-head">
        <ModeSelect nodeId={id} type={data.type} params={data.params} />
        <span className="cv-panel-title">{pick(spec.title)}</span>
        {meta.workflowId && (
          <StarRating type="node" id={`${meta.workflowId}:${id}`} projectId={meta.projectId} size="small" showLabel={false} />
        )}
        <Tooltip title={t('canvas.panel.expand')}>
          <Button
            size="small"
            type="text"
            icon={<ExpandOutlined />}
            onClick={() => api.openEditor(id)}
            aria-label={t('canvas.panel.expand')}
          />
        </Tooltip>
        <Tooltip title={t('canvas.panel.advanced')}>
          <Button
            size="small"
            type="text"
            icon={<SettingOutlined />}
            onClick={() => api.openInspector(id)}
            aria-label={t('canvas.panel.advanced')}
          />
        </Tooltip>
      </div>
      {spec.params.length === 0 && (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {t('ui.wfx.noParams')}
        </Typography.Text>
      )}
      {(variantChoices.length > 1 || !!data.params.variant) && (
        <div className="cv-panel-wide">
          <div className="cv-panel-label">{t('ui.variantsel.label')}</div>
          <VariantSelect type={data.type} value={data.params.variant} onChange={(v) => api.setParam(id, 'variant', v)} />
        </div>
      )}
      {main && (
        <div className="cv-panel-main">
          {main.kind !== 'prompt' && <div className="cv-panel-label">{pick(main.label)}</div>}
          {field(main)}
        </div>
      )}
      {wide.map((p) => (
        <div key={p.id} className="cv-panel-wide">
          <div className="cv-panel-label">{pick(p.label)}</div>
          {field(p)}
        </div>
      ))}
      {compact.length > 0 && (
        <div className="cv-panel-grid">
          {compact.map((p) => (
            <div key={p.id} className={`cv-panel-cell${p.kind === 'slider' ? ' is-wide' : ''}`}>
              <div className="cv-panel-label">{pick(p.label)}</div>
              {field(p)}
            </div>
          ))}
        </div>
      )}
    </NodeToolbar>
  );
}
