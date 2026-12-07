import { Button, Modal, Tooltip, Typography } from 'antd';
import { PushpinFilled, PushpinOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { pick } from '../../lib/i18n';
import { CATEGORY_COLOR } from '../flow/graph';
import { NODE_TYPE_MAP } from '@kiloframe/shared';
import { TOOLS, TOOL_GROUPS, TOOL_MAP, type CanvasTool } from './tools';
import './strings';

/** "All tools" panel (U10): grouped by video / image / audio editing, text and utilities, with recently used; tools can be pinned to the bottom bar */
export function AllTools({
  open,
  recent,
  pinned,
  onClose,
  onUse,
  onPin,
}: {
  open: boolean;
  recent: string[];
  pinned: string[];
  onClose(): void;
  onUse(tool: CanvasTool): void;
  onPin(ids: string[]): void;
}) {
  const { t } = useTranslation();
  const item = (tool: CanvasTool, withPin = true) => {
    const on = pinned.includes(tool.id);
    const color = CATEGORY_COLOR[NODE_TYPE_MAP[tool.type]?.category ?? 'input'];
    return (
      <div key={tool.id} className="cv-tool">
        <button
          type="button"
          className="cv-tool-main"
          onClick={() => {
            onUse(tool);
            onClose();
          }}
        >
          <i style={{ background: color }} />
          {pick(tool.label)}
        </button>
        {withPin && (
          <Tooltip title={on ? t('canvas.tools.unpin') : t('canvas.tools.pin')}>
            <Button
              size="small"
              type="text"
              className={on ? 'is-pinned' : undefined}
              icon={on ? <PushpinFilled /> : <PushpinOutlined />}
              aria-label={on ? t('canvas.tools.unpin') : t('canvas.tools.pin')}
              onClick={() => onPin(on ? pinned.filter((x) => x !== tool.id) : [...pinned, tool.id])}
            />
          </Tooltip>
        )}
      </div>
    );
  };
  const recentTools = recent.map((id) => TOOL_MAP[id]).filter(Boolean);
  return (
    <Modal open={open} onCancel={onClose} footer={null} title={t('canvas.tools.title')} width={760}>
      <Typography.Paragraph type="secondary" style={{ fontSize: 12 }}>
        {t('canvas.tools.hint')}
      </Typography.Paragraph>
      {recentTools.length > 0 && (
        <div className="cv-tools-group">
          <div className="eyebrow">{t('canvas.tools.recent')}</div>
          <div className="cv-tools-grid">{recentTools.map((x) => item(x, false))}</div>
        </div>
      )}
      {TOOL_GROUPS.map((g) => (
        <div key={g} className="cv-tools-group">
          <div className="eyebrow">{t(`canvas.tools.groups.${g}`)}</div>
          <div className="cv-tools-grid">{TOOLS.filter((x) => x.group === g).map((x) => item(x))}</div>
        </div>
      ))}
    </Modal>
  );
}
