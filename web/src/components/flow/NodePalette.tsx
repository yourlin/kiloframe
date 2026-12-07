import { useMemo, useState } from 'react';
import { Button, Input, Typography } from 'antd';
import { AppstoreOutlined, SearchOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { GENERIC_NODES } from '@kiloframe/shared';
import { pick } from '../../lib/i18n';
import { CATEGORY_COLOR } from './graph';
import { GenericIcon } from '../canvas/AddNodeMenu';
import '../canvas/strings';
import '../../styles/canvas.css';

export const DND_MIME = 'application/x-muse-node';
/**
 * Left node library (U7): shows only the 5 generic nodes (text / image / video / audio / script);
 * click or drag a card = create in the default mode; click a mode chip below = create in that mode. Other nodes live in "All tools".
 */
export function NodePalette({ onAdd, onAllTools }: { onAdd(type: string, params?: Record<string, unknown>): void; onAllTools?(): void }) {
  const { t } = useTranslation();
  const [q, setQ] = useState('');
  const groups = useMemo(() => {
    const k = q.trim().toLowerCase();
    return GENERIC_NODES.map((g) => ({
      g,
      modes: g.modes.filter((m) => !k || `${g.label.zh} ${g.label.en} ${m.label.zh} ${m.label.en} ${m.type}`.toLowerCase().includes(k)),
    })).filter((x) => x.modes.length);
  }, [q]);
  const drag = (e: React.DragEvent, type: string, params?: Record<string, unknown>) => {
    e.stopPropagation();
    e.dataTransfer.setData(DND_MIME, JSON.stringify({ type, params }));
    e.dataTransfer.effectAllowed = 'move';
  };
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '14px 12px 8px' }}>
        <div className="eyebrow" style={{ marginBottom: 4 }}>
          {t('canvas.generic.palette')}
        </div>
        <Typography.Text type="secondary" style={{ fontSize: 11, display: 'block', marginBottom: 8 }}>
          {t('canvas.generic.paletteHint')}
        </Typography.Text>
        <Input
          allowClear
          size="small"
          prefix={<SearchOutlined />}
          placeholder={t('ui.wfx.searchNodes')}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      <div style={{ flex: 1, overflow: 'auto', padding: '0 10px 12px' }}>
        {groups.map(({ g, modes }) => {
          const def = g.modes[0];
          return (
            <div
              key={g.kind}
              className="cv-pal paper-card hoverable"
              draggable
              title={t('ui.wfx.dragHint')}
              onDragStart={(e) => drag(e, def.type, def.params)}
              onClick={() => onAdd(def.type, def.params)}
              style={{ borderLeft: `3px solid ${CATEGORY_COLOR[g.category]}` }}
            >
              <div className="cv-pal-head">
                <span className="cv-pal-icon" style={{ color: CATEGORY_COLOR[g.category] }}>
                  <GenericIcon kind={g.kind} />
                </span>
                <span className="cv-pal-name">{pick(g.label)}</span>
              </div>
              <div className="cv-pal-desc">{pick(g.description)}</div>
              <div className="cv-pal-modes">
                {modes.map((m) => (
                  <button
                    type="button"
                    key={m.id}
                    draggable
                    onDragStart={(e) => drag(e, m.type, m.params)}
                    onClick={(e) => {
                      e.stopPropagation();
                      onAdd(m.type, m.params);
                    }}
                  >
                    {pick(m.label)}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
        {onAllTools && (
          <Button block icon={<AppstoreOutlined />} onClick={onAllTools} style={{ marginTop: 4 }}>
            {t('canvas.generic.all')}
          </Button>
        )}
      </div>
    </div>
  );
}
