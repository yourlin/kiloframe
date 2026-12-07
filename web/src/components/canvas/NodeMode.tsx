import { useContext } from 'react';
import { Select } from 'antd';
import { genericOf, modeOf } from '@kiloframe/shared';
import { useTranslation } from 'react-i18next';
import { pick } from '../../lib/i18n';
import { CanvasContext } from './context';
import './strings';

/** "Mode" dropdown for generic nodes (U7): switching swaps to the matching existing node type, keeping compatible params and edges */
export function ModeSelect({
  nodeId,
  type,
  params,
  size = 'small',
}: {
  nodeId: string;
  type: string;
  params: Record<string, unknown>;
  size?: 'small' | 'middle';
}) {
  const { t } = useTranslation();
  const api = useContext(CanvasContext);
  const g = genericOf(type);
  const mode = modeOf(type, params);
  if (!g || !mode || !api) return null;
  return (
    <Select
      className="cv-mode nodrag"
      size={size}
      variant="filled"
      aria-label={t('canvas.panel.mode')}
      value={mode.id}
      popupMatchSelectWidth={false}
      onChange={(v) => api.switchMode(nodeId, v)}
      options={g.modes.map((m) => ({ value: m.id, label: pick(m.label) }))}
      onClick={(e) => e.stopPropagation()}
    />
  );
}

/** "Try:" shortcuts on an empty node (U8) */
export function NodeTries({ nodeId, type }: { nodeId: string; type: string }) {
  const { t } = useTranslation();
  const api = useContext(CanvasContext);
  const g = genericOf(type);
  if (!g || !api) return null;
  return (
    <div className="cv-tries nodrag">
      <span className="cv-tries-label">{t('ui.canvas.tries')}</span>
      {g.tries.map((x) => (
        <button
          type="button"
          key={x.id}
          onClick={(e) => {
            e.stopPropagation();
            api.applyTry(nodeId, x.id);
          }}
        >
          {pick(x.label)}
        </button>
      ))}
    </div>
  );
}
